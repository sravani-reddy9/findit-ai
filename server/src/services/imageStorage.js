import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env.js';
import { getFirestoreDb, getStorageBucket } from '../config/firebase.js';

// In-memory store for Demo Mode uploaded images (explicitly isolated from live Firebase Storage)
const demoImageStore = new Map();

export function resetDemoImages() {
  demoImageStore.clear();
}

export function computeImageHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function saveReportImage({ reportId, ownerUid, buffer, mimeType, ext, size }) {
  const imageId = uuidv4();
  const imageHash = computeImageHash(buffer);
  const now = new Date().toISOString();

  if (config.firebaseConfigured) {
    const bucket = getStorageBucket();
    const db = getFirestoreDb();
    if (!bucket || !db) {
      throw new Error('Firebase Storage bucket is not configured.');
    }

    const storagePath = `reports/${reportId}/${imageId}.${ext}`;
    const file = bucket.file(storagePath);
    await file.save(buffer, {
      contentType: mimeType,
      resumable: false,
      metadata: {
        cacheControl: 'private, max-age=3600',
        metadata: {
          reportId,
          imageId,
        },
      },
    });

    const imageMeta = {
      imageId,
      reportId,
      ownerUid,
      mimeType,
      ext,
      size,
      imageHash,
      storagePath,
      storageMode: 'firebase',
      createdAt: now,
    };

    await db.collection('reportImages').doc(imageId).set(imageMeta);
    return {
      imageId,
      imageHash,
      imageUrl: `/api/images/${imageId}`,
      storageMode: 'firebase',
    };
  }

  demoImageStore.set(imageId, {
    imageId,
    reportId,
    ownerUid,
    mimeType,
    ext,
    size,
    imageHash,
    buffer,
    storageMode: 'demo',
    createdAt: now,
  });

  return {
    imageId,
    imageHash,
    imageUrl: `/api/images/${imageId}`,
    storageMode: 'demo',
  };
}

export async function getReportImageById(imageId) {
  if (!imageId || !/^[0-9a-f-]{36}$/i.test(imageId)) {
    return null;
  }

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const bucket = getStorageBucket();
    const snap = await db.collection('reportImages').doc(imageId).get();
    if (!snap.exists || !bucket) {
      return null;
    }
    const meta = snap.data();
    const [buffer] = await bucket.file(meta.storagePath).download();
    return {
      ...meta,
      buffer,
    };
  }

  return demoImageStore.get(imageId) || null;
}

export async function deleteReportImageById(imageId) {
  if (!imageId) return;

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const bucket = getStorageBucket();
    const snap = await db.collection('reportImages').doc(imageId).get();
    if (snap.exists) {
      const meta = snap.data();
      if (bucket && meta.storagePath) {
        await bucket.file(meta.storagePath).delete({ ignoreNotFound: true });
      }
      await db.collection('reportImages').doc(imageId).delete();
    }
    return;
  }

  demoImageStore.delete(imageId);
}
