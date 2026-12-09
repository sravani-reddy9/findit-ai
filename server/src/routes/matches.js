import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { sensitiveRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getMatchRawById,
  getMatchingConfig,
  getReportRawById,
  listMatchesForUser,
  sanitizePublicReport,
  updateMatchingConfig,
} from '../services/dataStore.js';
import { runInvestigationForReport } from '../agents/investigationOrchestrator.js';

export const matchesRouter = Router();

const updateConfigSchema = z
  .object({
    minMatchThreshold: z.number().min(10).max(95).optional(),
    weights: z
      .object({
        image: z.number().min(0).max(100),
        description: z.number().min(0).max(100),
        attributes: z.number().min(0).max(100),
        location: z.number().min(0).max(100),
        timestamp: z.number().min(0).max(100),
      })
      .refine(
        (w) => w.image + w.description + w.attributes + w.location + w.timestamp > 0,
        'At least one weight must be greater than zero.'
      )
      .optional(),
  })
  .strict();

export async function sanitizeMatchForViewer(match, viewer) {
  if (!match) return null;
  const [lostRaw, foundRaw] = await Promise.all([
    getReportRawById(match.lostReportId),
    getReportRawById(match.foundReportId),
  ]);

  return {
    matchId: match.matchId,
    lostReportId: match.lostReportId,
    foundReportId: match.foundReportId,
    confidenceScore: match.confidenceScore,
    breakdown: match.breakdown,
    matchingAttributes: match.matchingAttributes || [],
    differences: match.differences || [],
    reasons: match.reasons || [],
    recommendedAction: match.recommendedAction,
    status: match.status || 'potential',
    isOwnershipVerified: Boolean(match.isOwnershipVerified),
    comparisonSource: match.comparisonSource || 'demo',
    isSimulated: Boolean(match.isSimulated),
    label: match.label || 'Potential Match (Unverified)',
    lostItem: sanitizePublicReport(lostRaw, viewer),
    foundItem: sanitizePublicReport(foundRaw, viewer),
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
  };
}

matchesRouter.get('/config', authenticate, async (_req, res, next) => {
  try {
    const matchingConfig = await getMatchingConfig();
    res.status(200).json({ config: matchingConfig });
  } catch (err) {
    next(err);
  }
});

matchesRouter.patch('/config', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = updateConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues.map((i) => i.message).join(' '),
        400,
        'VALIDATION_ERROR'
      );
    }
    const updated = await updateMatchingConfig(parsed.data, req.user.uid);
    res.status(200).json({ config: updated });
  } catch (err) {
    next(err);
  }
});

matchesRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const rawMatches = await listMatchesForUser(req.user);
    const matches = await Promise.all(
      rawMatches.map((m) => sanitizeMatchForViewer(m, req.user))
    );
    res.status(200).json({
      matches,
      total: matches.length,
    });
  } catch (err) {
    next(err);
  }
});

matchesRouter.get('/:matchId', authenticate, async (req, res, next) => {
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
      throw new AppError('You are not authorized to view this match.', 403, 'FORBIDDEN');
    }

    res.status(200).json({
      match: await sanitizeMatchForViewer(match, req.user),
    });
  } catch (err) {
    next(err);
  }
});

matchesRouter.post(
  '/investigate/:reportId',
  authenticate,
  sensitiveRateLimiter,
  async (req, res, next) => {
    try {
      const report = await getReportRawById(req.params.reportId);
      if (!report) {
        throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
      }

      if (report.ownerUid !== req.user.uid && req.user.role !== 'admin') {
        throw new AppError('You are not authorized to investigate this report.', 403, 'FORBIDDEN');
      }

      const result = await runInvestigationForReport(req.params.reportId);
      const matches = await Promise.all(
        (result.matches || []).map((m) => sanitizeMatchForViewer(m, req.user))
      );

      res.status(200).json({
        status: result.status,
        candidatesEvaluated: result.candidatesEvaluated,
        matchesFound: result.matchesFound,
        matches,
      });
    } catch (err) {
      next(err);
    }
  }
);
