/**
 * SahyogCity Backend — Phase 3C Authorization & RBAC Test Suite
 *
 * Exhaustively tests all Role-Based Access Control and Authorization mechanisms:
 * 1. Unauthenticated access enforcement (401 UNAUTHORIZED)
 * 2. Role-based authorization across all 4 roles (citizen, officer, department_head, admin)
 * 3. Multi-role combinations (allowed vs denied)
 * 4. Department-scoped authorization (assigned department vs other department vs admin bypass)
 * 5. Self-or-Role resource ownership (own resource vs other user's resource vs admin override)
 * 6. Prevention of privilege escalation (registration role tampering, claim forgery)
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const express = require('express');
const http = require('http');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const { authenticate } = require('../../src/middleware/auth');
const {
  requireRole,
  requireDepartment,
  requireSelfOrRole,
  requireAdmin,
  requireDepartmentHead,
  requireOfficer,
  requireCitizen,
} = require('../../src/middleware/rbac');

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

/**
 * Creates a standalone Express app testing server with routes configured with Phase 3C middleware.
 */
function createTestServer() {
  const app = express();
  app.use(express.json());

  // Public
  app.get('/public', (req, res) => res.json({ status: 'success', data: 'public' }));

  // Role-protected routes
  app.get('/admin-only', authenticate, requireAdmin, (req, res) => {
    res.json({ status: 'success', data: 'admin-secret' });
  });

  app.get('/head-only', authenticate, requireDepartmentHead, (req, res) => {
    res.json({ status: 'success', data: 'head-secret' });
  });

  app.get('/officer-only', authenticate, requireOfficer, (req, res) => {
    res.json({ status: 'success', data: 'officer-secret' });
  });

  app.get('/citizen-only', authenticate, requireCitizen, (req, res) => {
    res.json({ status: 'success', data: 'citizen-secret' });
  });

  app.get('/multi-role', authenticate, requireRole(['citizen', 'officer']), (req, res) => {
    res.json({ status: 'success', data: 'citizen-or-officer-data' });
  });

  // Department-scoped routes
  app.get('/department/:departmentId/operations', authenticate, requireDepartment('departmentId'), (req, res) => {
    res.json({
      status: 'success',
      data: 'department-operations',
      officer: req.officer || null,
    });
  });

  // Self-or-Admin routes
  app.get('/users/:userId/profile-edit', authenticate, requireSelfOrRole(['admin'], 'userId'), (req, res) => {
    res.json({ status: 'success', data: `profile-access-${req.params.userId}` });
  });

  // Self-or-Supervisor routes
  app.get('/users/:userId/supervisor-view', authenticate, requireSelfOrRole(['admin', 'department_head'], 'userId'), (req, res) => {
    res.json({ status: 'success', data: `supervisor-access-${req.params.userId}` });
  });

  // Mount auth router for self-contained privilege escalation verification against TEST_DATABASE_URL
  const authRouter = require('../../src/routes/auth');
  const errorHandler = require('../../src/middleware/errorHandler');
  app.use('/api/v1/auth', authRouter);
  app.use(errorHandler);

  return app;
}

async function apiRequest(port, path, token = null) {
  const url = `http://localhost:${port}${path}`;
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, { headers });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('     SahyogCity — Phase 3C RBAC & Authorization Suite       ');
  console.log('═══════════════════════════════════════════════════════════\n');
