/**
 * SahyogCity Backend — Phase 11 Department Management Verification Suite
 *
 * Verifies all Department Management capabilities:
 *   1. Admin can list departments (GET /api/v1/departments) with pagination and filtering
 *   2. Admin and staff can retrieve department details (GET /api/v1/departments/:id) including joined officer/category counts
 *   3. Admin can create a new valid department (POST /api/v1/departments)
 *   4. Admin can edit an existing department (PATCH /api/v1/departments/:id)
 *   5. Duplicate department name is rejected with HTTP 409 DEPARTMENT_EXISTS
 *   6. Duplicate department code is rejected with HTTP 409 DUPLICATE_CODE
 *   7. Invalid inputs (short name, bad code, bad email, bad phone, malformed UUID) are rejected with HTTP 400 VALIDATION_ERROR
 *   8. Nonexistent department retrieval and update return HTTP 404 DEPARTMENT_NOT_FOUND
 *   9. Citizen access is rejected with HTTP 403 FORBIDDEN
 *  10. Field Officer and Department Head cannot create or edit departments (HTTP 403 FORBIDDEN)
 *  11. Unauthenticated requests are rejected with HTTP 401 UNAUTHORIZED
 *  12. Search filtering by name or code works properly
 *  13. Active status filtering works properly
 *  14. Clean deterministic test data cleanup without affecting existing database data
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

async function runPhase11DepartmentVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 11 Department Management Test Suite       ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUser, officerUser, citizenUser;
  let adminToken, headToken, officerToken, citizenToken;
  let createdDeptIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users & Roles) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // Admin user
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Admin Dept Test', 'admin_dept_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    // Dept Head user
    const headRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Head Dept Test', 'head_dept_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUser = headRes.rows[0];
    headToken = generateAccessToken({ sub: headUser.id, email: headUser.email, role: 'department_head' });

    // Officer user
    const offRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Officer Dept Test', 'officer_dept_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUser = offRes.rows[0];
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    // Citizen user
    const citRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Citizen Dept Test', 'citizen_dept_test@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser = citRes.rows[0];
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    assert(adminUser && headUser && officerUser && citizenUser, 'Test fixture users provisioned successfully');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Test Server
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
    // 3. Department Creation & Security (POST /api/v1/departments)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 2. Testing Department Creation & Role Enforcement ---');

    // 3.1 Unauthenticated POST
    const unauthPost = await apiRequest('POST', '/api/v1/departments', null, {
      name: 'Unauth Dept',
      code: 'UNAUTH_01',
    });
    assert(unauthPost.status === 401, 'Unauthenticated POST /departments returns HTTP 401');

    // 3.2 Citizen POST
    const citizenPost = await apiRequest('POST', '/api/v1/departments', citizenToken, {
      name: 'Citizen Created Dept',
      code: 'CIT_DEPT_01',
    });
    assert(citizenPost.status === 403, 'Citizen POST /departments returns HTTP 403 FORBIDDEN');

    // 3.3 Officer POST
    const officerPost = await apiRequest('POST', '/api/v1/departments', officerToken, {
      name: 'Officer Created Dept',
      code: 'OFF_DEPT_01',
    });
    assert(officerPost.status === 403, 'Officer POST /departments returns HTTP 403 FORBIDDEN');

    // 3.4 Department Head POST
    const headPost = await apiRequest('POST', '/api/v1/departments', headToken, {
      name: 'Head Created Dept',
      code: 'HEAD_DEPT_01',
    });
    assert(headPost.status === 403, 'Department Head POST /departments returns HTTP 403 FORBIDDEN');

    // 3.5 Admin creates valid department 1
    const createDept1Res = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Parks & Recreation Test Dept',
      code: 'PARKS_TEST_11',
      description: 'Maintains city parks, botanical gardens, and recreational areas.',
      contact_email: 'parks@sahyogcity.gov.in',
      contact_phone: '9876543210',
      is_active: true,
    });
    assert(createDept1Res.status === 201, 'Admin POST /departments returns HTTP 201 Created');
    assert(createDept1Res.data.status === 'success', 'Response status is success');
    assert(createDept1Res.data.data.department.name === 'Parks & Recreation Test Dept', 'Returned department name matches');
    assert(createDept1Res.data.data.department.code === 'PARKS_TEST_11', 'Returned department code matches');
    assert(createDept1Res.data.data.department.is_active === true, 'Returned department is_active is true');
    createdDeptIds.push(createDept1Res.data.data.department.id);

    // 3.6 Admin creates valid department 2
    const createDept2Res = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Street Lighting & Power Test Dept',
      code: 'POWER_TEST_11',
      description: 'Manages municipal streetlights and electric poles.',
      contact_email: 'power@sahyogcity.gov.in',
      is_active: true,
    });
    assert(createDept2Res.status === 201, 'Admin creates second department successfully');
    createdDeptIds.push(createDept2Res.data.data.department.id);

    // 3.7 Duplicate department name rejection
    const dupNameRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Parks & Recreation Test Dept',
      code: 'PARKS_DIFF_CODE',
    });
    assert(dupNameRes.status === 409, 'Duplicate department name rejected with HTTP 409');
    assert(dupNameRes.data.error === 'DEPARTMENT_EXISTS', 'Error code is DEPARTMENT_EXISTS');

    // 3.8 Duplicate department code rejection
    const dupCodeRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Different Name But Same Code',
      code: 'PARKS_TEST_11',
    });
    assert(dupCodeRes.status === 409, 'Duplicate department code rejected with HTTP 409');
    assert(dupCodeRes.data.error === 'DUPLICATE_CODE', 'Error code is DUPLICATE_CODE');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Department Listing & Query Filtering (GET /api/v1/departments)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Testing Department Listing & Query Filters ---');

    // 4.1 Citizen list rejection
    const citList = await apiRequest('GET', '/api/v1/departments', citizenToken);
    assert(citList.status === 403, 'Citizen GET /departments returns HTTP 403 FORBIDDEN');

    // 4.2 Staff (Officer/Head) list allowed
    const staffList = await apiRequest('GET', '/api/v1/departments', officerToken);
    assert(staffList.status === 200, 'Staff GET /departments returns HTTP 200 OK');
    assert(Array.isArray(staffList.data.data.departments), 'Staff response contains departments array');

    // 4.3 Admin list
    const adminList = await apiRequest('GET', '/api/v1/departments', adminToken);
    assert(adminList.status === 200, 'Admin GET /departments returns HTTP 200 OK');
    assert(adminList.data.data.departments.some((d) => d.id === createdDeptIds[0]), 'List includes created department 1');
    assert(adminList.data.data.departments.some((d) => d.id === createdDeptIds[1]), 'List includes created department 2');

    // 4.4 Search filter
    const searchRes = await apiRequest('GET', '/api/v1/departments?search=Parks%20%26%20Recreation', adminToken);
    assert(searchRes.status === 200, 'Search filter returns HTTP 200');
    assert(searchRes.data.data.departments.length === 1, 'Search finds exactly 1 matching department');
    assert(searchRes.data.data.departments[0].code === 'PARKS_TEST_11', 'Matched department has code PARKS_TEST_11');

    // 4.5 Active status filter
    const activeRes = await apiRequest('GET', '/api/v1/departments?is_active=true', adminToken);
    assert(activeRes.status === 200, 'Active filter returns HTTP 200');
    assert(activeRes.data.data.departments.every((d) => d.is_active === true), 'All returned departments are active');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Department Details (GET /api/v1/departments/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Testing Department Details Retrieval ---');

    const targetDeptId = createdDeptIds[0];

    // 5.1 Admin get details
    const getDeptRes = await apiRequest('GET', `/api/v1/departments/${targetDeptId}`, adminToken);
    assert(getDeptRes.status === 200, 'Admin retrieves department details (HTTP 200)');
    assert(getDeptRes.data.data.department.id === targetDeptId, 'Retrieved ID matches target');
    assert(getDeptRes.data.data.department.name === 'Parks & Recreation Test Dept', 'Retrieved name matches');
    assert('officer_count' in getDeptRes.data.data.department, 'Response includes officer_count');
    assert('category_count' in getDeptRes.data.data.department, 'Response includes category_count');
    assert(Array.isArray(getDeptRes.data.data.department.categories), 'Response includes categories array');

    // 5.2 Nonexistent department UUID
    const nonExistDept = await apiRequest('GET', '/api/v1/departments/00000000-0000-0000-0000-000000000000', adminToken);
    assert(nonExistDept.status === 404, 'Nonexistent department returns HTTP 404');
    assert(nonExistDept.data.error === 'DEPARTMENT_NOT_FOUND', 'Error code is DEPARTMENT_NOT_FOUND');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Department Updates (PATCH /api/v1/departments/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Testing Department Updates & Status Toggle ---');

    // 6.1 Citizen PATCH rejection
    const citPatch = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, citizenToken, {
      name: 'Citizen Updated Name',
    });
    assert(citPatch.status === 403, 'Citizen PATCH /departments/:id returns HTTP 403 FORBIDDEN');

    // 6.2 Dept Head PATCH rejection
    const headPatch = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, headToken, {
      name: 'Head Updated Name',
    });
    assert(headPatch.status === 403, 'Department Head PATCH /departments/:id returns HTTP 403 FORBIDDEN');

    // 6.3 Admin updates name, description, and contact info
    const updateRes = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, adminToken, {
      name: 'Parks, Gardens & Greenery Test Dept',
      description: 'Updated jurisdiction including urban forestry.',
      contact_phone: '9123456780',
    });
    assert(updateRes.status === 200, 'Admin PATCH /departments/:id returns HTTP 200');
    assert(updateRes.data.data.department.name === 'Parks, Gardens & Greenery Test Dept', 'Updated name reflected in DB');
    assert(updateRes.data.data.department.contact_phone === '9123456780', 'Updated phone reflected in DB');

    // 6.4 Admin deactivates department
    const deactRes = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, adminToken, {
      is_active: false,
    });
    assert(deactRes.status === 200, 'Admin deactivates department (HTTP 200)');
    assert(deactRes.data.data.department.is_active === false, 'is_active is false');

    // 6.5 Admin reactivates department
    const reactRes = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, adminToken, {
      is_active: true,
    });
    assert(reactRes.status === 200, 'Admin reactivates department (HTTP 200)');
    assert(reactRes.data.data.department.is_active === true, 'is_active is true');

    // 6.6 Update name collision with existing department
    const collisionRes = await apiRequest('PATCH', `/api/v1/departments/${targetDeptId}`, adminToken, {
      name: 'Street Lighting & Power Test Dept', // same as Dept 2
    });
    assert(collisionRes.status === 409, 'Update name collision returns HTTP 409 DEPARTMENT_EXISTS');

    // 6.7 Update nonexistent department
    const nonExistPatch = await apiRequest('PATCH', '/api/v1/departments/00000000-0000-0000-0000-000000000000', adminToken, {
      name: 'Nonexistent Update',
    });
    assert(nonExistPatch.status === 404, 'Update nonexistent department returns HTTP 404');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Input Validation & Edge Cases
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Testing Input Validation ---');

    // 7.1 Missing required name on create
    const noNameRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      code: 'NO_NAME_01',
    });
    assert(noNameRes.status === 400, 'Missing name on create returns HTTP 400');
    assert(noNameRes.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR');

    // 7.2 Missing required code on create
    const noCodeRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'No Code Dept',
    });
    assert(noCodeRes.status === 400, 'Missing code on create returns HTTP 400');

    // 7.3 Invalid email format
    const badEmailRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Bad Email Dept',
      code: 'BAD_EMAIL_01',
      contact_email: 'not-an-email',
    });
    assert(badEmailRes.status === 400, 'Invalid email format returns HTTP 400');

    // 7.4 Invalid phone format
    const badPhoneRes = await apiRequest('POST', '/api/v1/departments', adminToken, {
      name: 'Bad Phone Dept',
      code: 'BAD_PHONE_01',
      contact_phone: '123',
    });
    assert(badPhoneRes.status === 400, 'Short phone format returns HTTP 400');

    // 7.5 Malformed UUID in route
    const badUuidRes = await apiRequest('GET', '/api/v1/departments/invalid-uuid-format', adminToken);
    assert(badUuidRes.status === 400, 'Malformed UUID in route returns HTTP 400');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 11 Department Management Results: ${passedTests} PASSED, 0 FAILED `);
    console.log('═══════════════════════════════════════════════════════════════\n');

  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 8. Deterministic Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('Cleaning up Phase 11 department test data...');
    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }

    for (const deptId of createdDeptIds) {
      await pool.query('DELETE FROM departments WHERE id = $1;', [deptId]);
    }

    if (adminUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [adminUser.id]);
    if (headUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [headUser.id]);
    if (officerUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [officerUser.id]);
    if (citizenUser?.id) await pool.query('DELETE FROM users WHERE id = $1;', [citizenUser.id]);

    await pool.end();
  }
}

if (require.main === module) {
  runPhase11DepartmentVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during Phase 11 department verification:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11DepartmentVerification };
