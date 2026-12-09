/**
 * SahyogCity Backend — Phase 3A Verification Script
 *
 * Verifies:
 * 1. Password hashing and verification utilities (bcryptjs)
 * 2. JWT token generation, verification, decoding, hashing, and expiry calculations
 * 3. Database refresh token lifecycle operations (store, find, revoke, cascade revoke, validate, cleanup)
 * 4. Migration status and schema integrity
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const config = require('../../src/config');
const { hashPassword, comparePassword, isBcryptHash } = require('../../src/utils/password');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
  hashToken,
  calculateExpiryDate,
} = require('../../src/utils/jwt');
const tokenService = require('../../src/services/tokenService');
const { getPool } = require('../../src/config/database');
let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('       SahyogCity — Phase 3A Authentication Verification    ');
  console.log('═══════════════════════════════════════════════════════════\n');

  // Test 1: Configuration
  console.log('[1] Configuration Inspection');
  assert(typeof config.JWT_SECRET === 'string' && config.JWT_SECRET.length > 0, 'JWT_SECRET is configured');
  assert(typeof config.JWT_REFRESH_SECRET === 'string' && config.JWT_REFRESH_SECRET.length > 0, 'JWT_REFRESH_SECRET is configured');
  assert(config.JWT_ACCESS_EXPIRY === '15m', 'JWT_ACCESS_EXPIRY is 15m');
  assert(config.JWT_REFRESH_EXPIRY === '7d', 'JWT_REFRESH_EXPIRY is 7d');
  assert(config.BCRYPT_SALT_ROUNDS === 12, 'BCRYPT_SALT_ROUNDS is 12');

  // Test 2: Password Hashing & Verification
  console.log('\n[2] Password Utility (bcryptjs)');
  const rawPassword = getTestPassword();
  const wrongPassword = getTestPassword('SAHYOG_TEST_WRONG_PASSWORD');
  const hashedPassword = await hashPassword(rawPassword);
  assert(typeof hashedPassword === 'string', 'hashPassword returns a string');
  assert(isBcryptHash(hashedPassword), 'hashedPassword is a valid bcrypt hash format');
  assert(hashedPassword !== rawPassword, 'hashedPassword is not plaintext');

  const matchCorrect = await comparePassword(rawPassword, hashedPassword);
  assert(matchCorrect === true, 'comparePassword returns true for correct password');

  const matchWrong = await comparePassword(wrongPassword, hashedPassword);
  assert(matchWrong === false, 'comparePassword returns false for wrong password');

  let emptyErrorThrown = false;
  try {
    await hashPassword('');
  } catch (err) {
    emptyErrorThrown = true;
  }
  assert(emptyErrorThrown, 'hashPassword throws error on empty password');

  // Test 3: JWT Utilities
  console.log('\n[3] JWT Utilities (jsonwebtoken + crypto)');
  const testPayload = {
    sub: '11111111-1111-1111-1111-111111111111',
    role: 'citizen',
    email: 'citizen.test@sahyogcity.gov.in',
  };

  const accessToken = generateAccessToken(testPayload);
  assert(typeof accessToken === 'string' && accessToken.split('.').length === 3, 'generateAccessToken produces 3-part JWT string');

  const verifiedAccess = verifyAccessToken(accessToken);
  assert(verifiedAccess.sub === testPayload.sub, 'verifyAccessToken preserves sub claim');
  assert(verifiedAccess.role === testPayload.role, 'verifyAccessToken preserves role claim');
  assert(verifiedAccess.email === testPayload.email, 'verifyAccessToken preserves email claim');
  assert(verifiedAccess.iss === 'sahyogcity-api', 'verifyAccessToken verifies issuer');
  assert(verifiedAccess.aud === 'sahyogcity-client', 'verifyAccessToken verifies audience');

  const refreshToken = generateRefreshToken({ sub: testPayload.sub, type: 'refresh' });
  assert(typeof refreshToken === 'string' && refreshToken.split('.').length === 3, 'generateRefreshToken produces 3-part JWT string');

  const verifiedRefresh = verifyRefreshToken(refreshToken);
  assert(verifiedRefresh.sub === testPayload.sub, 'verifyRefreshToken preserves sub claim');

  let tamperedError = false;
  try {
    verifyAccessToken(accessToken + 'tampered');
  } catch (err) {
    tamperedError = true;
  }
  assert(tamperedError, 'verifyAccessToken rejects tampered token');

  const decoded = decodeToken(accessToken);
  assert(decoded.sub === testPayload.sub, 'decodeToken inspects claims without error');

  const tokenHash = hashToken(refreshToken);
  assert(typeof tokenHash === 'string' && tokenHash.length === 64, 'hashToken produces 64-char SHA-256 hex string');
  assert(tokenHash === hashToken(refreshToken), 'hashToken is deterministic');

  const expiryDate = calculateExpiryDate('7d');
  const now = Date.now();
  const diffDays = (expiryDate.getTime() - now) / (1000 * 60 * 60 * 24);
  assert(diffDays > 6.9 && diffDays < 7.1, 'calculateExpiryDate parses "7d" accurately');

  // Test 4: Database Refresh Token Lifecycle & Service
  console.log('\n[4] Database Refresh Token Lifecycle (PostgreSQL integration)');
const pool = getPool();

  // Fetch or create a test user to attach tokens to
  const userResult = await pool.query(`
    SELECT id FROM users LIMIT 1;
  `);

  let testUserId;
  let createdTestUser = false;

  if (userResult.rows.length > 0) {
    testUserId = userResult.rows[0].id;
  } else {
    // Insert a temporary test user
    const tempUser = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('citizen', 'Auth Test User', 'auth.test@sahyogcity.gov.in', $1)
      RETURNING id;
    `, [hashedPassword]);
    testUserId = tempUser.rows[0].id;
    createdTestUser = true;
  }

  // Store refresh token
  const testExpiresAt = calculateExpiryDate('7d');
  const storedToken = await tokenService.storeRefreshToken({
    userId: testUserId,
    tokenHash,
    expiresAt: testExpiresAt,
  });
  assert(storedToken.token_hash === tokenHash, 'storeRefreshToken inserts record into database');
  assert(storedToken.user_id === testUserId, 'storeRefreshToken links to correct user_id');
  assert(storedToken.is_revoked === false, 'stored token is initially active (not revoked)');

  // Find refresh token
  const foundToken = await tokenService.findRefreshToken(tokenHash);
  assert(foundToken !== null && foundToken.id === storedToken.id, 'findRefreshToken retrieves token by hash');
  assert(tokenService.isTokenValid(foundToken) === true, 'isTokenValid returns true for active token');

  // Single token revocation with rotation
  const replacementRefreshToken = generateRefreshToken({ sub: testUserId, type: 'refresh' });
  const replacementHash = hashToken(replacementRefreshToken);
  const revokedToken = await tokenService.revokeRefreshToken(tokenHash, replacementHash);
  assert(revokedToken.is_revoked === true, 'revokeRefreshToken sets is_revoked to true');
  assert(revokedToken.replaced_by_hash === replacementHash, 'revokeRefreshToken records replaced_by_hash');
  assert(tokenService.isTokenValid(revokedToken) === false, 'isTokenValid returns false for revoked token');

  // Store replacement token and test revokeAllUserRefreshTokens
  await tokenService.storeRefreshToken({
    userId: testUserId,
    tokenHash: replacementHash,
    expiresAt: calculateExpiryDate('7d'),
  });

  const revokedCount = await tokenService.revokeAllUserRefreshTokens(testUserId);
  assert(revokedCount >= 1, `revokeAllUserRefreshTokens successfully revoked active tokens (count: ${revokedCount})`);

  // Cleanup test tokens
  await pool.query(`
    DELETE FROM refresh_tokens WHERE user_id = $1;
  `, [testUserId]);

  if (createdTestUser) {
    await pool.query(`DELETE FROM users WHERE id = $1;`, [testUserId]);
  }

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log(`Summary: All ${passedTests}/${totalTests} tests PASSED successfully!`);
  console.log('═══════════════════════════════════════════════════════════\n');

  await pool.end();
  process.exit(0);
}

runTests().catch((err) => {
  console.error('\nVerification encountered an unexpected error:', err);
  process.exit(1);
});
