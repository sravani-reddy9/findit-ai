import { v4 as uuidv4 } from 'uuid';
import {
  getMatchRawById,
  getRecoveryByMatchId,
  getVerificationByMatchId,
  saveRecoveryRecord,
  updateMatchRecord,
  updateReportStatus,
} from '../services/dataStore.js';
import { notifyRecoveryUpdate } from './notificationAgent.js';

export const RECOVERY_STAGES = [
  { key: 'match_detected', label: 'Match detected' },
  { key: 'verification_pending', label: 'Verification pending' },
  { key: 'ownership_verified', label: 'Ownership verified' },
  { key: 'handover_coordination', label: 'Handover coordination' },
  { key: 'item_returned', label: 'Item returned' },
  { key: 'recovery_completed', label: 'Recovery completed' },
];

export const STAGE_LABELS = Object.fromEntries(RECOVERY_STAGES.map((s) => [s.key, s.label]));

const PARTICIPANT_TRANSITIONS = {
  ownership_verified: ['handover_coordination'],
  handover_coordination: ['item_returned'],
  item_returned: ['recovery_completed'],
};

const PHONE_OR_EMAIL_REGEX = /(\+?\d[\d\s\-()]{7,}\d)|([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i;

export function containsSensitiveContactPII(text) {
  if (!text) return false;
  return PHONE_OR_EMAIL_REGEX.test(String(text));
}

export async function ensureRecoveryForMatch(match) {
  if (!match) return null;
  const existing = await getRecoveryByMatchId(match.matchId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const record = {
    recoveryId: `rec-${uuidv4()}`,
    matchId: match.matchId,
    lostReportId: match.lostReportId,
    foundReportId: match.foundReportId,
    ownerUid: match.lostOwnerUid,
    finderUid: match.foundOwnerUid,
    currentStatus: 'match_detected',
    handoverDetails: null,
    messages: [],
    timeline: [
      {
        status: 'match_detected',
        label: STAGE_LABELS.match_detected,
        actorUid: 'system',
        actorRole: 'agent',
        note: `Potential match detected (${match.confidenceScore}% confidence).`,
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return saveRecoveryRecord(record);
}

export async function advanceRecoverySystemStage(matchId, nextStatus, actorUid = 'system', note = '') {
  const recovery = await getRecoveryByMatchId(matchId);
  if (!recovery) return null;

  const currentIdx = RECOVERY_STAGES.findIndex((s) => s.key === recovery.currentStatus);
  const nextIdx = RECOVERY_STAGES.findIndex((s) => s.key === nextStatus);
  if (nextIdx <= currentIdx) {
    return recovery;
  }

  const now = new Date().toISOString();
  const updated = await saveRecoveryRecord({
    ...recovery,
    currentStatus: nextStatus,
    timeline: [
      ...(recovery.timeline || []),
      {
        status: nextStatus,
        label: STAGE_LABELS[nextStatus] || nextStatus,
        actorUid,
        actorRole: actorUid === 'system' ? 'agent' : 'admin',
        note: note || `Stage updated to ${STAGE_LABELS[nextStatus]}.`,
        timestamp: now,
      },
    ],
    updatedAt: now,
  });

  if (nextStatus === 'ownership_verified') {
    await notifyRecoveryUpdate(updated, STAGE_LABELS[nextStatus]);
  }

  return updated;
}

export async function updateRecoveryByParticipant(
  matchId,
  user,
  { status, handoverLocation = '', handoverTime = '', note = '' }
) {
  const match = await getMatchRawById(matchId);
  if (!match) {
    return { error: { status: 404, code: 'MATCH_NOT_FOUND', message: 'Match not found.' } };
  }

  const isOwner = user.uid === match.lostOwnerUid;
  const isFinder = user.uid === match.foundOwnerUid;
  const isAdmin = user.role === 'admin';

  if (!isOwner && !isFinder && !isAdmin) {
    return {
      error: {
        status: 403,
        code: 'FORBIDDEN',
        message: 'You are not authorized to manage this recovery.',
      },
    };
  }

  let recovery = await getRecoveryByMatchId(matchId);
  if (!recovery) {
    recovery = await ensureRecoveryForMatch(match);
  }

  const verification = await getVerificationByMatchId(matchId);
  if (!verification || verification.status !== 'verified') {
    return {
      error: {
        status: 400,
        code: 'VERIFICATION_REQUIRED',
        message: 'Ownership must be verified before updating handover or recovery stages.',
      },
    };
  }

  if (
    containsSensitiveContactPII(handoverLocation) ||
    containsSensitiveContactPII(note)
  ) {
    return {
      error: {
        status: 400,
        code: 'PII_NOT_ALLOWED',
        message:
          'For safety, do not include phone numbers or email addresses. Use public campus or security desk locations.',
      },
    };
  }

  const allowedNext = PARTICIPANT_TRANSITIONS[recovery.currentStatus] || [];
  if (!allowedNext.includes(status)) {
    return {
      error: {
        status: 400,
        code: 'INVALID_RECOVERY_TRANSITION',
        message: `Cannot move from "${STAGE_LABELS[recovery.currentStatus]}" to "${STAGE_LABELS[status] || status}".`,
      },
    };
  }

  if (status === 'recovery_completed' && !isOwner && !isAdmin) {
    return {
      error: {
        status: 403,
        code: 'OWNER_CONFIRMATION_REQUIRED',
        message: 'Only the verified owner or an administrator may mark recovery as completed.',
      },
    };
  }

  if (status === 'handover_coordination' && !handoverLocation.trim()) {
    return {
      error: {
        status: 400,
        code: 'HANDOVER_LOCATION_REQUIRED',
        message: 'Please specify a safe public handover location (e.g., Library Front Desk).',
      },
    };
  }

  const now = new Date().toISOString();
  const nextHandoverDetails =
    status === 'handover_coordination'
      ? {
          location: handoverLocation.trim(),
          scheduledWindow: handoverTime.trim() || 'To be confirmed in coordination log',
          scheduledByRole: isAdmin ? 'admin' : isOwner ? 'owner' : 'finder',
          updatedAt: now,
        }
      : recovery.handoverDetails;

  const updated = await saveRecoveryRecord({
    ...recovery,
    currentStatus: status,
    handoverDetails: nextHandoverDetails,
    timeline: [
      ...(recovery.timeline || []),
      {
        status,
        label: STAGE_LABELS[status],
        actorUid: user.uid,
        actorRole: isAdmin ? 'admin' : isOwner ? 'owner' : 'finder',
        note:
          note.trim() ||
          (status === 'handover_coordination'
            ? `Safe public handover set at ${handoverLocation.trim()}.`
            : `Marked as ${STAGE_LABELS[status]}.`),
        timestamp: now,
      },
    ],
    updatedAt: now,
  });

  if (status === 'recovery_completed') {
    await Promise.all([
      updateMatchRecord(matchId, { status: 'completed' }),
      updateReportStatus(match.lostReportId, 'Recovered'),
      updateReportStatus(match.foundReportId, 'Recovered'),
    ]);
  }

  await notifyRecoveryUpdate(updated, STAGE_LABELS[status]);

  return { recovery: updated };
}

export async function addRecoveryMessage(matchId, user, messageText) {
  const match = await getMatchRawById(matchId);
  if (!match) {
    return { error: { status: 404, code: 'MATCH_NOT_FOUND', message: 'Match not found.' } };
  }

  const isOwner = user.uid === match.lostOwnerUid;
  const isFinder = user.uid === match.foundOwnerUid;
  const isAdmin = user.role === 'admin';

  if (!isOwner && !isFinder && !isAdmin) {
    return {
      error: {
        status: 403,
        code: 'FORBIDDEN',
        message: 'You are not authorized to message on this recovery case.',
      },
    };
  }

  const verification = await getVerificationByMatchId(matchId);
  if (!verification || verification.status !== 'verified') {
    return {
      error: {
        status: 400,
        code: 'VERIFICATION_REQUIRED',
        message: 'Handover messaging unlocks only after ownership is verified.',
      },
    };
  }

  if (containsSensitiveContactPII(messageText)) {
    return {
      error: {
        status: 400,
        code: 'PII_NOT_ALLOWED',
        message:
          'Personal phone numbers and email addresses are blocked in handover chat for privacy.',
      },
    };
  }

  const recovery = (await getRecoveryByMatchId(matchId)) || (await ensureRecoveryForMatch(match));
  const now = new Date().toISOString();

  const msg = {
    messageId: `msg-${uuidv4()}`,
    senderRole: isAdmin ? 'admin' : isOwner ? 'Verified Owner' : 'Finder',
    senderLabel: user.displayName || (isOwner ? 'Verified Owner' : 'Finder'),
    text: messageText.trim(),
    timestamp: now,
  };

  const updated = await saveRecoveryRecord({
    ...recovery,
    messages: [...(recovery.messages || []), msg],
    updatedAt: now,
  });

  return { recovery: updated };
}

export function sanitizeRecoveryForViewer(recovery) {
  if (!recovery) return null;
  return {
    recoveryId: recovery.recoveryId,
    matchId: recovery.matchId,
    lostReportId: recovery.lostReportId,
    foundReportId: recovery.foundReportId,
    currentStatus: recovery.currentStatus,
    currentStatusLabel: STAGE_LABELS[recovery.currentStatus] || recovery.currentStatus,
    handoverDetails: recovery.handoverDetails || null,
    messages: recovery.messages || [],
    timeline: recovery.timeline || [],
    stages: RECOVERY_STAGES,
    createdAt: recovery.createdAt,
    updatedAt: recovery.updatedAt,
  };
}
