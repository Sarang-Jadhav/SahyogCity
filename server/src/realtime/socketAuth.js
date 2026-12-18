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
const { loadLiveAuthUser, AUTHORITY_ROLES } = require('../utils/authorityContext');
const { SOCKET_EVENTS } = require('./events');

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

const MAX_TIMEOUT_MS = 2147483647;

/**
 * Clears any scheduled access-token expiration timer attached to a socket.
 *
 * @param {import('socket.io').Socket} socket
 */
function clearSocketExpiryTimer(socket) {
  if (socket && socket._tokenExpiryTimer) {
    clearTimeout(socket._tokenExpiryTimer);
    socket._tokenExpiryTimer = null;
  }
}

/**
 * Emits a standardized error, removes a socket from all non-self rooms,
 * clears expiration timers, and forces disconnection of only that socket.
 *
 * @param {import('socket.io').Socket} socket
 * @param {string} code
 * @param {string} message
 * @param {Function|null} [callback=null]
 */
function disconnectSocketSession(socket, code, message, callback = null) {
  if (!socket) {
    return;
  }

  clearSocketExpiryTimer(socket);

  const errorResponse = {
    status: 'error',
    error: code,
    message,
  };

  try {
    if (typeof socket.emit === 'function') {
      socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
    }
    if (socket.rooms && typeof socket.leave === 'function') {
      for (const room of Array.from(socket.rooms)) {
        if (room !== socket.id) {
          socket.leave(room);
        }
      }
    }
    if (typeof callback === 'function') {
      callback(errorResponse);
    }
    if (typeof socket.disconnect === 'function') {
      socket.disconnect(true);
    }
  } catch (_) {}
}

/**
 * Schedules automatic disconnection when an authenticated socket's access token expires.
 * Supports arbitrary expiry lengths cleanly by re-arming delays > 2^31-1 ms.
 *
 * @param {import('socket.io').Socket} socket
 */
function scheduleSocketExpiryTimer(socket) {
  clearSocketExpiryTimer(socket);

  const expiresAtMs = socket?.authContext?.tokenExpiresAtMs;
  if (!Number.isFinite(expiresAtMs)) {
    return;
  }

  const remainingMs = expiresAtMs - Date.now();
  if (remainingMs <= 0) {
    disconnectSocketSession(
      socket,
      'TOKEN_EXPIRED',
      'Access token has expired. Please refresh your session and reconnect.'
    );
    return;
  }

  const delay = Math.min(remainingMs, MAX_TIMEOUT_MS);
  socket._tokenExpiryTimer = setTimeout(() => {
    socket._tokenExpiryTimer = null;
    if (!socket.connected && socket.connected !== undefined) {
      return;
    }
    if (Date.now() >= expiresAtMs) {
      disconnectSocketSession(
        socket,
        'TOKEN_EXPIRED',
        'Access token has expired. Please refresh your session and reconnect.'
      );
    } else {
      scheduleSocketExpiryTimer(socket);
    }
  }, delay);

  if (socket._tokenExpiryTimer && typeof socket._tokenExpiryTimer.unref === 'function') {
    socket._tokenExpiryTimer.unref();
  }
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

    const tokenExpiresAtMs = Number.isFinite(decoded.exp) ? decoded.exp * 1000 : null;
    if (tokenExpiresAtMs !== null && tokenExpiresAtMs <= Date.now()) {
      return next(createAuthError('Access token has expired. Please refresh your session.', 'TOKEN_EXPIRED'));
    }

    // 2. Look up authoritative live user & authority context in PostgreSQL
    const liveUser = await loadLiveAuthUser(decoded.sub);

    if (!liveUser) {
      return next(createAuthError('Authenticated user account not found.', 'USER_NOT_FOUND'));
    }

    if (!liveUser.is_active) {
      return next(createAuthError('Account has been deactivated.', 'ACCOUNT_DEACTIVATED'));
    }

    // 3. Reject stale tokens whose role or department assignment no longer matches DB
    if (decoded.role && decoded.role !== liveUser.role_id) {
      return next(createAuthError('Your account role has changed. Please sign in again.', 'TOKEN_REVOKED'));
    }

    if (
      decoded.department_id !== undefined &&
      (decoded.department_id || null) !== (liveUser.department_id || null)
    ) {
      return next(
        createAuthError('Your department assignment has changed. Please sign in again.', 'TOKEN_REVOKED')
      );
    }

    if (AUTHORITY_ROLES.includes(liveUser.role_id) && !liveUser.authority_valid) {
      return next(
        createAuthError(liveUser.authority_error_message, liveUser.authority_error_code)
      );
    }

    // 4. Attach authenticated user and token expiration context to socket
    socket.user = {
      id: liveUser.id,
      name: liveUser.name,
      email: liveUser.email,
      role: liveUser.role_id,
      officerId: liveUser.officer_id,
      departmentId: liveUser.department_id,
      designation: liveUser.designation,
      badgeNumber: liveUser.badge_number,
    };

    socket.authContext = {
      tokenExpiresAtMs,
    };

    next();
  } catch (err) {
    // Unexpected failure handling
    return next(createAuthError('Authentication processing failed.', 'INTERNAL_AUTH_ERROR'));
  }
}

