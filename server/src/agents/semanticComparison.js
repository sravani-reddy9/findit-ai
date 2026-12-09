import { z } from 'zod';
import { config } from '../config/env.js';
import { GeminiSchemaType, getGeminiClient, withTimeout } from './geminiClient.js';

export const semanticComparisonSchema = z.object({
  descriptionSimilarity: z.number().min(0).max(100),
  itemNameSimilarity: z.number().min(0).max(100).optional(),
  imageVisualSimilarity: z.number().min(0).max(100).nullable().default(null),
  matchingPoints: z.array(z.string().trim().min(1).max(200)).max(8).default([]),
  differences: z.array(z.string().trim().min(1).max(200)).max(8).default([]),
});

const GEMINI_COMPARISON_SCHEMA = {
  type: GeminiSchemaType.OBJECT,
  properties: {
    descriptionSimilarity: { type: GeminiSchemaType.NUMBER },
    itemNameSimilarity: { type: GeminiSchemaType.NUMBER },
    imageVisualSimilarity: { type: GeminiSchemaType.NUMBER, nullable: true },
    matchingPoints: {
      type: GeminiSchemaType.ARRAY,
      items: { type: GeminiSchemaType.STRING },
    },
    differences: {
      type: GeminiSchemaType.ARRAY,
      items: { type: GeminiSchemaType.STRING },
    },
  },
  required: ['descriptionSimilarity', 'matchingPoints', 'differences'],
};

const SYNONYM_GROUPS = [
  ['backpack', 'bag', 'rucksack', 'schoolbag', 'pack', 'satchel', 'knapsack', 'tote'],
  ['black', 'dark', 'charcoal', 'ebony', 'obsidian', 'noir'],
  ['grey', 'gray', 'slate', 'silver'],
  ['red', 'crimson', 'scarlet', 'maroon', 'ruby'],
  ['blue', 'navy', 'cobalt', 'azure', 'indigo'],
  ['keychain', 'charm', 'accessory', 'keyfob', 'fob', 'pendant', 'tag', 'lanyard'],
  ['phone', 'smartphone', 'mobile', 'iphone', 'android', 'cellphone'],
  ['laptop', 'notebook', 'macbook', 'ultrabook', 'computer'],
  ['earbuds', 'airpods', 'earphones', 'headphones', 'buds', 'headset'],
  ['wallet', 'billfold', 'purse', 'cardholder'],
  ['keys', 'key', 'keyring'],
  ['bottle', 'flask', 'tumbler', 'thermos'],
  ['library', 'reading room', 'study zone', 'study hall'],
  ['small', 'tiny', 'mini', 'compact', 'little'],
  ['attached', 'clipped', 'hanging', 'fastened', 'hooked'],
];

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'with', 'near', 'in', 'on', 'at', 'to', 'of',
  'for', 'is', 'was', 'by', 'it', 'its', 'from', 'left', 'found', 'lost',
]);

const WORD_TO_CONCEPT = new Map();
SYNONYM_GROUPS.forEach((group, idx) => {
  const concept = `concept_${idx}`;
  group.forEach((term) => {
    WORD_TO_CONCEPT.set(term, concept);
    // Also map multi-word phrases if present
    term.split(/\s+/).forEach((part) => {
      if (!WORD_TO_CONCEPT.has(part)) WORD_TO_CONCEPT.set(part, concept);
    });
  });
});

export function tokenizeSemanticConcepts(text) {
  if (!text) return new Set();
  const normalized = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const concepts = new Set();
  for (const token of normalized) {
    concepts.add(WORD_TO_CONCEPT.get(token) || token);
  }
  return concepts;
}

export function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function scoreTextSimilarity(textA, textB) {
  const overlap = jaccardSimilarity(
    tokenizeSemanticConcepts(textA),
    tokenizeSemanticConcepts(textB)
  );
  return Math.min(100, Math.round(overlap * 145));
}

// Public-safe projection sent to Gemini or Demo comparison (NEVER includes privateClues!)
export function buildPublicSummaryForComparison(report) {
  return {
    type: report.type,
    itemName: report.itemName,
    category: report.category,
    description: report.description,
    brand: report.brand || 'Unidentified',
    color: report.color,
    locationText: report.locationText,
    identifyingFeatures: report.identifyingFeatures || '',
    aiVisualAttributes: report.aiAnalysis
      ? {
          objectType: report.aiAnalysis.objectType,
          mainColors: report.aiAnalysis.mainColors,
          brandOrLogo: report.aiAnalysis.brandOrLogo,
          shape: report.aiAnalysis.shape,
          material: report.aiAnalysis.material,
          distinctiveFeatures: report.aiAnalysis.distinctiveFeatures,
          visualSummary: report.aiAnalysis.visualSummary,
        }
      : null,
  };
}

