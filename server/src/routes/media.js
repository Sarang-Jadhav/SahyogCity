/**
 * SahyogCity Backend — Media Routes
 *
 * Mounts at /api/v1/media
 *
 * Routes:
 *   GET    /:id          → Get media metadata
 *   GET    /:id/stream   → Stream media file with HTTP Range support
 *   GET    /:id/download → Download media file
 *   DELETE /:id          → Delete media file (Uploader or Admin)
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { validateMediaIdParam } = require('../validators/mediaValidator');
const mediaController = require('../controllers/mediaController');

const router = Router();

/**
 * GET /api/v1/media/:id
 * Retrieves metadata for a media item.
 */
router.get(
  '/:id',
  authenticate,
  validateMediaIdParam,
  mediaController.getMedia
);

/**
 * GET /api/v1/media/:id/stream
 * Streams media binary directly from MinIO with HTTP Range header support.
 */
router.get(
  '/:id/stream',
  authenticate,
  validateMediaIdParam,
  mediaController.streamMedia
);

/**
 * GET /api/v1/media/:id/download
 * Downloads media binary directly from MinIO.
 */
router.get(
  '/:id/download',
  authenticate,
  validateMediaIdParam,
  mediaController.streamMedia
);

/**
 * DELETE /api/v1/media/:id
 * Deletes media file from MinIO and PostgreSQL metadata.
 */
router.delete(
  '/:id',
  authenticate,
  validateMediaIdParam,
  mediaController.deleteMedia
);

module.exports = router;
