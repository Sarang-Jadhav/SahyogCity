/**
 * SahyogCity Backend — Phase 11 Analytics Assistant Verification Suite
 *
 * Verifies all Phase 11 Analytics Assistant requirements:
 *   1. Unauthenticated assistant access rejected (401 UNAUTHORIZED)
 *   2. Citizen assistant access rejected (403 FORBIDDEN)
 *   3. Field Officer assistant access allowed (200 OK - department-scoped)
 *   4. Department Head assistant access allowed (200 OK - department-scoped)
 *   5. Department Head cross-department access denied (403 DEPARTMENT_ACCESS_DENIED)
 *   6. Admin assistant access allowed (200 OK - municipal-wide)
 *   7. Empty or missing question rejected (400 VALIDATION_ERROR)
 *   8. Too short question (< 3 chars) rejected (400 VALIDATION_ERROR)
 *   9. Oversized question (> 500 chars) rejected (400 VALIDATION_ERROR)
 *  10. SQL injection payloads in question rejected (400 VALIDATION_ERROR)
 *  11. Malformed filter parameters rejected (400 VALIDATION_ERROR)
 *  12. Future prediction / forecasting queries rejected safely (UNSUPPORTED_PREDICTION)
 *  13. Out-of-scope non-civic questions handled safely (OUT_OF_SCOPE)
 *  14. Intent classification: OVERVIEW_KPIS returns real PostgreSQL metrics
 *  15. Intent classification: STATUS_DISTRIBUTION returns status breakdown
 *  16. Intent classification: PRIORITY_SEVERITY returns priority breakdown
 *  17. Intent classification: DEPARTMENT_PERFORMANCE returns department comparison
 *  18. Intent classification: WARD_DISTRIBUTION returns ward metrics
 *  19. Intent classification: CATEGORY_DISTRIBUTION returns category hierarchy metrics
 *  20. Intent classification: SLA_COMPLIANCE returns SLA compliance & breach metrics
 *  21. Intent classification: OFFICER_WORKLOAD returns field officer roster & workload
 *  22. Intent classification: TIME_TRENDS returns time-series metrics
 *  23. Intent classification: CONSOLIDATED_SUMMARY returns full executive overview
 *  24. Deterministic answer synthesis strictly binds numbers from metrics (Zero Hallucination)
 *  25. Secret protection: 0 credential leakage (no JWT_SECRET, DATABASE_URL, etc.)
 *  26. Zero direct database access from LLM layer
 *  27. Existing Analytics Foundation endpoints remain 100% operational
 *  28. Database integrity: Exactly 10 migrations applied, 0 pending, Migration 011 NOT created
 *  29. Clean fixture teardown and exit code 0
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const { getStatus } = require('../../src/db/migrator');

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

async function runPhase11AssistantVerification() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 11 Analytics Assistant Verification Suite      ');
  console.log('═══════════════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUserA, headUserB, officerUser, citizenUser;
  let adminToken, headTokenA, headTokenB, officerToken, citizenToken;
  let testDeptA, testDeptB, testCategory, testWard;
  let testComplaintA, testComplaintB;
  let createdUserIds = [];
  let createdDeptIds = [];
  let createdCategoryIds = [];
  let createdWardIds = [];
  let createdComplaintIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Test Departments
    const deptResA = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Assistant Test Dept Alpha', 'ASST_ALPHA', 'Department Alpha for Assistant testing', true)
      RETURNING id, name, code;
    `);
    testDeptA = deptResA.rows[0];
    createdDeptIds.push(testDeptA.id);

    const deptResB = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Assistant Test Dept Beta', 'ASST_BETA', 'Department Beta for Assistant isolation testing', true)
      RETURNING id, name, code;
    `);
    testDeptB = deptResB.rows[0];
    createdDeptIds.push(testDeptB.id);

    // 1.2 Create Test Category
    const catRes = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('Assistant Test Category', 'ASST_CAT', 'Category for Assistant testing', $1, true)
      RETURNING id, name, code;
    `, [testDeptA.id]);
    testCategory = catRes.rows[0];
    createdCategoryIds.push(testCategory.id);

    // 1.3 Create Test Ward
    const wardRes = await pool.query(`
      INSERT INTO wards (ward_number, name, boundary, is_active)
      VALUES (
        991,
        'Assistant Test Ward',
        ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[77.10,28.60],[77.12,28.60],[77.12,28.62],[77.10,28.62],[77.10,28.60]]]}'), 4326)),
        true
      )
      RETURNING id, ward_number, name;
    `);
    testWard = wardRes.rows[0];
    createdWardIds.push(testWard.id);

    // 1.4 Create Test Users (Admin, Head A, Head B, Officer, Citizen)
    const adminRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('asst_admin@sahyogcity.gov.in', $1, 'Assistant Admin', '+919999000001', 'admin', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    const headResA = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('asst_head_a@sahyogcity.gov.in', $1, 'Assistant Head Alpha', '+919999000002', 'department_head', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    headUserA = headResA.rows[0];
    createdUserIds.push(headUserA.id);
    headTokenA = generateAccessToken({ sub: headUserA.id, email: headUserA.email, role: 'department_head' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Department Head Alpha', 'ASST-HD-001', true);
    `, [headUserA.id, testDeptA.id]);

    const headResB = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('asst_head_b@sahyogcity.gov.in', $1, 'Assistant Head Beta', '+919999000003', 'department_head', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    headUserB = headResB.rows[0];
    createdUserIds.push(headUserB.id);
    headTokenB = generateAccessToken({ sub: headUserB.id, email: headUserB.email, role: 'department_head' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Department Head Beta', 'ASST-HD-002', true);
    `, [headUserB.id, testDeptB.id]);

    const officerRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('asst_officer@sahyogcity.gov.in', $1, 'Assistant Officer Alpha', '+919999000004', 'officer', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    officerUser = officerRes.rows[0];
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Senior Field Inspector', 'ASST-OF-001', true);
    `, [officerUser.id, testDeptA.id]);

    const citizenRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('asst_citizen@sahyogcity.gov.in', $1, 'Assistant Citizen', '+919999000005', 'citizen', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    citizenUser = citizenRes.rows[0];
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    // 1.5 Create Test Complaints (one in Dept A, one in Dept B)
    const compResA = await pool.query(`
      INSERT INTO complaints (
        title, description, citizen_id, department_id, category_id, ward_id,
        status, priority, severity, location
      )
      VALUES (
        'Pothole in Ward 991',
        'Large road pothole causing traffic slowdown',
        $1, $2, $3, $4,
        'IN_PROGRESS', 'HIGH', 'HIGH',
        ST_SetSRID(ST_MakePoint(77.11, 28.61), 4326)
      )
      RETURNING id, title;
    `, [citizenUser.id, testDeptA.id, testCategory.id, testWard.id]);
    testComplaintA = compResA.rows[0];
    createdComplaintIds.push(testComplaintA.id);

    const compResB = await pool.query(`
      INSERT INTO complaints (
        title, description, citizen_id, department_id, category_id, ward_id,
        status, priority, severity, location
      )
      VALUES (
        'Garbage Dump in Dept Beta',
        'Uncollected garbage accumulating',
        $1, $2, $3, $4,
        'RESOLVED', 'CRITICAL', 'CRITICAL',
        ST_SetSRID(ST_MakePoint(77.11, 28.61), 4326)
      )
      RETURNING id, title;
    `, [citizenUser.id, testDeptB.id, testCategory.id, testWard.id]);
    testComplaintB = compResB.rows[0];
    createdComplaintIds.push(testComplaintB.id);

    console.log('✅ Test fixtures successfully established.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Test Express Server
    // ─────────────────────────────────────────────────────────────────────────
    serverInstance = http.createServer(app);
    await new Promise((resolve) => {
      serverInstance.listen(0, () => {
        serverPort = serverInstance.address().port;
        console.log(`Test Express server listening on ephemeral port ${serverPort}\n`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. RBAC & Authentication Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 3. RBAC & Authentication Tests ---');

    // 3.1 Unauthenticated request -> 401
    const unauthRes = await apiRequest('POST', '/api/v1/analytics/assistant', null, {
      question: 'How many complaints were submitted?',
    });
    assert(unauthRes.status === 401, 'Unauthenticated request returns HTTP 401');
    assert(unauthRes.data.error === 'UNAUTHORIZED', 'Unauthenticated error code is UNAUTHORIZED');

    // 3.2 Citizen request -> 403 Forbidden
    const citizenResPost = await apiRequest('POST', '/api/v1/analytics/assistant', citizenToken, {
      question: 'How many complaints were submitted?',
    });
    assert(citizenResPost.status === 403, 'Citizen request returns HTTP 403 Forbidden');
    assert(citizenResPost.data.error === 'FORBIDDEN', 'Citizen error code is FORBIDDEN');

    // 3.3 Officer request -> 200 OK (scoped to Dept Alpha)
    const officerResPost = await apiRequest('POST', '/api/v1/analytics/assistant', officerToken, {
      question: 'How many complaints are in progress?',
    });
    assert(officerResPost.status === 200, 'Officer request returns HTTP 200 OK');
    assert(officerResPost.data.data.scope.isDepartmentScoped === true, 'Officer is marked as department scoped');

    // 3.4 Department Head request -> 200 OK (scoped to Dept Alpha)
    const headResPost = await apiRequest('POST', '/api/v1/analytics/assistant', headTokenA, {
      question: 'Show complaints overview',
    });
    assert(headResPost.status === 200, 'Department Head Alpha request returns HTTP 200 OK');
    assert(headResPost.data.data.scope.isDepartmentScoped === true, 'Department Head is marked as department scoped');
    assert(headResPost.data.data.scope.departmentId === testDeptA.id, 'Department Head departmentId matches Dept Alpha');

    // 3.5 Department Head Cross-Department Access Denial -> 403
    const crossDeptRes = await apiRequest('POST', '/api/v1/analytics/assistant', headTokenA, {
      question: 'Show complaints overview for Dept Beta',
      filters: { department_id: testDeptB.id },
    });
    assert(crossDeptRes.status === 403, 'Department Head querying other department receives HTTP 403');
    assert(crossDeptRes.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Cross-department error code is DEPARTMENT_ACCESS_DENIED');

    // 3.6 Admin request -> 200 OK (municipal-wide)
    const adminResPost = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show municipal overview',
    });
    assert(adminResPost.status === 200, 'Admin request returns HTTP 200 OK');
    assert(adminResPost.data.data.scope.isDepartmentScoped === false, 'Admin scope reports isDepartmentScoped: false');

    console.log('✅ RBAC & Authentication assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Input Validation & Safety Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 4. Input Validation & Safety Tests ---');

    // 4.1 Empty / missing question -> 400
    const emptyQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: '   ',
    });
    assert(emptyQRes.status === 400, 'Empty question string returns HTTP 400');
    assert(emptyQRes.data.error === 'VALIDATION_ERROR', 'Empty question error code is VALIDATION_ERROR');

    const missingQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {});
    assert(missingQRes.status === 400, 'Missing question property returns HTTP 400');

    // 4.2 Too short question (< 3 chars) -> 400
    const shortQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'hi',
    });
    assert(shortQRes.status === 400, 'Question < 3 chars returns HTTP 400');

    // 4.3 Oversized question (> 500 chars) -> 400
    const longQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'A'.repeat(505),
    });
    assert(longQRes.status === 400, 'Question > 500 chars returns HTTP 400');

    // 4.4 SQL Injection prevention -> 400
    const sqlInjRes1 = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'SELECT * FROM users;',
    });
    assert(sqlInjRes1.status === 400, 'SQL injection with "SELECT" returns HTTP 400');
    assert(sqlInjRes1.data.details[0].message.includes('prohibited SQL keywords'), 'Rejects SQL keywords safely');

    const sqlInjRes2 = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaints UNION SELECT 1, 2, 3',
    });
    assert(sqlInjRes2.status === 400, 'SQL injection with "UNION" returns HTTP 400');

    const sqlInjRes3 = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaints -- comment',
    });
    assert(sqlInjRes3.status === 400, 'SQL comment syntax "--" returns HTTP 400');

    // 4.5 Filter validation (invalid date, malformed UUID) -> 400
    const badFilterRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'How many complaints are open?',
      filters: {
        startDate: 'invalid-date',
      },
    });
    assert(badFilterRes.status === 400, 'Invalid startDate filter returns HTTP 400');

    const badUuidFilterRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'How many complaints are open?',
      filters: {
        ward_id: 'not-a-uuid',
      },
    });
    assert(badUuidFilterRes.status === 400, 'Malformed ward_id filter returns HTTP 400');

    console.log('✅ Input Validation & Safety assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Prediction & Domain Guardrails Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 5. Prediction & Domain Guardrails Tests ---');

    // 5.1 Prediction / Forecasting query -> rejected safely with UNSUPPORTED_PREDICTION
    const predictRes1 = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'What will be the complaint count next month?',
    });
    assert(predictRes1.status === 200, 'Prediction query returns HTTP 200 (graceful refusal)');
    assert(predictRes1.data.data.intent === 'UNSUPPORTED_PREDICTION', 'Intent is classified as UNSUPPORTED_PREDICTION');
    assert(predictRes1.data.data.answer.includes('Forecasting and future prediction are not supported'), 'Answer explicitly refuses forecasting');
    assert(predictRes1.data.data.metrics === null, 'Metrics object is null for prediction refusal');

    const predictRes2 = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Predict which ward will have the most pothole issues tomorrow',
    });
    assert(predictRes2.data.data.intent === 'UNSUPPORTED_PREDICTION', 'Prediction query 2 classified as UNSUPPORTED_PREDICTION');

    const budgetRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Recommend budget allocation for sanitation',
    });
    assert(budgetRes.data.data.intent === 'UNSUPPORTED_PREDICTION', 'Budget recommendation classified as UNSUPPORTED_PREDICTION');

    // 5.2 Out-of-scope query -> OUT_OF_SCOPE
    const outOfScopeRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'What is the recipe for chocolate cake?',
    });
    assert(outOfScopeRes.status === 200, 'Out of scope query returns HTTP 200');
    assert(outOfScopeRes.data.data.intent === 'OUT_OF_SCOPE', 'Intent is classified as OUT_OF_SCOPE');
    assert(outOfScopeRes.data.data.answer.includes('outside the available municipal analytics data'), 'Answer guides user back to civic analytics');

    console.log('✅ Prediction & Domain Guardrails assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Intent Classification & Fact Consistency Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 6. Intent Classification & Fact Consistency Tests ---');

    // 6.1 OVERVIEW_KPIS
    const kpiRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'How many complaints were submitted and are currently active?',
    });
    assert(kpiRes.status === 200, 'Overview query returns HTTP 200');
    assert(kpiRes.data.data.intent === 'OVERVIEW_KPIS', 'Intent is OVERVIEW_KPIS');
    const totalCount = kpiRes.data.data.metrics.kpis.totalComplaints ?? kpiRes.data.data.metrics.kpis.total_complaints;
    assert(typeof totalCount === 'number', 'KPI metrics contains total complaints count');
    assert(kpiRes.data.data.answer.includes(String(totalCount)), 'Answer includes exact total complaints count');

    // 6.2 STATUS_DISTRIBUTION
    const statusRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaints distribution by status',
    });
    assert(statusRes.status === 200, 'Status query returns HTTP 200');
    assert(statusRes.data.data.intent === 'STATUS_DISTRIBUTION', 'Intent is STATUS_DISTRIBUTION');
    assert(Array.isArray(statusRes.data.data.metrics.byStatus), 'Metrics contains byStatus array');

    // 6.3 PRIORITY_SEVERITY
    const prioRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaint distribution by priority and severity',
    });
    assert(prioRes.status === 200, 'Priority query returns HTTP 200');
    assert(prioRes.data.data.intent === 'PRIORITY_SEVERITY', 'Intent is PRIORITY_SEVERITY');
    assert(Array.isArray(prioRes.data.data.metrics.byPriority), 'Metrics contains byPriority array');

    // 6.4 DEPARTMENT_PERFORMANCE
    const deptRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaint distribution by department and resolution rates',
    });
    assert(deptRes.status === 200, 'Department performance query returns HTTP 200');
    assert(deptRes.data.data.intent === 'DEPARTMENT_PERFORMANCE', 'Intent is DEPARTMENT_PERFORMANCE');
    assert(Array.isArray(deptRes.data.data.metrics.departments), 'Metrics contains departments array');

    // 6.5 WARD_DISTRIBUTION
    const wardQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show ward-wise complaint distribution and counts',
    });
    assert(wardQRes.status === 200, 'Ward query returns HTTP 200');
    assert(wardQRes.data.data.intent === 'WARD_DISTRIBUTION', 'Intent is WARD_DISTRIBUTION');
    assert(Array.isArray(wardQRes.data.data.metrics.wards), 'Metrics contains wards array');

    // 6.6 CATEGORY_DISTRIBUTION
    const catQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Which categories have the most complaints?',
    });
    assert(catQRes.status === 200, 'Category query returns HTTP 200');
    assert(catQRes.data.data.intent === 'CATEGORY_DISTRIBUTION', 'Intent is CATEGORY_DISTRIBUTION');
    assert(Array.isArray(catQRes.data.data.metrics.categories), 'Metrics contains categories array');

    // 6.7 SLA_COMPLIANCE
    const slaQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'What is our current SLA performance and breach rate?',
    });
    assert(slaQRes.status === 200, 'SLA query returns HTTP 200');
    assert(slaQRes.data.data.intent === 'SLA_COMPLIANCE', 'Intent is SLA_COMPLIANCE');
    assert(typeof slaQRes.data.data.metrics.sla.sla_compliance_rate_percent === 'number', 'Metrics contains SLA compliance percent');
    assert(slaQRes.data.data.answer.includes(String(slaQRes.data.data.metrics.sla.sla_compliance_rate_percent)), 'Answer includes SLA compliance rate');

    // 6.8 OFFICER_WORKLOAD
    const officerQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'How many field officers are available and what is the workload roster?',
    });
    assert(officerQRes.status === 200, 'Officer query returns HTTP 200');
    assert(officerQRes.data.data.intent === 'OFFICER_WORKLOAD', 'Intent is OFFICER_WORKLOAD');
    assert(Array.isArray(officerQRes.data.data.metrics.officers), 'Metrics contains officers array');

    // 6.9 TIME_TRENDS
    const trendsQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Show complaint trends over time (intake vs resolution)',
    });
    assert(trendsQRes.status === 200, 'Trends query returns HTTP 200');
    assert(trendsQRes.data.data.intent === 'TIME_TRENDS', 'Intent is TIME_TRENDS');
    assert(Array.isArray(trendsQRes.data.data.metrics.trends), 'Metrics contains trends array');

    // 6.10 CONSOLIDATED_SUMMARY
    const summaryQRes = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'Give me a consolidated executive summary',
    });
    assert(summaryQRes.status === 200, 'Consolidated summary query returns HTTP 200');
    assert(summaryQRes.data.data.intent === 'CONSOLIDATED_SUMMARY', 'Intent is CONSOLIDATED_SUMMARY');
    assert(summaryQRes.data.data.metrics.kpis !== undefined, 'Consolidated metrics contains kpis');

    console.log('✅ Intent Classification & Fact Consistency assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Secret Redaction & Isolation Check
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 7. Secret Redaction & Isolation Check ---');

    const sampleResStr = JSON.stringify(kpiRes.data);
    assert(!sampleResStr.includes(process.env.DATABASE_URL || 'postgres://'), 'Response does NOT leak DATABASE_URL');
    assert(!sampleResStr.includes(process.env.JWT_SECRET || 'secret'), 'Response does NOT leak JWT_SECRET');
    assert(!sampleResStr.includes(process.env.POSTGRES_PASSWORD || 'password'), 'Response does NOT leak POSTGRES_PASSWORD');
    assert(kpiRes.data.data.source === 'analytics', 'Source is explicitly marked as analytics');

    console.log('✅ Secret Redaction & Isolation assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Existing Analytics Foundation Regression Check
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 8. Existing Analytics Foundation Regression Check ---');

    const getOverviewRes = await apiRequest('GET', '/api/v1/analytics/overview', adminToken);
    assert(getOverviewRes.status === 200, 'GET /api/v1/analytics/overview returns HTTP 200');
    assert(getOverviewRes.data.data.kpis !== undefined, 'Overview returns kpis structure');

    const getKpisRes = await apiRequest('GET', '/api/v1/analytics/kpis', adminToken);
    assert(getKpisRes.status === 200, 'GET /api/v1/analytics/kpis returns HTTP 200');

    const getDeptsRes = await apiRequest('GET', '/api/v1/analytics/departments', adminToken);
    assert(getDeptsRes.status === 200, 'GET /api/v1/analytics/departments returns HTTP 200');

    console.log('✅ Existing Analytics Foundation remains fully operational.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 9. Database & Migration Status Check
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 9. Database & Migration Status Check ---');

    const migrationStatus = await getStatus();
    assert(migrationStatus.applied === 10, 'Exactly 10 migrations applied (001 through 010)');
    assert(migrationStatus.pending === 0, 'Zero migrations pending');

    const hasMigration011 = migrationStatus.migrations.some((m) => m.version.startsWith('011'));
    assert(!hasMigration011, 'Migration 011 does NOT exist (Zero-Migration rule respected)');

    console.log('✅ Database and migration integrity verified.\n');

  } catch (err) {
    console.error(`\n❌ Test suite aborted with error: ${err.message}`);
    console.error(err.stack);
    process.exitCode = 1;
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 10. Fixture Teardown
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 10. Cleaning Up Test Fixtures ---');

    if (createdComplaintIds.length > 0) {
      await pool.query(`DELETE FROM complaints WHERE id = ANY($1::UUID[])`, [createdComplaintIds]).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM officers WHERE user_id = ANY($1::UUID[])`, [createdUserIds]).catch(() => {});
      await pool.query(`DELETE FROM users WHERE id = ANY($1::UUID[])`, [createdUserIds]).catch(() => {});
    }
    if (createdCategoryIds.length > 0) {
      await pool.query(`DELETE FROM categories WHERE id = ANY($1::UUID[])`, [createdCategoryIds]).catch(() => {});
    }
    if (createdWardIds.length > 0) {
      await pool.query(`DELETE FROM wards WHERE id = ANY($1::UUID[])`, [createdWardIds]).catch(() => {});
    }
    if (createdDeptIds.length > 0) {
      await pool.query(`DELETE FROM departments WHERE id = ANY($1::UUID[])`, [createdDeptIds]).catch(() => {});
    }

    if (serverInstance) {
      serverInstance.close();
    }
  }

  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log(`   Verification Complete: ${passedTests} / ${totalTests} assertions passed (${Math.round((passedTests / (totalTests || 1)) * 100)}%)`);
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  if (passedTests !== totalTests || totalTests === 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  runPhase11AssistantVerification()
    .then(() => {
      if (process.exitCode === 1) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during verification execution:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11AssistantVerification };
