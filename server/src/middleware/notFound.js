/**
 * SahyogCity Backend — 404 Handler
 * Catches any request that didn't match a defined route.
 */

'use strict';

function notFound(req, res, next) {
  res.status(404).json({
    status: 'error',
    error: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found.`,
  });
}

module.exports = notFound;
