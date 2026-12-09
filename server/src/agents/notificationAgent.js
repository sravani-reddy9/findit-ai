import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env.js';
import { createNotificationRecord, listAllUsers } from '../services/dataStore.js';

async function emitNotification({ userId, type, title, message, link, dedupeKey, matchId = null }) {
  if (!userId) return null;
  const now = new Date().toISOString();
  return createNotificationRecord({
    notificationId: `notif-${uuidv4()}`,
    userId,
    matchId,
    type,
    title,
    message,
    link: link || '/dashboard',
    dedupeKey,
    channel: 'in_app',
    isSimulated: config.isDemoMode,
    read: false,
    createdAt: now,
  });
}

export async function notifyPotentialMatch(match, lostReport, foundReport) {
  if (!match || !lostReport || !foundReport) return [];
  const results = [];

  results.push(
    await emitNotification({
      userId: lostReport.ownerUid,
      type: 'match_found',
      title: 'Potential Match Found',
      message: `A found item ("${foundReport.itemName}") matched your lost report "${lostReport.itemName}" with ${match.confidenceScore}% confidence. Ownership verification is required.`,
      link: `/verifications/${match.matchId}`,
      matchId: match.matchId,
      dedupeKey: `match_found:${match.matchId}:${lostReport.ownerUid}`,
    })
  );

  if (foundReport.ownerUid && foundReport.ownerUid !== lostReport.ownerUid) {
    results.push(
      await emitNotification({
        userId: foundReport.ownerUid,
        type: 'match_found',
        title: 'Potential Match for Found Item',
        message: `Your found report ("${foundReport.itemName}") is a ${match.confidenceScore}% candidate match for a lost report. The claimant must pass ownership verification first.`,
        link: `/verifications/${match.matchId}`,
        matchId: match.matchId,
        dedupeKey: `match_found:${match.matchId}:${foundReport.ownerUid}`,
      })
    );
  }

  return results.filter(Boolean);
}

export async function notifyVerificationRequested(verification, lostReport) {
  if (!verification || !lostReport) return null;
  return emitNotification({
    userId: verification.claimantUid,
    type: 'verification_requested',
    title: 'Ownership Verification Ready',
    message: `Answer the private verification questions for "${lostReport.itemName}" to confirm ownership.`,
    link: `/verifications/${verification.matchId}`,
    matchId: verification.matchId,
    dedupeKey: `verification_requested:${verification.verificationId}:${verification.claimantUid}`,
  });
}

export async function notifyVerificationOutcome(verification, match, lostReport) {
  if (!verification || !match) return [];
  const itemName = lostReport?.itemName || 'your item';
  const results = [];
  const attemptSuffix = verification.attempts?.length || 0;

  if (verification.status === 'verified') {
    results.push(
      await emitNotification({
        userId: verification.claimantUid,
        type: 'verification_completed',
        title: 'Ownership Verified',
        message: `Ownership verification succeeded for "${itemName}". You can now coordinate a safe handover.`,
        link: `/recoveries/${match.matchId}`,
        matchId: match.matchId,
        dedupeKey: `verification_verified:${verification.verificationId}:${verification.claimantUid}`,
      })
    );
    if (verification.finderUid && verification.finderUid !== verification.claimantUid) {
      results.push(
        await emitNotification({
          userId: verification.finderUid,
          type: 'verification_completed',
          title: 'Claimant Verified',
          message: `The claimant passed ownership verification for "${itemName}". Safe handover coordination is now unlocked.`,
          link: `/recoveries/${match.matchId}`,
          matchId: match.matchId,
          dedupeKey: `verification_verified:${verification.verificationId}:${verification.finderUid}`,
        })
      );
    }
  } else if (verification.status === 'needs_manual_review') {
    results.push(
      await emitNotification({
        userId: verification.claimantUid,
        type: 'verification_manual_review',
        title: 'Verification Sent for Admin Review',
        message: `Automated verification for "${itemName}" was inconclusive and has been queued for administrator review.`,
        link: `/verifications/${match.matchId}`,
        matchId: match.matchId,
        dedupeKey: `verification_review:${verification.verificationId}:${attemptSuffix}:${verification.claimantUid}`,
      })
    );

    const users = await listAllUsers();
    const admins = users.filter((u) => u.role === 'admin');
    for (const admin of admins) {
      results.push(
        await emitNotification({
          userId: admin.uid,
          type: 'verification_manual_review',
          title: 'Manual Verification Review Needed',
          message: `Case for "${itemName}" requires administrator verification review.`,
          link: '/admin',
          matchId: match.matchId,
          dedupeKey: `admin_review:${verification.verificationId}:${attemptSuffix}:${admin.uid}`,
        })
      );
    }
  } else if (verification.status === 'rejected') {
    results.push(
      await emitNotification({
        userId: verification.claimantUid,
        type: 'verification_rejected',
        title: 'Ownership Verification Rejected',
        message: `Verification for "${itemName}" did not provide sufficient evidence of ownership.`,
        link: `/verifications/${match.matchId}`,
        matchId: match.matchId,
        dedupeKey: `verification_rejected:${verification.verificationId}:${attemptSuffix}:${verification.claimantUid}`,
      })
    );
  }

  return results.filter(Boolean);
}

export async function notifyRecoveryUpdate(recovery, statusLabel) {
  if (!recovery) return [];
  const stepIndex = recovery.timeline?.length || 0;
  const results = [];

  results.push(
    await emitNotification({
      userId: recovery.ownerUid,
      type: 'recovery_updated',
      title: `Recovery Update: ${statusLabel}`,
      message: `Your recovery workflow moved to "${statusLabel}".`,
      link: `/recoveries/${recovery.matchId}`,
      matchId: recovery.matchId,
      dedupeKey: `recovery:${recovery.recoveryId}:${recovery.currentStatus}:${stepIndex}:${recovery.ownerUid}`,
    })
  );

  if (recovery.finderUid && recovery.finderUid !== recovery.ownerUid) {
    results.push(
      await emitNotification({
        userId: recovery.finderUid,
        type: 'recovery_updated',
        title: `Recovery Update: ${statusLabel}`,
        message: `The item recovery workflow moved to "${statusLabel}".`,
        link: `/recoveries/${recovery.matchId}`,
        matchId: recovery.matchId,
        dedupeKey: `recovery:${recovery.recoveryId}:${recovery.currentStatus}:${stepIndex}:${recovery.finderUid}`,
      })
    );
  }

  return results.filter(Boolean);
}
