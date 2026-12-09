/**
 * SahyogCity Backend — Phase 11 Analytics Foundation Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Authentication & RBAC enforcement (Citizens forbidden, unauthenticated 401)
 *   2. Department Head & Officer department-scoped isolation & cross-department access denial
 *   3. Municipal-wide Administrator analytics queries
 *   4. KPI aggregation accuracy (Total, Active, Resolved, Closed, Reopened, Resolution Rate %, Avg Resolution Time)
 *   5. SLA compliance calculations (Met vs Breached, compliance rate %)
 *   6. Citizen satisfaction metrics (Rating, satisfied/unsatisfied counts)
 *   7. Multi-dimensional filter queries (Date range, Ward, Category, Department, Status, Priority, Severity)
 *   8. Combined filter evaluation
 *   9. Zero-result safety & empty boundary handling (no division by zero)
 *  10. Input validation on malformed UUIDs, invalid dates, and invalid enums
 *  11. Sub-endpoints (/kpis, /categories, /wards, /departments, /officers, /trends, /sla, consolidated /)
 *  12. Safe process termination with exit code 0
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

async function runPhase11Verification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 11 Analytics Foundation Test Suite       ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan, officerRoads, citizen1;
  let adminToken, headSanToken, officerSanToken, officerRoadsToken, citizenToken;
  let deptSanitation, deptRoads, ward1, ward2, catGarbage, catPothole;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Setup Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users, Roles, Departments, Categories, Wards) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1. Departments
    const deptSanRes = await pool.query(`
      INSERT INTO departments (name, code, contact_email, is_active)
      VALUES ('Sanitation Test Dept 11', 'SAN_TEST_11', 'san11@sahyogcity.gov.in', true)
      RETURNING id, name, code;
    `);
    deptSanitation = deptSanRes.rows[0];

    const deptRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, contact_email, is_active)
      VALUES ('Roads Test Dept 11', 'ROADS_TEST_11', 'roads11@sahyogcity.gov.in', true)
      RETURNING id, name, code;
    `);
    deptRoads = deptRoadsRes.rows[0];

    // 2. Categories
    const catGarbRes = await pool.query(`
      INSERT INTO categories (name, code, department_id, is_active)
      VALUES ('Garbage Test 11', 'GARB_TEST_11', $1, true)
      RETURNING id, name, code;
    `, [deptSanitation.id]);
    catGarbage = catGarbRes.rows[0];

    const catPotRes = await pool.query(`
      INSERT INTO categories (name, code, department_id, is_active)
      VALUES ('Pothole Test 11', 'POT_TEST_11', $1, true)
      RETURNING id, name, code;
    `, [deptRoads.id]);
    catPothole = catPotRes.rows[0];

    // 3. Wards
    const ward1Res = await pool.query(`
      INSERT INTO wards (ward_number, name, description, is_active)
      VALUES (991, 'Ward 991 Test', 'North Sector', true)
      RETURNING id, ward_number, name;
    `);
    ward1 = ward1Res.rows[0];

    const ward2Res = await pool.query(`
      INSERT INTO wards (ward_number, name, description, is_active)
      VALUES (992, 'Ward 992 Test', 'South Sector', true)
      RETURNING id, ward_number, name;
    `);
    ward2 = ward2Res.rows[0];

    // 4. Users
    const adminUserRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('admin', 'Admin Analytics Tester', 'admin11@sahyogcity.gov.in', $1, true)
      RETURNING id, role_id, name, email;
    `, [pwdHash]);
    adminUser = adminUserRes.rows[0];

    const headSanUserRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('department_head', 'Head Sanitation 11', 'headsan11@sahyogcity.gov.in', $1, true)
      RETURNING id, role_id, name, email;
    `, [pwdHash]);
    headSanitation = headSanUserRes.rows[0];

    const officerSanUserRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('officer', 'Officer Sanitation 11', 'offsan11@sahyogcity.gov.in', $1, true)
      RETURNING id, role_id, name, email;
    `, [pwdHash]);
    officerSan = officerSanUserRes.rows[0];

    const officerRoadsUserRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('officer', 'Officer Roads 11', 'offroads11@sahyogcity.gov.in', $1, true)
      RETURNING id, role_id, name, email;
    `, [pwdHash]);
    officerRoads = officerRoadsUserRes.rows[0];

    const citizenRes = await pool.query(`
      INSERT INTO users (role_id, name, email, password_hash, is_active)
      VALUES ('citizen', 'Citizen Tester 11', 'citizen11@sahyogcity.gov.in', $1, true)
      RETURNING id, role_id, name, email;
    `, [pwdHash]);
    citizen1 = citizenRes.rows[0];

    // 5. Officer Profiles
    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES 
        ($1, $2, 'Chief Sanitation Inspector', 'HEAD-SAN-11', true, 0),
        ($3, $2, 'Sanitation Field Officer', 'OFF-SAN-11', true, 2),
        ($4, $5, 'Roads Field Officer', 'OFF-ROADS-11', true, 1);
    `, [headSanitation.id, deptSanitation.id, officerSan.id, officerRoads.id, deptRoads.id]);

    const offSanRecordRes = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [officerSan.id]);
    const officerSanId = offSanRecordRes.rows[0].id;

    const offRoadsRecordRes = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [officerRoads.id]);
    const officerRoadsId = offRoadsRecordRes.rows[0].id;

    // 6. Generate Tokens
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: 'department_head', email: headSanitation.email });
    officerSanToken = generateAccessToken({ sub: officerSan.id, role: 'officer', email: officerSan.email });
    officerRoadsToken = generateAccessToken({ sub: officerRoads.id, role: 'officer', email: officerRoads.email });
    citizenToken = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    assert(adminToken && headSanToken && officerSanToken && citizenToken, 'Test tokens successfully created');

    // 7. Seed Controlled Complaints Fixture
    // Base times
    const now = new Date();
    const twoDaysAgo = new Date(now.getTime() - 48 * 3600 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
    const twelveHoursAgo = new Date(now.getTime() - 12 * 3600 * 1000);
    const inTwelveHours = new Date(now.getTime() + 12 * 3600 * 1000);
    const pastSla = new Date(now.getTime() - 6 * 3600 * 1000);
    const c2SlaDeadline = new Date(now.getTime() - 36 * 3600 * 1000);

    // Complaint 1: Sanitation, Ward 1, RESOLVED (Resolved in 24h, within SLA), Satisfied Review (Rating 5)
    const c1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, ward_id, assigned_officer_id,
        title, description, status, priority, severity,
        created_at, sla_deadline, resolved_at, reopen_count
      ) VALUES (
        $1, $2, $3, $4, $5,
        'Garbage Pile Near Park 11', 'Severe overflow', 'RESOLVED', 'HIGH', 'HIGH',
        $6, $7, $8, 0
      ) RETURNING id;
    `, [citizen1.id, deptSanitation.id, catGarbage.id, ward1.id, officerSanId, twoDaysAgo, inTwelveHours, oneDayAgo]);
    const c1Id = c1Res.rows[0].id;

    await pool.query(`
      INSERT INTO citizen_reviews (complaint_id, citizen_id, is_satisfied, rating, feedback)
      VALUES ($1, $2, true, 5, 'Quick resolution, thank you!');
    `, [c1Id, citizen1.id]);

    // Complaint 2: Sanitation, Ward 1, CLOSED (Reopened once, Resolved in 36h, SLA breached), Unsatisfied Review (Rating 2)
    const c2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, ward_id, assigned_officer_id,
        title, description, status, priority, severity,
        created_at, sla_deadline, resolved_at, closed_at, reopen_count
      ) VALUES (
        $1, $2, $3, $4, $5,
        'Overflowing Bin Market 11', 'Bins rotting', 'CLOSED', 'CRITICAL', 'CRITICAL',
        $6, $7, $8, $9, 1
      ) RETURNING id;
    `, [citizen1.id, deptSanitation.id, catGarbage.id, ward1.id, officerSanId, twoDaysAgo, c2SlaDeadline, twelveHoursAgo, now]);
    const c2Id = c2Res.rows[0].id;

    await pool.query(`
      INSERT INTO citizen_reviews (complaint_id, citizen_id, is_satisfied, rating, feedback)
      VALUES ($1, $2, false, 2, 'Took too long to fix.');
    `, [c2Id, citizen1.id]);

    // Complaint 3: Sanitation, Ward 2, IN_PROGRESS (Active, SLA breached right now)
    await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, ward_id, assigned_officer_id,
        title, description, status, priority, severity,
        created_at, sla_deadline, reopen_count
      ) VALUES (
        $1, $2, $3, $4, $5,
        'Blocked Drain 11', 'Dirty water backing up', 'IN_PROGRESS', 'HIGH', 'HIGH',
        $6, $7, 0
      );
    `, [citizen1.id, deptSanitation.id, catGarbage.id, ward2.id, officerSanId, twoDaysAgo, pastSla]);

    // Complaint 4: Sanitation, Ward 2, SUBMITTED (Active, SLA on track)
    await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, ward_id,
        title, description, status, priority, severity,
        created_at, sla_deadline, reopen_count
      ) VALUES (
        $1, $2, $3, $4,
        'Dead animal 11', 'Road hazard', 'SUBMITTED', 'MEDIUM', 'MEDIUM',
        $5, $6, 0
      );
    `, [citizen1.id, deptSanitation.id, catGarbage.id, ward2.id, twelveHoursAgo, inTwelveHours]);

    // Complaint 5: Roads, Ward 1, IN_PROGRESS (Active, Roads Dept)
    await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, ward_id, assigned_officer_id,
        title, description, status, priority, severity,
        created_at, sla_deadline, reopen_count
      ) VALUES (
        $1, $2, $3, $4, $5,
        'Deep Pothole Sector 991', 'Damaging tires', 'IN_PROGRESS', 'CRITICAL', 'CRITICAL',
        $6, $7, 0
      );
    `, [citizen1.id, deptRoads.id, catPothole.id, ward1.id, officerRoadsId, oneDayAgo, inTwelveHours]);

    console.log('✅ Fixtures created: 4 Sanitation complaints + 1 Roads complaint.');

    // ─────────────────────────────────────────────────────────────────────────
    // Start HTTP Server
    // ─────────────────────────────────────────────────────────────────────────
    serverInstance = http.createServer(app);
    await new Promise((resolve) => {
      serverInstance.listen(0, () => {
        serverPort = serverInstance.address().port;
        console.log(`Server listening on port ${serverPort}\n`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 1: Authentication & RBAC Access Control
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 2. Testing Authentication & RBAC Scoping ---');

    // Test 1: Unauthenticated request fails with 401
    const unauthRes = await apiRequest('GET', '/api/v1/analytics/overview');
    assert(unauthRes.status === 401, 'Unauthenticated request receives HTTP 401');
    assert(unauthRes.data.error === 'UNAUTHORIZED', 'Unauthenticated response returns UNAUTHORIZED');

    // Test 2: Citizen role fails with 403
    const citizenResAuth = await apiRequest('GET', '/api/v1/analytics/overview', citizenToken);
    assert(citizenResAuth.status === 403, 'Citizen request receives HTTP 403');
    assert(citizenResAuth.data.error === 'FORBIDDEN', 'Citizen request returns FORBIDDEN error');

    // Test 3: Officer access succeeds with 200
    const offResAuth = await apiRequest('GET', '/api/v1/analytics/overview', officerSanToken);
    assert(offResAuth.status === 200, 'Officer request receives HTTP 200');
    assert(offResAuth.data.status === 'success', 'Officer receives success status');
    assert(offResAuth.data.data.filters.departmentId === deptSanitation.id, 'Officer query automatically scoped to their department');
    assert(offResAuth.data.data.filters.isDepartmentScoped === true, 'Officer query flags isDepartmentScoped = true');

    // Test 4: Department Head access succeeds with 200
    const headResAuth = await apiRequest('GET', '/api/v1/analytics/overview', headSanToken);
    assert(headResAuth.status === 200, 'Department Head request receives HTTP 200');
    assert(headResAuth.data.data.filters.departmentId === deptSanitation.id, 'Department Head query automatically scoped to their department');

    // Test 5: Department Head attempting cross-department access is rejected with 403
    const headCrossRes = await apiRequest('GET', `/api/v1/analytics/overview?department_id=${deptRoads.id}`, headSanToken);
    assert(headCrossRes.status === 403, 'Department Head cross-department request receives HTTP 403');
    assert(headCrossRes.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Cross-department query returns DEPARTMENT_ACCESS_DENIED');

    // Test 6: Officer attempting cross-department access is rejected with 403
    const offCrossRes = await apiRequest('GET', `/api/v1/analytics/overview?department_id=${deptRoads.id}`, officerSanToken);
    assert(offCrossRes.status === 403, 'Officer cross-department request receives HTTP 403');

    // Test 7: Admin access succeeds with global municipal view
    const adminResAuth = await apiRequest('GET', '/api/v1/analytics/overview', adminToken);
    assert(adminResAuth.status === 200, 'Admin request receives HTTP 200');
    assert(adminResAuth.data.data.kpis.totalComplaints >= 5, 'Admin sees all municipal complaints across departments');

    // Test 8: Admin can filter by any specific department
    const adminDeptRes = await apiRequest('GET', `/api/v1/analytics/overview?department_id=${deptSanitation.id}`, adminToken);
    assert(adminDeptRes.status === 200, 'Admin department-filtered request receives HTTP 200');
    assert(adminDeptRes.data.data.filters.departmentId === deptSanitation.id, 'Admin filter captures departmentId');
    assert(adminDeptRes.data.data.kpis.totalComplaints === 4, 'Admin filtered to Sanitation sees exactly 4 complaints');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 2: KPI Aggregation Math & Accuracy
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Testing KPI Aggregation Math & Correctness ---');

    const sanKpis = headResAuth.data.data.kpis;

    // Exact Sanitation KPIs: 4 complaints total (1 RESOLVED, 1 CLOSED, 1 IN_PROGRESS, 1 SUBMITTED)
    assert(sanKpis.totalComplaints === 4, `Sanitation totalComplaints is 4 (got ${sanKpis.totalComplaints})`);
    assert(sanKpis.activeComplaints === 2, `Sanitation activeComplaints is 2 (got ${sanKpis.activeComplaints})`);
    assert(sanKpis.resolvedComplaints === 1, `Sanitation resolvedComplaints is 1 (got ${sanKpis.resolvedComplaints})`);
    assert(sanKpis.closedComplaints === 1, `Sanitation closedComplaints is 1 (got ${sanKpis.closedComplaints})`);
    assert(sanKpis.reopenedComplaints === 1, `Sanitation reopenedComplaints is 1 (got ${sanKpis.reopenedComplaints})`);
    assert(sanKpis.totalReopenEvents === 1, `Sanitation totalReopenEvents is 1 (got ${sanKpis.totalReopenEvents})`);

    // Resolution rate: (1 resolved + 1 closed) / 4 * 100 = 50.0%
    assert(sanKpis.resolutionRatePercent === 50.0, `Sanitation resolutionRatePercent is 50.0% (got ${sanKpis.resolutionRatePercent})`);

    // Average resolution time:
    // c1: 24 hours, c2: 36 hours -> Average: 30.0 hours
    assert(Math.abs(sanKpis.avgResolutionTimeHours - 30.0) < 0.5, `Sanitation avgResolutionTimeHours is ~30.0 (got ${sanKpis.avgResolutionTimeHours})`);

    // SLA Metrics:
    // Total tracked: 4
    // Met: c1 (1)
    // Breached: c2 (resolved late), c3 (active past deadline) -> Total breached: 2
    // Active breaches: c3 (1)
    assert(sanKpis.totalSlaTracked === 4, `totalSlaTracked is 4 (got ${sanKpis.totalSlaTracked})`);
    assert(sanKpis.slaMetCount === 1, `slaMetCount is 1 (got ${sanKpis.slaMetCount})`);
    assert(sanKpis.slaBreachedCount === 2, `slaBreachedCount is 2 (got ${sanKpis.slaBreachedCount})`);
    assert(sanKpis.activeSlaBreaches === 1, `activeSlaBreaches is 1 (got ${sanKpis.activeSlaBreaches})`);

    // Citizen Satisfaction: 2 reviews (rating 5 + rating 2) -> Average: 3.5, satisfied: 1, unsatisfied: 1
    assert(sanKpis.avgCitizenRating === 3.5, `avgCitizenRating is 3.5 (got ${sanKpis.avgCitizenRating})`);
    assert(sanKpis.satisfiedReviewsCount === 1, `satisfiedReviewsCount is 1 (got ${sanKpis.satisfiedReviewsCount})`);
    assert(sanKpis.unsatisfiedReviewsCount === 1, `unsatisfiedReviewsCount is 1 (got ${sanKpis.unsatisfiedReviewsCount})`);
    assert(sanKpis.totalCitizenReviews === 2, `totalCitizenReviews is 2 (got ${sanKpis.totalCitizenReviews})`);

    // Distributions
    const byStatus = headResAuth.data.data.byStatus;
    assert(Array.isArray(byStatus) && byStatus.length === 4, 'byStatus contains 4 active statuses');

    const byPriority = headResAuth.data.data.byPriority;
    assert(Array.isArray(byPriority) && byPriority.length >= 2, 'byPriority contains priority breakdown');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 3: Filtering (Category, Ward, Status, Priority, Severity, Date)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Testing Multi-Dimensional Filters ---');

    // 1. Filter by Ward 1 (Sanitation Dept) -> Should match c1 and c2 (2 total)
    const ward1ResApi = await apiRequest('GET', `/api/v1/analytics/overview?ward_id=${ward1.id}`, headSanToken);
    assert(ward1ResApi.status === 200, 'Ward filter request receives HTTP 200');
    assert(ward1ResApi.data.data.kpis.totalComplaints === 2, `Ward 1 filter returns 2 complaints (got ${ward1ResApi.data.data.kpis.totalComplaints})`);

    // 2. Filter by Ward 2 (Sanitation Dept) -> Should match c3 and c4 (2 total)
    const ward2ResApi = await apiRequest('GET', `/api/v1/analytics/overview?ward_id=${ward2.id}`, headSanToken);
    assert(ward2ResApi.data.data.kpis.totalComplaints === 2, `Ward 2 filter returns 2 complaints (got ${ward2ResApi.data.data.kpis.totalComplaints})`);

    // 3. Filter by Category Garbage (Sanitation Dept) -> 4 complaints
    const catResApi = await apiRequest('GET', `/api/v1/analytics/overview?category_id=${catGarbage.id}`, headSanToken);
    assert(catResApi.data.data.kpis.totalComplaints === 4, `Category Garbage filter returns 4 complaints`);

    // 4. Filter by Category Pothole under Admin -> 1 complaint
    const catPotAdminApi = await apiRequest('GET', `/api/v1/analytics/overview?category_id=${catPothole.id}`, adminToken);
    assert(catPotAdminApi.data.data.kpis.totalComplaints === 1, `Category Pothole filter returns 1 complaint`);

    // 5. Filter by Priority CRITICAL (Sanitation Dept) -> 1 complaint (c2)
    const prioResApi = await apiRequest('GET', '/api/v1/analytics/overview?priority=CRITICAL', headSanToken);
    assert(prioResApi.data.data.kpis.totalComplaints === 1, `Priority CRITICAL returns 1 complaint`);

    // 6. Filter by Status IN_PROGRESS -> 1 complaint (c3)
    const statusResApi = await apiRequest('GET', '/api/v1/analytics/overview?status=IN_PROGRESS', headSanToken);
    assert(statusResApi.data.data.kpis.totalComplaints === 1, `Status IN_PROGRESS returns 1 complaint`);

    // 7. Filter by Status comma-separated RESOLVED,CLOSED -> 2 complaints (c1, c2)
    const multiStatusApi = await apiRequest('GET', '/api/v1/analytics/overview?status=RESOLVED,CLOSED', headSanToken);
    assert(multiStatusApi.data.data.kpis.totalComplaints === 2, `Multi-status RESOLVED,CLOSED returns 2 complaints`);

    // 8. Date Range Filter
    const startStr = new Date(now.getTime() - 18 * 3600 * 1000).toISOString();
    const dateRangeApi = await apiRequest('GET', `/api/v1/analytics/overview?startDate=${startStr}`, headSanToken);
    assert(dateRangeApi.data.data.kpis.totalComplaints === 1, `Date range >= 18h ago returns only complaint c4 (got ${dateRangeApi.data.data.kpis.totalComplaints})`);

    // 9. Combined Filter: Ward 1 + Priority CRITICAL -> exactly 1 complaint (c2)
    const combinedApi = await apiRequest('GET', `/api/v1/analytics/overview?ward_id=${ward1.id}&priority=CRITICAL`, headSanToken);
    assert(combinedApi.data.data.kpis.totalComplaints === 1, `Combined Ward 1 + CRITICAL returns 1 complaint`);

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 4: Zero Results & Empty Boundary Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Testing Zero-Result Safety & Boundary Invariants ---');

    // Future date range with 0 complaints
    const futureStart = new Date(now.getTime() + 100 * 3600 * 1000).toISOString();
    const futureEnd = new Date(now.getTime() + 200 * 3600 * 1000).toISOString();
    const zeroResApi = await apiRequest('GET', `/api/v1/analytics/overview?startDate=${futureStart}&endDate=${futureEnd}`, headSanToken);

    assert(zeroResApi.status === 200, 'Zero-result query receives HTTP 200');
    assert(zeroResApi.data.data.kpis.totalComplaints === 0, 'totalComplaints is 0');
    assert(zeroResApi.data.data.kpis.activeComplaints === 0, 'activeComplaints is 0');
    assert(zeroResApi.data.data.kpis.resolutionRatePercent === 0.0, 'resolutionRatePercent safely computes 0.0% without division by zero');
    assert(zeroResApi.data.data.kpis.avgResolutionTimeHours === 0.0, 'avgResolutionTimeHours safely returns 0.0');
    assert(zeroResApi.data.data.kpis.slaComplianceRatePercent === 100.0, 'slaComplianceRatePercent safely defaults to 100.0%');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 5: Query Validation & Malformed Input Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Testing Input Validation ---');

    // 1. Invalid startDate > endDate
    const invalidDateRange = await apiRequest('GET', '/api/v1/analytics/overview?startDate=2026-12-01&endDate=2026-01-01', headSanToken);
    assert(invalidDateRange.status === 400, 'startDate > endDate rejected with HTTP 400');
    assert(invalidDateRange.data.error === 'VALIDATION_ERROR', 'Rejection returns VALIDATION_ERROR');

    // 2. Malformed UUID for ward_id
    const malformedWard = await apiRequest('GET', '/api/v1/analytics/overview?ward_id=not-a-uuid', headSanToken);
    assert(malformedWard.status === 400, 'Malformed ward_id rejected with HTTP 400');

    // 3. Malformed UUID for department_id
    const malformedDept = await apiRequest('GET', '/api/v1/analytics/overview?department_id=bad-uuid', adminToken);
    assert(malformedDept.status === 400, 'Malformed department_id rejected with HTTP 400');

    // 4. Invalid Status enum
    const invalidStatus = await apiRequest('GET', '/api/v1/analytics/overview?status=SUPER_RESOLVED', headSanToken);
    assert(invalidStatus.status === 400, 'Invalid status enum rejected with HTTP 400');

    // 5. Invalid Priority enum
    const invalidPriority = await apiRequest('GET', '/api/v1/analytics/overview?priority=URGENT', headSanToken);
    assert(invalidPriority.status === 400, 'Invalid priority enum rejected with HTTP 400');

    // 6. Invalid Interval enum
    const invalidInterval = await apiRequest('GET', '/api/v1/analytics/trends?interval=century', headSanToken);
    assert(invalidInterval.status === 400, 'Invalid interval enum rejected with HTTP 400');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST SUITE 6: Sub-Endpoints & Breakdown Views
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Testing Breakdown Sub-Endpoints ---');

    // 1. /kpis
    const kpisApi = await apiRequest('GET', '/api/v1/analytics/kpis', headSanToken);
    assert(kpisApi.status === 200, 'GET /kpis returns HTTP 200');
    assert(kpisApi.data.data.kpis.totalComplaints === 4, 'GET /kpis returns totalComplaints = 4');

    // 2. /categories
    const categoriesApi = await apiRequest('GET', '/api/v1/analytics/categories', headSanToken);
    assert(categoriesApi.status === 200, 'GET /categories returns HTTP 200');
    assert(Array.isArray(categoriesApi.data.data.categories) && categoriesApi.data.data.categories.length > 0, 'GET /categories returns category list');
    assert(categoriesApi.data.data.categories[0].category_name === 'Garbage Test 11', 'Category breakdown shows Garbage Test 11');

    // 3. /wards
    const wardsApi = await apiRequest('GET', '/api/v1/analytics/wards', headSanToken);
    assert(wardsApi.status === 200, 'GET /wards returns HTTP 200');
    assert(Array.isArray(wardsApi.data.data.wards) && wardsApi.data.data.wards.length === 2, 'GET /wards returns 2 active wards');

    // 4. /departments (under Admin)
    const departmentsApi = await apiRequest('GET', '/api/v1/analytics/departments', adminToken);
    assert(departmentsApi.status === 200, 'GET /departments returns HTTP 200');
    assert(Array.isArray(departmentsApi.data.data.departments) && departmentsApi.data.data.departments.length >= 2, 'GET /departments returns departments list');

    // 5. /officers
    const officersApi = await apiRequest('GET', '/api/v1/analytics/officers', headSanToken);
    assert(officersApi.status === 200, 'GET /officers returns HTTP 200');
    assert(Array.isArray(officersApi.data.data.officers) && officersApi.data.data.officers.length > 0, 'GET /officers returns officer workload list');
    assert(officersApi.data.data.officers[0].badge_number === 'OFF-SAN-11', 'Officer roster lists OFF-SAN-11');

    // 6. /trends
    const trendsApi = await apiRequest('GET', '/api/v1/analytics/trends?interval=day', headSanToken);
    assert(trendsApi.status === 200, 'GET /trends returns HTTP 200');
    assert(Array.isArray(trendsApi.data.data.trends) && trendsApi.data.data.trends.length > 0, 'GET /trends returns time series periods');

    // 7. /sla
    const slaApi = await apiRequest('GET', '/api/v1/analytics/sla', headSanToken);
    assert(slaApi.status === 200, 'GET /sla returns HTTP 200');
    assert(slaApi.data.data.sla.total_sla_tracked === 4, 'GET /sla returns total_sla_tracked = 4');
    assert(slaApi.data.data.sla.total_sla_breached === 2, 'GET /sla returns total_sla_breached = 2');

    // 8. Consolidated /
    const consolidatedApi = await apiRequest('GET', '/api/v1/analytics', headSanToken);
    assert(consolidatedApi.status === 200, 'GET / (consolidated) returns HTTP 200');
    assert(consolidatedApi.data.data.kpis && consolidatedApi.data.data.byCategory && consolidatedApi.data.data.byWard, 'Consolidated payload contains KPIs, categories, and wards');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 11 Verification Results: ${passedTests} PASSED, 0 FAILED `);
    console.log('═══════════════════════════════════════════════════════════════\n');

  } finally {
    // Clean up test data
    console.log('Cleaning up Phase 11 test data...');
    try {
      if (deptSanitation && deptRoads) {
        await pool.query('DELETE FROM complaints WHERE department_id IN ($1, $2);', [deptSanitation.id, deptRoads.id]);
        await pool.query('DELETE FROM categories WHERE department_id IN ($1, $2);', [deptSanitation.id, deptRoads.id]);
        await pool.query('DELETE FROM officers WHERE department_id IN ($1, $2);', [deptSanitation.id, deptRoads.id]);
        await pool.query('DELETE FROM departments WHERE id IN ($1, $2);', [deptSanitation.id, deptRoads.id]);
      }
      if (ward1 && ward2) {
        await pool.query('DELETE FROM wards WHERE id IN ($1, $2);', [ward1.id, ward2.id]);
      }
      if (adminUser && headSanitation && officerSan && officerRoads && citizen1) {
        await pool.query('DELETE FROM users WHERE id IN ($1, $2, $3, $4, $5);', [
          adminUser.id,
          headSanitation.id,
          officerSan.id,
          officerRoads.id,
          citizen1.id,
        ]);
      }
    } catch (cleanupErr) {
      console.warn('Warning during test cleanup:', cleanupErr.message);
    }

    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }
  }
}

if (require.main === module) {
  runPhase11Verification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during Phase 11 verification:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11Verification };
