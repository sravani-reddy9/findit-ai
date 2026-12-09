import { GoogleGenAI, Type } from '@google/genai';
import { config } from '../config/env.js';

let cachedClient = null;
let cachedApiKey = '';

export { Type as GeminiSchemaType };

export function getGeminiClient() {
  if (!config.geminiConfigured || !config.geminiApiKey) {
    return null;
  }

  if (cachedClient && cachedApiKey === config.geminiApiKey) {
    return cachedClient;
  }

  cachedApiKey = config.geminiApiKey;
  cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  return cachedClient;
}

export function withTimeout(promise, timeoutMs = 15000, label = 'Gemini API request') {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.code = 'AI_TIMEOUT';
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
