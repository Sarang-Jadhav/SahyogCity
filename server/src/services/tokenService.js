/**
 * SahyogCity Backend — Refresh Token Service
 *
 * Manages database persistence and lifecycle for refresh tokens:
 * storage, lookup, verification, single-token revocation, cascade revocation,
 * and expired token cleanup.
 */

'use strict';

const { getPool } = require('../config/database');

/**
 * Stores a new refresh token record in the database.
 *
 * @param {object} params
 * @param {string} params.userId - UUID of the user.
 * @param {string} params.tokenHash - SHA-256 hash of the refresh token.
 * @param {Date|string} params.expiresAt - Expiration timestamp.
 * @param {object|null} [client=null] - Optional PostgreSQL client for transactional execution.
 * @returns {Promise<object>} The inserted refresh token database row.
 */
async function storeRefreshToken({ userId, tokenHash, expiresAt }, client = null) {
  if (!userId || !tokenHash || !expiresAt) {
    throw new Error('userId, tokenHash, and expiresAt are required to store a refresh token.');
  }

  const db = client || getPool();
  const query = `
    INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
    VALUES ($1, $2, $3)
    RETURNING id, user_id, token_hash, expires_at, is_revoked, replaced_by_hash, created_at, updated_at;
  `;

  const values = [userId, tokenHash, new Date(expiresAt)];
  const result = await db.query(query, values);
  return result.rows[0];
}

/**
 * Finds a refresh token record by its SHA-256 hash.
 *
 * @param {string} tokenHash - SHA-256 hash of the token.
 * @param {object|null} [client=null] - Optional PostgreSQL client.
 * @param {object} [options={}]
 * @param {boolean} [options.forUpdate=false] - Acquire FOR UPDATE row lock inside a transaction.
 * @returns {Promise<object|null>} The token row or null if not found.
 */
async function findRefreshToken(tokenHash, client = null, { forUpdate = false } = {}) {
  if (!tokenHash) {
    return null;
  }

  const db = client || getPool();
  const lockClause = forUpdate ? ' FOR UPDATE' : '';
  const query = `
    SELECT id, user_id, token_hash, expires_at, is_revoked, replaced_by_hash, created_at, updated_at
    FROM refresh_tokens
    WHERE token_hash = $1${lockClause};
  `;

  const result = await db.query(query, [tokenHash]);
  return result.rows[0] || null;
}

/**
 * Marks a specific refresh token as revoked, optionally recording the replacing token hash.
 *
 * @param {string} tokenHash - SHA-256 hash of the token to revoke.
 * @param {string|null} [replacedByHash=null] - Optional hash of the new token in rotation.
 * @param {object|null} [client=null] - Optional PostgreSQL client.
 * @param {object} [options={}]
 * @param {boolean} [options.onlyIfActive=false] - Require is_revoked = FALSE for atomic rotation.
 * @returns {Promise<object|null>} The updated token row or null if not found/already revoked.
 */
async function revokeRefreshToken(
  tokenHash,
  replacedByHash = null,
  client = null,
  { onlyIfActive = false } = {}
) {
  if (!tokenHash) {
    return null;
  }

  const db = client || getPool();
  const activeFilter = onlyIfActive ? ' AND is_revoked = FALSE' : '';
  const query = `
    UPDATE refresh_tokens
    SET is_revoked = TRUE,
        replaced_by_hash = $2
    WHERE token_hash = $1${activeFilter}
    RETURNING id, user_id, token_hash, expires_at, is_revoked, replaced_by_hash, created_at, updated_at;
  `;

  const result = await db.query(query, [tokenHash, replacedByHash]);
  return result.rows[0] || null;
}

/**
 * Revokes all refresh tokens belonging to a specific user.
 * Typically used on password change, account compromise, or global logout.
 *
 * @param {string} userId - UUID of the user.
 * @param {object|null} [client=null] - Optional PostgreSQL client for transactional execution.
 * @returns {Promise<number>} Count of tokens revoked.
 */
async function revokeAllUserRefreshTokens(userId, client = null) {
  if (!userId) {
    return 0;
  }

  const db = client || getPool();
  const query = `
    UPDATE refresh_tokens
    SET is_revoked = TRUE
    WHERE user_id = $1 AND is_revoked = FALSE;
  `;

  const result = await db.query(query, [userId]);
  return result.rowCount || 0;
}

/**
 * Checks whether a retrieved token record is currently valid (not revoked and not expired).
 *
 * @param {object|null} tokenRecord - The database row representing the token.
 * @returns {boolean} True if token is active and valid, false otherwise.
 */
function isTokenValid(tokenRecord) {
  if (!tokenRecord) {
    return false;
  }

  if (tokenRecord.is_revoked) {
    return false;
  }

  const expiresAt = new Date(tokenRecord.expires_at).getTime();
  const now = Date.now();

  return expiresAt > now;
}

/**
 * Deletes expired or long-revoked tokens to keep table size controlled.
 *
 * @param {number} [retentionDays=30] - Days to retain revoked tokens for audit.
 * @returns {Promise<number>} Count of deleted records.
 */
async function deleteExpiredTokens(retentionDays = 30) {
  const pool = getPool();
  const query = `
    DELETE FROM refresh_tokens
    WHERE expires_at < NOW()
       OR (is_revoked = TRUE AND updated_at < NOW() - ($1 || ' days')::INTERVAL);
  `;

  const result = await pool.query(query, [retentionDays.toString()]);
  return result.rowCount || 0;
}

module.exports = {
  storeRefreshToken,
  findRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  isTokenValid,
  deleteExpiredTokens,
};
