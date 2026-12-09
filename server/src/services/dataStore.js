import { getFirestoreDb } from '../config/firebase.js';
import { config } from '../config/env.js';
import { hashPassword } from './demoTokens.js';
import { deleteReportImageById, resetDemoImages } from './imageStorage.js';

function createInitialDemoUsers() {
  const now = new Date().toISOString();
  return new Map([
    [
      'demo-user-1',
      {
        uid: 'demo-user-1',
        email: 'alex.student@campus.edu',
        displayName: 'Alex Rivera',
        role: 'user',
        phone: '',
        locationPreference: 'North Campus Library',
        bio: 'Computer Science sophomore',
        passwordHash: hashPassword('DemoUser123!'),
        authProvider: 'demo',
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      'demo-admin-1',
      {
        uid: 'demo-admin-1',
        email: 'admin@findit.ai',
        displayName: 'Detective Admin',
        role: 'admin',
        phone: '',
        locationPreference: 'Campus Security HQ',
        bio: 'Lead Lost & Found Coordinator',
        passwordHash: hashPassword('DemoAdmin123!'),
        authProvider: 'demo',
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);
}

function createInitialDemoReports() {
  const now = new Date().toISOString();
  const reports = new Map([
    [
      'demo-lost-1',
      {
        reportId: 'demo-lost-1',
        type: 'lost',
        ownerUid: 'demo-user-1',
        itemName: 'Matte Black Backpack',
        category: 'Backpack / Bag',
        description: 'Black nylon campus backpack with padded laptop sleeve and side water bottle pocket.',
        brand: 'North Face',
        color: 'Black',
        locationText: 'Main Library 2nd Floor Study Zone',
        coordinates: { lat: 37.4275, lng: -122.1697 },
        eventDate: '2026-12-08',
        eventTime: '14:30',
        identifyingFeatures: 'Small zippered front pocket and reflective trim on straps.',
        custodyStatus: '',
        imageId: null,
        imageUrl: null,
        imageHash: null,
        hasPrivateClues: true,
        status: 'Reported',
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      'demo-found-1',
      {
        reportId: 'demo-found-1',
        type: 'found',
        ownerUid: 'demo-admin-1',
        itemName: 'Dark School Bag',
        category: 'Backpack / Bag',
        description: 'Found a dark backpack left near the library entrance with an accessory clipped to the zipper.',
        brand: 'Unidentified',
        color: 'Dark Grey / Black',
        locationText: 'Main Library Front Steps',
        coordinates: { lat: 37.4279, lng: -122.1701 },
        eventDate: '2026-12-08',
        eventTime: '16:15',
        identifyingFeatures: 'Clip-on charm attached to the front zipper pull.',
        custodyStatus: 'Library Front Desk',
        imageId: null,
        imageUrl: null,
        imageHash: null,
        hasPrivateClues: true,
        status: 'Reported',
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  const reportSecrets = new Map([
    [
      'demo-lost-1',
      {
        reportId: 'demo-lost-1',
        ownerUid: 'demo-user-1',
        type: 'lost',
        privateClues: 'Small red rocket keychain on front zipper and blue calculus notebook inside.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      'demo-found-1',
      {
        reportId: 'demo-found-1',
        ownerUid: 'demo-admin-1',
        type: 'found',
        privateClues: 'Red rocket keychain attached and a spiral notebook inside the main compartment.',
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  return { reports, reportSecrets };
}

const DEFAULT_MATCHING_CONFIG = {
  minMatchThreshold: 55,
  weights: {
    image: 30,
    description: 25,
    attributes: 20,
    location: 15,
    timestamp: 10,
  },
};

const initialReportData = createInitialDemoReports();

// In-memory store used strictly when Firebase Admin is not configured (explicit demo mode)
const demoState = {
  users: createInitialDemoUsers(),
  reports: initialReportData.reports,
  reportSecrets: initialReportData.reportSecrets,
  imageAnalysisCache: new Map(),
  matches: new Map(),
  verifications: new Map(),
  notifications: new Map(),
  recoveries: new Map(),
  adminAuditLogs: [],
  matchingConfig: structuredClone(DEFAULT_MATCHING_CONFIG),
};

export function sanitizeUserProfile(userDoc) {
  if (!userDoc) return null;
  const { passwordHash: _ignored, ...safeUser } = userDoc;
  return safeUser;
}

export function resetDemoUsers() {
  demoState.users = createInitialDemoUsers();
}

export function resetDemoReports({ empty = false } = {}) {
  resetDemoImages();
  demoState.imageAnalysisCache = new Map();
  demoState.matches = new Map();
  demoState.verifications = new Map();
  demoState.notifications = new Map();
  demoState.recoveries = new Map();
  demoState.adminAuditLogs = [];
  demoState.matchingConfig = structuredClone(DEFAULT_MATCHING_CONFIG);
  if (empty) {
    demoState.reports = new Map();
    demoState.reportSecrets = new Map();
    return;
  }
  const fresh = createInitialDemoReports();
  demoState.reports = fresh.reports;
  demoState.reportSecrets = fresh.reportSecrets;
}

export async function getUserById(uid) {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('users').doc(uid).get();
    return snap.exists ? sanitizeUserProfile({ uid: snap.id, ...snap.data() }) : null;
  }
  const user = demoState.users.get(uid);
  return sanitizeUserProfile(user);
}

export async function getUserAuthRecordByEmail(email) {
  const normalized = email.trim().toLowerCase();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('users').where('email', '==', normalized).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { uid: doc.id, ...doc.data() };
  }
  for (const user of demoState.users.values()) {
    if (user.email.toLowerCase() === normalized) {
      return { ...user };
    }
  }
  return null;
}

export async function ensureUserProfile({ uid, email, displayName = '', role = 'user', authProvider = 'firebase' }) {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const safeDisplayName = displayName.trim() || normalizedEmail.split('@')[0] || 'FINDIT User';
  const now = new Date().toISOString();

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const ref = db.collection('users').doc(uid);
    const snap = await ref.get();
    if (snap.exists) {
      const existing = snap.data();
      // Preserve server-stored role unless Firebase custom claim explicitly grants admin
      const effectiveRole = role === 'admin' ? 'admin' : existing.role || 'user';
      if (effectiveRole !== existing.role) {
        await ref.update({ role: effectiveRole, updatedAt: now });
      }
      return sanitizeUserProfile({ uid: snap.id, ...existing, role: effectiveRole });
    }

    const newUser = {
      uid,
      email: normalizedEmail,
      displayName: safeDisplayName,
      role: role === 'admin' ? 'admin' : 'user',
      phone: '',
      locationPreference: '',
      bio: '',
      authProvider,
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(newUser);
    return sanitizeUserProfile(newUser);
  }

  const existing = demoState.users.get(uid);
  if (existing) {
    return sanitizeUserProfile(existing);
  }

  const newUser = {
    uid,
    email: normalizedEmail,
    displayName: safeDisplayName,
    role: role === 'admin' ? 'admin' : 'user',
    phone: '',
    locationPreference: '',
    bio: '',
    authProvider,
    createdAt: now,
    updatedAt: now,
  };
  demoState.users.set(uid, newUser);
  return sanitizeUserProfile(newUser);
}

export async function createDemoUser({ uid, email, displayName, passwordHash }) {
  const now = new Date().toISOString();
  const normalizedEmail = email.trim().toLowerCase();
  const userRecord = {
    uid,
    email: normalizedEmail,
    displayName: displayName.trim(),
    // Newly registered users are ALWAYS standard users.
    role: 'user',
    phone: '',
    locationPreference: '',
    bio: '',
    passwordHash,
    authProvider: 'demo',
    createdAt: now,
    updatedAt: now,
  };
  demoState.users.set(uid, userRecord);
  return sanitizeUserProfile(userRecord);
}

export async function updateUserProfile(uid, updates) {
  const now = new Date().toISOString();
  const allowedUpdates = {
    ...(updates.displayName !== undefined ? { displayName: updates.displayName.trim() } : {}),
    ...(updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
    ...(updates.locationPreference !== undefined
      ? { locationPreference: updates.locationPreference.trim() }
      : {}),
    ...(updates.bio !== undefined ? { bio: updates.bio.trim() } : {}),
    updatedAt: now,
  };

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const ref = db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) {
      return null;
    }
    await ref.update(allowedUpdates);
    const updated = await ref.get();
    return sanitizeUserProfile({ uid: updated.id, ...updated.data() });
  }

  const existing = demoState.users.get(uid);
  if (!existing) {
    return null;
  }
  const updated = { ...existing, ...allowedUpdates };
  demoState.users.set(uid, updated);
  return sanitizeUserProfile(updated);
}

export async function listAllUsers() {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('users').orderBy('createdAt', 'desc').limit(100).get();
    return snap.docs.map((doc) => sanitizeUserProfile({ uid: doc.id, ...doc.data() }));
  }
  return Array.from(demoState.users.values()).map((u) => sanitizeUserProfile(u));
}

export function sanitizePublicReport(report, viewer = null) {
  if (!report) return null;
  const isOwner = Boolean(viewer && viewer.uid && viewer.uid === report.ownerUid);
  const isAdmin = Boolean(viewer && viewer.role === 'admin');

  return {
    reportId: report.reportId,
    type: report.type,
    itemName: report.itemName,
    category: report.category,
    description: report.description,
    brand: report.brand || '',
    color: report.color,
    locationText: report.locationText,
    eventDate: report.eventDate,
    eventTime: report.eventTime || '',
    identifyingFeatures: report.identifyingFeatures || '',
    custodyStatus: report.custodyStatus || '',
    imageId: report.imageId || null,
    imageUrl: report.imageUrl || null,
    hasPrivateClues: Boolean(report.hasPrivateClues),
    hasCoordinates: Boolean(report.coordinates),
    aiAnalysis: report.aiAnalysis
      ? {
          objectType: report.aiAnalysis.objectType,
          suggestedCategory: report.aiAnalysis.suggestedCategory,
          mainColors: report.aiAnalysis.mainColors,
          brandOrLogo: report.aiAnalysis.brandOrLogo,
          shape: report.aiAnalysis.shape,
          material: report.aiAnalysis.material,
          distinctiveFeatures: report.aiAnalysis.distinctiveFeatures,
          imageClarity: report.aiAnalysis.imageClarity,
          visualSummary: report.aiAnalysis.visualSummary,
          source: report.aiAnalysis.source,
          isSimulated: Boolean(report.aiAnalysis.isSimulated),
          cacheHit: Boolean(report.aiAnalysis.cacheHit),
        }
      : null,
    status: report.status || 'Reported',
    isOwner,
    canManage: isOwner || isAdmin,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  };
}

export async function createReport({ reportData, privateClues = '' }) {
  const now = new Date().toISOString();
  const cleanClues = (privateClues || '').trim();
  const hasPrivateClues = Boolean(cleanClues);

  const reportDoc = {
    reportId: reportData.reportId,
    type: reportData.type,
    ownerUid: reportData.ownerUid,
    itemName: reportData.itemName,
    category: reportData.category,
    description: reportData.description,
    brand: reportData.brand || '',
    color: reportData.color,
    locationText: reportData.locationText,
    coordinates: reportData.coordinates || null,
    eventDate: reportData.eventDate,
    eventTime: reportData.eventTime || '',
    identifyingFeatures: reportData.identifyingFeatures || '',
    custodyStatus: reportData.custodyStatus || '',
    imageId: reportData.imageId || null,
    imageUrl: reportData.imageUrl || null,
    imageHash: reportData.imageHash || null,
    hasPrivateClues,
    status: 'Reported',
    createdAt: now,
    updatedAt: now,
  };

  const secretDoc = hasPrivateClues
    ? {
        reportId: reportData.reportId,
        ownerUid: reportData.ownerUid,
        type: reportData.type,
        privateClues: cleanClues,
        createdAt: now,
        updatedAt: now,
      }
    : null;

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('reports').doc(reportDoc.reportId).set(reportDoc);
    if (secretDoc) {
      await db.collection('reportSecrets').doc(reportDoc.reportId).set(secretDoc);
    }
    return reportDoc;
  }

  demoState.reports.set(reportDoc.reportId, reportDoc);
  if (secretDoc) {
    demoState.reportSecrets.set(reportDoc.reportId, secretDoc);
  }
  return reportDoc;
}

export async function getReportRawById(reportId) {
  if (!reportId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('reports').doc(reportId).get();
    return snap.exists ? { reportId: snap.id, ...snap.data() } : null;
  }
  const report = demoState.reports.get(reportId);
  return report ? { ...report } : null;
}

// Backend-only helper: NEVER call this directly for public API responses.
export async function getReportSecretById(reportId) {
  if (!reportId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('reportSecrets').doc(reportId).get();
    return snap.exists ? snap.data() : null;
  }
  const secret = demoState.reportSecrets.get(reportId);
  return secret ? { ...secret } : null;
}

export async function listReports({ type = 'all', category = 'all', q = '', ownerUid = '' } = {}, viewer = null) {
  let rows = [];

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    let queryRef = db.collection('reports');
    if (ownerUid) {
      queryRef = queryRef.where('ownerUid', '==', ownerUid);
    }
    const snap = await queryRef.orderBy('createdAt', 'desc').limit(200).get();
    rows = snap.docs.map((doc) => ({ reportId: doc.id, ...doc.data() }));
  } else {
    rows = Array.from(demoState.reports.values()).sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    );
  }

  const normalizedType = type && type !== 'all' ? type.toLowerCase() : null;
  const normalizedCategory = category && category !== 'all' ? category : null;
  const normalizedQuery = q ? q.trim().toLowerCase() : '';

  const filtered = rows.filter((item) => {
    if (ownerUid && item.ownerUid !== ownerUid) return false;
    if (normalizedType && item.type !== normalizedType) return false;
    if (normalizedCategory && item.category !== normalizedCategory) return false;
    if (normalizedQuery) {
      const haystack = [
        item.itemName,
        item.description,
        item.category,
        item.brand,
        item.color,
        item.locationText,
        item.identifyingFeatures,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  return filtered.map((item) => sanitizePublicReport(item, viewer));
}

export async function updateReportById(reportId, updates = {}, privateClues = undefined) {
  const now = new Date().toISOString();
  const existing = await getReportRawById(reportId);
  if (!existing) return null;

  const allowedUpdates = {
    ...(updates.itemName !== undefined ? { itemName: updates.itemName } : {}),
    ...(updates.category !== undefined ? { category: updates.category } : {}),
    ...(updates.description !== undefined ? { description: updates.description } : {}),
    ...(updates.brand !== undefined ? { brand: updates.brand } : {}),
    ...(updates.color !== undefined ? { color: updates.color } : {}),
    ...(updates.locationText !== undefined ? { locationText: updates.locationText } : {}),
    ...(updates.coordinates !== undefined ? { coordinates: updates.coordinates } : {}),
    ...(updates.eventDate !== undefined ? { eventDate: updates.eventDate } : {}),
    ...(updates.eventTime !== undefined ? { eventTime: updates.eventTime } : {}),
    ...(updates.identifyingFeatures !== undefined
      ? { identifyingFeatures: updates.identifyingFeatures }
      : {}),
    ...(updates.custodyStatus !== undefined && existing.type === 'found'
      ? { custodyStatus: updates.custodyStatus }
      : {}),
    updatedAt: now,
  };

  if (privateClues !== undefined) {
    const cleanClues = privateClues.trim();
    allowedUpdates.hasPrivateClues = Boolean(cleanClues);
  }

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('reports').doc(reportId).update(allowedUpdates);
    if (privateClues !== undefined) {
      const cleanClues = privateClues.trim();
      const secretRef = db.collection('reportSecrets').doc(reportId);
      if (cleanClues) {
        await secretRef.set(
          {
            reportId,
            ownerUid: existing.ownerUid,
            type: existing.type,
            privateClues: cleanClues,
            updatedAt: now,
          },
          { merge: true }
        );
      } else {
        await secretRef.delete();
      }
    }
    return getReportRawById(reportId);
  }

  const updated = { ...existing, ...allowedUpdates };
  demoState.reports.set(reportId, updated);
  if (privateClues !== undefined) {
    const cleanClues = privateClues.trim();
    if (cleanClues) {
      demoState.reportSecrets.set(reportId, {
        reportId,
        ownerUid: existing.ownerUid,
        type: existing.type,
        privateClues: cleanClues,
        createdAt: existing.createdAt,
        updatedAt: now,
      });
    } else {
      demoState.reportSecrets.delete(reportId);
    }
  }
  return { ...updated };
}

export async function deleteReportById(reportId) {
  const existing = await getReportRawById(reportId);
  if (!existing) return false;

  if (existing.imageId) {
    await deleteReportImageById(existing.imageId);
  }

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('reports').doc(reportId).delete();
    await db.collection('reportSecrets').doc(reportId).delete();
    const field = existing.type === 'lost' ? 'lostReportId' : 'foundReportId';
    const matchSnap = await db.collection('matches').where(field, '==', reportId).get();
    await Promise.all(matchSnap.docs.map((doc) => doc.ref.delete()));
    return true;
  }

  demoState.reports.delete(reportId);
  demoState.reportSecrets.delete(reportId);
  for (const [matchId, match] of demoState.matches.entries()) {
    if (match.lostReportId === reportId || match.foundReportId === reportId) {
      demoState.matches.delete(matchId);
    }
  }
  return true;
}

export async function updateReportAiAnalysis(reportId, aiAnalysis) {
  const now = new Date().toISOString();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('reports').doc(reportId).update({
      aiAnalysis,
      updatedAt: now,
    });
    return getReportRawById(reportId);
  }
  const existing = demoState.reports.get(reportId);
  if (!existing) return null;
  const updated = { ...existing, aiAnalysis, updatedAt: now };
  demoState.reports.set(reportId, updated);
  return { ...updated };
}

export async function listOppositeTypeReportsRaw(type) {
  const targetType = type === 'lost' ? 'found' : 'lost';
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db
      .collection('reports')
      .where('type', '==', targetType)
      .limit(200)
      .get();
    return snap.docs
      .map((doc) => ({ reportId: doc.id, ...doc.data() }))
      .filter((r) => r.status !== 'Closed' && r.status !== 'Recovered');
  }
  return Array.from(demoState.reports.values())
    .filter((r) => r.type === targetType && r.status !== 'Closed' && r.status !== 'Recovered')
    .map((r) => ({ ...r }));
}

export async function getCachedImageAnalysis(imageHash) {
  if (!imageHash) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('imageAnalysisCache').doc(imageHash).get();
    return snap.exists ? snap.data() : null;
  }
  const cached = demoState.imageAnalysisCache.get(imageHash);
  return cached ? { ...cached } : null;
}

export async function saveCachedImageAnalysis(imageHash, analysisData) {
  if (!imageHash || !analysisData) return;
  const payload = {
    ...analysisData,
    cachedAt: new Date().toISOString(),
  };
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('imageAnalysisCache').doc(imageHash).set(payload);
    return;
  }
  demoState.imageAnalysisCache.set(imageHash, payload);
}

export async function getMatchingConfig() {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('adminConfig').doc('matching').get();
    if (!snap.exists) {
      return structuredClone(DEFAULT_MATCHING_CONFIG);
    }
    const data = snap.data();
    return {
      minMatchThreshold: data.minMatchThreshold ?? DEFAULT_MATCHING_CONFIG.minMatchThreshold,
      weights: { ...DEFAULT_MATCHING_CONFIG.weights, ...(data.weights || {}) },
      updatedAt: data.updatedAt || null,
    };
  }
  return structuredClone(demoState.matchingConfig);
}

export async function updateMatchingConfig(updates, adminUid) {
  const current = await getMatchingConfig();
  const nextConfig = {
    minMatchThreshold:
      updates.minMatchThreshold !== undefined ? updates.minMatchThreshold : current.minMatchThreshold,
    weights: {
      ...current.weights,
      ...(updates.weights || {}),
    },
    updatedBy: adminUid,
    updatedAt: new Date().toISOString(),
  };

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('adminConfig').doc('matching').set(nextConfig, { merge: true });
    return nextConfig;
  }
  demoState.matchingConfig = nextConfig;
  return structuredClone(nextConfig);
}

export async function upsertMatchRecord(matchRecord) {
  const now = new Date().toISOString();
  const pairKey = `${matchRecord.lostReportId}__${matchRecord.foundReportId}`;

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const existingSnap = await db
      .collection('matches')
      .where('pairKey', '==', pairKey)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const doc = existingSnap.docs[0];
      const existingData = doc.data();
      const updated = {
        ...existingData,
        ...matchRecord,
        matchId: doc.id,
        pairKey,
        status: existingData.status && existingData.status !== 'potential' ? existingData.status : 'potential',
        isOwnershipVerified: Boolean(existingData.isOwnershipVerified),
        createdAt: existingData.createdAt || now,
        updatedAt: now,
      };
      await doc.ref.set(updated, { merge: true });
      return updated;
    }

    const created = {
      ...matchRecord,
      pairKey,
      status: matchRecord.status || 'potential',
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('matches').doc(created.matchId).set(created);
    return created;
  }

  for (const [existingId, existing] of demoState.matches.entries()) {
    if (existing.pairKey === pairKey) {
      const updated = {
        ...existing,
        ...matchRecord,
        matchId: existingId,
        pairKey,
        status: existing.status && existing.status !== 'potential' ? existing.status : 'potential',
        isOwnershipVerified: Boolean(existing.isOwnershipVerified),
        createdAt: existing.createdAt,
        updatedAt: now,
      };
      demoState.matches.set(existingId, updated);
      return { ...updated };
    }
  }

  const created = {
    ...matchRecord,
    pairKey,
    status: matchRecord.status || 'potential',
    createdAt: now,
    updatedAt: now,
  };
  demoState.matches.set(created.matchId, created);
  return { ...created };
}

export async function getMatchRawById(matchId) {
  if (!matchId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('matches').doc(matchId).get();
    return snap.exists ? { matchId: snap.id, ...snap.data() } : null;
  }
  const match = demoState.matches.get(matchId);
  return match ? { ...match } : null;
}

export async function listMatchesForUser(user) {
  if (!user) return [];
  let all = [];

  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('matches').orderBy('confidenceScore', 'desc').limit(200).get();
    all = snap.docs.map((doc) => ({ matchId: doc.id, ...doc.data() }));
  } else {
    all = Array.from(demoState.matches.values()).sort(
      (a, b) => b.confidenceScore - a.confidenceScore
    );
  }

  if (user.role === 'admin') {
    return all;
  }
  return all.filter((m) => m.lostOwnerUid === user.uid || m.foundOwnerUid === user.uid);
}

export async function updateMatchRecord(matchId, updates) {
  const now = new Date().toISOString();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('matches').doc(matchId).update({ ...updates, updatedAt: now });
    return getMatchRawById(matchId);
  }
  const existing = demoState.matches.get(matchId);
  if (!existing) return null;
  const updated = { ...existing, ...updates, updatedAt: now };
  demoState.matches.set(matchId, updated);
  return { ...updated };
}