/**
 * Revalidates an already-connected socket against token expiration and live
 * PostgreSQL user, role, and department state before processing sensitive events.
 * Disconnects only this socket if expired, deactivated, or stale.
 *
 * @param {import('socket.io').Socket} socket
 * @param {Function} [callback]
 * @returns {Promise<object|null>} Live socket.user context, or null if invalidated.
 */
async function revalidateSocketSession(socket, callback = null) {
  const sessionUser = socket?.user;
  if (!sessionUser || !sessionUser.id) {
    const errorResponse = {
      status: 'error',
      error: 'UNAUTHORIZED',
      message: 'Authentication context is required.',
    };
    socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
    if (typeof callback === 'function') callback(errorResponse);
    return null;
  }

  // Reject expired access tokens immediately before trusting cached socket claims
  const tokenExpiresAtMs = socket?.authContext?.tokenExpiresAtMs;
  if (Number.isFinite(tokenExpiresAtMs) && Date.now() >= tokenExpiresAtMs) {
    disconnectSocketSession(
      socket,
      'TOKEN_EXPIRED',
      'Access token has expired. Please refresh your session and reconnect.',
      callback
    );
    return null;
  }

  const liveUser = await loadLiveAuthUser(sessionUser.id);
  let invalidCode = null;
  let invalidMessage = null;

  if (!liveUser || !liveUser.is_active) {
    invalidCode = 'ACCOUNT_DEACTIVATED';
    invalidMessage = 'Your account is inactive or no longer exists. Disconnecting realtime session.';
  } else if (AUTHORITY_ROLES.includes(liveUser.role_id) && !liveUser.authority_valid) {
    invalidCode = liveUser.authority_error_code;
    invalidMessage = liveUser.authority_error_message;
  } else if (liveUser.role_id !== sessionUser.role) {
    invalidCode = 'SESSION_INVALIDATED';
    invalidMessage = 'Your account role has changed. Please reconnect.';
  } else if ((liveUser.department_id || null) !== (sessionUser.departmentId || null)) {
    invalidCode = 'SESSION_INVALIDATED';
    invalidMessage = 'Your department assignment has changed. Please reconnect.';
  }

  if (invalidCode) {
    disconnectSocketSession(socket, invalidCode, invalidMessage, callback);
    return null;
  }

  return socket.user;
}

module.exports = {
  socketAuthMiddleware,
  revalidateSocketSession,
  scheduleSocketExpiryTimer,
  clearSocketExpiryTimer,
  disconnectSocketSession,
  extractHandshakeToken,
  createAuthError,
};
