import { initializeApp, cert, applicationDefault, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { config } from './env.js';

let initializedApp = null;

export function getFirebaseApp() {
  if (!config.firebaseConfigured) {
    return null;
  }

  if (initializedApp) {
    return initializedApp;
  }

  const existing = getApps();
  if (existing.length > 0) {
    initializedApp = existing[0];
    return initializedApp;
  }

  const hasExplicitCreds = Boolean(
    config.firebase.projectId && config.firebase.clientEmail && config.firebase.privateKey
  );

  const credential = hasExplicitCreds
    ? cert({
        projectId: config.firebase.projectId,
        clientEmail: config.firebase.clientEmail,
        privateKey: config.firebase.privateKey,
      })
    : applicationDefault();

  const appOptions = { credential };
  if (config.firebase.storageBucket) {
    appOptions.storageBucket = config.firebase.storageBucket;
  }

  initializedApp = initializeApp(appOptions);
  return initializedApp;
}

export function getFirebaseAuth() {
  const app = getFirebaseApp();
  return app ? getAuth(app) : null;
}

export function getFirestoreDb() {
  const app = getFirebaseApp();
  return app ? getFirestore(app) : null;
}

export function getStorageBucket() {
  const app = getFirebaseApp();
  if (!app || !config.firebase.storageBucket) {
    return null;
  }
  return getStorage(app).bucket();
}