export async function updateReportStatus(reportId, status) {
  const now = new Date().toISOString();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('reports').doc(reportId).update({ status, updatedAt: now });
    return getReportRawById(reportId);
  }
  const existing = demoState.reports.get(reportId);
  if (!existing) return null;
  const updated = { ...existing, status, updatedAt: now };
  demoState.reports.set(reportId, updated);
  return { ...updated };
}

// ==========================================
// Verifications Store
// ==========================================

export async function getVerificationByMatchId(matchId) {
  if (!matchId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('verifications').where('matchId', '==', matchId).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { verificationId: doc.id, ...doc.data() };
  }
  for (const ver of demoState.verifications.values()) {
    if (ver.matchId === matchId) return { ...ver };
  }
  return null;
}

export async function getVerificationById(verificationId) {
  if (!verificationId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('verifications').doc(verificationId).get();
    return snap.exists ? { verificationId: snap.id, ...snap.data() } : null;
  }
  const ver = demoState.verifications.get(verificationId);
  return ver ? { ...ver } : null;
}

export async function saveVerificationRecord(record) {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('verifications').doc(record.verificationId).set(record, { merge: true });
    return getVerificationById(record.verificationId);
  }
  demoState.verifications.set(record.verificationId, { ...record });
  return { ...record };
}

