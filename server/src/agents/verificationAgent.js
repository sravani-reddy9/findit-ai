import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { config } from '../config/env.js';
import { GeminiSchemaType, getGeminiClient, withTimeout } from './geminiClient.js';
import { jaccardSimilarity, tokenizeSemanticConcepts } from './semanticComparison.js';
import {
  getMatchRawById,
  getReportRawById,
  getReportSecretById,
  getVerificationByMatchId,
  saveVerificationRecord,
  updateMatchRecord,
} from '../services/dataStore.js';
import { notifyVerificationOutcome, notifyVerificationRequested } from './notificationAgent.js';
import { advanceRecoverySystemStage, ensureRecoveryForMatch } from './recoveryAgent.js';

export const MAX_VERIFICATION_ATTEMPTS = 3;

const generatedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(40),
        prompt: z.string().trim().min(8).max(240),
      })
    )
    .min(1)
    .max(4),
});

const evaluationResponseSchema = z.object({
  score: z.number().min(0).max(100),
  reasoning: z.string().trim().min(5).max(400),
});

const GEMINI_QUESTIONS_SCHEMA = {
  type: GeminiSchemaType.OBJECT,
  properties: {
    questions: {
      type: GeminiSchemaType.ARRAY,
      items: {
        type: GeminiSchemaType.OBJECT,
        properties: {
          id: { type: GeminiSchemaType.STRING },
          prompt: { type: GeminiSchemaType.STRING },
        },
        required: ['id', 'prompt'],
      },
    },
  },
  required: ['questions'],
};

const GEMINI_EVAL_SCHEMA = {
  type: GeminiSchemaType.OBJECT,
  properties: {
    score: { type: GeminiSchemaType.NUMBER },
    reasoning: { type: GeminiSchemaType.STRING },
  },
  required: ['score', 'reasoning'],
};

function sanitizeQuestionAgainstSecrets(prompt, privateCluesText) {
  const lowerPrompt = prompt.toLowerCase();
  const secretWords = String(privateCluesText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  // If a generated question accidentally quotes a distinctive clue word verbatim, fall back to a neutral question
  const leaked = secretWords.some((word) => {
    const generic = new Set(['inside', 'pocket', 'front', 'back', 'small', 'large', 'item', 'color', 'with', 'attached']);
    return !generic.has(word) && lowerPrompt.includes(word);
  });

  if (leaked) {
    return 'Describe a hidden detail, personal mark, or accessory on/inside the item that is not visible in the public listing.';
  }
  return prompt;
}

export function generateQuestionsDemo(lostReport, privateCluesText) {
  const lower = String(privateCluesText || '').toLowerCase();
  const questions = [];

  if (lower.includes('keychain') || lower.includes('charm') || lower.includes('tag') || lower.includes('sticker')) {
    questions.push({
      id: 'q1',
      prompt: 'What small accessory, charm, tag, or sticker was attached to or placed on the item?',
    });
  }
  if (lower.includes('inside') || lower.includes('pocket') || lower.includes('notebook') || lower.includes('card') || lower.includes('calculator') || lower.includes('wallet')) {
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: 'Name one specific object, document, or item stored inside a pocket or compartment.',
    });
  }
  if (lower.includes('initial') || lower.includes('name') || lower.includes('serial') || lower.includes('number') || /\d{3,}/.test(lower)) {
    questions.push({
      id: `q${questions.length + 1}`,
      prompt: 'What unique identifier, initials, digits, or personal marking would confirm this belongs to you?',
    });
  }

  if (questions.length === 0) {
    questions.push({
      id: 'q1',
      prompt: `Describe one private identifying detail about your ${lostReport?.itemName || 'item'} that is not shown publicly.`,
    });
  }

  if (questions.length < 2) {
    questions.push({
      id: 'q2',
      prompt: 'Mention any additional hidden feature, damage mark, or interior detail only the owner would know.',
    });
  }

  return questions.slice(0, 3);
}

