/**
 * SahyogCity Backend — Password Hashing & Verification Utilities
 *
 * Implements bcryptjs-based asynchronous password hashing and verification.
 * Adheres strictly to security rule: Passwords must NEVER be stored in plaintext.
 * Uses configurable salt rounds (default: 12) from application config.
 */

'use strict';

const bcrypt = require('bcryptjs');
const config = require('../config');

/**
 * Regex for standard bcrypt hash validation:
 * Supports $2a$, $2b$, $2y$ prefixes with cost factor 04-31 and 53 base64 characters.
 */
const BCRYPT_HASH_REGEX = /^\$2[aby]?\$\d{2}\$[./A-Za-z0-9]{53}$/;

/**
 * Hashes a plaintext password asynchronously.
 *
 * @param {string} plaintext - The plaintext password to hash.
 * @param {number} [saltRounds] - Optional override for salt rounds.
 * @returns {Promise<string>} The generated bcrypt hash.
 * @throws {Error} If plaintext is invalid or empty.
 */
async function hashPassword(plaintext, saltRounds = config.BCRYPT_SALT_ROUNDS) {
  if (typeof plaintext !== 'string' || plaintext.trim().length === 0) {
    throw new Error('Password must be a non-empty string.');
  }

  if (typeof saltRounds !== 'number' || saltRounds < 4 || saltRounds > 31) {
    throw new Error('Salt rounds must be a number between 4 and 31.');
  }

  const salt = await bcrypt.genSalt(saltRounds);
  return bcrypt.hash(plaintext, salt);
}

/**
 * Compares a plaintext password against a stored bcrypt hash.
 *
 * @param {string} plaintext - The plaintext password to check.
 * @param {string} hash - The stored bcrypt hash.
 * @returns {Promise<boolean>} True if password matches the hash, false otherwise.
 * @throws {Error} If arguments are invalid.
 */
async function comparePassword(plaintext, hash) {
  if (typeof plaintext !== 'string' || typeof hash !== 'string') {
    return false;
  }

  if (plaintext.trim().length === 0 || hash.trim().length === 0) {
    return false;
  }

  return bcrypt.compare(plaintext, hash);
}

/**
 * Checks whether a given string is a valid bcrypt hash format.
 *
 * @param {string} hash - String to validate.
 * @returns {boolean} True if string is a valid bcrypt hash format.
 */
function isBcryptHash(hash) {
  if (typeof hash !== 'string') {
    return false;
  }
  return BCRYPT_HASH_REGEX.test(hash);
}

module.exports = {
  hashPassword,
  comparePassword,
  isBcryptHash,
};