export async function listVerificationsForUser(user) {
  if (!user) return [];
  let rows = [];
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('verifications').orderBy('updatedAt', 'desc').limit(200).get();
    rows = snap.docs.map((doc) => ({ verificationId: doc.id, ...doc.data() }));
  } else {
    rows = Array.from(demoState.verifications.values()).sort((a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt))
    );
  }
  if (user.role === 'admin') {
    return rows.map((r) => ({ ...r }));
  }
  return rows
    .filter((r) => r.claimantUid === user.uid || r.finderUid === user.uid)
    .map((r) => ({ ...r }));
}

// ==========================================
// Notifications Store (Deduplicated)
// ==========================================

export async function createNotificationRecord(notification) {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    if (notification.dedupeKey) {
      const existing = await db
        .collection('notifications')
        .where('dedupeKey', '==', notification.dedupeKey)
        .limit(1)
        .get();
      if (!existing.empty) {
        const doc = existing.docs[0];
        return { notificationId: doc.id, ...doc.data(), deduplicated: true };
      }
    }
    await db.collection('notifications').doc(notification.notificationId).set(notification);
    return { ...notification, deduplicated: false };
  }

  if (notification.dedupeKey) {
    for (const existing of demoState.notifications.values()) {
      if (existing.dedupeKey === notification.dedupeKey) {
        return { ...existing, deduplicated: true };
      }
    }
  }
  demoState.notifications.set(notification.notificationId, { ...notification });
  return { ...notification, deduplicated: false };
}

