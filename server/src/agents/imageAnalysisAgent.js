import { z } from 'zod';
import { config } from '../config/env.js';
import { REPORT_CATEGORIES } from '../validators/reportSchemas.js';
import { getCachedImageAnalysis, saveCachedImageAnalysis } from '../services/dataStore.js';
import { GeminiSchemaType, getGeminiClient, withTimeout } from './geminiClient.js';

export const imageAttributesSchema = z.object({
  objectType: z.string().trim().min(1).max(100),
  suggestedCategory: z.enum(REPORT_CATEGORIES).catch('Other'),
  mainColors: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  brandOrLogo: z.string().trim().min(1).max(80).default('Unidentified'),
  shape: z.string().trim().min(1).max(80).default('Unclear'),
  material: z.string().trim().min(1).max(80).default('Unclear'),
  distinctiveFeatures: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
  imageClarity: z.enum(['clear', 'partial', 'unclear']).default('partial'),
  visualSummary: z.string().trim().min(1).max(400),
});

const GEMINI_IMAGE_RESPONSE_SCHEMA = {
  type: GeminiSchemaType.OBJECT,
  properties: {
    objectType: { type: GeminiSchemaType.STRING },
    suggestedCategory: {
      type: GeminiSchemaType.STRING,
      enum: REPORT_CATEGORIES,
    },
    mainColors: {
      type: GeminiSchemaType.ARRAY,
      items: { type: GeminiSchemaType.STRING },
    },
    brandOrLogo: { type: GeminiSchemaType.STRING },
    shape: { type: GeminiSchemaType.STRING },
    material: { type: GeminiSchemaType.STRING },
    distinctiveFeatures: {
      type: GeminiSchemaType.ARRAY,
      items: { type: GeminiSchemaType.STRING },
    },
    imageClarity: {
      type: GeminiSchemaType.STRING,
      enum: ['clear', 'partial', 'unclear'],
    },
    visualSummary: { type: GeminiSchemaType.STRING },
  },
  required: [
    'objectType',
    'suggestedCategory',
    'mainColors',
    'brandOrLogo',
    'shape',
    'material',
    'distinctiveFeatures',
    'imageClarity',
    'visualSummary',
  ],
};

function buildImageAnalysisPrompt() {
  return [
    'You are the Image Analysis Agent for FINDIT AI, a Lost & Found detective platform.',
    'Analyze the attached item photograph strictly based on visual evidence in the image.',
    'Rules:',
    '1. Only report brands, logos, text, or features that are clearly visible in the image.',
    '2. If a brand or logo is not visible or illegible, set brandOrLogo to "Unidentified". Never guess or invent details.',
    '3. If the image is blurry, dark, or ambiguous, set imageClarity to "unclear" or "partial" and describe only what can be observed.',
    '4. Pick suggestedCategory strictly from the provided enum.',
    '5. Return valid JSON matching the schema.',
  ].join('\n');
}