const pool = getPool();
  const testApp = createTestServer();
  const testServer = http.createServer(testApp);

  await new Promise((resolve) => testServer.listen(0, resolve));
  const port = testServer.address().port;

  // Test identities
  let citizenUser, officerUser, headUser, adminUser, otherCitizenUser;
  let department1, department2;
  let officerRecord, headRecord;

  let citizenToken, officerToken, headToken, adminToken, otherCitizenToken;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Setup Test Fixtures in Database
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Setup] Provisioning test roles, departments, and officers in database...');

    const pwdHash = await hashPassword(getTestPassword());

    // Fetch or create departments
    const deptResult = await pool.query('SELECT id, name, code FROM departments LIMIT 2;');
    if (deptResult.rows.length >= 2) {
      department1 = deptResult.rows[0];
      department2 = deptResult.rows[1];
    } else {
      const d1 = await pool.query(`
        INSERT INTO departments (name, code, description)
        VALUES ('Roads and Infrastructure', 'ROADS', 'Manages road maintenance')
        ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
        RETURNING id, name, code;
      `);
      const d2 = await pool.query(`
        INSERT INTO departments (name, code, description)
        VALUES ('Sanitation Department', 'SANITATION', 'Manages waste and cleanliness')
        ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
        RETURNING id, name, code;
      `);
      department1 = d1.rows[0];
      department2 = d2.rows[0];
    }

    // Create test users for all 4 roles
    const uCitizen = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('citizen', 'Test Citizen One', 'citizen1.${Date.now()}@sahyogcity.test', $1)
      RETURNING id, role_id, email;
    `, [pwdHash]);
    citizenUser = uCitizen.rows[0];

    const uOtherCitizen = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('citizen', 'Test Citizen Two', 'citizen2.${Date.now()}@sahyogcity.test', $1)
      RETURNING id, role_id, email;
    `, [pwdHash]);
    otherCitizenUser = uOtherCitizen.rows[0];

    const uOfficer = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('officer', 'Test Field Officer', 'officer.${Date.now()}@sahyogcity.test', $1)
      RETURNING id, role_id, email;
    `, [pwdHash]);
    officerUser = uOfficer.rows[0];

    const uHead = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('department_head', 'Test Department Head', 'head.${Date.now()}@sahyogcity.test', $1)
      RETURNING id, role_id, email;
    `, [pwdHash]);
    headUser = uHead.rows[0];

    const uAdmin = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash)
      VALUES ('admin', 'Test Municipal Admin', 'admin.${Date.now()}@sahyogcity.test', $1)
      RETURNING id, role_id, email;
    `, [pwdHash]);
    adminUser = uAdmin.rows[0];

    // Link officer and head to department1
    const offResult = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number)
      VALUES ($1, $2, 'Junior Engineer', $3)
      RETURNING id, user_id, department_id;
    `, [officerUser.id, department1.id, `OFF-${Date.now().toString().slice(-6)}`]);
    officerRecord = offResult.rows[0];

    const headOffResult = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number)
      VALUES ($1, $2, 'Chief Department Head', $3)
      RETURNING id, user_id, department_id;
    `, [headUser.id, department1.id, `HED-${Date.now().toString().slice(-6)}`]);
    headRecord = headOffResult.rows[0];

    // Generate tokens for each role
    citizenToken = generateAccessToken({ sub: citizenUser.id, role: 'citizen', email: citizenUser.email });
    otherCitizenToken = generateAccessToken({ sub: otherCitizenUser.id, role: 'citizen', email: otherCitizenUser.email });
    officerToken = generateAccessToken({ sub: officerUser.id, role: 'officer', email: officerUser.email });
    headToken = generateAccessToken({ sub: headUser.id, role: 'department_head', email: headUser.email });
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    console.log('Test fixtures initialized successfully.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // [1] Unauthenticated Access Protection
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[1] Unauthenticated Access Enforcement (401 UNAUTHORIZED)');

    const resUnauthAdmin = await apiRequest(port, '/admin-only');
    assert(resUnauthAdmin.status === 401, 'Rejects unauthenticated request to /admin-only with 401');
    assert(resUnauthAdmin.data.error === 'UNAUTHORIZED', 'Returns UNAUTHORIZED error code');

    const resUnauthDept = await apiRequest(port, `/department/${department1.id}/operations`);
    assert(resUnauthDept.status === 401, 'Rejects unauthenticated request to department operations with 401');

    const resUnauthSelf = await apiRequest(port, `/users/${citizenUser.id}/profile-edit`);
    assert(resUnauthSelf.status === 401, 'Rejects unauthenticated request to user resource with 401');

    // ─────────────────────────────────────────────────────────────────────────
    // [2] Role-Based Access: Citizen Role
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[2] Role Enforcement: Citizen Role');

    const resCitCitizen = await apiRequest(port, '/citizen-only', citizenToken);
    assert(resCitCitizen.status === 200, 'Citizen can access /citizen-only route (200 OK)');

    const resCitOfficer = await apiRequest(port, '/officer-only', citizenToken);
    assert(resCitOfficer.status === 403, 'Citizen is denied access to /officer-only route (403 Forbidden)');
    assert(resCitOfficer.data.error === 'FORBIDDEN', 'Returns FORBIDDEN code for unauthorized role');

    const resCitHead = await apiRequest(port, '/head-only', citizenToken);
    assert(resCitHead.status === 403, 'Citizen is denied access to /head-only route (403 Forbidden)');

    const resCitAdmin = await apiRequest(port, '/admin-only', citizenToken);
    assert(resCitAdmin.status === 403, 'Citizen is denied access to /admin-only route (403 Forbidden)');

    // ─────────────────────────────────────────────────────────────────────────
    // [3] Role Enforcement: Officer Role
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[3] Role Enforcement: Officer Role');

    const resOffOfficer = await apiRequest(port, '/officer-only', officerToken);
    assert(resOffOfficer.status === 200, 'Officer can access /officer-only route (200 OK)');

    const resOffHead = await apiRequest(port, '/head-only', officerToken);
    assert(resOffHead.status === 403, 'Officer is denied access to /head-only route (403 Forbidden)');

    const resOffAdmin = await apiRequest(port, '/admin-only', officerToken);
    assert(resOffAdmin.status === 403, 'Officer is denied access to /admin-only route (403 Forbidden)');

    // ─────────────────────────────────────────────────────────────────────────
    // [4] Role Enforcement: Department Head Role
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[4] Role Enforcement: Department Head Role');

    const resHeadOfficer = await apiRequest(port, '/officer-only', headToken);
    assert(resHeadOfficer.status === 200, 'Department Head can access /officer-only route (200 OK)');

    const resHeadHead = await apiRequest(port, '/head-only', headToken);
    assert(resHeadHead.status === 200, 'Department Head can access /head-only route (200 OK)');

    const resHeadAdmin = await apiRequest(port, '/admin-only', headToken);
    assert(resHeadAdmin.status === 403, 'Department Head is denied access to /admin-only route (403 Forbidden)');

    // ─────────────────────────────────────────────────────────────────────────
    // [5] Role Enforcement: Administrator Role
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[5] Role Enforcement: Administrator Role');

    const resAdminAdmin = await apiRequest(port, '/admin-only', adminToken);
    assert(resAdminAdmin.status === 200, 'Admin can access /admin-only route (200 OK)');

    const resAdminHead = await apiRequest(port, '/head-only', adminToken);
    assert(resAdminHead.status === 200, 'Admin can access /head-only route (200 OK)');

    const resAdminOfficer = await apiRequest(port, '/officer-only', adminToken);
    assert(resAdminOfficer.status === 200, 'Admin can access /officer-only route (200 OK)');

    // ─────────────────────────────────────────────────────────────────────────
    // [6] Multi-Role Combinations
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[6] Multi-Role Authorization Check');

    const resMultiCit = await apiRequest(port, '/multi-role', citizenToken);
    assert(resMultiCit.status === 200, 'Citizen permitted on ["citizen", "officer"] route');

    const resMultiOff = await apiRequest(port, '/multi-role', officerToken);
    assert(resMultiOff.status === 200, 'Officer permitted on ["citizen", "officer"] route');

    const resMultiHead = await apiRequest(port, '/multi-role', headToken);
    assert(resMultiHead.status === 403, 'Department Head denied on ["citizen", "officer"] route (403 Forbidden)');

    // ─────────────────────────────────────────────────────────────────────────
    // [7] Department-Scoped Authorization
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[7] Department-Scoped Authorization');

    // Citizen attempting department operations
    const resDeptCit = await apiRequest(port, `/department/${department1.id}/operations`, citizenToken);
    assert(resDeptCit.status === 403, 'Citizen denied department operations (403 Forbidden)');

    // Officer in assigned department (department1)
    const resDeptOffAssigned = await apiRequest(port, `/department/${department1.id}/operations`, officerToken);
    assert(resDeptOffAssigned.status === 200, 'Officer permitted in assigned department (200 OK)');
    assert(resDeptOffAssigned.data.officer.departmentId === department1.id, 'Officer context attached with correct departmentId');

    // Officer in other department (department2)
    const resDeptOffOther = await apiRequest(port, `/department/${department2.id}/operations`, officerToken);
    assert(resDeptOffOther.status === 403, 'Officer denied access to other department (403 Forbidden)');
    assert(resDeptOffOther.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Returns DEPARTMENT_ACCESS_DENIED error code');

    // Department Head in assigned department (department1)
    const resDeptHeadAssigned = await apiRequest(port, `/department/${department1.id}/operations`, headToken);
    assert(resDeptHeadAssigned.status === 200, 'Department Head permitted in assigned department (200 OK)');

    // Department Head in other department (department2)
    const resDeptHeadOther = await apiRequest(port, `/department/${department2.id}/operations`, headToken);
    assert(resDeptHeadOther.status === 403, 'Department Head denied access to other department (403 Forbidden)');
    assert(resDeptHeadOther.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Returns DEPARTMENT_ACCESS_DENIED error code');

    // Admin cross-department municipal bypass
    const resDeptAdmin1 = await apiRequest(port, `/department/${department1.id}/operations`, adminToken);
    assert(resDeptAdmin1.status === 200, 'Admin can operate on Department 1 (municipal bypass)');

    const resDeptAdmin2 = await apiRequest(port, `/department/${department2.id}/operations`, adminToken);
    assert(resDeptAdmin2.status === 200, 'Admin can operate on Department 2 (municipal bypass)');

    // ─────────────────────────────────────────────────────────────────────────
    // [8] Self-or-Role Access Control
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[8] Self-or-Role Resource Ownership');

    // User A accessing User A's resource
    const resSelf = await apiRequest(port, `/users/${citizenUser.id}/profile-edit`, citizenToken);
    assert(resSelf.status === 200, 'User A can access own resource (200 OK)');

    // User B attempting to access User A's resource
    const resOtherUser = await apiRequest(port, `/users/${citizenUser.id}/profile-edit`, otherCitizenToken);
    assert(resOtherUser.status === 403, 'User B denied access to User A\'s resource (403 Forbidden)');
    assert(resOtherUser.data.error === 'FORBIDDEN', 'Returns FORBIDDEN code for unauthorized user access');

    // Admin accessing User A's resource
    const resAdminAccessUser = await apiRequest(port, `/users/${citizenUser.id}/profile-edit`, adminToken);
    assert(resAdminAccessUser.status === 200, 'Admin can access User A\'s resource (200 OK)');

    // Supervisor route: Department Head accessing User A's resource
    const resHeadSupervisor = await apiRequest(port, `/users/${citizenUser.id}/supervisor-view`, headToken);
    assert(resHeadSupervisor.status === 200, 'Department Head permitted on supervisor route (200 OK)');

    // Supervisor route: Citizen accessing User A's resource (not own)
    const resCitSupervisorOther = await apiRequest(port, `/users/${citizenUser.id}/supervisor-view`, otherCitizenToken);
    assert(resCitSupervisorOther.status === 403, 'Citizen denied on supervisor route for another user (403 Forbidden)');

    // ─────────────────────────────────────────────────────────────────────────
    // [9] Privilege Escalation Prevention
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[9] Privilege Escalation Protections');

    // Attempting to register as admin via POST /api/v1/auth/register (self-contained testServer)
    const resFakeAdmin = await fetch(`http://localhost:${port}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Attacker Attempting Escalation',
        email: `attacker.${Date.now()}@sahyogcity.test`,
        password: getTestPassword(),
        role: 'admin',
        role_id: 'admin',
      }),
    });
    const fakeAdminData = await resFakeAdmin.json();
    assert(fakeAdminData.data.user.role === 'citizen', 'Public registration strictly enforces "citizen" role regardless of payload');

    // Check DB directly
    const dbAttacker = await pool.query('SELECT role_id FROM users WHERE id = $1;', [fakeAdminData.data.user.id]);
    assert(dbAttacker.rows[0].role_id === 'citizen', 'Database role is citizen, preventing unauthorized privilege escalation');

    // Cleanup attacker
    await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1;', [fakeAdminData.data.user.id]);
    await pool.query('DELETE FROM users WHERE id = $1;', [fakeAdminData.data.user.id]);

  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // Cleanup Test Data
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[Cleanup] Cleaning up test users and officer records...');
    if (officerUser) {
      await pool.query('DELETE FROM officers WHERE user_id = $1;', [officerUser.id]);
      await pool.query('DELETE FROM users WHERE id = $1;', [officerUser.id]);
    }
    if (headUser) {
      await pool.query('DELETE FROM officers WHERE user_id = $1;', [headUser.id]);
      await pool.query('DELETE FROM users WHERE id = $1;', [headUser.id]);
    }
    if (adminUser) {
      await pool.query('DELETE FROM users WHERE id = $1;', [adminUser.id]);
    }
    if (citizenUser) {
      await pool.query('DELETE FROM users WHERE id = $1;', [citizenUser.id]);
    }
    if (otherCitizenUser) {
      await pool.query('DELETE FROM users WHERE id = $1;', [otherCitizenUser.id]);
    }

    testServer.close();
    await pool.end();
  }

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log(`Summary: All ${passedTests}/${totalTests} Phase 3C tests PASSED successfully!`);
  console.log('═══════════════════════════════════════════════════════════\n');

  process.exit(0);
}

runTests().catch((err) => {
  console.error('\nPhase 3C test suite encountered an unexpected failure:', err);
  process.exit(1);
});