export async function listNotificationsForUser(userId) {
  if (!userId) return [];
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db
      .collection('notifications')
      .where('userId', '==', userId)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((doc) => ({ notificationId: doc.id, ...doc.data() }));
  }
  return Array.from(demoState.notifications.values())
    .filter((n) => n.userId === userId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((n) => ({ ...n }));
}

export async function getNotificationById(notificationId) {
  if (!notificationId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('notifications').doc(notificationId).get();
    return snap.exists ? { notificationId: snap.id, ...snap.data() } : null;
  }
  const n = demoState.notifications.get(notificationId);
  return n ? { ...n } : null;
}

export async function markNotificationRead(notificationId) {
  const now = new Date().toISOString();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('notifications').doc(notificationId).update({ read: true, readAt: now });
    return getNotificationById(notificationId);
  }
  const existing = demoState.notifications.get(notificationId);
  if (!existing) return null;
  const updated = { ...existing, read: true, readAt: now };
  demoState.notifications.set(notificationId, updated);
  return { ...updated };
}

export async function markAllNotificationsRead(userId) {
  const now = new Date().toISOString();
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db
      .collection('notifications')
      .where('userId', '==', userId)
      .where('read', '==', false)
      .get();
    await Promise.all(snap.docs.map((d) => d.ref.update({ read: true, readAt: now })));
    return snap.size;
  }
  let count = 0;
  for (const [id, n] of demoState.notifications.entries()) {
    if (n.userId === userId && !n.read) {
      demoState.notifications.set(id, { ...n, read: true, readAt: now });
      count += 1;
    }
  }
  return count;
}

