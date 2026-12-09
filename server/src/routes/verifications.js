import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { sensitiveRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getMatchRawById,
  getVerificationByMatchId,
  listVerificationsForUser,
} from '../services/dataStore.js';
import {
  sanitizeVerificationForViewer,
  startVerificationForMatch,
  submitVerificationAnswers,
} from '../agents/verificationAgent.js';

export const verificationsRouter = Router();

const submitAnswersSchema = z
  .object({
    answers: z
      .record(z.string().trim().min(1, 'Please answer every question.').max(500))
      .refine((obj) => Object.keys(obj).length > 0, 'At least one answer is required.'),
  })
  .strict();

verificationsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const rows = await listVerificationsForUser(req.user);
    const verifications = rows
      .map((v) => sanitizeVerificationForViewer(v, req.user))
      .filter(Boolean);
    res.status(200).json({ verifications, total: verifications.length });
  } catch (err) {
    next(err);
  }
});

verificationsRouter.get('/match/:matchId', authenticate, async (req, res, next) => {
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
      throw new AppError('You are not authorized to access this verification.', 403, 'FORBIDDEN');
    }

    let verification = await getVerificationByMatchId(req.params.matchId);
    if (!verification) {
      verification = await startVerificationForMatch(req.params.matchId);
    }

    res.status(200).json({
      verification: sanitizeVerificationForViewer(verification, req.user),
    });
  } catch (err) {
    next(err);
  }
});

verificationsRouter.post(
  '/:matchId/start',
  authenticate,
  sensitiveRateLimiter,
  async (req, res, next) => {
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
        throw new AppError('You are not authorized to start verification for this match.', 403, 'FORBIDDEN');
      }

      const verification = await startVerificationForMatch(req.params.matchId);
      res.status(200).json({
        verification: sanitizeVerificationForViewer(verification, req.user),
      });
    } catch (err) {
      next(err);
    }
  }
);

verificationsRouter.post(
  '/:matchId/submit',
  authenticate,
  sensitiveRateLimiter,
  async (req, res, next) => {
    try {
      const parsed = submitAnswersSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues.map((i) => i.message).join(' '),
          400,
          'VALIDATION_ERROR'
        );
      }

      const result = await submitVerificationAnswers(
        req.params.matchId,
        req.user.uid,
        parsed.data.answers
      );

      if (result.error) {
        throw new AppError(result.error.message, result.error.status, result.error.code);
      }

      res.status(200).json({
        verification: sanitizeVerificationForViewer(result.verification, req.user),
      });
    } catch (err) {
      next(err);
    }
  }
);
