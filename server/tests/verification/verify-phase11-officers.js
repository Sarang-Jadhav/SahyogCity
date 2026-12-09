/**
 * SahyogCity Backend — Phase 11 Officer Management Verification Suite
 *
 * Verifies all Officer Management & Workload Roster requirements:
 *   1. Admin officer listing works with pagination, global visibility
 *   2. Department-scoped officer listing works for Department Heads and Field Officers
 *   3. Officer search by name, designation, and badge number
 *   4. Department filtering for Admin
 *   5. Availability filtering (available vs busy)
 *   6. Pagination works (page, limit, total, totalPages)
 *   7. Officer details retrieval (GET /api/v1/officers/:id) with joined user & dept info
 *   8. Officer creation (POST /api/v1/officers) by Admin promotes citizen to officer
 *   9. Duplicate officer assignment rejection (409 OFFICER_EXISTS)
 *  10. Duplicate badge number rejection (409 DUPLICATE_BADGE)
 *  11. Officer updates (PATCH /api/v1/officers/:id) by Admin (designation, workload, availability, dept reassignment)
 *  12. Officer updates by Department Head (scoped strictly to own department)
 *  13. Department Head cannot cross department boundaries (403 DEPARTMENT_ACCESS_DENIED)
 *  14. Department Head cannot reassign department (403 FORBIDDEN)
 *  15. Unauthorized Citizen access is rejected across all endpoints (403 FORBIDDEN)
 *  16. Field Officer cannot create or update officers (403 FORBIDDEN)
 *  17. Unauthenticated access rejected with 401 UNAUTHORIZED
 *  18. Non-negative workload validation and accuracy
 *  19. Safe deterministic cleanup
 *  20. Clean process termination with exit code 0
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

async function runPhase11OfficerVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 11 Officer Management Verification Suite ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUserAlpha, headUserBeta, officerUserAlpha, officerUserBeta, citizenUser1, citizenUser2;
  let adminToken, headTokenAlpha, headTokenBeta, officerTokenAlpha, officerTokenBeta, citizenToken1;
  let deptAlpha, deptBeta;
  let headOfficerAlpha, headOfficerBeta, officerRecordAlpha, officerRecordBeta;
  let createdOfficerIds = [];
  let createdUserIds = [];
  let createdDeptIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Departments, Users & Officers) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create 2 Departments
    const deptAlphaRes = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Alpha Test Department', 'ALPHA_TEST_DEPT', 'Department for testing officer management alpha', true)
      RETURNING id, name, code;
    `);
    deptAlpha = deptAlphaRes.rows[0];
    createdDeptIds.push(deptAlpha.id);

    const deptBetaRes = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Beta Test Department', 'BETA_TEST_DEPT', 'Department for testing officer management beta', true)
      RETURNING id, name, code;
    `);
    deptBeta = deptBetaRes.rows[0];
    createdDeptIds.push(deptBeta.id);

    // 1.2 Create Admin User
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Admin Officer Test', 'admin_off_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    // 1.3 Create Dept Head Alpha User & Officer Record
    const headAlphaRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Head Alpha Test', 'head_alpha_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUserAlpha = headAlphaRes.rows[0];
    createdUserIds.push(headUserAlpha.id);
    headTokenAlpha = generateAccessToken({ sub: headUserAlpha.id, email: headUserAlpha.email, role: 'department_head' });

    const headOffAlphaRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Department Supervisor Alpha', 'HEAD-ALPHA-01', true, 1)
      RETURNING id, user_id, department_id;
    `, [headUserAlpha.id, deptAlpha.id]);
    headOfficerAlpha = headOffAlphaRes.rows[0];
    createdOfficerIds.push(headOfficerAlpha.id);

    // 1.4 Create Dept Head Beta User & Officer Record
    const headBetaRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Head Beta Test', 'head_beta_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUserBeta = headBetaRes.rows[0];
    createdUserIds.push(headUserBeta.id);
    headTokenBeta = generateAccessToken({ sub: headUserBeta.id, email: headUserBeta.email, role: 'department_head' });

    const headOffBetaRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Department Supervisor Beta', 'HEAD-BETA-01', true, 2)
      RETURNING id, user_id, department_id;
    `, [headUserBeta.id, deptBeta.id]);
    headOfficerBeta = headOffBetaRes.rows[0];
    createdOfficerIds.push(headOfficerBeta.id);

    // 1.5 Create Officer Alpha User & Record
    const offAlphaRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Officer Alpha Inspector', 'officer_alpha_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUserAlpha = offAlphaRes.rows[0];
    createdUserIds.push(officerUserAlpha.id);
    officerTokenAlpha = generateAccessToken({ sub: officerUserAlpha.id, email: officerUserAlpha.email, role: 'officer' });

    const offRecordAlphaRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Field Inspector Alpha', 'OFF-ALPHA-99', true, 3)
      RETURNING id, user_id, department_id;
    `, [officerUserAlpha.id, deptAlpha.id]);
    officerRecordAlpha = offRecordAlphaRes.rows[0];
    createdOfficerIds.push(officerRecordAlpha.id);

    // 1.6 Create Officer Beta User & Record
    const offBetaRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Officer Beta Inspector', 'officer_beta_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUserBeta = offBetaRes.rows[0];
    createdUserIds.push(officerUserBeta.id);
    officerTokenBeta = generateAccessToken({ sub: officerUserBeta.id, email: officerUserBeta.email, role: 'officer' });

    const offRecordBetaRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, 'Field Inspector Beta', 'OFF-BETA-99', false, 5)
      RETURNING id, user_id, department_id;
    `, [officerUserBeta.id, deptBeta.id]);
    officerRecordBeta = offRecordBetaRes.rows[0];
    createdOfficerIds.push(officerRecordBeta.id);

    // 1.7 Create Citizen Users
    const citizen1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Citizen Candidate One', 'citizen_cand1@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser1 = citizen1Res.rows[0];
    createdUserIds.push(citizenUser1.id);
    citizenToken1 = generateAccessToken({ sub: citizenUser1.id, email: citizenUser1.email, role: 'citizen' });

    const citizen2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Citizen Candidate Two', 'citizen_cand2@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser2 = citizen2Res.rows[0];
    createdUserIds.push(citizenUser2.id);

    assert(createdOfficerIds.length === 4, 'Test fixtures (4 officers, 2 depts, 7 users) provisioned successfully.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Test Server
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 2. Starting Test Server ---');
    await new Promise((resolve) => {
      serverInstance = http.createServer(app);
      serverInstance.listen(0, () => {
        serverPort = serverInstance.address().port;
        console.log(`  Test server listening on ephemeral port ${serverPort}`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Admin Officer Listing (GET /api/v1/officers)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Admin Officer Listing ---');
    const adminListRes = await apiRequest('GET', '/api/v1/officers', adminToken);
    assert(adminListRes.status === 200, 'Admin can list officers (HTTP 200).');
    assert(adminListRes.data.status === 'success', 'Admin list response status is "success".');
    assert(Array.isArray(adminListRes.data.data.officers), 'Officers field is an array.');
    assert(adminListRes.data.data.pagination !== undefined, 'Pagination object is present.');
    assert(adminListRes.data.data.pagination.page === 1, 'Default page is 1.');
    assert(adminListRes.data.data.pagination.total >= 4, 'Total includes all provisioned test officers.');

    // Check officer structure
    const sampleOfficer = adminListRes.data.data.officers.find((o) => o.id === officerRecordAlpha.id);
    assert(sampleOfficer !== undefined, 'Officer Alpha record found in admin list.');
    assert(sampleOfficer.user_name === 'Officer Alpha Inspector', 'Officer user_name matches.');
    assert(sampleOfficer.department_name === 'Alpha Test Department', 'Officer department_name matches.');
    assert(sampleOfficer.badge_number === 'OFF-ALPHA-99', 'Officer badge_number matches.');
    assert(sampleOfficer.current_workload === 3, 'Officer current_workload matches.');
    assert(sampleOfficer.is_available === true, 'Officer is_available matches.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Department Head Scoped Listing
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Department Head Scoped Listing ---');
    const headAlphaListRes = await apiRequest('GET', '/api/v1/officers', headTokenAlpha);
    assert(headAlphaListRes.status === 200, 'Department Head Alpha can list officers (HTTP 200).');
    assert(
      headAlphaListRes.data.data.officers.every((o) => o.department_id === deptAlpha.id),
      'Department Head Alpha sees ONLY officers belonging to Alpha Department.'
    );
    assert(
      headAlphaListRes.data.data.officers.some((o) => o.id === officerRecordAlpha.id),
      'Department Head Alpha sees Officer Alpha in list.'
    );
    assert(
      !headAlphaListRes.data.data.officers.some((o) => o.id === officerRecordBeta.id),
      'Department Head Alpha DOES NOT see Officer Beta.'
    );

    // Cross-department request by Dept Head
    const headCrossDeptRes = await apiRequest('GET', `/api/v1/officers?department_id=${deptBeta.id}`, headTokenAlpha);
    assert(headCrossDeptRes.status === 403, 'Dept Head requesting another department receives HTTP 403.');
    assert(headCrossDeptRes.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Error code is DEPARTMENT_ACCESS_DENIED.');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Field Officer Scoped Listing
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Field Officer Scoped Listing ---');
    const officerAlphaListRes = await apiRequest('GET', '/api/v1/officers', officerTokenAlpha);
    assert(officerAlphaListRes.status === 200, 'Field Officer Alpha can list officers (HTTP 200).');
    assert(
      officerAlphaListRes.data.data.officers.every((o) => o.department_id === deptAlpha.id),
      'Field Officer Alpha is strictly department-scoped to Alpha Department.'
    );

    const officerCrossDeptRes = await apiRequest('GET', `/api/v1/officers?department_id=${deptBeta.id}`, officerTokenAlpha);
    assert(officerCrossDeptRes.status === 403, 'Field Officer requesting another department receives HTTP 403.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Search Filtering
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Search Filtering ---');
    const searchByNameRes = await apiRequest('GET', '/api/v1/officers?search=Alpha+Inspector', adminToken);
    assert(searchByNameRes.status === 200, 'Search by officer name returns HTTP 200.');
    assert(searchByNameRes.data.data.officers.length >= 1, 'Search found matching officer.');
    assert(searchByNameRes.data.data.officers[0].badge_number === 'OFF-ALPHA-99', 'Search accurately returned Officer Alpha.');

    const searchByBadgeRes = await apiRequest('GET', '/api/v1/officers?search=HEAD-BETA-01', adminToken);
    assert(searchByBadgeRes.status === 200, 'Search by badge number returns HTTP 200.');
    assert(searchByBadgeRes.data.data.officers.length === 1, 'Search found exact 1 officer for unique badge.');
    assert(searchByBadgeRes.data.data.officers[0].user_name === 'Head Beta Test', 'Search matched Head Beta.');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Department & Availability Filtering
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Department & Availability Filtering ---');
    const filterDeptBetaRes = await apiRequest('GET', `/api/v1/officers?department_id=${deptBeta.id}`, adminToken);
    assert(filterDeptBetaRes.status === 200, 'Admin department filtering returns HTTP 200.');
    assert(
      filterDeptBetaRes.data.data.officers.every((o) => o.department_id === deptBeta.id),
      'Admin department filter returns only Beta department officers.'
    );

    const filterAvailRes = await apiRequest('GET', '/api/v1/officers?is_available=false', adminToken);
    assert(filterAvailRes.status === 200, 'Availability filter is_available=false returns HTTP 200.');
    assert(
      filterAvailRes.data.data.officers.every((o) => o.is_available === false),
      'All returned officers have is_available=false.'
    );
    assert(
      filterAvailRes.data.data.officers.some((o) => o.id === officerRecordBeta.id),
      'Officer Beta (busy) is included in unavailable filter.'
    );

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Pagination Mechanics
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Pagination Mechanics ---');
    const page1Res = await apiRequest('GET', '/api/v1/officers?page=1&limit=2', adminToken);
    assert(page1Res.status === 200, 'Pagination page 1 returns HTTP 200.');
    assert(page1Res.data.data.officers.length === 2, 'Limit=2 returns exactly 2 officers.');
    assert(page1Res.data.data.pagination.page === 1, 'Pagination page is 1.');
    assert(page1Res.data.data.pagination.limit === 2, 'Pagination limit is 2.');
    assert(page1Res.data.data.pagination.totalPages >= 2, 'Total pages >= 2.');

    // ─────────────────────────────────────────────────────────────────────────
    // 9. Officer Details (GET /api/v1/officers/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Officer Details by UUID ---');
    const detailRes = await apiRequest('GET', `/api/v1/officers/${officerRecordAlpha.id}`, adminToken);
    assert(detailRes.status === 200, 'Get officer details returns HTTP 200.');
    assert(detailRes.data.status === 'success', 'Detail status is "success".');
    const detailOfficer = detailRes.data.data.officer;
    assert(detailOfficer.id === officerRecordAlpha.id, 'Detail officer ID matches.');
    assert(detailOfficer.user_email === 'officer_alpha_test@sahyogcity.gov.in', 'Detail email matches.');
    assert(detailOfficer.department_code === 'ALPHA_TEST_DEPT', 'Detail department code matches.');
    assert(detailOfficer.designation === 'Field Inspector Alpha', 'Detail designation matches.');

    // Nonexistent officer
    const notFoundRes = await apiRequest('GET', '/api/v1/officers/a0000000-0000-0000-0000-000000000000', adminToken);
    assert(notFoundRes.status === 404, 'Nonexistent officer ID returns HTTP 404.');
    assert(notFoundRes.data.error === 'OFFICER_NOT_FOUND', 'Error code is OFFICER_NOT_FOUND.');

    // Malformed UUID
    const malformedRes = await apiRequest('GET', '/api/v1/officers/not-a-valid-uuid', adminToken);
    assert(malformedRes.status === 400, 'Malformed officer UUID returns HTTP 400.');

    // ─────────────────────────────────────────────────────────────────────────
    // 10. Officer Creation (POST /api/v1/officers)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 10. Officer Creation & Citizen Role Promotion ---');
    const createRes = await apiRequest('POST', '/api/v1/officers', adminToken, {
      user_id: citizenUser1.id,
      department_id: deptAlpha.id,
      designation: 'Junior Field Officer',
      badge_number: 'OFF-NEW-01',
      is_available: true,
    });
    assert(createRes.status === 201, 'Admin can create officer (HTTP 201).');
    assert(createRes.data.status === 'success', 'Create response status is "success".');
    const newOfficer = createRes.data.data.officer;
    assert(newOfficer.user_id === citizenUser1.id, 'New officer is linked to target user.');
    assert(newOfficer.department_id === deptAlpha.id, 'New officer is assigned to Dept Alpha.');
    assert(newOfficer.badge_number === 'OFF-NEW-01', 'Badge number stored properly.');
    createdOfficerIds.push(newOfficer.id);

    // Verify user role was promoted from 'citizen' to 'officer'
    const userRoleCheck = await pool.query('SELECT role_id FROM users WHERE id = $1;', [citizenUser1.id]);
    assert(userRoleCheck.rows[0].role_id === 'officer', 'User role successfully promoted to "officer" in PostgreSQL.');

    // Duplicate promotion rejection
    const dupOfficerRes = await apiRequest('POST', '/api/v1/officers', adminToken, {
      user_id: citizenUser1.id,
      department_id: deptBeta.id,
      designation: 'Duplicate Officer',
    });
    assert(dupOfficerRes.status === 409, 'Duplicate officer creation returns HTTP 409.');
    assert(dupOfficerRes.data.error === 'OFFICER_EXISTS', 'Error code is OFFICER_EXISTS.');

    // Duplicate badge rejection
    const dupBadgeRes = await apiRequest('POST', '/api/v1/officers', adminToken, {
      user_id: citizenUser2.id,
      department_id: deptBeta.id,
      designation: 'Badge Conflict Officer',
      badge_number: 'OFF-NEW-01', // same badge
    });
    assert(dupBadgeRes.status === 409, 'Duplicate badge number returns HTTP 409.');
    assert(dupBadgeRes.data.error === 'DUPLICATE_BADGE', 'Error code is DUPLICATE_BADGE.');

    // ─────────────────────────────────────────────────────────────────────────
    // 11. Officer Updates (PATCH /api/v1/officers/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 11. Officer Updates & Department Reassignment ---');
    // 11.1 Admin updates designation, badge, workload, and availability
    const adminUpdateRes = await apiRequest('PATCH', `/api/v1/officers/${newOfficer.id}`, adminToken, {
      designation: 'Senior Field Lead',
      badge_number: 'OFF-NEW-01-REV',
      current_workload: 4,
      is_available: false,
    });
    assert(adminUpdateRes.status === 200, 'Admin can update officer fields (HTTP 200).');
    assert(adminUpdateRes.data.data.officer.designation === 'Senior Field Lead', 'Designation updated.');
    assert(adminUpdateRes.data.data.officer.badge_number === 'OFF-NEW-01-REV', 'Badge number updated.');
    assert(adminUpdateRes.data.data.officer.current_workload === 4, 'Current workload updated to 4.');
    assert(adminUpdateRes.data.data.officer.is_available === false, 'Availability updated to false.');

    // 11.2 Admin reassigns officer from Dept Alpha to Dept Beta
    const adminReassignRes = await apiRequest('PATCH', `/api/v1/officers/${newOfficer.id}`, adminToken, {
      department_id: deptBeta.id,
    });
    assert(adminReassignRes.status === 200, 'Admin can reassign officer department (HTTP 200).');
    assert(adminReassignRes.data.data.officer.department_id === deptBeta.id, 'Department reallocated to Dept Beta.');

    // 11.3 Department Head Beta updates officer in their department
    const headUpdateRes = await apiRequest('PATCH', `/api/v1/officers/${newOfficer.id}`, headTokenBeta, {
      designation: 'Beta Sector Lead',
      is_available: true,
      current_workload: 2,
    });
    assert(headUpdateRes.status === 200, 'Department Head Beta can update officer in their department (HTTP 200).');
    assert(headUpdateRes.data.data.officer.designation === 'Beta Sector Lead', 'Head updated designation.');
    assert(headUpdateRes.data.data.officer.is_available === true, 'Head updated availability to true.');
    assert(headUpdateRes.data.data.officer.current_workload === 2, 'Head updated workload to 2.');

    // 11.4 Department Head Alpha tries to update officer in Dept Beta (forbidden)
    const headForbiddenUpdate = await apiRequest('PATCH', `/api/v1/officers/${newOfficer.id}`, headTokenAlpha, {
      designation: 'Unauthorized Modification',
    });
    assert(headForbiddenUpdate.status === 403, 'Dept Head Alpha modifying Dept Beta officer receives HTTP 403.');
    assert(headForbiddenUpdate.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Error is DEPARTMENT_ACCESS_DENIED.');

    // 11.5 Department Head tries to reassign department (admin only)
    const headDeptReassign = await apiRequest('PATCH', `/api/v1/officers/${officerRecordAlpha.id}`, headTokenAlpha, {
      department_id: deptBeta.id,
    });
    assert(headDeptReassign.status === 403, 'Dept Head attempting department reassignment receives HTTP 403.');

    // 11.6 Negative workload validation
    const invalidWorkloadRes = await apiRequest('PATCH', `/api/v1/officers/${officerRecordAlpha.id}`, adminToken, {
      current_workload: -5,
    });
    assert(invalidWorkloadRes.status === 400, 'Negative workload is rejected with HTTP 400.');

    // ─────────────────────────────────────────────────────────────────────────
    // 12. Security & RBAC Boundary Enforcement
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 12. Security & RBAC Enforcement ---');

    // Citizen access blocked
    const citizenListRes = await apiRequest('GET', '/api/v1/officers', citizenToken1);
    assert(citizenListRes.status === 403, 'Citizen listing officers receives HTTP 403 FORBIDDEN.');

    const citizenCreateRes = await apiRequest('POST', '/api/v1/officers', citizenToken1, {
      user_id: citizenUser2.id,
      department_id: deptAlpha.id,
      designation: 'Unauthorized Officer',
    });
    assert(citizenCreateRes.status === 403, 'Citizen creating officer receives HTTP 403 FORBIDDEN.');

    const citizenUpdateRes = await apiRequest('PATCH', `/api/v1/officers/${officerRecordAlpha.id}`, citizenToken1, {
      is_available: false,
    });
    assert(citizenUpdateRes.status === 403, 'Citizen updating officer receives HTTP 403 FORBIDDEN.');

    // Field Officer cannot create or update officers
    const officerCreateRes = await apiRequest('POST', '/api/v1/officers', officerTokenAlpha, {
      user_id: citizenUser2.id,
      department_id: deptAlpha.id,
      designation: 'Officer Appointed Officer',
    });
    assert(officerCreateRes.status === 403, 'Field Officer creating officer receives HTTP 403 FORBIDDEN.');

    const officerUpdateRes = await apiRequest('PATCH', `/api/v1/officers/${officerRecordBeta.id}`, officerTokenAlpha, {
      is_available: false,
    });
    assert(officerUpdateRes.status === 403, 'Field Officer modifying officer receives HTTP 403 FORBIDDEN.');

    // Unauthenticated access blocked
    const unauthRes = await apiRequest('GET', '/api/v1/officers');
    assert(unauthRes.status === 401, 'Unauthenticated request receives HTTP 401 UNAUTHORIZED.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`   Phase 11 Officer Management Verification: ${passedTests}/${totalTests} PASSED`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    return { total: totalTests, passed: passedTests };
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // Teardown & Clean Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Teardown] Cleaning test records...');
    try {
      if (createdOfficerIds.length > 0) {
        await pool.query('DELETE FROM officers WHERE id = ANY($1::uuid[]);', [createdOfficerIds]);
      }
      if (createdUserIds.length > 0) {
        await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[]);', [createdUserIds]);
      }
      if (createdDeptIds.length > 0) {
        await pool.query('DELETE FROM departments WHERE id = ANY($1::uuid[]);', [createdDeptIds]);
      }
    } catch (cleanupErr) {
      console.warn('Cleanup notice:', cleanupErr.message);
    }

    if (serverInstance) {
      await new Promise((res) => serverInstance.close(res));
    }
  }
}

if (require.main === module) {
  runPhase11OfficerVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during Phase 11 Officer verification:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11OfficerVerification };
