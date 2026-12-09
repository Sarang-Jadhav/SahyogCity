/**
 * SahyogCity Backend — Resolution & Review Validators
 *
 * Input validation middleware for complaint resolution submission,
 * resolution evidence uploads, and citizen satisfaction reviews.
 */

'use strict';

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Validation failed for resolution operation.',
    details: errors,
  });
}

/**
 * Validates request payload for complaint resolution (POST /:id/resolve).
 */
function validateResolveComplaint(req, res, next) {
  const errors = [];
  const { resolution_notes, action_taken } = req.body || {};

  if (!resolution_notes || typeof resolution_notes !== 'string' || resolution_notes.trim().length === 0) {
    errors.push({
      field: 'resolution_notes',
      message: 'Resolution notes are required.',
    });
  } else if (resolution_notes.trim().length > 2000) {
    errors.push({
      field: 'resolution_notes',
      message: 'Resolution notes cannot exceed 2000 characters.',
    });
  }

  if (action_taken !== undefined && action_taken !== null) {
    if (typeof action_taken !== 'string') {
      errors.push({
        field: 'action_taken',
        message: 'Action taken must be a string.',
      });
    } else if (action_taken.length > 1000) {
      errors.push({
        field: 'action_taken',
        message: 'Action taken cannot exceed 1000 characters.',
      });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates request payload for citizen review submission (POST /:id/review).
 */
function validateCitizenReview(req, res, next) {
  const errors = [];
  const { is_satisfied, rating, feedback, rejection_reason } = req.body || {};

  if (typeof is_satisfied !== 'boolean') {
    errors.push({
      field: 'is_satisfied',
      message: 'is_satisfied must be a boolean (true or false).',
    });
  }

  if (is_satisfied === false) {
    if (!rejection_reason || typeof rejection_reason !== 'string' || rejection_reason.trim().length === 0) {
      errors.push({
        field: 'rejection_reason',
        message: 'Rejection reason is required when rejecting a resolution.',
      });
    } else if (rejection_reason.trim().length > 1000) {
      errors.push({
        field: 'rejection_reason',
        message: 'Rejection reason cannot exceed 1000 characters.',
      });
    }
  }

  if (rating !== undefined && rating !== null) {
    const numRating = parseInt(rating, 10);
    if (isNaN(numRating) || numRating < 1 || numRating > 5) {
      errors.push({
        field: 'rating',
        message: 'Rating must be an integer between 1 and 5.',
      });
    }
  }

  if (feedback !== undefined && feedback !== null) {
    if (typeof feedback !== 'string') {
      errors.push({
        field: 'feedback',
        message: 'Feedback must be a string.',
      });
    } else if (feedback.length > 1000) {
      errors.push({
        field: 'feedback',
        message: 'Feedback cannot exceed 1000 characters.',
      });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateResolveComplaint,
  validateCitizenReview,
};
