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
const { loadLiveAuthUser } = require('../utils/authorityContext');

/**
 * Mandatory authentication middleware for protected routes.
 * Validates JWT signature and verifies live PostgreSQL account state,
 * role consistency, and department assignment.
 */
async function authenticate(req, res, next) {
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

  let decoded;
  try {
    decoded = verifyAccessToken(token);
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

  try {
    const liveUser = await loadLiveAuthUser(decoded.sub);

    if (!liveUser) {
      return res.status(401).json({
        status: 'error',
        error: 'UNAUTHORIZED',
        message: 'Authenticated user account no longer exists.',
      });
    }

    if (!liveUser.is_active) {
      return res.status(401).json({
        status: 'error',
        error: 'ACCOUNT_DEACTIVATED',
        message: 'Your account has been deactivated. Please sign in again or contact support.',
      });
    }

    if (decoded.role && decoded.role !== liveUser.role_id) {
      return res.status(401).json({
        status: 'error',
        error: 'TOKEN_REVOKED',
        message: 'Your account role has changed. Please sign in again.',
      });
    }

    if (
      decoded.department_id !== undefined &&
      (decoded.department_id || null) !== (liveUser.department_id || null)
    ) {
      return res.status(401).json({
        status: 'error',
        error: 'TOKEN_REVOKED',
        message: 'Your department assignment has changed. Please sign in again.',
      });
    }

    // Attach authoritative live identity and authority context to the request
    req.user = {
      id: liveUser.id,
      role: liveUser.role_id,
      email: liveUser.email,
      department_id: liveUser.department_id,
      officer_id: liveUser.officer_id,
      authority_valid: liveUser.authority_valid,
      authority_error_code: liveUser.authority_error_code,
      authority_error_message: liveUser.authority_error_message,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Optional authentication middleware:
 * Attaches req.user if a valid, active, non-stale token is present,
 * but does not block requests without one.
 */
async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = verifyAccessToken(token);
        const liveUser = await loadLiveAuthUser(decoded.sub);
        const roleMatches = !decoded.role || decoded.role === liveUser?.role_id;
        const deptMatches =
          decoded.department_id === undefined ||
          (decoded.department_id || null) === (liveUser?.department_id || null);

        if (liveUser && liveUser.is_active && roleMatches && deptMatches) {
          req.user = {
            id: liveUser.id,
            role: liveUser.role_id,
            email: liveUser.email,
            department_id: liveUser.department_id,
            officer_id: liveUser.officer_id,
            authority_valid: liveUser.authority_valid,
            authority_error_code: liveUser.authority_error_code,
            authority_error_message: liveUser.authority_error_message,
          };
        }
      } catch (err) {
        // Token invalid/expired/stale; ignore and leave req.user undefined
      }
    }
  }

  return next();
}

module.exports = {
  authenticate,
  optionalAuth,
};
