import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  appendAdminAuditLog,
  getMatchRawById,
  getReportRawById,
  getVerificationById,
  listAdminAuditLogs,
  listVerificationsForUser,
  sanitizePublicReport,
  saveVerificationRecord,
  updateMatchRecord,
} from '../services/dataStore.js';
import { sanitizeVerificationForViewer } from '../agents/verificationAgent.js';
import { advanceRecoverySystemStage } from '../agents/recoveryAgent.js';
import { notifyVerificationOutcome } from '../agents/notificationAgent.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('admin'));

const adminDecisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject', 'request_more_info']),
    note: z
      .string()
      .trim()
      .min(3, 'Please provide a brief review note (at least 3 characters).')
      .max(400),
  })
  .strict();

adminRouter.get('/verifications', async (req, res, next) => {
  try {
    const rows = await listVerificationsForUser(req.user);

    const priorityOrder = {
      needs_manual_review: 0,
      in_progress: 1,
      pending: 2,
      verified: 3,
      rejected: 4,
    };
    rows.sort(
      (a, b) => (priorityOrder[a.status] ?? 9) - (priorityOrder[b.status] ?? 9)
    );

    const enriched = await Promise.all(
      rows.map(async (v) => {
        const [match, lostRaw, foundRaw] = await Promise.all([
          getMatchRawById(v.matchId),
          getReportRawById(v.lostReportId),
          getReportRawById(v.foundReportId),
        ]);
        return {
          ...sanitizeVerificationForViewer(v, req.user),
          confidenceScore: match?.confidenceScore ?? 0,
          lostItem: sanitizePublicReport(lostRaw, req.user),
          foundItem: sanitizePublicReport(foundRaw, req.user),
        };
      })
    );

    res.status(200).json({
      verifications: enriched,
      total: enriched.length,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/verifications/:verificationId/decision', async (req, res, next) => {
  try {
    const parsed = adminDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues.map((i) => i.message).join(' '),
        400,
        'VALIDATION_ERROR'
      );
    }

    const verification = await getVerificationById(req.params.verificationId);
    if (!verification) {
      throw new AppError('Verification case not found.', 404, 'VERIFICATION_NOT_FOUND');
    }

    const { decision, note } = parsed.data;
    const match = await getMatchRawById(verification.matchId);
    const lostReport = await getReportRawById(verification.lostReportId);

    let nextStatus = verification.status;
    let nextAttempts = verification.attempts || [];

    if (decision === 'approve') {
      nextStatus = 'verified';
    } else if (decision === 'reject') {
      nextStatus = 'rejected';
    } else if (decision === 'request_more_info') {
      nextStatus = 'in_progress';
      // Ensure claimant has at least 1 retry slot if they already reached 3
      if (nextAttempts.length >= 3) {
        nextAttempts = nextAttempts.slice(0, 2);
      }
    }

    const updatedVerification = await saveVerificationRecord({
      ...verification,
      status: nextStatus,
      attempts: nextAttempts,
      adminReviewNote: note,
      reviewedBy: req.user.uid,
      reviewedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    if (match) {
      if (decision === 'approve') {
        await updateMatchRecord(match.matchId, {
          status: 'verified',
          isOwnershipVerified: true,
        });
        await advanceRecoverySystemStage(
          match.matchId,
          'ownership_verified',
          req.user.uid,
          `Administrator approved verification: ${note}`
        );
      } else if (decision === 'reject') {
        await updateMatchRecord(match.matchId, {
          status: 'rejected',
          isOwnershipVerified: false,
        });
      } else {
        await updateMatchRecord(match.matchId, {
          status: 'verification_pending',
        });
      }
    }

    await notifyVerificationOutcome(updatedVerification, match, lostReport);

    const auditEntry = await appendAdminAuditLog({
      auditId: `audit-${uuidv4()}`,
      adminUid: req.user.uid,
      adminEmail: req.user.email,
      action: `verification_${decision}`,
      targetId: verification.verificationId,
      matchId: verification.matchId,
      note,
    });

    res.status(200).json({
      verification: sanitizeVerificationForViewer(updatedVerification, req.user),
      auditEntry,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs', async (_req, res, next) => {
  try {
    const logs = await listAdminAuditLogs();
    res.status(200).json({ logs, total: logs.length });
  } catch (err) {
    next(err);
  }
});
