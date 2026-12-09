/**
 * SahyogCity Backend — Chat Input Validators
 *
 * Input validation for complaint chat conversation creation, retrieval,
 * message pagination, and message dispatch.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates request payload for sending a chat message.
 */
function validateSendMessage(req, res, next) {
  const errors = [];
  const { message } = req.body;

  if (message === undefined || message === null) {
    errors.push({
      field: 'message',
      message: 'Message content is required.',
    });
  } else if (typeof message !== 'string') {
    errors.push({
      field: 'message',
      message: 'Message must be a string.',
    });
  } else if (message.trim().length === 0) {
    errors.push({
      field: 'message',
      message: 'Message cannot be empty or whitespace-only.',
    });
  } else if (message.length > 2000) {
    errors.push({
      field: 'message',
      message: 'Message must not exceed 2000 characters.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.message = message.trim();
  next();
}

/**
 * Validates query parameters for paginated chat message retrieval.
 */
function validateGetChatMessages(req, res, next) {
  const errors = [];
  const { page, limit } = req.query;

  if (page !== undefined) {
    const parsedPage = parseInt(page, 10);
    if (isNaN(parsedPage) || parsedPage < 1) {
      errors.push({
        field: 'page',
        message: 'page must be a positive integer greater than or equal to 1.',
      });
    } else {
      req.query.page = parsedPage;
    }
  } else {
    req.query.page = 1;
  }

  if (limit !== undefined) {
    const parsedLimit = parseInt(limit, 10);
    if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      errors.push({
        field: 'limit',
        message: 'limit must be an integer between 1 and 100.',
      });
    } else {
      req.query.limit = parsedLimit;
    }
  } else {
    req.query.limit = 20;
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateSendMessage,
  validateGetChatMessages,
};
