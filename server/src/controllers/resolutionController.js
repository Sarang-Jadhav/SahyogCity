/**
 * SahyogCity Backend — Resolution & Citizen Review Controller
 *
 * Handles HTTP request/response lifecycles for complaint resolutions,
 * resolution evidence uploads, and citizen satisfaction reviews.
 */

'use strict';

const resolutionService = require('../services/resolutionService');

/**
 * Handles officer resolution submission for an assigned complaint (POST /:id/resolve).
 */
async function resolveComplaint(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { resolution_notes, action_taken } = req.body || {};

  const result = await resolutionService.resolveComplaint(complaintId, user, {
    resolutionNotes: resolution_notes,
    actionTaken: action_taken,
  });

  res.status(200).json({
    status: 'success',
    message: 'Complaint resolved successfully. Notification sent to citizen for review.',
    data: result,
  });
}

/**
 * Handles resolution evidence upload to MinIO resolution-media bucket (POST /:id/resolution/media).
 */
async function uploadResolutionMedia(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const file = req.file;
  const detectedMediaType = req.detectedMediaType;

  const mediaRecord = await resolutionService.uploadResolutionEvidence(
    complaintId,
    file,
    detectedMediaType,
    user
  );

  res.status(201).json({
    status: 'success',
    message: 'Resolution evidence uploaded successfully.',
    data: {
      media: mediaRecord,
    },
  });
}

/**
 * Retrieves resolution details and attached evidence media for a complaint (GET /:id/resolution).
 */
async function getComplaintResolution(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const data = await resolutionService.getComplaintResolution(complaintId, user);

  res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * Handles citizen review submission (accept -> CLOSED or reject -> REOPENED) (POST /:id/review).
 */
async function submitCitizenReview(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { is_satisfied, rating, feedback, rejection_reason } = req.body || {};

  const result = await resolutionService.submitCitizenReview(complaintId, user, {
    isSatisfied: is_satisfied,
    rating,
    feedback,
    rejectionReason: rejection_reason,
  });

  const msg = is_satisfied
    ? 'Resolution accepted. Complaint successfully closed.'
    : 'Resolution rejected. Complaint has been reopened for corrective action.';

  res.status(200).json({
    status: 'success',
    message: msg,
    data: result,
  });
}

/**
 * Retrieves review history for a complaint (GET /:id/reviews).
 */
async function getComplaintReviews(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const reviews = await resolutionService.getComplaintReviews(complaintId, user);

  res.status(200).json({
    status: 'success',
    data: {
      reviews,
    },
  });
}

module.exports = {
  resolveComplaint,
  uploadResolutionMedia,
  getComplaintResolution,
  submitCitizenReview,
  getComplaintReviews,
};
