/**
 * SahyogCity Backend — Media Validators & File Upload Middleware
 *
 * Provides multipart file handling (multer in-memory), MIME inspection,
 * magic byte validation, and file size constraint enforcement.
 *
 * Supported Media:
 * - IMAGES (JPEG, PNG, WebP, HEIC) — Max 10MB
 * - VIDEOS (MP4, QuickTime, WebM) — Max 50MB
 * - AUDIO  (MP3, WAV, OGG, M4A, WebM) — Max 20MB
 */

'use strict';

const multer = require('multer');
const path = require('path');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Size limits in bytes
const SIZE_LIMITS = {
  IMAGE: 10 * 1024 * 1024, // 10MB
  AUDIO: 20 * 1024 * 1024, // 20MB
  VIDEO: 50 * 1024 * 1024, // 50MB
};

const ALLOWED_MIME_TYPES = {
  IMAGE: [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ],
  VIDEO: [
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-matroska',
    'video/mpeg',
  ],
  AUDIO: [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/ogg',
    'audio/webm',
    'audio/m4a',
    'audio/x-m4a',
    'audio/aac',
    'audio/mp4',
  ],
};

const ALLOWED_EXTENSIONS = {
  IMAGE: ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'],
  VIDEO: ['.mp4', '.mov', '.webm', '.mkv', '.mpeg'],
  AUDIO: ['.mp3', '.wav', '.ogg', '.webm', '.m4a', '.aac'],
};

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Media validation failed.',
    details: errors,
  });
}

/**
 * Detects the category of media based on MIME type and file extension.
 *
 * @param {string} mimeType - Claimed MIME type.
 * @param {string} fileName - Original filename.
 * @returns {string|null} 'IMAGE' | 'VIDEO' | 'AUDIO' | null
 */
function detectMediaType(mimeType, fileName) {
  const normMime = (mimeType || '').toLowerCase();
  const ext = path.extname(fileName || '').toLowerCase();

  for (const [type, mimes] of Object.entries(ALLOWED_MIME_TYPES)) {
    if (mimes.includes(normMime) || ALLOWED_EXTENSIONS[type].includes(ext)) {
      return type;
    }
  }

  return null;
}

/**
 * Performs magic-byte inspection on binary buffer to prevent MIME/extension spoofing.
 *
 * @param {Buffer} buffer - File buffer.
 * @param {string} mediaType - 'IMAGE' | 'VIDEO' | 'AUDIO'.
 * @returns {boolean} True if magic bytes are compatible.
 */
function verifyMagicBytes(buffer, mediaType) {
  if (!buffer || buffer.length < 4) {
    return false;
  }

  // 1. Check JPEG (FF D8 FF)
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return mediaType === 'IMAGE';
  }

  // 2. Check PNG (89 50 4E 47)
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return mediaType === 'IMAGE';
  }

  // 3. Check RIFF container: WebP (IMAGE) or WAV (AUDIO)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer.length >= 12
  ) {
    const riffType = buffer.toString('utf8', 8, 12);
    if (riffType === 'WEBP') return mediaType === 'IMAGE';
    if (riffType === 'WAVE') return mediaType === 'AUDIO';
    return false;
  }

  // 4. Check ISO Base Media File Format (MP4, MOV, M4A, HEIC)
  if (buffer.length >= 12) {
    const boxType = buffer.toString('utf8', 4, 8);
    if (boxType === 'ftyp' || boxType === 'moov') {
      const majorBrand = buffer.toString('utf8', 8, 12).toLowerCase();
      if (majorBrand.includes('heic') || majorBrand.includes('mif1') || majorBrand.includes('hevc')) {
        return mediaType === 'IMAGE';
      }
      if (majorBrand.includes('m4a')) {
        return mediaType === 'AUDIO';
      }
      return mediaType === 'VIDEO' || mediaType === 'AUDIO';
    }
  }

  // 5. Check MP3 (ID3 header or MPEG sync frame FF FB / FF F3 / FF F2)
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return mediaType === 'AUDIO';
  }

  // 6. Check OGG (OggS)
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return mediaType === 'AUDIO' || mediaType === 'VIDEO';
  }

  // 7. Check EBML (1A 45 DF A3) for WebM / MKV
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return mediaType === 'VIDEO' || mediaType === 'AUDIO';
  }

  // 8. Check FLAC (fLaC)
  if (
    buffer[0] === 0x66 &&
    buffer[1] === 0x4c &&
    buffer[2] === 0x61 &&
    buffer[3] === 0x43
  ) {
    return mediaType === 'AUDIO';
  }

  // If no recognized signature matches, reject to prevent MIME spoofing
  return false;
}

// Multer memory storage configuration (Max 50MB buffer limit)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB hard max
    files: 1,
  },
});

/**
 * Middleware: Parses single file upload ('file' or 'media' field).
 */
const uploadSingleMedia = (req, res, next) => {
  const handler = upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'media', maxCount: 1 },
  ]);

  handler(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return sendValidationError(res, [
          { field: 'file', message: 'File size exceeds maximum allowed limit of 50MB.' },
        ]);
      }
      return sendValidationError(res, [{ field: 'file', message: err.message }]);
    }

    // Normalize file attachment to req.file
    if (!req.file) {
      if (req.files?.file?.[0]) req.file = req.files.file[0];
      else if (req.files?.media?.[0]) req.file = req.files.media[0];
    }

    next();
  });
};

/**
 * Middleware: Validates uploaded file MIME type, extension, size, and binary integrity.
 */
function validateUploadedFile(req, res, next) {
  const errors = [];
  const file = req.file;

  if (!file) {
    errors.push({ field: 'file', message: 'A media file is required (field name: "file" or "media").' });
    return sendValidationError(res, errors);
  }

  const mediaType = detectMediaType(file.mimetype, file.originalname);
  if (!mediaType) {
    errors.push({
      field: 'file',
      message: `Unsupported file format (${file.mimetype}). Allowed formats: Images (JPEG, PNG, WebP, HEIC), Videos (MP4, QuickTime, WebM), Audio (MP3, WAV, OGG, M4A).`,
    });
    return sendValidationError(res, errors);
  }

  // Enforce category-specific size limit
  const maxAllowedSize = SIZE_LIMITS[mediaType];
  if (file.size > maxAllowedSize) {
    errors.push({
      field: 'file',
      message: `File size exceeds the limit for ${mediaType} (${Math.round(maxAllowedSize / (1024 * 1024))}MB). Provided: ${(file.size / (1024 * 1024)).toFixed(2)}MB.`,
    });
    return sendValidationError(res, errors);
  }

  // Magic byte verification
  if (!verifyMagicBytes(file.buffer, mediaType)) {
    errors.push({
      field: 'file',
      message: 'File content does not match the claimed file extension/MIME header.',
    });
    return sendValidationError(res, errors);
  }

  req.detectedMediaType = mediaType;
  next();
}

/**
 * Validates path UUID parameter for complaint / media.
 */
function validateMediaIdParam(req, res, next) {
  const { id } = req.params;
  if (!id || !UUID_REGEX.test(id)) {
    return sendValidationError(res, [{ field: 'id', message: 'Media ID must be a valid UUID.' }]);
  }
  next();
}

module.exports = {
  uploadSingleMedia,
  validateUploadedFile,
  validateMediaIdParam,
  detectMediaType,
  verifyMagicBytes,
  SIZE_LIMITS,
};