// Deterministic Demo Mode image analyzer (strictly separated from live Gemini).
// Never uses privateClues; derives structured demo visual traits from public-safe report fields.
export function analyzeImageDemo(reportContext = {}) {
  const text = [
    reportContext.itemName,
    reportContext.description,
    reportContext.identifyingFeatures,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const features = [];
  if (text.includes('keychain') || text.includes('charm') || text.includes('accessory')) {
    features.push('small hanging accessory or keychain visible');
  }
  if (text.includes('zipper')) features.push('front zippered compartment');
  if (text.includes('strap') || text.includes('reflective')) features.push('shoulder straps with trim');
  if (text.includes('scratch') || text.includes('dent')) features.push('visible surface wear');
  if (text.includes('pouch') || text.includes('case')) features.push('protective pouch or case');

  let material = 'Unclear';
  if (text.includes('nylon') || text.includes('canvas')) material = 'Fabric / Nylon';
  else if (text.includes('leather')) material = 'Leather';
  else if (text.includes('metal') || text.includes('brass') || text.includes('steel')) material = 'Metal';
  else if (text.includes('plastic')) material = 'Plastic';

  let shape = 'Standard';
  if (reportContext.category === 'Backpack / Bag') shape = 'Rectangular soft-sided pack';
  else if (reportContext.category === 'Electronics') shape = 'Compact rectangular device';
  else if (reportContext.category === 'Keys') shape = 'Clustered key ring';
  else if (reportContext.category === 'Wallet / ID') shape = 'Flat folded rectangular';

  const colors = (reportContext.color || '')
    .split(/[/,&]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  return {
    objectType: reportContext.itemName || 'Reported Item',
    suggestedCategory: REPORT_CATEGORIES.includes(reportContext.category)
      ? reportContext.category
      : 'Other',
    mainColors: colors.length > 0 ? colors : ['Unspecified'],
    brandOrLogo: reportContext.brand ? reportContext.brand : 'Unidentified',
    shape,
    material,
    distinctiveFeatures: features.length > 0 ? features : ['No distinctive visual markers flagged'],
    imageClarity: 'partial',
    visualSummary: `DEMO simulated visual summary for ${reportContext.color || ''} ${reportContext.itemName || 'item'} (${reportContext.category || 'Other'}).`.trim(),
    source: 'demo',
    model: 'demo-deterministic-v1',
    isSimulated: true,
    cacheHit: false,
    analysisStatus: 'completed',
  };
}

export async function analyzeReportImage(
  { imageBuffer, mimeType, imageHash, reportContext = {} },
  options = {}
) {
  if (!imageBuffer || !mimeType || !imageHash) {
    return null;
  }

  const injectedClient = options.geminiClient || null;
  const liveClient = injectedClient || getGeminiClient();
  const useLiveGemini = Boolean(liveClient);

  // 1. Check imageAnalysisCache safely
  try {
    const cached = await getCachedImageAnalysis(imageHash);
    if (cached && (!useLiveGemini || cached.source === 'gemini')) {
      return {
        ...cached,
        cacheHit: true,
      };
    }
  } catch (cacheErr) {
    console.warn('[ImageAnalysisCache] Read failed safely:', cacheErr.message);
  }

  // 2. Demo Mode path when Gemini credentials are absent
  if (!useLiveGemini) {
    const demoResult = analyzeImageDemo(reportContext);
    try {
      await saveCachedImageAnalysis(imageHash, demoResult);
    } catch (cacheErr) {
      console.warn('[ImageAnalysisCache] Demo write failed safely:', cacheErr.message);
    }
    return demoResult;
  }

  // 3. Live Gemini Multimodal path
  try {
    const model = options.model || config.geminiModel || 'gemini-2.5-flash';
    const base64Image = imageBuffer.toString('base64');

    const response = await withTimeout(
      liveClient.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: buildImageAnalysisPrompt() },
              {
                inlineData: {
                  mimeType,
                  data: base64Image,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_IMAGE_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      }),
      options.timeoutMs || 15000,
      'Gemini Image Analysis'
    );

    const rawText = typeof response?.text === 'string' ? response.text : '';
    const parsedJson = JSON.parse(rawText);
    const validated = imageAttributesSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Gemini returned image attributes that failed schema validation.');
    }

    const result = {
      ...validated.data,
      source: 'gemini',
      model,
      isSimulated: false,
      cacheHit: false,
      analysisStatus: 'completed',
    };

    try {
      await saveCachedImageAnalysis(imageHash, result);
    } catch (cacheErr) {
      console.warn('[ImageAnalysisCache] Write failed safely:', cacheErr.message);
    }

    return result;
  } catch (err) {
    console.warn('[ImageAnalysisAgent] Gemini analysis failed gracefully:', err.message);
    return {
      objectType: 'Analysis Unavailable',
      suggestedCategory: REPORT_CATEGORIES.includes(reportContext.category)
        ? reportContext.category
        : 'Other',
      mainColors: [],
      brandOrLogo: 'Unidentified',
      shape: 'Unclear',
      material: 'Unclear',
      distinctiveFeatures: [],
      imageClarity: 'unclear',
      visualSummary: 'Gemini image analysis could not be completed at this time.',
      source: 'gemini_error',
      model: options.model || config.geminiModel || 'gemini-2.5-flash',
      isSimulated: false,
      cacheHit: false,
      analysisStatus: 'failed',
      errorMessage: err.message,
    };
  }
}