// ==========================================
// Recoveries Store & Admin Audit Logs
// ==========================================

export async function getRecoveryByMatchId(matchId) {
  if (!matchId) return null;
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('recoveries').where('matchId', '==', matchId).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { recoveryId: doc.id, ...doc.data() };
  }
  for (const rec of demoState.recoveries.values()) {
    if (rec.matchId === matchId) return { ...rec };
  }
  return null;
}

export async function saveRecoveryRecord(record) {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('recoveries').doc(record.recoveryId).set(record, { merge: true });
    const snap = await db.collection('recoveries').doc(record.recoveryId).get();
    return snap.exists ? { recoveryId: snap.id, ...snap.data() } : null;
  }
  demoState.recoveries.set(record.recoveryId, { ...record });
  return { ...record };
}

export async function listRecoveriesForUser(user) {
  if (!user) return [];
  let rows = [];
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('recoveries').orderBy('updatedAt', 'desc').limit(200).get();
    rows = snap.docs.map((doc) => ({ recoveryId: doc.id, ...doc.data() }));
  } else {
    rows = Array.from(demoState.recoveries.values()).sort((a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt))
    );
  }
  if (user.role === 'admin') return rows.map((r) => ({ ...r }));
  return rows
    .filter((r) => r.ownerUid === user.uid || r.finderUid === user.uid)
    .map((r) => ({ ...r }));
}

export async function appendAdminAuditLog(entry) {
  const record = {
    ...entry,
    timestamp: entry.timestamp || new Date().toISOString(),
  };
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    await db.collection('adminAuditLogs').doc(record.auditId).set(record);
    return record;
  }
  demoState.adminAuditLogs.unshift(record);
  return { ...record };
}

export async function listAdminAuditLogs() {
  if (config.firebaseConfigured) {
    const db = getFirestoreDb();
    const snap = await db.collection('adminAuditLogs').orderBy('timestamp', 'desc').limit(100).get();
    return snap.docs.map((doc) => ({ auditId: doc.id, ...doc.data() }));
  }
  return demoState.adminAuditLogs.map((a) => ({ ...a }));
}

export async function listAdminUsers() {
  return listAllUsers();
}
