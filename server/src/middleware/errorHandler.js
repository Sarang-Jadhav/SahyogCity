/**
 * SahyogCity Backend — Global Error Handler
 *
 * Must be registered LAST (after all routes and middleware).
 * Catches errors passed via next(err) or thrown in async routes
 * when using express-async-errors.
 *
 * Security: never exposes stack traces or internal details in production.
 */

'use strict';

const config = require('../config/index');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const isDev = config.NODE_ENV === 'development';

  // Log to server console (safe)
  console.error('[Error]', err.message);
  if (isDev) {
    console.error(err.stack);
  }

  const statusCode = err.statusCode || err.status || 500;

  const response = {
    status: 'error',
    error: err.code || 'INTERNAL_SERVER_ERROR',
    message: statusCode < 500 ? err.message : 'An unexpected error occurred.',
  };

  // Include stack trace in development only
  if (isDev && err.stack) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

module.exports = errorHandler;