export function evaluateAnswersDemo(answers, privateCluesText, publicContextText) {
  const combinedAnswer = Object.values(answers || {})
    .map((v) => String(v || '').trim())
    .join(' ');

  if (combinedAnswer.length < 4) {
    return {
      score: 0,
      reasoning: 'DEMO evaluation: Submitted answer is too brief to verify ownership.',
      source: 'demo',
      isSimulated: true,
    };
  }

  const secretConcepts = tokenizeSemanticConcepts(privateCluesText);
  const publicConcepts = tokenizeSemanticConcepts(publicContextText);
  const answerConcepts = tokenizeSemanticConcepts(combinedAnswer);

  // Focus only on non-public secret concepts so repeating public words never passes verification
  const privateOnlyConcepts = new Set(
    Array.from(secretConcepts).filter((c) => !publicConcepts.has(c))
  );
  const targetConcepts = privateOnlyConcepts.size > 0 ? privateOnlyConcepts : secretConcepts;

  let matchedCount = 0;
  for (const c of targetConcepts) {
    if (answerConcepts.has(c)) matchedCount += 1;
  }

  const coverage = targetConcepts.size > 0 ? matchedCount / targetConcepts.size : 0;
  const jaccard = jaccardSimilarity(answerConcepts, targetConcepts);
  const rawScore = Math.round(Math.min(100, (coverage * 0.75 + jaccard * 0.55) * 115));

  let reasoning = 'DEMO evaluation: Answer did not sufficiently match private ownership clues.';
  if (rawScore >= 70) {
    reasoning = 'DEMO evaluation: Answer strongly aligns with private non-public ownership clues.';
  } else if (rawScore >= 45 || (matchedCount >= 2 && coverage >= 0.25)) {
    reasoning = 'DEMO evaluation: Partial alignment detected; sent for administrator manual review.';
  }

  const score = rawScore >= 45 || (matchedCount >= 2 && coverage >= 0.25)
    ? Math.max(rawScore, 45)
    : rawScore;

  return {
    score,
    reasoning,
    source: 'demo',
    isSimulated: true,
  };
}

async function generateQuestionsWithGemini(liveClient, lostReport, privateCluesText, options = {}) {
  const prompt = [
    'You are the Ownership Verification Agent for FINDIT AI.',
    'Generate 2 open-ended ownership verification questions based on the PRIVATE CLUES below.',
    'CRITICAL SECURITY RULES:',
    '1. NEVER reveal, quote, or hint at the expected answers or secret words in the question text.',
    '2. Ask only about distinctive hidden features, attachments, or contents.',
    '3. Return valid JSON matching the schema.',
    '',
    `ITEM CATEGORY: ${lostReport.category}`,
    `PUBLIC ITEM NAME: ${lostReport.itemName}`,
    `PRIVATE CLUES (CONFIDENTIAL - DO NOT REVEAL): ${privateCluesText}`,
  ].join('\n');

  try {
    const model = options.model || config.geminiModel || 'gemini-2.5-flash';
    const response = await withTimeout(
      liveClient.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_QUESTIONS_SCHEMA,
          temperature: 0.2,
        },
      }),
      options.timeoutMs || 15000,
      'Gemini Verification Question Generation'
    );

    const parsed = JSON.parse(typeof response?.text === 'string' ? response.text : '');
    const validated = generatedQuestionsSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error('Generated questions failed schema validation.');
    }

    return {
      questions: validated.data.questions.map((q) => ({
        id: q.id,
        prompt: sanitizeQuestionAgainstSecrets(q.prompt, privateCluesText),
      })),
      source: 'gemini',
      isSimulated: false,
    };
  } catch (err) {
    console.warn('[VerificationAgent] Gemini question generation failed; using safe fallback:', err.message);
    return {
      questions: generateQuestionsDemo(lostReport, privateCluesText),
      source: 'fallback_deterministic',
      isSimulated: true,
    };
  }
}

async function evaluateAnswersWithGemini(
  liveClient,
  questions,
  answers,
  privateCluesText,
  publicContextText,
  options = {}
) {
  const qaPairs = questions.map((q) => ({
    question: q.prompt,
    claimantAnswer: String(answers?.[q.id] || '').trim(),
  }));

  const prompt = [
    'You are the Ownership Verification Evaluator for FINDIT AI.',
    'Compare the claimant answers against the CONFIDENTIAL PRIVATE CLUES.',
    'Rules:',
    '1. Tolerate natural-language phrasing differences (e.g., "red charm" vs "small red keychain").',
    '2. Reject generic answers that only repeat PUBLIC ITEM DETAILS.',
    '3. Return a score from 0 to 100 (70+ = strong evidence, 45-69 = inconclusive/manual review, <45 = insufficient).',
    '4. CRITICAL: Never reveal or quote the confidential private clues in your reasoning text.',
    '',
    `PUBLIC ITEM DETAILS: ${publicContextText}`,
    `CONFIDENTIAL PRIVATE CLUES: ${privateCluesText}`,
    `CLAIMANT SUBMISSION: ${JSON.stringify(qaPairs)}`,
  ].join('\n');

  try {
    const model = options.model || config.geminiModel || 'gemini-2.5-flash';
    const response = await withTimeout(
      liveClient.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_EVAL_SCHEMA,
          temperature: 0.1,
        },
      }),
      options.timeoutMs || 15000,
      'Gemini Verification Evaluation'
    );

    const parsed = JSON.parse(typeof response?.text === 'string' ? response.text : '');
    const validated = evaluationResponseSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error('Verification evaluation failed schema validation.');
    }

    return {
      score: Math.round(validated.data.score),
      reasoning: validated.data.reasoning,
      source: 'gemini',
      isSimulated: false,
    };
  } catch (err) {
    console.warn('[VerificationAgent] Gemini evaluation failed; using deterministic fallback:', err.message);
    return evaluateAnswersDemo(answers, privateCluesText, publicContextText);
  }
}

