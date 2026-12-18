/**
 * SahyogCity Backend — Authentication Service
 *
 * Implements business logic for:
 * - User registration (password hashing, citizen role default, token generation)
 * - User login (credential verification, last login tracking, token issuance)
 * - Token refresh (cryptographic rotation, reuse detection, token revocation)
 * - Logout (single-session and global revocation)
 * - Authenticated user profile retrieval
 */

'use strict';

const config = require('../config');
const { getPool } = require('../config/database');
const { hashPassword, comparePassword } = require('../utils/password');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
  calculateExpiryDate,
} = require('../utils/jwt');
const tokenService = require('./tokenService');
const { loadLiveAuthUser, AUTHORITY_ROLES } = require('../utils/authorityContext');

/**
 * Custom error helper with status and code properties.
 */
function createAuthError(message, statusCode = 400, code = 'AUTH_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Registers a new citizen user account.
 *
 * @param {object} params
 * @param {string} params.name - User's full name.
 * @param {string} params.email - User's email.
 * @param {string} params.password - User's plaintext password.
 * @param {string} [params.phone] - User's optional phone number.
 * @returns {Promise<object>} Created user and initial authentication tokens.
 */
async function register({ name, email, password, phone = null }) {
  const pool = getPool();
  const normalizedEmail = email.trim().toLowerCase();

  // Check if email already exists
  const existingUser = await pool.query(
    'SELECT id FROM users WHERE email = $1 LIMIT 1;',
    [normalizedEmail]
  );

  if (existingUser.rows.length > 0) {
    throw createAuthError('A user with this email address already exists.', 409, 'DUPLICATE_EMAIL');
  }

  // Hash password securely
  const passwordHash = await hashPassword(password);

  // Insert user with default role 'citizen'
  const insertQuery = `
    INSERT INTO users (role_id, name, email, phone, password_hash, is_active)
    VALUES ('citizen', $1, $2, $3, $4, TRUE)
    RETURNING id, role_id, name, email, phone, is_active, created_at, updated_at;
  `;

  const userResult = await pool.query(insertQuery, [
    name.trim(),
    normalizedEmail,
    phone || null,
    passwordHash,
  ]);

  const user = userResult.rows[0];

  // Generate tokens
  const accessToken = generateAccessToken({
    sub: user.id,
    role: user.role_id,
    email: user.email,
  });

  const refreshToken = generateRefreshToken({
    sub: user.id,
    type: 'refresh',
  });

  // Hash and persist refresh token
  const tokenHash = hashToken(refreshToken);
  const expiresAt = calculateExpiryDate(config.JWT_REFRESH_EXPIRY);

  await tokenService.storeRefreshToken({
    userId: user.id,
    tokenHash,
    expiresAt,
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role_id,
      is_active: user.is_active,
      created_at: user.created_at,
    },
    tokens: {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: config.JWT_ACCESS_EXPIRY,
    },
  };
}

/**
 * Authenticates user credentials and issues tokens.
 *
 * @param {object} params
 * @param {string} params.email - User's email.
 * @param {string} params.password - User's password.
 * @param {string} [params.expectedRole] - Optional expected role selected on the login screen.
 * @returns {Promise<object>} Authenticated user and tokens.
 */
async function login({ email, password, expectedRole = null }) {
  const pool = getPool();
  const normalizedEmail = email.trim().toLowerCase();

  const userResult = await pool.query(`
    SELECT id, role_id, name, email, phone, password_hash, is_active, last_login_at, created_at, updated_at
    FROM users
    WHERE email = $1;
  `, [normalizedEmail]);

  if (userResult.rows.length === 0) {
    throw createAuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const user = userResult.rows[0];

  if (!user.is_active) {
    throw createAuthError('Your account has been deactivated. Please contact support.', 403, 'ACCOUNT_DEACTIVATED');
  }

  const isPasswordValid = await comparePassword(password, user.password_hash);
  if (!isPasswordValid) {
    throw createAuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  // Verify optional expectedRole only AFTER valid password verification so unauthenticated
  // requests cannot enumerate account roles, and BEFORE mutating login timestamps or issuing tokens.
  if (expectedRole && user.role_id !== expectedRole) {
    throw createAuthError(
      'This account does not match the selected login role. Please choose the matching role.',
      403,
      'ROLE_MISMATCH'
    );
  }

  // Serialized post-bcrypt token-issuance transaction (user-first lock ordering)
  // prevents concurrent account deactivation, role change, or department transfer
  // from leaving stale claims or active tokens after revocation.
  const client = await pool.connect();
  let liveUser;
  let accessToken;
  let refreshToken;
  let lastLoginAt;
  let txCommitted = false;

  try {
    await client.query('BEGIN');

    const lockRes = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE;', [user.id]);
    if (lockRes.rows.length === 0) {
      throw createAuthError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    liveUser = await loadLiveAuthUser(user.id, client);
    if (!liveUser || !liveUser.is_active) {
      throw createAuthError('Your account has been deactivated. Please contact support.', 403, 'ACCOUNT_DEACTIVATED');
    }

    if (expectedRole && liveUser.role_id !== expectedRole) {
      throw createAuthError(
        'This account does not match the selected login role. Please choose the matching role.',
        403,
        'ROLE_MISMATCH'
      );
    }

    if (AUTHORITY_ROLES.includes(liveUser.role_id) && !liveUser.authority_valid) {
      throw createAuthError(liveUser.authority_error_message, 403, liveUser.authority_error_code);
    }

    const loginUpdateRes = await client.query(
      'UPDATE users SET last_login_at = NOW() WHERE id = $1 RETURNING last_login_at;',
      [liveUser.id]
    );
    lastLoginAt = loginUpdateRes.rows[0]?.last_login_at || new Date().toISOString();

    accessToken = generateAccessToken({
      sub: liveUser.id,
      role: liveUser.role_id,
      email: liveUser.email,
      department_id: liveUser.department_id,
    });

    refreshToken = generateRefreshToken({
      sub: liveUser.id,
      type: 'refresh',
    });

    const tokenHash = hashToken(refreshToken);
    const expiresAt = calculateExpiryDate(config.JWT_REFRESH_EXPIRY);

    await tokenService.storeRefreshToken(
      {
        userId: liveUser.id,
        tokenHash,
        expiresAt,
      },
      client
    );

    await client.query('COMMIT');
    txCommitted = true;
  } catch (err) {
    if (!txCommitted) {
      await client.query('ROLLBACK');
    }
    throw err;
  } finally {
    client.release();
  }

  return {
    user: {
      id: liveUser.id,
      name: liveUser.name,
      email: liveUser.email,
      phone: liveUser.phone,
      role: liveUser.role_id,
      is_active: liveUser.is_active,
      last_login_at: lastLoginAt,
      created_at: liveUser.created_at,
    },
    tokens: {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: config.JWT_ACCESS_EXPIRY,
    },
  };
}

/**
 * Validates a refresh token, performs transactional user-first, refresh-token-second
 * cryptographic token rotation, and issues a new pair only after commit.
 * Commits token replay cascade revocations before throwing TOKEN_REVOKED.
 *
 * @param {object} params
 * @param {string} params.refreshToken - The raw refresh token string.
 * @returns {Promise<object>} New tokens and user details.
 */
async function refreshToken({ refreshToken: rawToken }) {
  const pool = getPool();

  // 1. Verify token signature and expiry before DB work
  let decoded;
  try {
    decoded = verifyRefreshToken(rawToken);
  } catch (err) {
    throw createAuthError('Invalid or expired refresh token.', 401, 'INVALID_REFRESH_TOKEN');
  }

  // 2. Non-authoritative lookup to identify the owning user before acquiring user-first lock
  const tokenHash = hashToken(rawToken);
  const hintRecord = await tokenService.findRefreshToken(tokenHash);
  const targetUserId = hintRecord?.user_id || decoded?.sub || null;

  if (!hintRecord || !targetUserId) {
    throw createAuthError('Refresh token session not found.', 401, 'INVALID_REFRESH_TOKEN');
  }

  // 3. Single-transaction rotation obeying user-first, refresh-token-second lock order
  const client = await pool.connect();
  let txCommitted = false;
  let user;
  let newAccessToken;
  let newRefreshToken;

  try {
    await client.query('BEGIN');

    // Lock user row first to serialize cleanly against updateUser / officerService mutations
    const userLockRes = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE;', [targetUserId]);
    if (userLockRes.rows.length === 0) {
      throw createAuthError('User account is inactive or no longer exists.', 401, 'USER_INACTIVE');
    }

    user = await loadLiveAuthUser(targetUserId, client);

    // Re-read refresh token row under FOR UPDATE lock
    const tokenRecord = await tokenService.findRefreshToken(tokenHash, client, { forUpdate: true });

    if (!tokenRecord || tokenRecord.user_id !== targetUserId || (decoded?.sub && tokenRecord.user_id !== decoded.sub)) {
      throw createAuthError('Refresh token session not found.', 401, 'INVALID_REFRESH_TOKEN');
    }

    // Security: Token Reuse Detection (must COMMIT global revocation before throwing 401)
    if (tokenRecord.is_revoked) {
      await tokenService.revokeAllUserRefreshTokens(tokenRecord.user_id, client);
      await client.query('COMMIT');
      txCommitted = true;
      throw createAuthError(
        'Refresh token has already been revoked. All active sessions have been terminated for security.',
        401,
        'TOKEN_REVOKED'
      );
    }

    // Expiration check
    if (!tokenService.isTokenValid(tokenRecord)) {
      throw createAuthError('Refresh token has expired. Please log in again.', 401, 'TOKEN_EXPIRED');
    }

    // Active account and authority relationship checks inside transaction
    if (!user || !user.is_active) {
      throw createAuthError('User account is inactive or no longer exists.', 401, 'USER_INACTIVE');
    }

    if (AUTHORITY_ROLES.includes(user.role_id) && !user.authority_valid) {
      throw createAuthError(user.authority_error_message, 403, user.authority_error_code);
    }

    // Generate replacement pair with live role and department claims
    newAccessToken = generateAccessToken({
      sub: user.id,
      role: user.role_id,
      email: user.email,
      department_id: user.department_id,
    });

    newRefreshToken = generateRefreshToken({
      sub: user.id,
      type: 'refresh',
    });

    const newHash = hashToken(newRefreshToken);
    const newExpiresAt = calculateExpiryDate(config.JWT_REFRESH_EXPIRY);

    // Conditional revocation inside the same transaction
    const revokedRecord = await tokenService.revokeRefreshToken(tokenHash, newHash, client, {
      onlyIfActive: true,
    });
    if (!revokedRecord) {
      throw createAuthError('Refresh token could not be consumed.', 401, 'TOKEN_REVOKED');
    }

    await tokenService.storeRefreshToken(
      {
        userId: user.id,
        tokenHash: newHash,
        expiresAt: newExpiresAt,
      },
      client
    );

    await client.query('COMMIT');
    txCommitted = true;
  } catch (err) {
    if (!txCommitted) {
      await client.query('ROLLBACK');
    }
    throw err;
  } finally {
    client.release();
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role_id,
      is_active: user.is_active,
    },
    tokens: {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      tokenType: 'Bearer',
      expiresIn: config.JWT_ACCESS_EXPIRY,
    },
  };
}

/**
 * Revokes refresh token sessions on logout.
 *
 * @param {object} params
 * @param {string} [params.refreshToken] - Specific refresh token to revoke.
 * @param {string} [params.userId] - User ID if authenticated via access token.
 * @param {boolean} [params.all=false] - If true, revokes all sessions for the user.
 * @returns {Promise<object>} Status report.
 */
async function logout({ refreshToken: rawToken = null, userId = null, all = false }) {
  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    await tokenService.revokeRefreshToken(tokenHash);
  }

  if (userId && all) {
    await tokenService.revokeAllUserRefreshTokens(userId);
  }

  return { success: true, message: 'Logged out successfully.' };
}

/**
 * Retrieves authenticated user profile data (excluding password hashes).
 *
 * @param {string} userId - UUID of the user.
 * @returns {Promise<object>} User profile.
 */
async function getMe(userId) {
  const pool = getPool();

  const query = `
    SELECT u.id, u.role_id, r.name AS role_name, u.name, u.email, u.phone, u.is_active,
           u.last_login_at, u.created_at, u.updated_at
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.id = $1;
  `;

  const result = await pool.query(query, [userId]);

  if (result.rows.length === 0) {
    throw createAuthError('User not found.', 404, 'USER_NOT_FOUND');
  }

  const user = result.rows[0];

  if (!user.is_active) {
    throw createAuthError('Account is inactive.', 403, 'ACCOUNT_DEACTIVATED');
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role_id,
    role_name: user.role_name,
    is_active: user.is_active,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  getMe,
  createAuthError,
};
