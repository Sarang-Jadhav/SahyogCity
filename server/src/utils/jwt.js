/**
 * SahyogCity Backend — JWT & Token Utilities
 *
 * Provides token creation, verification, decoding, and hashing for authentication.
 * Uses jsonwebtoken for JWT signatures and crypto for SHA-256 token hashing.
 * Token hashes (never plaintext refresh tokens) are stored in the database.
 */

'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

/**
 * Generates an Access Token (short-lived JWT).
 *
 * @param {object} payload - Claims to include in the token (e.g., { sub: userId, role: roleId, email }).
 * @param {object} [options] - Optional jsonwebtoken sign options override.
 * @returns {string} Signed JWT access token.
 */
function generateAccessToken(payload, options = {}) {
  config.validateSecurityConfig();
  if (!payload || typeof payload !== 'object') {
    throw new Error('JWT payload must be an object.');
  }

  const signOptions = {
    expiresIn: config.JWT_ACCESS_EXPIRY,
    issuer: 'sahyogcity-api',
    audience: 'sahyogcity-client',
    jwtid: crypto.randomUUID(),
    ...options,
  };

  return jwt.sign(payload, config.JWT_SECRET, signOptions);
}

/**
 * Generates a Refresh Token (longer-lived JWT).
 *
 * @param {object} payload - Claims to include (e.g., { sub: userId, type: 'refresh' }).
 * @param {object} [options] - Optional jsonwebtoken sign options override.
 * @returns {string} Signed JWT refresh token.
 */
function generateRefreshToken(payload, options = {}) {
  config.validateSecurityConfig();
  if (!payload || typeof payload !== 'object') {
    throw new Error('Refresh token payload must be an object.');
  }

  const signOptions = {
    expiresIn: config.JWT_REFRESH_EXPIRY,
    issuer: 'sahyogcity-api',
    audience: 'sahyogcity-client',
    jwtid: crypto.randomUUID(),
    ...options,
  };

  return jwt.sign(payload, config.JWT_REFRESH_SECRET, signOptions);
}

/**
 * Verifies an Access Token.
 *
 * @param {string} token - The access token to verify.
 * @param {object} [options] - Verification options override.
 * @returns {object} Decoded JWT payload.
 * @throws {jwt.JsonWebTokenError|jwt.TokenExpiredError} If token is invalid or expired.
 */
function verifyAccessToken(token, options = {}) {
  config.validateSecurityConfig();
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error('Access token must be a non-empty string.');
  }

  const verifyOptions = {
    issuer: 'sahyogcity-api',
    audience: 'sahyogcity-client',
    ...options,
  };

  return jwt.verify(token, config.JWT_SECRET, verifyOptions);
}

/**
 * Verifies a Refresh Token.
 *
 * @param {string} token - The refresh token to verify.
 * @param {object} [options] - Verification options override.
 * @returns {object} Decoded JWT payload.
 * @throws {jwt.JsonWebTokenError|jwt.TokenExpiredError} If token is invalid or expired.
 */
function verifyRefreshToken(token, options = {}) {
  config.validateSecurityConfig();
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error('Refresh token must be a non-empty string.');
  }

  const verifyOptions = {
    issuer: 'sahyogcity-api',
    audience: 'sahyogcity-client',
    ...options,
  };

  return jwt.verify(token, config.JWT_REFRESH_SECRET, verifyOptions);
}

/**
 * Decodes a token without verifying its signature.
 * Useful for inspecting claims or exp timestamps without throwing on expiration.
 *
 * @param {string} token - The JWT string to decode.
 * @returns {object|null} Decoded payload or null if invalid format.
 */
function decodeToken(token) {
  if (typeof token !== 'string') {
    return null;
  }
  return jwt.decode(token);
}

/**
 * Creates a deterministic SHA-256 hash of a token string.
 * This hash is stored in the database (refresh_tokens table) instead of plaintext tokens.
 *
 * @param {string} token - The token to hash.
 * @returns {string} Hex-encoded SHA-256 hash.
 */
function hashToken(token) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error('Token to hash must be a non-empty string.');
  }
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Parses an expiry duration string (e.g., '15m', '7d', '24h', '30s') into a future Date object.
 *
 * @param {string|number} expiry - Expiry string or milliseconds.
 * @param {Date} [baseDate=new Date()] - Reference base date.
 * @returns {Date} Calculated future Date object.
 */
function calculateExpiryDate(expiry = config.JWT_REFRESH_EXPIRY, baseDate = new Date()) {
  const baseMs = baseDate.getTime();

  if (typeof expiry === 'number') {
    return new Date(baseMs + expiry);
  }

  if (typeof expiry !== 'string') {
    throw new Error('Invalid expiry format.');
  }

  const match = expiry.match(/^(\d+)\s*(s|m|h|d|w|y)?$/i);
  if (!match) {
    throw new Error(`Unrecognised expiry string format: "${expiry}"`);
  }

  const value = parseInt(match[1], 10);
  const unit = (match[2] || 'ms').toLowerCase();

  let ms = 0;
  switch (unit) {
    case 's':
      ms = value * 1000;
      break;
    case 'm':
      ms = value * 60 * 1000;
      break;
    case 'h':
      ms = value * 60 * 60 * 1000;
      break;
    case 'd':
      ms = value * 24 * 60 * 60 * 1000;
      break;
    case 'w':
      ms = value * 7 * 24 * 60 * 60 * 1000;
      break;
    case 'y':
      ms = value * 365 * 24 * 60 * 60 * 1000;
      break;
    default:
      ms = value;
  }

  return new Date(baseMs + ms);
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
  hashToken,
  calculateExpiryDate,
};
