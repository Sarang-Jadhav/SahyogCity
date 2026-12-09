/**
 * SahyogCity Realtime — Socket.IO Authentication Middleware
 *
 * Authenticates incoming Socket.IO connections using JWT access tokens
 * passed in handshake auth payload, authorization headers, or query parameters.
 *
 * Security:
 * - Validates JWT signature, issuer, audience, and expiration using verifyAccessToken()
 * - Verifies user exists and is active in PostgreSQL
 * - Resolves officer and department context for staff accounts
 * - Attaches safe, minimal user context to socket.user
 * - Rejects unauthenticated or tampered connections with clear error codes
 * - Never leaks JWT secrets or database connection parameters
 */

'use strict';

const { verifyAccessToken } = require('../utils/jwt');
const { getPool } = require('../config/database');

/**
 * Creates a standardized Socket.IO authentication error.
 *
 * @param {string} message - Human-readable error message.
 * @param {string} code - Error code identifier.
 * @returns {Error} Formatted error with attached data payload.
 */
function createAuthError(message, code = 'UNAUTHORIZED') {
  const error = new Error(message);
  error.data = {
    status: 'error',
    error: code,
    message,
  };
  return error;
}

/**
 * Extracts the JWT token from the Socket.IO handshake object.
 *
 * @param {object} handshake - Socket.IO handshake object.
 * @returns {string|null} Extracted token string or null.
 */
function extractHandshakeToken(handshake) {
  if (!handshake) return null;

  // 1. Check handshake auth object (standard client practice)
  if (handshake.auth && typeof handshake.auth.token === 'string' && handshake.auth.token.trim().length > 0) {
    const raw = handshake.auth.token.trim();
    return raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
  }

  // 2. Check authorization header
  const authHeader = handshake.headers?.authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  // 3. Fallback: check handshake query parameter
  if (handshake.query && typeof handshake.query.token === 'string' && handshake.query.token.trim().length > 0) {
    const raw = handshake.query.token.trim();
    return raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
  }

  return null;
}

/**
 * Socket.IO Middleware: Authenticates handshake and attaches user context to socket.
 *
 * @param {import('socket.io').Socket} socket - Socket instance.
 * @param {Function} next - Callback function.
 */
async function socketAuthMiddleware(socket, next) {
  try {
    const token = extractHandshakeToken(socket.handshake);

    if (!token) {
      return next(createAuthError('Authentication required. Missing Bearer token.', 'UNAUTHORIZED'));
    }

    // 1. Verify access token
    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return next(createAuthError('Access token has expired. Please refresh your session.', 'TOKEN_EXPIRED'));
      }
      return next(createAuthError('Invalid or malformed access token.', 'INVALID_TOKEN'));
    }

    if (!decoded || !decoded.sub) {
      return next(createAuthError('Invalid token claims structure.', 'INVALID_TOKEN'));
    }

    // 2. Look up user in PostgreSQL to confirm active status
    const pool = getPool();
    const userRes = await pool.query(
      'SELECT id, name, email, role_id, is_active FROM users WHERE id = $1;',
      [decoded.sub]
    );

    if (userRes.rows.length === 0) {
      return next(createAuthError('Authenticated user account not found.', 'USER_NOT_FOUND'));
    }

    const dbUser = userRes.rows[0];

    if (!dbUser.is_active) {
      return next(createAuthError('Account has been deactivated.', 'ACCOUNT_DEACTIVATED'));
    }

    // 3. Resolve officer context for officer or department_head roles
    let officerContext = null;
    if (['officer', 'department_head'].includes(dbUser.role_id)) {
      const offRes = await pool.query(
        'SELECT id, department_id, designation, badge_number, is_available FROM officers WHERE user_id = $1;',
        [dbUser.id]
      );
      if (offRes.rows.length > 0) {
        officerContext = offRes.rows[0];
      }
    }

    // 4. Attach authenticated user context to socket
    socket.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role_id,
      officerId: officerContext ? officerContext.id : null,
      departmentId: officerContext ? officerContext.department_id : null,
      designation: officerContext ? officerContext.designation : null,
      badgeNumber: officerContext ? officerContext.badge_number : null,
    };

    next();
  } catch (err) {
    // Unexpected failure handling
    return next(createAuthError('Authentication processing failed.', 'INTERNAL_AUTH_ERROR'));
  }
}

module.exports = {
  socketAuthMiddleware,
  extractHandshakeToken,
  createAuthError,
};
