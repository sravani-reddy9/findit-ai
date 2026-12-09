import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import { sensitiveRateLimiter } from '../middleware/rateLimiter.js';
import { handleSingleImageUpload } from '../middleware/upload.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  CUSTODY_STATUSES,
  REPORT_CATEGORIES,
  createFoundReportSchema,
  createLostReportSchema,
  updateReportSchema,
} from '../validators/reportSchemas.js';
import {
  createReport,
  deleteReportById,
  getReportRawById,
  listReports,
  sanitizePublicReport,
  updateReportById,
} from '../services/dataStore.js';
import { saveReportImage } from '../services/imageStorage.js';
import { runInvestigationForReport } from '../agents/investigationOrchestrator.js';

export const reportsRouter = Router();

function formatZodError(error) {
  return error.issues.map((issue) => issue.message).join(' ');
}

function buildCoordinates(latitude, longitude) {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
    return null;
  }
  return { lat: latitude, lng: longitude };
}

function extractReportPayload(body) {
  const {
    itemName,
    category,
    description,
    brand,
    color,
    locationText,
    latitude,
    longitude,
    eventDate,
    eventTime,
    identifyingFeatures,
    custodyStatus,
    privateClues,
  } = body || {};

  return {
    ...(itemName !== undefined ? { itemName } : {}),
    ...(category !== undefined ? { category } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(brand !== undefined ? { brand } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(locationText !== undefined ? { locationText } : {}),
    ...(latitude !== undefined ? { latitude } : {}),
    ...(longitude !== undefined ? { longitude } : {}),
    ...(eventDate !== undefined ? { eventDate } : {}),
    ...(eventTime !== undefined ? { eventTime } : {}),
    ...(identifyingFeatures !== undefined ? { identifyingFeatures } : {}),
    ...(custodyStatus !== undefined ? { custodyStatus } : {}),
    ...(privateClues !== undefined ? { privateClues } : {}),
  };
}

reportsRouter.get('/meta', (_req, res) => {
  res.status(200).json({
    categories: REPORT_CATEGORIES,
    custodyStatuses: CUSTODY_STATUSES,
  });
});

reportsRouter.get('/', optionalAuthenticate, async (req, res, next) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const mine = req.query.mine === 'true';

    if (mine && !req.user) {
      throw new AppError('Authentication required to view your personal reports.', 401, 'UNAUTHORIZED');
    }

    const reports = await listReports(
      {
        type,
        category,
        q,
        ownerUid: mine ? req.user.uid : '',
      },
      req.user || null
    );

    res.status(200).json({
      reports,
      total: reports.length,
    });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/:id', optionalAuthenticate, async (req, res, next) => {
  try {
    const raw = await getReportRawById(req.params.id);
    if (!raw) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }
    res.status(200).json({
      report: sanitizePublicReport(raw, req.user || null),
    });
  } catch (err) {
    next(err);
  }
});

async function handleCreateReport(type, schema, req, res, next) {
  try {
    const sanitizedInput = extractReportPayload(req.body);
    const parsed = schema.safeParse(sanitizedInput);
    if (!parsed.success) {
      throw new AppError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
    }

    const data = parsed.data;
    const reportId = `${type}-${uuidv4()}`;

    let imageResult = { imageId: null, imageUrl: null, imageHash: null };
    if (req.validatedImage) {
      imageResult = await saveReportImage({
        reportId,
        ownerUid: req.user.uid,
        buffer: req.validatedImage.buffer,
        mimeType: req.validatedImage.mimeType,
        ext: req.validatedImage.ext,
        size: req.validatedImage.size,
      });
    }

    const created = await createReport({
      reportData: {
        reportId,
        type,
        ownerUid: req.user.uid,
        itemName: data.itemName,
        category: data.category,
        description: data.description,
        brand: data.brand,
        color: data.color,
        locationText: data.locationText,
        coordinates: buildCoordinates(data.latitude, data.longitude),
        eventDate: data.eventDate,
        eventTime: data.eventTime,
        identifyingFeatures: data.identifyingFeatures,
        custodyStatus: type === 'found' ? data.custodyStatus : '',
        imageId: imageResult.imageId,
        imageUrl: imageResult.imageUrl,
        imageHash: imageResult.imageHash,
      },
      privateClues: data.privateClues || '',
    });

    const investigation = await runInvestigationForReport(
      created.reportId,
      req.validatedImage
        ? {
            imageBuffer: req.validatedImage.buffer,
            mimeType: req.validatedImage.mimeType,
            imageHash: imageResult.imageHash,
          }
        : {}
    );

    const latestReport = (await getReportRawById(created.reportId)) || created;

    res.status(201).json({
      report: sanitizePublicReport(latestReport, req.user),
      investigation: {
        status: investigation.status,
        candidatesEvaluated: investigation.candidatesEvaluated,
        matchesFound: investigation.matchesFound,
      },
    });
  } catch (err) {
    next(err);
  }
}

reportsRouter.post(
  '/lost',
  authenticate,
  sensitiveRateLimiter,
  handleSingleImageUpload('image'),
  (req, res, next) => handleCreateReport('lost', createLostReportSchema, req, res, next)
);

reportsRouter.post(
  '/found',
  authenticate,
  sensitiveRateLimiter,
  handleSingleImageUpload('image'),
  (req, res, next) => handleCreateReport('found', createFoundReportSchema, req, res, next)
);

reportsRouter.patch('/:id', authenticate, async (req, res, next) => {
  try {
    const existing = await getReportRawById(req.params.id);
    if (!existing) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }

    if (existing.ownerUid !== req.user.uid && req.user.role !== 'admin') {
      throw new AppError('You are not authorized to modify this report.', 403, 'FORBIDDEN');
    }

    const parsed = updateReportSchema.safeParse(extractReportPayload(req.body));
    if (!parsed.success) {
      throw new AppError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
    }

    const { privateClues, latitude, longitude, ...rest } = parsed.data;
    const updates = { ...rest };
    if (latitude !== undefined || longitude !== undefined) {
      updates.coordinates = buildCoordinates(
        latitude !== undefined ? latitude : existing.coordinates?.lat,
        longitude !== undefined ? longitude : existing.coordinates?.lng
      );
    }

    const updated = await updateReportById(req.params.id, updates, privateClues);
    res.status(200).json({
      report: sanitizePublicReport(updated, req.user),
    });
  } catch (err) {
    next(err);
  }
});

reportsRouter.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const existing = await getReportRawById(req.params.id);
    if (!existing) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }

    if (existing.ownerUid !== req.user.uid && req.user.role !== 'admin') {
      throw new AppError('You are not authorized to delete this report.', 403, 'FORBIDDEN');
    }

    await deleteReportById(req.params.id);
    res.status(200).json({
      deleted: true,
      reportId: req.params.id,
    });
  } catch (err) {
    next(err);
  }
});