export function compareReportsDemo(lostReport, foundReport, sourceLabel = 'demo') {
  const lostDescription = [
    lostReport.description,
    lostReport.identifyingFeatures,
  ]
    .filter(Boolean)
    .join(' ');

  const foundDescription = [
    foundReport.description,
    foundReport.identifyingFeatures,
  ]
    .filter(Boolean)
    .join(' ');

  const itemNameSimilarity = scoreTextSimilarity(lostReport.itemName, foundReport.itemName);
  const descriptionSimilarity = scoreTextSimilarity(lostDescription, foundDescription);
  const combinedDescriptionSimilarity = Math.round(
    itemNameSimilarity * 0.4 + descriptionSimilarity * 0.6
  );

  const matchingPoints = [];
  const differences = [];

  if (lostReport.category === foundReport.category) {
    matchingPoints.push(`Both reports fall under the "${lostReport.category}" category.`);
  } else {
    differences.push(
      `Categories differ ("${lostReport.category}" vs "${foundReport.category}").`
    );
  }

  if (itemNameSimilarity >= 55) {
    matchingPoints.push('Item names share the same or a semantically similar item type.');
  } else if (itemNameSimilarity < 30) {
    differences.push('Item names have low semantic overlap.');
  }

  if (descriptionSimilarity >= 55) {
    matchingPoints.push('Descriptions share key semantic item and accessory traits.');
  } else if (descriptionSimilarity < 30) {
    differences.push('Written descriptions have low semantic overlap.');
  }

  let imageVisualSimilarity = null;
  if (
    lostReport.aiAnalysis?.analysisStatus === 'completed' &&
    foundReport.aiAnalysis?.analysisStatus === 'completed'
  ) {
    const lostVisualText = [
      lostReport.aiAnalysis.objectType,
      ...(lostReport.aiAnalysis.mainColors || []),
      lostReport.aiAnalysis.shape,
      lostReport.aiAnalysis.material,
      ...(lostReport.aiAnalysis.distinctiveFeatures || []),
    ].join(' ');
    const foundVisualText = [
      foundReport.aiAnalysis.objectType,
      ...(foundReport.aiAnalysis.mainColors || []),
      foundReport.aiAnalysis.shape,
      foundReport.aiAnalysis.material,
      ...(foundReport.aiAnalysis.distinctiveFeatures || []),
    ].join(' ');

    const visualRatio = jaccardSimilarity(
      tokenizeSemanticConcepts(lostVisualText),
      tokenizeSemanticConcepts(foundVisualText)
    );
    imageVisualSimilarity = Math.min(100, Math.round(visualRatio * 140));

    if (imageVisualSimilarity >= 55) {
      matchingPoints.push('Extracted visual image attributes align closely.');
    } else {
      differences.push('Visual attributes from uploaded photos show notable differences.');
    }
  } else {
    differences.push('At least one report does not have a completed photo analysis.');
  }

  return {
    descriptionSimilarity: combinedDescriptionSimilarity,
    itemNameSimilarity,
    imageVisualSimilarity,
    matchingPoints,
    differences,
    source: sourceLabel,
    isSimulated: true,
  };
}

export async function compareReportsSemantic(lostReport, foundReport, options = {}) {
  const liveClient = options.geminiClient || getGeminiClient();

  if (!liveClient) {
    return compareReportsDemo(lostReport, foundReport, 'demo');
  }

  const lostPublic = buildPublicSummaryForComparison(lostReport);
  const foundPublic = buildPublicSummaryForComparison(foundReport);
  const hasBothImages = Boolean(lostPublic.aiVisualAttributes && foundPublic.aiVisualAttributes);

  const prompt = [
    'You are the Semantic Comparison Agent for FINDIT AI.',
    'Compare the Lost item and Found item below using semantic understanding (e.g. "black backpack" and "dark school bag" are semantically similar; "red keychain" and "red accessory" are semantically similar).',
    'Rules:',
    '- Return itemNameSimilarity (0-100) based on the item names.',
    '- Return descriptionSimilarity (0-100) based on public descriptions and identifying features.',
    '- Compare category, color, and brand separately using their supplied public fields; do not let an identical location outweigh a clearly different item.',
    hasBothImages
      ? '- Return imageVisualSimilarity (0-100) comparing their aiVisualAttributes.'
      : '- Set imageVisualSimilarity to null because both items do not have visual attributes.',
    '- Provide concise, factual matchingPoints and differences.',
    '- Never assume missing fields match.',
    '',
    `LOST ITEM: ${JSON.stringify(lostPublic)}`,
    `FOUND ITEM: ${JSON.stringify(foundPublic)}`,
  ].join('\n');

  try {
    const model = options.model || config.geminiModel || 'gemini-2.5-flash';
    const response = await withTimeout(
      liveClient.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_COMPARISON_SCHEMA,
          temperature: 0.1,
        },
      }),
      options.timeoutMs || 15000,
      'Gemini Semantic Comparison'
    );

    const parsedJson = JSON.parse(typeof response?.text === 'string' ? response.text : '');
    const validated = semanticComparisonSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Gemini returned semantic comparison failing schema validation.');
    }

    return {
      ...validated.data,
      itemNameSimilarity:
        validated.data.itemNameSimilarity ??
        scoreTextSimilarity(lostPublic.itemName, foundPublic.itemName),
      descriptionSimilarity: Math.round(
        (validated.data.itemNameSimilarity ??
          scoreTextSimilarity(lostPublic.itemName, foundPublic.itemName)) *
          0.4 +
          validated.data.descriptionSimilarity * 0.6
      ),
      imageVisualSimilarity: hasBothImages ? validated.data.imageVisualSimilarity : null,
      source: 'gemini',
      isSimulated: false,
    };
  } catch (err) {
    console.warn('[SemanticComparison] Gemini call failed; using deterministic fallback:', err.message);
    return compareReportsDemo(lostReport, foundReport, 'fallback_deterministic');
  }
}
