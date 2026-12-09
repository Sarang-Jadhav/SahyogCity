/**
 * SahyogCity Backend — Phase 3D User & Officer Management Test Suite
 *
 * Tests all User and Officer Management API endpoints:
 *   1. GET    /api/v1/users            (Admin only — list users)
 *   2. GET    /api/v1/users/:id        (Self or Admin — get user)
 *   3. PATCH  /api/v1/users/:id        (Self/Admin — update profile/role)
 *   4. POST   /api/v1/officers         (Admin only — create officer)
 *   5. GET    /api/v1/officers         (Staff/Admin — list officers, dept-scoped)
 *   6. GET    /api/v1/officers/:id     (Staff/Admin — get officer)
 *   7. PATCH  /api/v1/officers/:id     (Dept Head own dept / Admin global)
 *
 * Starts the actual backend application server on a random port.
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

// ─────────────────────────────────────────────────────────────────────────────
// Assertion helpers
// ─────────────────────────────────────────────────────────────────────────────
function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

function assertSoft(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    passedTests; // don't throw; log and continue
    return false;
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP helper
// ─────────────────────────────────────────────────────────────────────────────
async function apiRequest(method, path, token = null, body = null) {
  const url = `http://localhost:${serverPort}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────
async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 3D User & Officer Management Suite      ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  // Test actors
  let adminUser, citizenUser, officerUser, headUser, otherCitizenUser;
  let adminToken, citizenToken, officerToken, headToken, otherCitizenToken;
  let department1, department2;
  let officerRecord, headRecord;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // SETUP
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Setup] Provisioning test fixtures...\n');

    const pwdHash = await hashPassword(getTestPassword());

    // Departments
    const deptRes = await pool.query('SELECT id, name, code FROM departments LIMIT 2;');
    if (deptRes.rows.length >= 2) {
      department1 = deptRes.rows[0];
      department2 = deptRes.rows[1];
    } else {
      const d1 = await pool.query(`
        INSERT INTO departments (name, code, description)
        VALUES ('Roads Dept 3D', 'ROADS3D', 'Test roads dept')
        ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
        RETURNING id, name, code;
      `);
      const d2 = await pool.query(`
        INSERT INTO departments (name, code, description)
        VALUES ('Sanitation 3D', 'SANIT3D', 'Test sanitation dept')
        ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
        RETURNING id, name, code;
      `);
      department1 = d1.rows[0];
      department2 = d2.rows[0];
    }
    console.log(`  Department 1: ${department1.name} (${department1.id})`);
    console.log(`  Department 2: ${department2.name} (${department2.id})`);

    // Admin user
    const adminRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('admin', '3D Admin User', 'admin3d@sahyogcity.test', $1, true)
      ON CONFLICT (email) DO UPDATE SET role_id = 'admin', is_active = true
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: adminUser.role_id, email: adminUser.email });

    // Citizen user (will be promoted to officer later)
    const citizenRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('citizen', '3D Citizen User', 'citizen3d@sahyogcity.test', $1, true)
      ON CONFLICT (email) DO UPDATE SET role_id = 'citizen', is_active = true
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    citizenUser = citizenRes.rows[0];
    citizenToken = generateAccessToken({ sub: citizenUser.id, role: 'citizen', email: citizenUser.email });

    // Second citizen for cross-user tests
    const otherCitizenRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('citizen', '3D Other Citizen', 'othercitizen3d@sahyogcity.test', $1, true)
      ON CONFLICT (email) DO UPDATE SET role_id = 'citizen', is_active = true
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    otherCitizenUser = otherCitizenRes.rows[0];
    otherCitizenToken = generateAccessToken({ sub: otherCitizenUser.id, role: 'citizen', email: otherCitizenUser.email });

    // Pre-seeded officer user
    const officerRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('officer', '3D Officer User', 'officer3d@sahyogcity.test', $1, true)
      ON CONFLICT (email) DO UPDATE SET role_id = 'officer', is_active = true
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    officerUser = officerRes.rows[0];

    // Pre-seeded department head
    const headRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('department_head', '3D Head User', 'head3d@sahyogcity.test', $1, true)
      ON CONFLICT (email) DO UPDATE SET role_id = 'department_head', is_active = true
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    headUser = headRes.rows[0];

    // Remove any pre-existing officer records for these test users to avoid conflicts
    await pool.query('DELETE FROM officers WHERE user_id = ANY($1::uuid[]);', [[officerUser.id, headUser.id]]);

    // Create officer record for officer user (dept1)
    const officerRecordRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Field Officer', 'BADGE-3D-001', true, 2)
      RETURNING id, user_id, department_id, designation, badge_number, is_available, current_workload;
    `, [officerUser.id, department1.id]);
    officerRecord = officerRecordRes.rows[0];
    officerToken = generateAccessToken({ sub: officerUser.id, role: 'officer', email: officerUser.email });

    // Create officer record for head user (dept1)
    const headRecordRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Department Head Officer', 'BADGE-3D-002', true, 0)
      RETURNING id, user_id, department_id, designation, badge_number, is_available, current_workload;
    `, [headUser.id, department1.id]);
    headRecord = headRecordRes.rows[0];
    headToken = generateAccessToken({ sub: headUser.id, role: 'department_head', email: headUser.email });

    console.log(`  Admin: ${adminUser.email}`);
    console.log(`  Citizen: ${citizenUser.email}`);
    console.log(`  Officer: ${officerUser.email} (officer record: ${officerRecord.id})`);
    console.log(`  Head: ${headUser.email} (officer record: ${headRecord.id})`);
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 1: GET /api/v1/users — Admin list users
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 1: GET /api/v1/users (Admin Only) ──────────────────');

    {
      const r = await apiRequest('GET', '/api/v1/users');
      assert(r.status === 401, '1.1 Unauthenticated → 401');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users', citizenToken);
      assert(r.status === 403, '1.2 Citizen → 403 FORBIDDEN');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users', officerToken);
      assert(r.status === 403, '1.3 Officer → 403 FORBIDDEN');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users', headToken);
      assert(r.status === 403, '1.4 Department Head → 403 FORBIDDEN');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users', adminToken);
      assert(r.status === 200, '1.5 Admin → 200 OK');
      assert(r.data.status === 'success', '1.6 Response has status: success');
      assert(Array.isArray(r.data.data.users), '1.7 Response has data.users array');
      assert(typeof r.data.data.pagination === 'object', '1.8 Response has pagination object');
      assert(typeof r.data.data.pagination.total === 'number', '1.9 Pagination has total count');
      assert(r.data.data.pagination.page === 1, '1.10 Default page is 1');
      assert(r.data.data.pagination.limit === 20, '1.11 Default limit is 20');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?page=1&limit=5&role=admin', adminToken);
      assert(r.status === 200, '1.12 Admin with filters → 200 OK');
      assert(r.data.data.pagination.limit === 5, '1.13 Custom limit respected');
      // All returned users should have role admin
      const allAdmin = r.data.data.users.every(u => u.role_id === 'admin');
      assert(allAdmin, '1.14 Filtered by role=admin, all returned are admins');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?page=0', adminToken);
      assert(r.status === 400, '1.15 page=0 → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?limit=200', adminToken);
      assert(r.status === 400, '1.16 limit=200 (>100) → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?role=supervillain', adminToken);
      assert(r.status === 400, '1.17 Invalid role filter → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?is_active=true', adminToken);
      assert(r.status === 200, '1.18 is_active=true filter accepted → 200 OK');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users?is_active=maybe', adminToken);
      assert(r.status === 400, '1.19 is_active=maybe → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', `/api/v1/users?search=${encodeURIComponent('3D Admin')}`, adminToken);
      assert(r.status === 200, '1.20 Search query accepted → 200 OK');
      const found = r.data.data.users.some(u => u.email === adminUser.email);
      assert(found, '1.21 Search finds the admin test user by name');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 2: GET /api/v1/users/:id — Get user by ID
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 2: GET /api/v1/users/:id ───────────────────────────');

    {
      const r = await apiRequest('GET', `/api/v1/users/${citizenUser.id}`);
      assert(r.status === 401, '2.1 Unauthenticated → 401');
    }
    {
      const r = await apiRequest('GET', `/api/v1/users/${citizenUser.id}`, citizenToken);
      assert(r.status === 200, '2.2 Citizen accesses own profile → 200 OK');
      assert(r.data.data.user.id === citizenUser.id, '2.3 Returned user matches requested ID');
      assert(!r.data.data.user.password_hash, '2.4 password_hash not exposed');
    }
    {
      const r = await apiRequest('GET', `/api/v1/users/${adminUser.id}`, citizenToken);
      assert(r.status === 403, '2.5 Citizen accessing another user profile → 403');
    }
    {
      const r = await apiRequest('GET', `/api/v1/users/${citizenUser.id}`, adminToken);
      assert(r.status === 200, '2.6 Admin accesses any user → 200 OK');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users/not-a-valid-uuid', adminToken);
      assert(r.status === 400, '2.7 Invalid UUID → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', '/api/v1/users/00000000-0000-0000-0000-000000000000', adminToken);
      assert(r.status === 404, '2.8 Non-existent user UUID → 404');
    }
    {
      // Officer profile includes officer context
      const r = await apiRequest('GET', `/api/v1/users/${officerUser.id}`, adminToken);
      assert(r.status === 200, '2.9 Get officer user profile → 200');
      assert(r.data.data.user.officer !== undefined, '2.10 Officer profile includes officer context');
      assert(r.data.data.user.officer.id === officerRecord.id, '2.11 Officer context has correct officer_id');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 3: PATCH /api/v1/users/:id — Update user
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 3: PATCH /api/v1/users/:id ─────────────────────────');

    {
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, null, { name: 'Hacker' });
      assert(r.status === 401, '3.1 Unauthenticated → 401');
    }
    {
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, { name: 'Updated Citizen Name' });
      assert(r.status === 200, '3.2 Citizen updates own name → 200 OK');
      assert(r.data.data.user.name === 'Updated Citizen Name', '3.3 Name was updated');
    }
    {
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, { phone: '+919876543210' });
      assert(r.status === 200, '3.4 Citizen updates own phone → 200 OK');
    }
    {
      const r = await apiRequest('PATCH', `/api/v1/users/${adminUser.id}`, citizenToken, { name: 'Hacker' });
      assert(r.status === 403, '3.5 Citizen updating another user → 403');
    }
    {
      // Citizens cannot escalate their own role
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, { role_id: 'admin' });
      assert(r.status === 403, '3.6 Citizen trying to self-escalate role → 403 FORBIDDEN');
    }
    {
      // Citizens cannot change active status
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, { is_active: false });
      assert(r.status === 403, '3.7 Citizen setting is_active → 403 FORBIDDEN');
    }
    {
      // Admin can change another user's name
      const r = await apiRequest('PATCH', `/api/v1/users/${otherCitizenUser.id}`, adminToken, { name: 'Admin Changed Name' });
      assert(r.status === 200, '3.8 Admin updates another user name → 200 OK');
      assert(r.data.data.user.name === 'Admin Changed Name', '3.9 Name was changed by admin');
    }
    {
      // Admin can deactivate a user
      const r = await apiRequest('PATCH', `/api/v1/users/${otherCitizenUser.id}`, adminToken, { is_active: false });
      assert(r.status === 200, '3.10 Admin deactivates user → 200 OK');
      assert(r.data.data.user.is_active === false, '3.11 User is now inactive');
    }
    {
      // Admin reactivates
      const r = await apiRequest('PATCH', `/api/v1/users/${otherCitizenUser.id}`, adminToken, { is_active: true });
      assert(r.status === 200, '3.12 Admin reactivates user → 200 OK');
    }
    {
      const r = await apiRequest('PATCH', '/api/v1/users/not-a-valid-uuid', adminToken, { name: 'Test' });
      assert(r.status === 400, '3.13 Invalid UUID in path → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('PATCH', `/api/v1/users/${citizenUser.id}`, citizenToken, { name: 'X' });
      assert(r.status === 400, '3.14 Name too short (1 char) → 400 VALIDATION_ERROR');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 4: POST /api/v1/officers — Create officer
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 4: POST /api/v1/officers (Admin Only) ──────────────');

    {
      const r = await apiRequest('POST', '/api/v1/officers', null, {
        user_id: citizenUser.id,
        department_id: department1.id,
        designation: 'Sanitation Inspector',
      });
      assert(r.status === 401, '4.1 Unauthenticated → 401');
    }
    {
      const r = await apiRequest('POST', '/api/v1/officers', citizenToken, {
        user_id: citizenUser.id,
        department_id: department1.id,
        designation: 'Sanitation Inspector',
      });
      assert(r.status === 403, '4.2 Citizen → 403 FORBIDDEN');
    }
    {
      const r = await apiRequest('POST', '/api/v1/officers', officerToken, {
        user_id: citizenUser.id,
        department_id: department1.id,
        designation: 'Sanitation Inspector',
      });
      assert(r.status === 403, '4.3 Officer → 403 FORBIDDEN');
    }
    {
      // Missing required fields
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        department_id: department1.id,
        designation: 'Inspector',
      });
      assert(r.status === 400, '4.4 Missing user_id → 400 VALIDATION_ERROR');
    }
    {
      // Missing designation
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: citizenUser.id,
        department_id: department1.id,
      });
      assert(r.status === 400, '4.5 Missing designation → 400 VALIDATION_ERROR');
    }
    {
      // Invalid UUIDs
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: 'not-a-uuid',
        department_id: department1.id,
        designation: 'Inspector',
      });
      assert(r.status === 400, '4.6 Invalid user_id UUID → 400 VALIDATION_ERROR');
    }
    {
      // Non-existent user
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: '00000000-0000-0000-0000-000000000000',
        department_id: department1.id,
        designation: 'Inspector',
      });
      assert(r.status === 404, '4.7 Non-existent user → 404 USER_NOT_FOUND');
    }
    {
      // Non-existent department
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: citizenUser.id,
        department_id: '00000000-0000-0000-0000-000000000000',
        designation: 'Inspector',
      });
      assert(r.status === 404, '4.8 Non-existent department → 404 DEPARTMENT_NOT_FOUND');
    }
    let createdOfficer;
    {
      // Successful creation — promotes citizen → officer
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: citizenUser.id,
        department_id: department2.id,
        designation: 'Ward Officer',
        badge_number: 'BADGE-3D-CITIZEN',
        is_available: true,
      });
      assert(r.status === 201, '4.9 Admin creates officer → 201 Created');
      assert(r.data.data.officer.user_id === citizenUser.id, '4.10 Returned officer.user_id matches');
      assert(r.data.data.officer.designation === 'Ward Officer', '4.11 Designation correct');
      assert(r.data.data.officer.badge_number === 'BADGE-3D-CITIZEN', '4.12 Badge number stored');
      createdOfficer = r.data.data.officer;

      // Verify role was promoted in DB
      const userRes = await pool.query('SELECT role_id FROM users WHERE id = $1;', [citizenUser.id]);
      assert(userRes.rows[0].role_id === 'officer', '4.13 User role_id promoted to officer in DB');
    }
    {
      // Duplicate officer creation
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: citizenUser.id,
        department_id: department1.id,
        designation: 'Duplicate',
      });
      assert(r.status === 409, '4.14 Duplicate officer → 409 OFFICER_EXISTS');
    }
    {
      // Duplicate badge number
      const r = await apiRequest('POST', '/api/v1/officers', adminToken, {
        user_id: otherCitizenUser.id,
        department_id: department1.id,
        designation: 'Another',
        badge_number: 'BADGE-3D-CITIZEN', // already used
      });
      assert(r.status === 409, '4.15 Duplicate badge_number → 409 DUPLICATE_BADGE');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 5: GET /api/v1/officers — List officers
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 5: GET /api/v1/officers (Staff/Admin) ──────────────');

    {
      const r = await apiRequest('GET', '/api/v1/officers');
      assert(r.status === 401, '5.1 Unauthenticated → 401');
    }
    {
      // Citizens cannot list officers
      const newCitizenToken = generateAccessToken({ sub: otherCitizenUser.id, role: 'citizen', email: otherCitizenUser.email });
      const r = await apiRequest('GET', '/api/v1/officers', newCitizenToken);
      assert(r.status === 403, '5.2 Citizen → 403 FORBIDDEN');
    }
    {
      // Admin can list all
      const r = await apiRequest('GET', '/api/v1/officers', adminToken);
      assert(r.status === 200, '5.3 Admin lists all officers → 200 OK');
      assert(Array.isArray(r.data.data.officers), '5.4 Response has officers array');
      assert(typeof r.data.data.pagination === 'object', '5.5 Response has pagination');
    }
    {
      // Officer can list (scoped to their dept)
      const r = await apiRequest('GET', '/api/v1/officers', officerToken);
      assert(r.status === 200, '5.6 Officer lists own dept officers → 200 OK');
      // Should only see dept1 officers
      const allSameDept = r.data.data.officers.every(o => o.department_id === department1.id);
      assert(allSameDept, '5.7 Officer result scoped to own department only');
    }
    {
      // Officer cannot list another department
      const r = await apiRequest('GET', `/api/v1/officers?department_id=${department2.id}`, officerToken);
      assert(r.status === 403, '5.8 Officer filtering another dept → 403 DEPARTMENT_ACCESS_DENIED');
    }
    {
      // Admin can filter by specific dept
      const r = await apiRequest('GET', `/api/v1/officers?department_id=${department1.id}`, adminToken);
      assert(r.status === 200, '5.9 Admin filter by dept → 200 OK');
      const allDept1 = r.data.data.officers.every(o => o.department_id === department1.id);
      assert(allDept1, '5.10 All returned belong to dept1');
    }
    {
      // Invalid pagination
      const r = await apiRequest('GET', '/api/v1/officers?page=abc', adminToken);
      assert(r.status === 400, '5.11 page=abc → 400 VALIDATION_ERROR');
    }
    {
      // Search filter
      const r = await apiRequest('GET', '/api/v1/officers?search=Field', adminToken);
      assert(r.status === 200, '5.12 Search filter accepted → 200 OK');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 6: GET /api/v1/officers/:id — Get officer by ID
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 6: GET /api/v1/officers/:id ─────────────────────────');

    {
      const r = await apiRequest('GET', `/api/v1/officers/${officerRecord.id}`);
      assert(r.status === 401, '6.1 Unauthenticated → 401');
    }
    {
      const newCitizenToken = generateAccessToken({ sub: otherCitizenUser.id, role: 'citizen', email: otherCitizenUser.email });
      const r = await apiRequest('GET', `/api/v1/officers/${officerRecord.id}`, newCitizenToken);
      assert(r.status === 403, '6.2 Citizen → 403 FORBIDDEN');
    }
    {
      const r = await apiRequest('GET', `/api/v1/officers/${officerRecord.id}`, officerToken);
      assert(r.status === 200, '6.3 Officer gets officer by ID → 200 OK');
      assert(r.data.data.officer.id === officerRecord.id, '6.4 Correct officer returned');
      assert(r.data.data.officer.user_name !== undefined, '6.5 user_name joined in response');
      assert(r.data.data.officer.department_name !== undefined, '6.6 department_name joined');
    }
    {
      const r = await apiRequest('GET', `/api/v1/officers/${officerRecord.id}`, adminToken);
      assert(r.status === 200, '6.7 Admin gets officer by ID → 200 OK');
    }
    {
      const r = await apiRequest('GET', '/api/v1/officers/not-a-uuid', adminToken);
      assert(r.status === 400, '6.8 Invalid officer ID (non-UUID) → 400 VALIDATION_ERROR');
    }
    {
      const r = await apiRequest('GET', '/api/v1/officers/00000000-0000-0000-0000-000000000000', adminToken);
      assert(r.status === 404, '6.9 Non-existent officer → 404 OFFICER_NOT_FOUND');
    }
    console.log();

    // ─────────────────────────────────────────────────────────────────────────
    // SECTION 7: PATCH /api/v1/officers/:id — Update officer
    // ─────────────────────────────────────────────────────────────────────────
    console.log('── Section 7: PATCH /api/v1/officers/:id ───────────────────────');

    {
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, null, { designation: 'Senior Field Officer' });
      assert(r.status === 401, '7.1 Unauthenticated → 401');
    }
    {
      const newCitizenToken = generateAccessToken({ sub: otherCitizenUser.id, role: 'citizen', email: otherCitizenUser.email });
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, newCitizenToken, { designation: 'Hack' });
      assert(r.status === 403, '7.2 Citizen → 403 FORBIDDEN');
    }
    {
      // Officer cannot update (only dept_head or admin)
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, officerToken, { designation: 'Hack' });
      assert(r.status === 403, '7.3 Officer → 403 FORBIDDEN (not dept head)');
    }
    {
      // Dept head can update officer in their own department
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, headToken, {
        designation: 'Senior Field Officer',
        is_available: false,
        current_workload: 5,
      });
      assert(r.status === 200, '7.4 Dept Head updates own dept officer → 200 OK');
      assert(r.data.data.officer.designation === 'Senior Field Officer', '7.5 Designation updated');
      assert(r.data.data.officer.is_available === false, '7.6 is_available updated');
      assert(r.data.data.officer.current_workload === 5, '7.7 current_workload updated');
    }
    {
      // Dept head cannot reassign department (admin-only)
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, headToken, {
        department_id: department2.id,
      });
      assert(r.status === 403, '7.8 Dept Head trying dept reassignment → 403 FORBIDDEN');
    }
    {
      // Admin can reassign department
      const r = await apiRequest('PATCH', `/api/v1/officers/${createdOfficer.id}`, adminToken, {
        department_id: department1.id,
      });
      assert(r.status === 200, '7.9 Admin reassigns officer department → 200 OK');
      assert(r.data.data.officer.department_id === department1.id, '7.10 Department reassigned correctly');
    }
    {
      // Duplicate badge number
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, adminToken, {
        badge_number: 'BADGE-3D-002', // headRecord's badge
      });
      assert(r.status === 409, '7.11 Duplicate badge_number on update → 409 DUPLICATE_BADGE');
    }
    {
      // Designation too short
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, adminToken, { designation: 'X' });
      assert(r.status === 400, '7.12 Designation too short → 400 VALIDATION_ERROR');
    }
    {
      // Negative workload
      const r = await apiRequest('PATCH', `/api/v1/officers/${officerRecord.id}`, adminToken, { current_workload: -1 });
      assert(r.status === 400, '7.13 Negative current_workload → 400 VALIDATION_ERROR');
    }
    {
      // Non-existent officer
      const r = await apiRequest('PATCH', '/api/v1/officers/00000000-0000-0000-0000-000000000000', adminToken, { designation: 'X2' });
      assert(r.status === 404, '7.14 Non-existent officer → 404 OFFICER_NOT_FOUND');
    }
    console.log();

  } catch (err) {
    console.error('\n[FATAL TEST ERROR]', err.message);
    console.error(err.stack);
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // TEARDOWN
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Teardown] Cleaning up test fixtures...');
    try {
      if (citizenUser?.id) await pool.query('DELETE FROM officers WHERE user_id = $1;', [citizenUser.id]);
      if (officerUser?.id) await pool.query('DELETE FROM officers WHERE user_id = $1;', [officerUser.id]);
      if (headUser?.id) await pool.query('DELETE FROM officers WHERE user_id = $1;', [headUser.id]);

      const testEmails = [
        'admin3d@sahyogcity.test',
        'citizen3d@sahyogcity.test',
        'othercitizen3d@sahyogcity.test',
        'officer3d@sahyogcity.test',
        'head3d@sahyogcity.test',
      ];
      await pool.query('DELETE FROM users WHERE email = ANY($1::text[]);', [testEmails]);
    } catch (cleanErr) {
      console.warn('[Teardown Warning]', cleanErr.message);
    }

    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }
    await pool.end();

    // ─────────────────────────────────────────────────────────────────────────
    // RESULTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('                   PHASE 3D TEST RESULTS                       ');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`  Total:  ${totalTests}`);
    console.log(`  Passed: ${passedTests}`);
    console.log(`  Failed: ${totalTests - passedTests}`);
    console.log('═══════════════════════════════════════════════════════════════');

    if (passedTests === totalTests) {
      console.log('\n🎉 ALL PHASE 3D TESTS PASSED — User & Officer Management VERIFIED\n');
      process.exit(0);
    } else {
      console.error(`\n💥 ${totalTests - passedTests} TESTS FAILED\n`);
      process.exit(1);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Entrypoint
// ─────────────────────────────────────────────────────────────────────────────
serverInstance = http.createServer(app);
serverInstance.listen(0, () => {
  serverPort = serverInstance.address().port;
  console.log(`[Test Server] Listening on port ${serverPort}\n`);
  runTests();
});
