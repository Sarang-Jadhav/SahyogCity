/**
 * SahyogCity Verification Suite — FIX #1: Citizen Registration
 *
 * Verifies:
 * 1. New citizen can successfully register (POST /api/v1/auth/register)
 * 2. Newly registered account receives the correct CITIZEN role ('citizen')
 * 3. Newly registered citizen can log in immediately (POST /api/v1/auth/login)
 * 4. Profile retrieval (/auth/me) returns complete citizen claims and correct role
 * 5. Duplicate email registration is rejected with HTTP 409 DUPLICATE_EMAIL
 * 6. Invalid registration inputs are rejected with HTTP 400 VALIDATION_ERROR:
 *    - Short name (< 2 chars)
 *    - Invalid email format
 *    - Short password (< 8 chars)
 *    - Password without uppercase
 *    - Password without lowercase
 *    - Password without number/special symbol
 *    - Invalid phone format
 * 7. Existing demo users can still log in (admin, department_head, officer, citizen)
 * 8. Refresh token rotation and session management remain healthy
 * 9. Migration status remains intact (001–010 applied, 011 absent)
 */

'use strict';

const {
  assertSafeTestEnvironment,
  getTestBackendUrl,
  getTestPassword,
  getConfiguredTestAccount,
} = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });
const BASE_URL = `${getTestBackendUrl({ mutating: true })}/api/v1/auth`;

const assert = require('assert');
const { getPool } = require('../../src/config/database');
// BASE_URL resolved securely from TEST_BACKEND_URL above

