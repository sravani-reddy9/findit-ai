import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { sensitiveRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getMatchRawById,
  getRecoveryByMatchId,
  listRecoveriesForUser,
} from '../services/dataStore.js';
import {
  addRecoveryMessage,
  ensureRecoveryForMatch,
  sanitizeRecoveryForViewer,
  updateRecoveryByParticipant,
} from '../agents/recoveryAgent.js';

export const recoveriesRouter = Router();

const updateStatusSchema = z
  .object({
    status: z.enum([
      'handover_coordination',
      'item_returned',
      'recovery_completed',
    ]),
    handoverLocation: z.string().trim().max(200).optional().default(''),
    handoverTime: z.string().trim().max(120).optional().default(''),
    note: z.string().trim().max(400).optional().default(''),
  })
  .strict();

const messageSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(2, 'Message must be at least 2 characters.')
      .max(500, 'Message must be under 500 characters.'),
  })
  .strict();

recoveriesRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const rows = await listRecoveriesForUser(req.user);
    const recoveries = rows.map(sanitizeRecoveryForViewer);
    res.status(200).json({ recoveries, total: recoveries.length });
  } catch (err) {
    next(err);
  }
});

recoveriesRouter.get('/:matchId', authenticate, async (req, res, next) => {
  try {
    const match = await getMatchRawById(req.params.matchId);
    if (!match) {
      throw new AppError('Match not found.', 404, 'MATCH_NOT_FOUND');
    }

    const isAuthorized =
      req.user.role === 'admin' ||
      match.lostOwnerUid === req.user.uid ||
      match.foundOwnerUid === req.user.uid;

    if (!isAuthorized) {
      throw new AppError('You are not authorized to view this recovery case.', 403, 'FORBIDDEN');
    }

    let recovery = await getRecoveryByMatchId(req.params.matchId);
    if (!recovery) {
      recovery = await ensureRecoveryForMatch(match);
    }

    res.status(200).json({
      recovery: sanitizeRecoveryForViewer(recovery),
    });
  } catch (err) {
    next(err);
  }
});

recoveriesRouter.patch(
  '/:matchId/status',
  authenticate,
  sensitiveRateLimiter,
  async (req, res, next) => {
    try {
      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues.map((i) => i.message).join(' '),
          400,
          'VALIDATION_ERROR'
        );
      }

      const result = await updateRecoveryByParticipant(
        req.params.matchId,
        req.user,
        parsed.data
      );

      if (result.error) {
        throw new AppError(result.error.message, result.error.status, result.error.code);
      }

      res.status(200).json({
        recovery: sanitizeRecoveryForViewer(result.recovery),
      });
    } catch (err) {
      next(err);
    }
  }
);

recoveriesRouter.post(
  '/:matchId/messages',
  authenticate,
  sensitiveRateLimiter,
  async (req, res, next) => {
    try {
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues.map((i) => i.message).join(' '),
          400,
          'VALIDATION_ERROR'
        );
      }

      const result = await addRecoveryMessage(
        req.params.matchId,
        req.user,
        parsed.data.text
      );

      if (result.error) {
        throw new AppError(result.error.message, result.error.status, result.error.code);
      }

      res.status(201).json({
        recovery: sanitizeRecoveryForViewer(result.recovery),
      });
    } catch (err) {
      next(err);
    }
  }
);