export function sanitizeVerificationForViewer(verification, viewer) {
  if (!verification || !viewer) return null;

  const isClaimant = viewer.uid === verification.claimantUid;
  const isFinder = viewer.uid === verification.finderUid;
  const isAdmin = viewer.role === 'admin';

  if (!isClaimant && !isFinder && !isAdmin) {
    return null;
  }

  const attempts = verification.attempts || [];
  const attemptsCount = attempts.length;
  const remainingAttempts = Math.max(0, MAX_VERIFICATION_ATTEMPTS - attemptsCount);

  // Finder must NEVER see owner's private clues, expected answers, or verification questions/answers
  if (isFinder && !isClaimant && !isAdmin) {
    return {
      verificationId: verification.verificationId,
      matchId: verification.matchId,
      status: verification.status,
      viewerRole: 'finder',
      attemptsCount,
      maxAttempts: MAX_VERIFICATION_ATTEMPTS,
      remainingAttempts,
      notice:
        'Ownership verification questions and private owner clues are strictly confidential to the claimant and backend.',
      updatedAt: verification.updatedAt,
    };
  }

  // Claimant & Admin see sanitized questions and attempt evaluations—NEVER privateClues or privateEvaluationBasis
  return {
    verificationId: verification.verificationId,
    matchId: verification.matchId,
    lostReportId: verification.lostReportId,
    foundReportId: verification.foundReportId,
    status: verification.status,
    viewerRole: isAdmin ? 'admin' : 'claimant',
    questions: (verification.questions || []).map((q) => ({ id: q.id, prompt: q.prompt })),
    attemptsCount,
    maxAttempts: MAX_VERIFICATION_ATTEMPTS,
    remainingAttempts,
    attemptHistory: attempts.map((a, idx) => ({
      attemptNumber: idx + 1,
      score: a.score,
      verdict: a.verdict,
      reasoning: a.reasoning,
      source: a.source,
      isSimulated: Boolean(a.isSimulated),
      submittedAt: a.submittedAt,
      ...(isClaimant ? { answers: a.answers } : {}),
    })),
    adminReviewNote: verification.adminReviewNote || '',
    source: verification.source || 'demo',
    isSimulated: Boolean(verification.isSimulated),
    createdAt: verification.createdAt,
    updatedAt: verification.updatedAt,
  };
}

export async function startVerificationForMatch(matchId, options = {}) {
  const existing = await getVerificationByMatchId(matchId);
  if (existing) {
    return existing;
  }

  const match = await getMatchRawById(matchId);
  if (!match) {
    return null;
  }

  const [lostReport, foundReport, lostSecret, foundSecret] = await Promise.all([
    getReportRawById(match.lostReportId),
    getReportRawById(match.foundReportId),
    getReportSecretById(match.lostReportId),
    getReportSecretById(match.foundReportId),
  ]);

  if (!lostReport || !foundReport) {
    return null;
  }

  // Combine confidential backend clues (never exposed in API responses)
  const combinedPrivateClues = [lostSecret?.privateClues, foundSecret?.privateClues]
    .filter(Boolean)
    .join(' | ');

  const liveClient = options.geminiClient || getGeminiClient();
  const qResult = liveClient
    ? await generateQuestionsWithGemini(liveClient, lostReport, combinedPrivateClues, options)
    : {
        questions: generateQuestionsDemo(lostReport, combinedPrivateClues),
        source: 'demo',
        isSimulated: true,
      };

  const now = new Date().toISOString();
  const verification = {
    verificationId: `ver-${uuidv4()}`,
    matchId: match.matchId,
    lostReportId: match.lostReportId,
    foundReportId: match.foundReportId,
    claimantUid: match.lostOwnerUid,
    finderUid: match.foundOwnerUid,
    questions: qResult.questions,
    // Backend-only secret evaluation basis (stripped in all viewer serializers)
    privateEvaluationBasis: combinedPrivateClues,
    attempts: [],
    status: 'pending',
    adminReviewNote: '',
    source: qResult.source,
    isSimulated: qResult.isSimulated,
    createdAt: now,
    updatedAt: now,
  };

  const saved = await saveVerificationRecord(verification);

  if (match.status === 'potential') {
    await updateMatchRecord(match.matchId, { status: 'verification_pending' });
  }
  await ensureRecoveryForMatch(match);
  await advanceRecoverySystemStage(
    match.matchId,
    'verification_pending',
    'system',
    'Ownership verification started from private clues.'
  );
  await notifyVerificationRequested(saved, lostReport);

  return saved;
}

