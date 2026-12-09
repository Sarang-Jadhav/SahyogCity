/**
 * SahyogCity Backend — Media Controller
 *
 * Handles HTTP request/response lifecycles for complaint media:
 * - POST   /api/v1/complaints/:id/media   (Upload single media file)
 * - GET    /api/v1/complaints/:id/media   (List media items for complaint)
 * - GET    /api/v1/media/:id              (Get media metadata)
 * - GET    /api/v1/media/:id/stream       (Stream media with byte-range support)
 * - GET    /api/v1/media/:id/download     (Download media file)
 * - DELETE /api/v1/media/:id              (Delete media item)
 */

'use strict';

const mediaService = require('../services/mediaService');

/**
 * Handles uploading a media file and attaching it to a complaint.
 */
async function uploadMedia(req, res) {
  const complaintId = req.params.id;
  const file = req.file;
  const mediaType = req.detectedMediaType;
  const user = req.user;

  const media = await mediaService.uploadComplaintMedia(complaintId, file, mediaType, user);

  res.status(201).json({
    status: 'success',
    message: 'Media uploaded successfully.',
    data: {
      media,
    },
  });
}

/**
 * Lists all media attachments for a complaint.
 */
async function listComplaintMedia(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const media = await mediaService.getComplaintMediaList(complaintId, user);

  res.status(200).json({
    status: 'success',
    data: {
      total: media.length,
      media,
    },
  });
}

/**
 * Retrieves metadata for a single media item.
 */
async function getMedia(req, res) {
  const mediaId = req.params.id;
  const user = req.user;

  const media = await mediaService.getMediaById(mediaId, user);

  res.status(200).json({
    status: 'success',
    data: {
      media,
    },
  });
}

/**
 * Streams media content with byte-range support for video and audio playback.
 */
async function streamMedia(req, res) {
  const mediaId = req.params.id;
  const user = req.user;

  await mediaService.streamMedia(mediaId, user, req, res);
}

/**
 * Deletes a media file.
 */
async function deleteMedia(req, res) {
  const mediaId = req.params.id;
  const user = req.user;

  const result = await mediaService.deleteMedia(mediaId, user);

  res.status(200).json({
    status: 'success',
    message: result.message,
  });
}

module.exports = {
  uploadMedia,
  listComplaintMedia,
  getMedia,
  streamMedia,
  deleteMedia,
};
