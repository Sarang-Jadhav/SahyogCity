/**
 * SahyogCity Backend — Notification Validator
 *
 * Validates request parameters and queries for user notification endpoints.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Validates query params for listing user notifications.
 */
function validateListNotifications(req, res, next) {
  const { page, limit, is_read } = req.query;

  if (page !== undefined) {
    const p = parseInt(page, 10);
    if (isNaN(p) || p < 1) {
      return res.status(400).json({
        status: 'error',
        error: 'VALIDATION_ERROR',
        message: 'Page parameter must be a positive integer starting from 1.',
      });
    }
  }

  if (limit !== undefined) {
    const l = parseInt(limit, 10);
    if (isNaN(l) || l < 1 || l > 100) {
      return res.status(400).json({
        status: 'error',
        error: 'VALIDATION_ERROR',
        message: 'Limit parameter must be an integer between 1 and 100.',
      });
    }
  }

  if (is_read !== undefined && !['true', 'false', '1', '0', true, false].includes(is_read)) {
    return res.status(400).json({
      status: 'error',
      error: 'VALIDATION_ERROR',
      message: 'is_read parameter must be a boolean value (true or false).',
    });
  }

  next();
}

/**
 * Validates notification UUID parameter.
 */
function validateNotificationId(req, res, next) {
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id.trim())) {
    return res.status(400).json({
      status: 'error',
      error: 'VALIDATION_ERROR',
      message: 'Valid notification UUID is required.',
    });
  }

  next();
}

module.exports = {
  validateListNotifications,
  validateNotificationId,
};
