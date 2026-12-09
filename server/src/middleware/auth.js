/**
 * SahyogCity Backend — Authentication Middleware
 *
 * Verifies Bearer JWT access tokens on protected routes.
 * Decodes the claims and attaches the authenticated user payload to `req.user`.
 *
 * Security: Rejects expired, malformed, or tampered tokens with specific 401 codes.
 */

'use strict';

const { verifyAccessToken } = require('../utils/jwt');

/**
 * Mandatory authentication middleware for protected routes.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      status: 'error',
      error: 'UNAUTHORIZED',
      message: 'Authentication required. Missing or malformed Bearer token.',
    });
  }

  const token = authHeader.split(' ')[1];

  if (!token || token.trim().length === 0) {
    return res.status(401).json({
      status: 'error',
      error: 'UNAUTHORIZED',
      message: 'Authentication token is empty.',
    });
  }

  try {
    const decoded = verifyAccessToken(token);

    // Attach authenticated identity to the request
    req.user = {
      id: decoded.sub,
      role: decoded.role,
      email: decoded.email,
      department_id: decoded.department_id,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        status: 'error',
        error: 'TOKEN_EXPIRED',
        message: 'Access token has expired. Please refresh your session.',
      });
    }

    return res.status(401).json({
      status: 'error',
      error: 'INVALID_TOKEN',
      message: 'Invalid access token.',
    });
  }
}

/**
 * Optional authentication middleware:
 * Attaches req.user if a valid token is present, but does not block requests without one.
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = verifyAccessToken(token);
        req.user = {
          id: decoded.sub,
          role: decoded.role,
          email: decoded.email,
        };
      } catch (err) {
        // Token invalid/expired; ignore and leave req.user undefined
      }
    }
  }

  next();
}

module.exports = {
  authenticate,
  optionalAuth,
};
