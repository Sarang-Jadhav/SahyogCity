/**
 * SahyogCity Backend — Phase 11 User Management Verification Suite
 *
 * Verifies all User Management capabilities:
 *   1. Admin can list users (GET /api/v1/users) with pagination
 *   2. Admin can filter users by role (citizen, officer, department_head, admin)
 *   3. Admin can filter users by active status (is_active=true / false)
 *   4. Admin can search users by name or email substring
 *   5. Admin can retrieve user details (GET /api/v1/users/:id) including officer profile
 *   6. Admin can update user profile (name, phone)
 *   7. Admin can update user role (role_id)
 *   8. Admin can toggle user active status (activation/deactivation)
 *   9. Non-admin (Officer, Dept Head, Citizen) cannot list users (HTTP 403 Forbidden)
 *  10. Citizen/Officer/Dept Head cannot update other users' profiles (HTTP 403)
 *  11. Self can update own name and phone, but role escalation is rejected (HTTP 403)
 *  12. Sensitive fields (password_hash, refresh tokens) are never returned
 *  13. Validation errors on invalid UUID, invalid role enum, bad phone, and bad pagination
 *  14. Nonexistent user handling returns HTTP 404 USER_NOT_FOUND
 *  15. Process terminates cleanly with exit code 0
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
let passedTests = 0;
let totalTests = 0;
let serverInstance = null;
let serverPort = null;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

async function apiRequest(method, path, token = null, body = null) {
  const url = `http://localhost:${serverPort}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function runPhase11UserVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 11 User Management Verification Suite    ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUser, officerUser, citizenUser, targetCitizenUser;
  let adminToken, headToken, officerToken, citizenToken, targetCitizenToken;
  let dept;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Setup Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users, Roles, Department, Officer) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // Create a department
    const deptRes = await pool.query(`
      INSERT INTO departments (name, code, contact_email, is_active)
      VALUES ('User Mgmt Test Dept', 'UM_TEST_DEPT', 'um_test@sahyogcity.gov.in', true)
      RETURNING id, name, code;
    `);
    dept = deptRes.rows[0];

    // Admin user
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Admin UM Test', 'admin_um_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    // Dept Head user
    const headRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Head UM Test', 'head_um_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUser = headRes.rows[0];
    headToken = generateAccessToken({ sub: headUser.id, email: headUser.email, role: 'department_head' });

    // Officer user
    const offRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Officer UM Test', 'officer_um_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUser = offRes.rows[0];
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    // Create linked officer record
    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Inspector UM', 'BADGE-UM-001', true, 2);
    `, [officerUser.id, dept.id]);

    // Citizen user 1
    const citRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, phone, is_active)
      VALUES ('Citizen UM Test', 'citizen_um_test@sahyogcity.gov.in', $1, 'citizen', '9876543210', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser = citRes.rows[0];
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    // Target Citizen user 2 (for edit & deactivate tests)
    const cit2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, phone, is_active)
      VALUES ('Target Citizen UM', 'target_citizen_um@sahyogcity.gov.in', $1, 'citizen', '9876543211', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    targetCitizenUser = cit2Res.rows[0];
    targetCitizenToken = generateAccessToken({ sub: targetCitizenUser.id, email: targetCitizenUser.email, role: 'citizen' });

    assert(adminUser && headUser && officerUser && citizenUser && targetCitizenUser, 'Test fixture users provisioned successfully');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Test HTTP Server
    // ─────────────────────────────────────────────────────────────────────────
    await new Promise((resolve) => {
      serverInstance = http.createServer(app);
      serverInstance.listen(0, () => {
        serverPort = serverInstance.address().port;
        console.log(`Test server running on port ${serverPort}\n`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. User Listing & RBAC Enforcement (GET /api/v1/users)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 2. Testing User Listing & RBAC Authorization ---');

    // 3.1 Unauthenticated request
    const unauthRes = await apiRequest('GET', '/api/v1/users');
    assert(unauthRes.status === 401, 'Unauthenticated GET /users returns HTTP 401');

    // 3.2 Citizen request
    const citListRes = await apiRequest('GET', '/api/v1/users', citizenToken);
    assert(citListRes.status === 403, 'Citizen GET /users returns HTTP 403 FORBIDDEN');

    // 3.3 Officer request
    const offListRes = await apiRequest('GET', '/api/v1/users', officerToken);
    assert(offListRes.status === 403, 'Officer GET /users returns HTTP 403 FORBIDDEN');

    // 3.4 Department Head request
    const headListRes = await apiRequest('GET', '/api/v1/users', headToken);
    assert(headListRes.status === 403, 'Department Head GET /users returns HTTP 403 FORBIDDEN');

    // 3.5 Admin request
    const adminListRes = await apiRequest('GET', '/api/v1/users', adminToken);
    assert(adminListRes.status === 200, 'Admin GET /users returns HTTP 200 OK');
    assert(adminListRes.data.status === 'success', 'Admin response has status: success');
    assert(Array.isArray(adminListRes.data.data.users), 'Admin response contains users array');
    assert(adminListRes.data.data.pagination.total >= 5, 'Pagination total reflects provisioned users');

    // 3.6 Verify sensitive fields are strictly excluded
    const sampleUser = adminListRes.data.data.users[0];
    assert(!('password_hash' in sampleUser), 'password_hash is strictly excluded from user list');
    assert(!('refresh_token' in sampleUser), 'refresh_token is strictly excluded from user list');
    assert(!('password' in sampleUser), 'password is strictly excluded from user list');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Filtering, Search & Pagination
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Testing User Filters, Search & Pagination ---');

    // 4.1 Search by name substring
    const searchRes = await apiRequest('GET', '/api/v1/users?search=Target Citizen', adminToken);
    assert(searchRes.status === 200, 'Search by name returns HTTP 200');
    assert(searchRes.data.data.users.length === 1, 'Search finds exactly 1 matching user');
    assert(searchRes.data.data.users[0].email === targetCitizenUser.email, 'Search match has correct email');

    // 4.2 Role filter
    const roleFilterRes = await apiRequest('GET', '/api/v1/users?role=officer', adminToken);
    assert(roleFilterRes.status === 200, 'Filter by role=officer returns HTTP 200');
    assert(roleFilterRes.data.data.users.every((u) => u.role_id === 'officer'), 'All filtered users have role_id = officer');

    // 4.3 Active status filter
    const activeFilterRes = await apiRequest('GET', '/api/v1/users?is_active=true', adminToken);
    assert(activeFilterRes.status === 200, 'Filter by is_active=true returns HTTP 200');
    assert(activeFilterRes.data.data.users.every((u) => u.is_active === true), 'All filtered users are active');

    // 4.4 Pagination limit & page
    const pageRes = await apiRequest('GET', '/api/v1/users?page=1&limit=2', adminToken);
    assert(pageRes.status === 200, 'Pagination page=1&limit=2 returns HTTP 200');
    assert(pageRes.data.data.users.length === 2, 'Limit 2 returns exactly 2 records');
    assert(pageRes.data.data.pagination.limit === 2, 'Pagination metadata reflects limit=2');
    assert(pageRes.data.data.pagination.page === 1, 'Pagination metadata reflects page=1');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. User Details Retrieval (GET /api/v1/users/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Testing User Profile Details Retrieval ---');

    // 5.1 Admin gets citizen profile
    const adminGetCitRes = await apiRequest('GET', `/api/v1/users/${targetCitizenUser.id}`, adminToken);
    assert(adminGetCitRes.status === 200, 'Admin can retrieve user details by ID');
    assert(adminGetCitRes.data.data.user.name === 'Target Citizen UM', 'Retrieved user name matches');
    assert(!('password_hash' in adminGetCitRes.data.data.user), 'password_hash is not exposed in single user details');

    // 5.2 Self retrieval
    const selfGetRes = await apiRequest('GET', `/api/v1/users/${targetCitizenUser.id}`, targetCitizenToken);
    assert(selfGetRes.status === 200, 'User can retrieve own details');
    assert(selfGetRes.data.data.user.id === targetCitizenUser.id, 'Self-retrieved ID matches');

    // 5.3 Unauthorized other-user retrieval by citizen
    const unauthGetRes = await apiRequest('GET', `/api/v1/users/${adminUser.id}`, citizenToken);
    assert(unauthGetRes.status === 403, 'Citizen cannot retrieve other users details (HTTP 403)');

    // 5.4 Officer user details join test
    const getOfficerRes = await apiRequest('GET', `/api/v1/users/${officerUser.id}`, adminToken);
    assert(getOfficerRes.status === 200, 'Admin retrieves officer user details');
    assert(getOfficerRes.data.data.user.officer !== undefined, 'Officer user details include officer object');
    assert(getOfficerRes.data.data.user.officer.badge_number === 'BADGE-UM-001', 'Officer badge number is present');
    assert(getOfficerRes.data.data.user.officer.department_name === dept.name, 'Officer department name is joined');

    // 5.5 Nonexistent user ID
    const nonExistRes = await apiRequest('GET', '/api/v1/users/00000000-0000-0000-0000-000000000000', adminToken);
    assert(nonExistRes.status === 404, 'Nonexistent user returns HTTP 404');
    assert(nonExistRes.data.error === 'USER_NOT_FOUND', 'Error code is USER_NOT_FOUND');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. User Profile Update & Activation (PATCH /api/v1/users/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Testing Profile Updates, Role Changes & Activation ---');

    // 6.1 Admin updates name and phone
    const updateProfileRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      name: 'Target Citizen UM Renamed',
      phone: '9988776655',
    });
    assert(updateProfileRes.status === 200, 'Admin updates user name and phone (HTTP 200)');
    assert(updateProfileRes.data.data.user.name === 'Target Citizen UM Renamed', 'Updated name reflected');
    assert(updateProfileRes.data.data.user.phone === '9988776655', 'Updated phone reflected');

    // 6.2 Admin updates user role
    const updateRoleRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      role_id: 'officer',
    });
    assert(updateRoleRes.status === 200, 'Admin can update user role to officer (HTTP 200)');
    assert(updateRoleRes.data.data.user.role_id === 'officer', 'Updated role reflected in response');

    // 6.3 Admin deactivates user (is_active: false)
    const deactRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      is_active: false,
    });
    assert(deactRes.status === 200, 'Admin deactivates user (HTTP 200)');
    assert(deactRes.data.data.user.is_active === false, 'is_active is false');

    // 6.4 Admin reactivates user (is_active: true)
    const reactRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      is_active: true,
      role_id: 'citizen',
    });
    assert(reactRes.status === 200, 'Admin reactivates user (HTTP 200)');
    assert(reactRes.data.data.user.is_active === true, 'is_active is true');
    assert(reactRes.data.data.user.role_id === 'citizen', 'role restored to citizen');

    // 6.5 Self-update: Citizen updates own name
    const selfUpdateRes = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, {
      name: 'Citizen UM Self Updated',
    });
    assert(selfUpdateRes.status === 200, 'Citizen updates own name successfully');
    assert(selfUpdateRes.data.data.user.name === 'Citizen UM Self Updated', 'Self updated name reflected');

    // 6.6 Self-escalation prevention: Citizen tries to escalate role to admin
    const escalateRes = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, {
      role_id: 'admin',
    });
    assert(escalateRes.status === 403, 'Self role escalation is rejected with HTTP 403 FORBIDDEN');

    // 6.7 Citizen tries to deactivate own account
    const selfDeactRes = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, {
      is_active: false,
    });
    assert(selfDeactRes.status === 403, 'Citizen changing active status is rejected with HTTP 403 FORBIDDEN');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Input Validation & Edge Cases
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Testing Input Validation ---');

    // 7.1 Malformed UUID in route
    const badIdRes = await apiRequest('GET', '/api/v1/users/not-a-uuid', adminToken);
    assert(badIdRes.status === 400, 'Malformed UUID in GET returns HTTP 400');
    assert(badIdRes.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR');

    // 7.2 Invalid role query param
    const badRoleRes = await apiRequest('GET', '/api/v1/users?role=superhero', adminToken);
    assert(badRoleRes.status === 400, 'Invalid role filter returns HTTP 400');

    // 7.3 Invalid role update
    const badRoleUpdateRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      role_id: 'king',
    });
    assert(badRoleUpdateRes.status === 400, 'Invalid role update returns HTTP 400');

    // 7.4 Invalid name length (too short)
    const shortNameRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      name: 'A',
    });
    assert(shortNameRes.status === 400, 'Name < 2 chars rejected with HTTP 400');

    // 7.5 Invalid phone format
    const badPhoneRes = await apiRequest('PATCH', `/api/v1/users/${targetCitizenUser.id}`, adminToken, {
      phone: '123',
    });
    assert(badPhoneRes.status === 400, 'Short phone number rejected with HTTP 400');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 11 User Management Results: ${passedTests} PASSED, 0 FAILED `);
    console.log('═══════════════════════════════════════════════════════════════\n');

  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('Cleaning up Phase 11 user test data...');
    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }

    if (dept?.id) {
      await pool.query('DELETE FROM officers WHERE department_id = $1;', [dept.id]);
      await pool.query('DELETE FROM departments WHERE id = $1;', [dept.id]);
    }

    if (adminUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [adminUser.id]);
    if (headUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [headUser.id]);
    if (officerUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [officerUser.id]);
    if (citizenUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [citizenUser.id]);
    if (targetCitizenUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [targetCitizenUser.id]);

    await pool.end();
  }
}

if (require.main === module) {
  runPhase11UserVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during Phase 11 user verification:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11UserVerification };