export async function submitVerificationAnswers(matchId, claimantUid, answers, options = {}) {
  let verification = await getVerificationByMatchId(matchId);
  if (!verification) {
    verification = await startVerificationForMatch(matchId, options);
  }
  if (!verification) {
    return { error: { status: 404, code: 'MATCH_NOT_FOUND', message: 'Match or verification not found.' } };
  }

  if (verification.claimantUid !== claimantUid) {
    return {
      error: {
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only the lost-item claimant may submit ownership verification answers.',
      },
    };
  }

  if (verification.status === 'verified') {
    return {
      error: { status: 400, code: 'ALREADY_VERIFIED', message: 'Ownership has already been verified.' },
    };
  }

  if (verification.status === 'rejected') {
    return {
      error: {
        status: 400,
        code: 'VERIFICATION_REJECTED',
        message: 'This verification has been rejected and cannot accept further automated attempts.',
      },
    };
  }

  if (verification.status === 'needs_manual_review') {
    return {
      error: {
        status: 400,
        code: 'MANUAL_REVIEW_PENDING',
        message: 'This verification is awaiting administrator manual review.',
      },
    };
  }

  const currentAttempts = verification.attempts || [];
  if (currentAttempts.length >= MAX_VERIFICATION_ATTEMPTS) {
    return {
      error: {
        status: 429,
        code: 'ATTEMPT_LIMIT_REACHED',
        message: 'Maximum automated verification attempts reached.',
      },
    };
  }

  const [match, lostReport, foundReport] = await Promise.all([
    getMatchRawById(matchId),
    getReportRawById(verification.lostReportId),
    getReportRawById(verification.foundReportId),
  ]);

  const publicContextText = [
    lostReport?.itemName,
    lostReport?.description,
    lostReport?.color,
    lostReport?.identifyingFeatures,
    foundReport?.itemName,
    foundReport?.description,
    foundReport?.color,
  ]
    .filter(Boolean)
    .join(' ');

  const liveClient = options.geminiClient || getGeminiClient();
  const evalResult = liveClient
    ? await evaluateAnswersWithGemini(
        liveClient,
        verification.questions,
        answers,
        verification.privateEvaluationBasis,
        publicContextText,
        options
      )
    : evaluateAnswersDemo(answers, verification.privateEvaluationBasis, publicContextText);

  const nextAttemptsCount = currentAttempts.length + 1;
  let nextStatus = 'in_progress';
  let verdict = 'insufficient';

  if (evalResult.score >= 70) {
    nextStatus = 'verified';
    verdict = 'verified';
  } else if (evalResult.score >= 45) {
    nextStatus = 'needs_manual_review';
    verdict = 'inconclusive';
  } else if (nextAttemptsCount >= MAX_VERIFICATION_ATTEMPTS) {
    nextStatus = 'rejected';
    verdict = 'rejected';
  }

  const attemptEntry = {
    answers,
    score: evalResult.score,
    verdict,
    reasoning: evalResult.reasoning,
    source: evalResult.source,
    isSimulated: evalResult.isSimulated,
    submittedAt: new Date().toISOString(),
  };

  const updated = await saveVerificationRecord({
    ...verification,
    attempts: [...currentAttempts, attemptEntry],
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  });

  if (nextStatus === 'verified') {
    await updateMatchRecord(match.matchId, {
      status: 'verified',
      isOwnershipVerified: true,
    });
    await advanceRecoverySystemStage(
      match.matchId,
      'ownership_verified',
      claimantUid,
      'Claimant passed private ownership verification.'
    );
  } else if (nextStatus === 'needs_manual_review') {
    await updateMatchRecord(match.matchId, { status: 'needs_manual_review' });
  } else if (nextStatus === 'rejected') {
    await updateMatchRecord(match.matchId, { status: 'rejected' });
  }

  await notifyVerificationOutcome(updated, match, lostReport);

  return { verification: updated };
}
