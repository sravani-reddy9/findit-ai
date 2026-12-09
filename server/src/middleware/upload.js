import multer from 'multer';
import { AppError } from './errorHandler.js';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function detectImageTypeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WebP: "RIFF" .... "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(new AppError('Only JPG, PNG, and WebP images are allowed.', 400, 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function handleSingleImageUpload(fieldName = 'image') {
  const middleware = upload.single(fieldName);
  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            next(new AppError('Image size must not exceed 5 MB.', 400, 'FILE_TOO_LARGE'));
            return;
          }
          if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
            next(new AppError('Only one image file may be uploaded per report.', 400, 'INVALID_UPLOAD'));
            return;
          }
          next(new AppError('Invalid file upload request.', 400, 'INVALID_UPLOAD'));
          return;
        }
        next(err);
        return;
      }

      if (req.file) {
        const detected = detectImageTypeFromBuffer(req.file.buffer);
        if (!detected || !ALLOWED_IMAGE_MIME_TYPES.has(detected.mimeType)) {
          next(
            new AppError(
              'Uploaded file content is not a valid JPG, PNG, or WebP image.',
              400,
              'INVALID_IMAGE_CONTENT'
            )
          );
          return;
        }
        req.validatedImage = {
          buffer: req.file.buffer,
          mimeType: detected.mimeType,
          ext: detected.ext,
          size: req.file.size,
        };
      }

      next();
    });
  };
}
