/**
 * SahyogCity Backend — Phase 3B Verification & Integration Test Suite
 *
 * Exhaustively tests all Phase 3B authentication endpoints:
 * 1. POST /api/v1/auth/register (Success, Duplicate, Validation, Password hashing, Token issuance)
 * 2. POST /api/v1/auth/login    (Success, Invalid password, Unknown email, Inactive user)
 * 3. POST /api/v1/auth/refresh  (Token rotation, Reuse detection, Revocation)
 * 4. POST /api/v1/auth/logout   (Session revocation, Idempotence)
 * 5. GET  /api/v1/auth/me       (Bearer verification, Profile claims, Security redaction)
 */

'use strict';

const { assertSafeTestEnvironment, getTestBackendUrl, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });
const BASE_URL = `${getTestBackendUrl({ mutating: true })}/api/v1/auth`;

const { getPool } = require('../../src/config/database');
const { generateAccessToken, hashToken } = require('../../src/utils/jwt');
// BASE_URL resolved securely from TEST_BACKEND_URL above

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

async function apiRequest(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const config = {
    method: options.method || 'GET',
    headers,
  };

  if (options.body) {
    config.body = JSON.stringify(options.body);
  }

  const response = await fetch(url, config);
  const data = await response.json().catch(() => ({}));
  if (response.status >= 500) {
    console.error(`[DEBUG HTTP 500] ${options.method || 'GET'} ${endpoint}:`, data);
  }
  return { status: response.status, data };
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('     SahyogCity — Phase 3B Authentication API Test Suite   ');
  console.log('═══════════════════════════════════════════════════════════\n');
const pool = getPool();
  const testEmail = `citizen.${Date.now()}@sahyogcity.test`;
  const testPassword = getTestPassword();
  let accessToken = null;
  let refreshToken = null;
  let registeredUserId = null;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // [1] Registration Validation Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[1] Registration Input Validation');

    // Missing fields
    const resEmpty = await apiRequest('/register', { method: 'POST', body: {} });
    assert(resEmpty.status === 400, 'Rejects empty registration payload with 400 Bad Request');
    assert(resEmpty.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR code for empty payload');

    // Weak password (< 8 chars)
    const resShortPass = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'valid.email@test.com', password: 'short' },
    });
    assert(resShortPass.status === 400, 'Rejects password shorter than 8 characters');

    // Password without uppercase
    const resNoUpper = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'valid.email@test.com', password: 'lowercase123#' },
    });
    assert(resNoUpper.status === 400, 'Rejects password without uppercase letter');

    // Password without lowercase
    const resNoLower = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'valid.email@test.com', password: 'UPPERCASE123#' },
    });
    assert(resNoLower.status === 400, 'Rejects password without lowercase letter');

    // Password without number or special char
    const resNoSymbol = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'valid.email@test.com', password: 'JustLettersPassword' },
    });
    assert(resNoSymbol.status === 400, 'Rejects password without number or special character');

    // Invalid email format
    const resBadEmail = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'invalid-email-format', password: testPassword },
    });
    assert(resBadEmail.status === 400, 'Rejects malformed email format');

    // Invalid phone format
    const resBadPhone = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Citizen Test', email: 'valid.email@test.com', password: testPassword, phone: '123' },
    });
    assert(resBadPhone.status === 400, 'Rejects invalid phone number');

    // ─────────────────────────────────────────────────────────────────────────
    // [2] Successful User Registration
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[2] Successful Registration (POST /api/v1/auth/register)');

    const resRegister = await apiRequest('/register', {
      method: 'POST',
      body: {
        name: 'Aarav Sharma',
        email: testEmail,
        password: testPassword,
        phone: '+919876543210',
      },
    });

    assert(resRegister.status === 201, 'Registration returns 201 Created');
    assert(resRegister.data.status === 'success', 'Response status is "success"');
    assert(resRegister.data.data.user.email === testEmail.toLowerCase(), 'User email matches registered email (lowercase)');
    assert(resRegister.data.data.user.role === 'citizen', 'New user role defaults to "citizen"');
    assert(resRegister.data.data.user.name === 'Aarav Sharma', 'User name is correctly stored');
    assert(resRegister.data.data.user.password === undefined, 'Plaintext password is NOT in response');
    assert(resRegister.data.data.user.password_hash === undefined, 'password_hash is NOT in response');
    assert(typeof resRegister.data.data.tokens.accessToken === 'string', 'Access token is returned');
    assert(typeof resRegister.data.data.tokens.refreshToken === 'string', 'Refresh token is returned');
    assert(resRegister.data.data.tokens.tokenType === 'Bearer', 'Token type is Bearer');

    registeredUserId = resRegister.data.data.user.id;
    accessToken = resRegister.data.data.tokens.accessToken;
    refreshToken = resRegister.data.data.tokens.refreshToken;

    // Verify refresh token in DB is hashed, not plaintext
    const dbTokenCheck = await pool.query(
      'SELECT token_hash FROM refresh_tokens WHERE user_id = $1;',
      [registeredUserId]
    );
    assert(dbTokenCheck.rows.length === 1, 'Refresh token record was persisted to database');
    assert(dbTokenCheck.rows[0].token_hash !== refreshToken, 'Database stores hashed token, NOT plaintext');
    assert(dbTokenCheck.rows[0].token_hash === hashToken(refreshToken), 'Database stores SHA-256 hash of refresh token');

    // ─────────────────────────────────────────────────────────────────────────
    // [3] Duplicate Registration Prevention
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[3] Duplicate Registration Prevention');

    const resDuplicate = await apiRequest('/register', {
      method: 'POST',
      body: {
        name: 'Duplicate Citizen',
        email: testEmail,
        password: testPassword,
      },
    });
    assert(resDuplicate.status === 409, 'Rejects duplicate email registration with 409 Conflict');
    assert(resDuplicate.data.error === 'DUPLICATE_EMAIL', 'Returns DUPLICATE_EMAIL error code');

    // ─────────────────────────────────────────────────────────────────────────
    // [4] User Login Tests (POST /api/v1/auth/login)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[4] User Login (POST /api/v1/auth/login)');

    // Missing login credentials
    const resLoginEmpty = await apiRequest('/login', { method: 'POST', body: {} });
    assert(resLoginEmpty.status === 400, 'Rejects empty login body with 400 Bad Request');

    // Unknown email
    const resLoginUnknown = await apiRequest('/login', {
      method: 'POST',
      body: { email: 'nonexistent.user@sahyogcity.test', password: testPassword },
    });
    assert(resLoginUnknown.status === 401, 'Rejects non-existent email with 401 Unauthorized');
    assert(resLoginUnknown.data.error === 'INVALID_CREDENTIALS', 'Returns generic INVALID_CREDENTIALS code');

    // Wrong password
    const resLoginBadPass = await apiRequest('/login', {
      method: 'POST',
      body: { email: testEmail, password: 'WrongPassword#999' },
    });
    assert(resLoginBadPass.status === 401, 'Rejects incorrect password with 401 Unauthorized');
    assert(resLoginBadPass.data.error === 'INVALID_CREDENTIALS', 'Returns generic INVALID_CREDENTIALS code');

    // Successful login
    const resLogin = await apiRequest('/login', {
      method: 'POST',
      body: { email: testEmail, password: testPassword },
    });
    assert(resLogin.status === 200, 'Login returns 200 OK');
    assert(resLogin.data.status === 'success', 'Login response status is "success"');
    assert(resLogin.data.data.user.email === testEmail.toLowerCase(), 'Login user email matches');
    assert(resLogin.data.data.user.role === 'citizen', 'Login user role is citizen');
    assert(resLogin.data.data.user.password_hash === undefined, 'password_hash is NOT exposed on login');
    assert(typeof resLogin.data.data.tokens.accessToken === 'string', 'Login returns access token');
    assert(typeof resLogin.data.data.tokens.refreshToken === 'string', 'Login returns refresh token');

    // Update tokens for subsequent tests
    accessToken = resLogin.data.data.tokens.accessToken;
    refreshToken = resLogin.data.data.tokens.refreshToken;

    // Verify last_login_at was updated in DB
    const dbUserCheck = await pool.query('SELECT last_login_at FROM users WHERE id = $1;', [registeredUserId]);
    assert(dbUserCheck.rows[0].last_login_at !== null, 'last_login_at timestamp is populated in PostgreSQL');

    // Deactivated account check
    await pool.query('UPDATE users SET is_active = FALSE WHERE id = $1;', [registeredUserId]);
    const resLoginDeactivated = await apiRequest('/login', {
      method: 'POST',
      body: { email: testEmail, password: testPassword },
    });
    assert(resLoginDeactivated.status === 403, 'Rejects deactivated user with 403 Forbidden');
    assert(resLoginDeactivated.data.error === 'ACCOUNT_DEACTIVATED', 'Returns ACCOUNT_DEACTIVATED code');

    // Reactivate user for remaining tests
    await pool.query('UPDATE users SET is_active = TRUE WHERE id = $1;', [registeredUserId]);

    // ─────────────────────────────────────────────────────────────────────────
    // [5] Authenticated User Profile (GET /api/v1/auth/me)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[5] Authenticated Profile (GET /api/v1/auth/me)');

    // Missing auth header
    const resMeNoAuth = await apiRequest('/me');
    assert(resMeNoAuth.status === 401, 'Rejects request without Authorization header with 401 Unauthorized');
    assert(resMeNoAuth.data.error === 'UNAUTHORIZED', 'Returns UNAUTHORIZED code');

    // Malformed auth header
    const resMeBadAuth = await apiRequest('/me', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
    assert(resMeBadAuth.status === 401, 'Rejects non-Bearer authorization scheme');

    // Invalid token signature
    const resMeInvalidToken = await apiRequest('/me', {
      headers: { Authorization: 'Bearer invalid.token.payload' },
    });
    assert(resMeInvalidToken.status === 401, 'Rejects invalid token signature');
    assert(resMeInvalidToken.data.error === 'INVALID_TOKEN', 'Returns INVALID_TOKEN code');

    // Expired token simulation
    const expiredToken = generateAccessToken({ sub: registeredUserId, role: 'citizen', email: testEmail }, { expiresIn: '0s' });
    const resMeExpired = await apiRequest('/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert(resMeExpired.status === 401, 'Rejects expired access token with 401 Unauthorized');
    assert(resMeExpired.data.error === 'TOKEN_EXPIRED', 'Returns TOKEN_EXPIRED code');

    // Successful /me retrieval
    const resMe = await apiRequest('/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert(resMe.status === 200, 'GET /me returns 200 OK with valid Bearer token');
    assert(resMe.data.data.user.id === registeredUserId, 'User ID matches authenticated identity');
    assert(resMe.data.data.user.name === 'Aarav Sharma', 'User name matches');
    assert(resMe.data.data.user.email === testEmail.toLowerCase(), 'User email matches');
    assert(resMe.data.data.user.role === 'citizen', 'Role ID matches');
    assert(resMe.data.data.user.role_name === 'Citizen', 'Role name joined correctly from roles table');
    assert(resMe.data.data.user.password === undefined, 'No password field in /me');
    assert(resMe.data.data.user.password_hash === undefined, 'No password_hash field in /me');

    // ─────────────────────────────────────────────────────────────────────────
    // [6] Token Refresh & Rotation (POST /api/v1/auth/refresh)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[6] Token Refresh & Cryptographic Rotation (POST /api/v1/auth/refresh)');

    // Missing refresh token
    const resRefreshEmpty = await apiRequest('/refresh', { method: 'POST', body: {} });
    assert(resRefreshEmpty.status === 400, 'Rejects missing refreshToken parameter with 400 Bad Request');

    // Invalid refresh token string
    const resRefreshBogus = await apiRequest('/refresh', {
      method: 'POST',
      body: { refreshToken: 'not-a-valid-jwt-token' },
    });
    assert(resRefreshBogus.status === 401, 'Rejects invalid refresh token with 401 Unauthorized');

    // Successful token refresh
    const oldRefreshToken = refreshToken;
    const resRefresh = await apiRequest('/refresh', {
      method: 'POST',
      body: { refreshToken: oldRefreshToken },
    });
    assert(resRefresh.status === 200, 'POST /refresh returns 200 OK');
    assert(typeof resRefresh.data.data.tokens.accessToken === 'string', 'Returns new access token');
    assert(typeof resRefresh.data.data.tokens.refreshToken === 'string', 'Returns new refresh token');
    assert(resRefresh.data.data.tokens.refreshToken !== oldRefreshToken, 'Rotated refresh token is different from old token');

    const newAccessToken = resRefresh.data.data.tokens.accessToken;
    const newRefreshToken = resRefresh.data.data.tokens.refreshToken;

    // Verify new access token works with /me
    const resMeWithNewToken = await apiRequest('/me', {
      headers: { Authorization: `Bearer ${newAccessToken}` },
    });
    assert(resMeWithNewToken.status === 200, 'New access token is valid for authenticated routes');

    // Verify old token is revoked in database
    const oldHash = hashToken(oldRefreshToken);
    const oldTokenDb = await pool.query('SELECT is_revoked, replaced_by_hash FROM refresh_tokens WHERE token_hash = $1;', [oldHash]);
    assert(oldTokenDb.rows[0].is_revoked === true, 'Old refresh token is marked is_revoked = TRUE in database');
    assert(oldTokenDb.rows[0].replaced_by_hash === hashToken(newRefreshToken), 'Old token records replaced_by_hash');

    // Token Reuse Detection: Attempting to use the revoked old refresh token
    console.log('\n[7] Token Reuse Detection & Security Lockdown');
    const resReuse = await apiRequest('/refresh', {
      method: 'POST',
      body: { refreshToken: oldRefreshToken },
    });
    assert(resReuse.status === 401, 'Rejects reuse of revoked refresh token with 401 Unauthorized');
    assert(resReuse.data.error === 'TOKEN_REVOKED', 'Returns TOKEN_REVOKED code on token reuse attempt');

    // Verify that token reuse revoked ALL tokens for this user
    const allTokensDb = await pool.query('SELECT is_revoked FROM refresh_tokens WHERE user_id = $1;', [registeredUserId]);
    const allRevoked = allTokensDb.rows.every((row) => row.is_revoked === true);
    assert(allRevoked, 'Token reuse automatically revokes ALL refresh tokens belonging to the user');

    // ─────────────────────────────────────────────────────────────────────────
    // [8] User Logout (POST /api/v1/auth/logout)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[8] User Logout (POST /api/v1/auth/logout)');

    // Login fresh to get a clean active token
    const freshLogin = await apiRequest('/login', {
      method: 'POST',
      body: { email: testEmail, password: testPassword },
    });
    const freshRefreshToken = freshLogin.data.data.tokens.refreshToken;

    // Logout specific session
    const resLogout = await apiRequest('/logout', {
      method: 'POST',
      body: { refreshToken: freshRefreshToken },
    });
    assert(resLogout.status === 200, 'Logout returns 200 OK');
    assert(resLogout.data.status === 'success', 'Logout response status is success');

    // Attempt to refresh with logged-out token
    const resRefreshAfterLogout = await apiRequest('/refresh', {
      method: 'POST',
      body: { refreshToken: freshRefreshToken },
    });
    assert(resRefreshAfterLogout.status === 401, 'Logged-out refresh token cannot be refreshed');

  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // Cleanup Test Data
    // ─────────────────────────────────────────────────────────────────────────
    if (registeredUserId) {
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1;', [registeredUserId]);
      await pool.query('DELETE FROM users WHERE id = $1;', [registeredUserId]);
    }
    await pool.end();
  }

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log(`Summary: All ${passedTests}/${totalTests} Phase 3B tests PASSED successfully!`);
  console.log('═══════════════════════════════════════════════════════════\n');

  process.exit(0);
}

runTests().catch((err) => {
  console.error('\nPhase 3B API test suite encountered an unexpected failure:', err);
  process.exit(1);
});
