import {
  getMatchingConfig,
  getReportRawById,
  listOppositeTypeReportsRaw,
  updateReportAiAnalysis,
  upsertMatchRecord,
} from '../services/dataStore.js';
import { getReportImageById } from '../services/imageStorage.js';
import { analyzeReportImage } from './imageAnalysisAgent.js';
import { compareReportsSemantic } from './semanticComparison.js';
import { computeWeightedMatchScore } from './matchingEngine.js';
import { notifyPotentialMatch } from './notificationAgent.js';
import { ensureRecoveryForMatch } from './recoveryAgent.js';
import { startVerificationForMatch } from './verificationAgent.js';

async function ensureReportImageAnalysis(report, options = {}) {
  if (!report || !report.imageId) {
    return report?.aiAnalysis || null;
  }

  // Reuse already completed Gemini analysis (or Demo analysis if still in demo mode)
  if (
    report.aiAnalysis &&
    report.aiAnalysis.analysisStatus === 'completed' &&
    (report.aiAnalysis.source === 'gemini' || !options.geminiClient)
  ) {
    return report.aiAnalysis;
  }

  let imageBuffer = options.imageBuffer || null;
  let mimeType = options.mimeType || null;
  let imageHash = report.imageHash || options.imageHash || null;

  if (!imageBuffer || !mimeType) {
    const imgRecord = await getReportImageById(report.imageId);
    if (!imgRecord) return null;
    imageBuffer = imgRecord.buffer;
    mimeType = imgRecord.mimeType;
    imageHash = imageHash || imgRecord.imageHash;
  }

  const aiAnalysis = await analyzeReportImage(
    {
      imageBuffer,
      mimeType,
      imageHash,
      reportContext: {
        itemName: report.itemName,
        category: report.category,
        description: report.description,
        brand: report.brand,
        color: report.color,
        identifyingFeatures: report.identifyingFeatures,
      },
    },
    options
  );

  if (aiAnalysis) {
    await updateReportAiAnalysis(report.reportId, aiAnalysis);
  }

  return aiAnalysis;
}

export async function runInvestigationForReport(reportId, options = {}) {
  const report = await getReportRawById(reportId);
  if (!report) {
    return { status: 'not_found', candidatesEvaluated: 0, matchesFound: 0, matches: [] };
  }

  try {
    const aiAnalysis = await ensureReportImageAnalysis(report, options);
    const enrichedReport = aiAnalysis ? { ...report, aiAnalysis } : { ...report };

    const matchingConfig = await getMatchingConfig();
    const candidates = await listOppositeTypeReportsRaw(enrichedReport.type);

    const savedMatches = [];
    for (const candidate of candidates) {
      if (candidate.type === enrichedReport.type) {
        continue;
      }

      let enrichedCandidate = candidate;
      if (
        candidate.imageId &&
        (
          !candidate.aiAnalysis ||
          candidate.aiAnalysis.analysisStatus !== 'completed'
        )
      ) {
        const candAi = await ensureReportImageAnalysis(candidate, {
          geminiClient: options.geminiClient,
          model: options.model,
        });
        if (candAi) {
          enrichedCandidate = { ...candidate, aiAnalysis: candAi };
        }
      }

      const lostReport = enrichedReport.type === 'lost' ? enrichedReport : enrichedCandidate;
      const foundReport = enrichedReport.type === 'found' ? enrichedReport : enrichedCandidate;

      const semanticResult = await compareReportsSemantic(lostReport, foundReport, options);
      const matchScore = computeWeightedMatchScore({
        lostReport,
        foundReport,
        semanticResult,
        weights: matchingConfig.weights,
      });

      if (matchScore.confidenceScore >= matchingConfig.minMatchThreshold) {
        const saved = await upsertMatchRecord(matchScore);
        savedMatches.push(saved);

        try {
          await ensureRecoveryForMatch(saved);
          await notifyPotentialMatch(saved, lostReport, foundReport);
          await startVerificationForMatch(saved.matchId, options);
        } catch (workflowErr) {
          console.warn('[InvestigationOrchestrator] Post-match workflow warning:', workflowErr.message);
        }
      }
    }

    savedMatches.sort((a, b) => b.confidenceScore - a.confidenceScore);

    return {
      status: 'completed',
      candidatesEvaluated: candidates.length,
      matchesFound: savedMatches.length,
      matches: savedMatches,
      aiAnalysis: enrichedReport.aiAnalysis || null,
    };
  } catch (err) {
    console.warn('[InvestigationOrchestrator] Investigation failed gracefully:', err.message);
    return {
      status: 'failed_gracefully',
      candidatesEvaluated: 0,
      matchesFound: 0,
      matches: [],
      errorMessage: 'Investigation encountered an error and can be retried safely.',
    };
  }
}
