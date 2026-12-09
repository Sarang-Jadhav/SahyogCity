/**
 * SahyogCity Backend — Authority Workflow Validators
 *
 * Input validation middleware for complaint verification, department/officer assignments,
 * progress updates, and escalation workflows.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Validation failed for authority workflow operation.',
    details: errors,
  });
}

/**
 * Validates request payload for complaint verification (POST /:id/verify).
 */
function validateVerifyComplaint(req, res, next) {
  const errors = [];
  const { priority, severity, department_id, remarks } = req.body || {};

  if (priority !== undefined && !ALLOWED_LEVELS.includes(priority)) {
    errors.push({
      field: 'priority',
      message: `Priority must be one of: ${ALLOWED_LEVELS.join(', ')}.`,
    });
  }

  if (severity !== undefined && !ALLOWED_LEVELS.includes(severity)) {
    errors.push({
      field: 'severity',
      message: `Severity must be one of: ${ALLOWED_LEVELS.join(', ')}.`,
    });
  }

  if (department_id !== undefined && department_id !== null && !UUID_REGEX.test(department_id)) {
    errors.push({
      field: 'department_id',
      message: 'department_id must be a valid UUID.',
    });
  }

  if (remarks !== undefined && remarks !== null && typeof remarks !== 'string') {
    errors.push({
      field: 'remarks',
      message: 'Remarks must be a string.',
    });
  } else if (remarks && remarks.length > 1000) {
    errors.push({
      field: 'remarks',
      message: 'Remarks cannot exceed 1000 characters.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates request payload for department/officer assignment (POST /:id/assign).
 */
function validateAssignComplaint(req, res, next) {
  const errors = [];
  const { department_id, officer_id, remarks } = req.body || {};

  if (department_id !== undefined && department_id !== null && !UUID_REGEX.test(department_id)) {
    errors.push({
      field: 'department_id',
      message: 'department_id must be a valid UUID.',
    });
  }

  if (officer_id !== undefined && officer_id !== null && !UUID_REGEX.test(officer_id)) {
    errors.push({
      field: 'officer_id',
      message: 'officer_id must be a valid UUID.',
    });
  }

  if (remarks !== undefined && remarks !== null && typeof remarks !== 'string') {
    errors.push({
      field: 'remarks',
      message: 'Remarks must be a string.',
    });
  } else if (remarks && remarks.length > 1000) {
    errors.push({
      field: 'remarks',
      message: 'Remarks cannot exceed 1000 characters.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates request payload for starting progress (POST /:id/start-progress).
 */
function validateStartProgress(req, res, next) {
  const errors = [];
  const { remarks } = req.body || {};

  if (remarks !== undefined && remarks !== null && typeof remarks !== 'string') {
    errors.push({
      field: 'remarks',
      message: 'Remarks must be a string.',
    });
  } else if (remarks && remarks.length > 1000) {
    errors.push({
      field: 'remarks',
      message: 'Remarks cannot exceed 1000 characters.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates request payload for complaint escalation (POST /:id/escalate).
 */
function validateEscalateComplaint(req, res, next) {
  const errors = [];
  const { reason, remarks } = req.body || {};

  if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
    errors.push({
      field: 'reason',
      message: 'Escalation reason is required.',
    });
  } else if (reason.trim().length > 500) {
    errors.push({
      field: 'reason',
      message: 'Escalation reason cannot exceed 500 characters.',
    });
  }

  if (remarks !== undefined && remarks !== null && typeof remarks !== 'string') {
    errors.push({
      field: 'remarks',
      message: 'Remarks must be a string.',
    });
  } else if (remarks && remarks.length > 1000) {
    errors.push({
      field: 'remarks',
      message: 'Remarks cannot exceed 1000 characters.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateVerifyComplaint,
  validateAssignComplaint,
  validateStartProgress,
  validateEscalateComplaint,
};
