import { Router } from 'express';
import { optionalAuthenticate } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getReportRawById } from '../services/dataStore.js';
import { getReportImageById } from '../services/imageStorage.js';

export const imagesRouter = Router();

imagesRouter.get('/:imageId', optionalAuthenticate, async (req, res, next) => {
  try {
    const { imageId } = req.params;
    if (!/^[0-9a-f-]{36}$/i.test(imageId)) {
      throw new AppError('Invalid image identifier.', 400, 'INVALID_IMAGE_ID');
    }

    const image = await getReportImageById(imageId);
    if (!image) {
      throw new AppError('Image not found.', 404, 'IMAGE_NOT_FOUND');
    }

    const report = await getReportRawById(image.reportId);
    if (!report) {
      throw new AppError('Associated report no longer exists.', 404, 'IMAGE_NOT_FOUND');
    }

    const isOwnerOrAdmin = Boolean(
      req.user && (req.user.uid === report.ownerUid || req.user.role === 'admin')
    );

    if (report.status === 'Closed' && !isOwnerOrAdmin) {
      throw new AppError('You are not authorized to access this image.', 403, 'FORBIDDEN');
    }

    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Content-Length', String(image.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Storage-Mode', image.storageMode);
    res.status(200).send(image.buffer);
  } catch (err) {
    next(err);
  }
});