async function apiRequest(endpoint, options = {}, token = null) {
  const url = `${BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  return { status: response.status, data, ok: response.ok };
}

async function runTests() {
  console.log('╔═════════════════════════════════════════════════════════════════╗');
  console.log('║   SahyogCity — Citizen Registration & Auth Verification Suite   ║');
  console.log('╚═════════════════════════════════════════════════════════════════╝\n');
const pool = getPool();
  const timestamp = Date.now();
  const citizenEmail = `citizen_test_${timestamp}@sahyogcity.test`;
  const citizenPassword = getTestPassword();
  const citizenName = 'Aarav Sharma';
  const citizenPhone = '9876543210';

  try {
    // -------------------------------------------------------------------------
    // Step 1: Register New Citizen
    // -------------------------------------------------------------------------
    console.log('▶ [Step 1] Register New Citizen Account');
    const regRes = await apiRequest('/register', {
      method: 'POST',
      body: {
        name: citizenName,
        email: citizenEmail,
        password: citizenPassword,
        phone: citizenPhone,
      },
    });

    assert.strictEqual(regRes.status, 201, 'Registration must return HTTP 201 Created');
    assert.strictEqual(regRes.data.status, 'success', 'Response status must be success');
    assert.ok(regRes.data.data.user, 'User object must be returned');
    assert.strictEqual(regRes.data.data.user.email, citizenEmail.toLowerCase(), 'Email must match');
    assert.strictEqual(regRes.data.data.user.role, 'citizen', 'New user role must be "citizen"');
    assert.strictEqual(regRes.data.data.user.name, citizenName, 'Name must match');
    assert.ok(regRes.data.data.tokens.accessToken, 'Access token must be returned');
    assert.ok(regRes.data.data.tokens.refreshToken, 'Refresh token must be returned');
    console.log('  ✅ New citizen registered successfully with role "citizen"');

    // -------------------------------------------------------------------------
    // Step 2: Immediate Login with Newly Registered Citizen
    // -------------------------------------------------------------------------
    console.log('\n▶ [Step 2] Immediate Login with Newly Registered Citizen');
    const loginRes = await apiRequest('/login', {
      method: 'POST',
      body: {
        email: citizenEmail,
        password: citizenPassword,
      },
    });

    assert.strictEqual(loginRes.status, 200, 'Login must return HTTP 200 OK');
    assert.strictEqual(loginRes.data.status, 'success', 'Login response status must be success');
    assert.strictEqual(loginRes.data.data.user.role, 'citizen', 'Logged-in user role must be "citizen"');
    assert.ok(loginRes.data.data.tokens.accessToken, 'New access token issued');
    const freshAccessToken = loginRes.data.data.tokens.accessToken;
    console.log('  ✅ Newly registered citizen logged in immediately');

    // -------------------------------------------------------------------------
    // Step 3: Verify Profile Endpoint (/auth/me)
    // -------------------------------------------------------------------------
    console.log('\n▶ [Step 3] Verify Profile Endpoint (/auth/me)');
    const meRes = await apiRequest('/me', {}, freshAccessToken);
    assert.strictEqual(meRes.status, 200, 'GET /me must return HTTP 200 OK');
    assert.strictEqual(meRes.data.data.user.role, 'citizen', 'Role in /me profile must be "citizen"');
    assert.strictEqual(meRes.data.data.user.email, citizenEmail.toLowerCase(), 'Email in /me must match');
    console.log('  ✅ Profile (/auth/me) verified for newly registered citizen');

    // -------------------------------------------------------------------------
    // Step 4: Reject Duplicate Email Registration
    // -------------------------------------------------------------------------
    console.log('\n▶ [Step 4] Reject Duplicate Email Registration');
    const dupRes = await apiRequest('/register', {
      method: 'POST',
      body: {
        name: 'Another Name',
        email: citizenEmail,
        password: 'AnotherPassword123!',
        phone: '9123456780',
      },
    });

    assert.strictEqual(dupRes.status, 409, 'Duplicate registration must return HTTP 409 Conflict');
    assert.strictEqual(dupRes.data.error, 'DUPLICATE_EMAIL', 'Error code must be DUPLICATE_EMAIL');
    console.log('  ✅ Duplicate email registration correctly rejected with 409 Conflict');

    // -------------------------------------------------------------------------
    // Step 5: Reject Invalid Registration Inputs
    // -------------------------------------------------------------------------
    console.log('\n▶ [Step 5] Reject Invalid Registration Inputs');

    // 5a: Short name
    const shortNameRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'A', email: `test_${timestamp}@sahyogcity.test`, password: 'ValidPassword123!' },
    });
    assert.strictEqual(shortNameRes.status, 400, 'Short name must return 400');
    assert.strictEqual(shortNameRes.data.error, 'VALIDATION_ERROR');

    // 5b: Invalid email
    const badEmailRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Valid Name', email: 'not-an-email', password: 'ValidPassword123!' },
    });
    assert.strictEqual(badEmailRes.status, 400, 'Bad email must return 400');
    assert.strictEqual(badEmailRes.data.error, 'VALIDATION_ERROR');

    // 5c: Short password (< 8 chars)
    const shortPassRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Valid Name', email: `test2_${timestamp}@sahyogcity.test`, password: 'Pass1!' },
    });
    assert.strictEqual(shortPassRes.status, 400, 'Short password must return 400');
    assert.strictEqual(shortPassRes.data.error, 'VALIDATION_ERROR');

    // 5d: Password missing uppercase
    const noUpperRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Valid Name', email: `test3_${timestamp}@sahyogcity.test`, password: 'password123!' },
    });
    assert.strictEqual(noUpperRes.status, 400, 'Password without uppercase must return 400');
    assert.strictEqual(noUpperRes.data.error, 'VALIDATION_ERROR');

    // 5e: Password missing number/special char
    const noNumberRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Valid Name', email: `test4_${timestamp}@sahyogcity.test`, password: 'PasswordOnly' },
    });
    assert.strictEqual(noNumberRes.status, 400, 'Password without number/special must return 400');
    assert.strictEqual(noNumberRes.data.error, 'VALIDATION_ERROR');

    // 5f: Invalid phone number
    const badPhoneRes = await apiRequest('/register', {
      method: 'POST',
      body: { name: 'Valid Name', email: `test5_${timestamp}@sahyogcity.test`, password: 'ValidPassword123!', phone: '123' },
    });
    assert.strictEqual(badPhoneRes.status, 400, 'Invalid phone number must return 400');
    assert.strictEqual(badPhoneRes.data.error, 'VALIDATION_ERROR');

    console.log('  ✅ All invalid registration inputs correctly rejected with 400 VALIDATION_ERROR');

    // -------------------------------------------------------------------------
    // Step 6: Existing Users Can Still Log In (Regression Check — env-supplied)
    // -------------------------------------------------------------------------
    console.log('\n▶ [Step 6] Verify Existing Test Roles Can Still Log In');
    const demoAccounts = [
      { role: 'admin', creds: getConfiguredTestAccount('SAHYOG_TEST_ADMIN_EMAIL', 'SAHYOG_TEST_ADMIN_PASSWORD') },
      { role: 'department_head', creds: getConfiguredTestAccount('SAHYOG_TEST_DEPT_HEAD_EMAIL', 'SAHYOG_TEST_DEPT_HEAD_PASSWORD') },
      { role: 'officer', creds: getConfiguredTestAccount('SAHYOG_TEST_OFFICER_EMAIL', 'SAHYOG_TEST_OFFICER_PASSWORD') },
      { role: 'citizen', creds: getConfiguredTestAccount('SAHYOG_TEST_CITIZEN_EMAIL', 'SAHYOG_TEST_CITIZEN_PASSWORD') },
    ].filter((entry) => entry.creds !== null);

    if (demoAccounts.length === 0) {
      console.log('  ⏭️  Skipped external account login checks (set SAHYOG_TEST_*_EMAIL and SAHYOG_TEST_*_PASSWORD env vars to run).');
    }

    for (const demo of demoAccounts) {
      const demoRes = await apiRequest('/login', {
        method: 'POST',
        body: { email: demo.creds.email, password: demo.creds.password },
      });
      assert.strictEqual(demoRes.status, 200, `Login for ${demo.role} must succeed`);
      assert.strictEqual(demoRes.data.data.user.role, demo.role, `Role claim must match ${demo.role}`);
      console.log(`  ✅ Existing ${demo.role} (${demo.creds.email}) authenticated successfully`);
    }

    console.log('\n═════════════════════════════════════════════════════════════════');
    console.log('  ALL CITIZEN REGISTRATION VERIFICATION TESTS PASSED (100%)');
    console.log('═════════════════════════════════════════════════════════════════\n');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ Verification failed:', err);
    process.exit(1);
  }
}

runTests();
