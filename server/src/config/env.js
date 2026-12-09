import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const serverEnvPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: rootEnvPath });
dotenv.config({ path: serverEnvPath, override: false });

export function getConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '8080', 10);
  const nodeEnv = env.NODE_ENV || 'development';
  const corsOrigin = env.CORS_ORIGIN || 'http://localhost:5173';
  const geminiApiKey = (env.GEMINI_API_KEY || '').trim();
  const geminiModel = (env.GEMINI_MODEL || 'gemini-2.5-flash').trim();

  const firebaseProjectId = (env.FIREBASE_PROJECT_ID || '').trim();
  const firebaseClientEmail = (env.FIREBASE_CLIENT_EMAIL || '').trim();
  const firebasePrivateKey = (env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const firebaseStorageBucket = (env.FIREBASE_STORAGE_BUCKET || '').trim();
  const hasGoogleCredsFile = Boolean((env.GOOGLE_APPLICATION_CREDENTIALS || '').trim());

  const geminiConfigured = Boolean(geminiApiKey);
  const firebaseConfigured = Boolean(
    hasGoogleCredsFile || (firebaseProjectId && firebaseClientEmail && firebasePrivateKey)
  );

  const demoRequested = env.ENABLE_DEMO_MODE !== 'false';
  const isDemoMode = demoRequested && (!geminiConfigured || !firebaseConfigured);

  return {
    port: Number.isNaN(port) ? 8080 : port,
    nodeEnv,
    corsOrigin,
    geminiApiKey,
    geminiModel,
    geminiConfigured,
    firebaseConfigured,
    isDemoMode,
    firebase: {
      projectId: firebaseProjectId,
      clientEmail: firebaseClientEmail,
      privateKey: firebasePrivateKey,
      storageBucket: firebaseStorageBucket,
    },
  };
}

export const config = getConfig();
