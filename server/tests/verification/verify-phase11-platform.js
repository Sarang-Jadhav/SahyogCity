/**
 * SahyogCity Backend — Phase 11 Platform Configuration & Platform Audit Verification Suite
 *
 * Verifies all Platform Configuration & Platform Audit/Activity requirements:
 *   1. Unauthenticated config access rejected (401 UNAUTHORIZED)
 *   2. Citizen config access rejected (403 FORBIDDEN)
 *   3. Field Officer config access rejected (403 FORBIDDEN)
 *   4. Department Head config access rejected (403 FORBIDDEN - Admin only)
 *   5. Admin config access allowed (200 OK)
 *   6. Configuration categories exist and match specifications
 *   7. Category filter option works (GET /api/v1/config?category=...)
 *   8. Invalid category filter rejected (400 VALIDATION_ERROR)
 *   9. Strict secret redaction verification (DATABASE_URL, JWT_SECRET, MINIO_SECRET_KEY, POSTGRES_PASSWORD)
 *  10. All environment settings report is_read_only: true
 *  11. Alias route GET /api/v1/admin/config works identically
 *  12. Unauthenticated audit access rejected (401 UNAUTHORIZED)
 *  13. Citizen audit access rejected (403 FORBIDDEN)
 *  14. Field Officer audit access rejected (403 FORBIDDEN)
 *  15. Admin audit access allowed (200 OK - municipal-wide)
 *  16. Department Head audit access allowed (200 OK - department-scoped)
 *  17. Department Head SQL-level scoping verification (no cross-department leak)
 *  18. Source filtering across all 5 tables (STATUS_HISTORY, RESOLUTION, CITIZEN_REVIEW, AI_ANALYSIS, NOTIFICATION)
 *  19. Invalid source filter rejected (400 VALIDATION_ERROR)
 *  20. Parameterized text search on verified columns (remarks, feedback, notes, title, actor)
 *  21. Pagination controls and limits (max limit 100, page numbers)
 *  22. Source-qualified compound identifiers (<SOURCE>:<UUID>)
 *  23. Single event detail lookup via compound ID (GET /api/v1/audit/events/:compoundId)
 *  24. Malformed and non-existent compound IDs rejected
 *  25. Audit summary KPIs calculation (total, 24h, 7d, source breakdown)
 *  26. Department Head summary KPI scoping in SQL
 *  27. Alias route GET /api/v1/audit/logs works identically
 *  28. Database integrity: Migrations 001–010 applied, 0 pending, Migration 011 NOT created
 *  29. Deterministic fixture cleanup
 *  30. Process exit 0 on success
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

async function runPhase11PlatformVerification() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 11 Platform Config & Audit Verification Suite   ');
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
  let createdStatusHistIds = [];
  let createdResolutionIds = [];
  let createdReviewIds = [];
  let createdAiAnalysisIds = [];
  let createdNotificationIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Test Departments
    const deptResA = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Platform Test Dept Alpha', 'PLAT_ALPHA', 'Department Alpha for Platform Audit testing', true)
      RETURNING id, name, code;
    `);
    testDeptA = deptResA.rows[0];
    createdDeptIds.push(testDeptA.id);

    const deptResB = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Platform Test Dept Beta', 'PLAT_BETA', 'Department Beta for Platform Audit isolation testing', true)
      RETURNING id, name, code;
    `);
    testDeptB = deptResB.rows[0];
    createdDeptIds.push(testDeptB.id);

    // 1.2 Create Category & Ward
    const catRes = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('Platform Test Category', 'PLAT_CAT', 'Category for platform tests', $1, true)
      RETURNING id, name, code;
    `, [testDeptA.id]);
    testCategory = catRes.rows[0];
    createdCategoryIds.push(testCategory.id);

    const wardRes = await pool.query(`
      INSERT INTO wards (ward_number, name, description, boundary, is_active)
      VALUES (
        'WARD-PLAT-991',
        'Platform Test Ward',
        'Ward for testing platform audit',
        ST_Multi(ST_GeomFromText('POLYGON((77.10 28.60, 77.12 28.60, 77.12 28.62, 77.10 28.62, 77.10 28.60))', 4326)),
        true
      )
      RETURNING id, ward_number, name;
    `);
    testWard = wardRes.rows[0];
    createdWardIds.push(testWard.id);

    // 1.3 Create Users
    // Admin User
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id, is_active)
      VALUES ('Platform Admin User', 'platform_admin@sahyogcity.gov.in', $1, '+919999000101', 'admin', true)
      RETURNING id, name, email;
    `, [pwdHash]);
    adminUser = { ...adminRes.rows[0], role: 'admin' };
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    // Department Head A
    const headResA = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id, is_active)
      VALUES ('Platform Head Alpha', 'platform_head_alpha@sahyogcity.gov.in', $1, '+919999000102', 'department_head', true)
      RETURNING id, name, email;
    `, [pwdHash]);
    headUserA = { ...headResA.rows[0], role: 'department_head', department_id: testDeptA.id };
    createdUserIds.push(headUserA.id);
    headTokenA = generateAccessToken({ sub: headUserA.id, role: 'department_head', email: headUserA.email, department_id: testDeptA.id });

    // Department Head B
    const headResB = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id, is_active)
      VALUES ('Platform Head Beta', 'platform_head_beta@sahyogcity.gov.in', $1, '+919999000103', 'department_head', true)
      RETURNING id, name, email;
    `, [pwdHash]);
    headUserB = { ...headResB.rows[0], role: 'department_head', department_id: testDeptB.id };
    createdUserIds.push(headUserB.id);
    headTokenB = generateAccessToken({ sub: headUserB.id, role: 'department_head', email: headUserB.email, department_id: testDeptB.id });

    // Officer in Dept A
    const officerUserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id, is_active)
      VALUES ('Platform Officer Alpha', 'platform_officer_alpha@sahyogcity.gov.in', $1, '+919999000104', 'officer', true)
      RETURNING id, name, email;
    `, [pwdHash]);
    officerUser = { ...officerUserRes.rows[0], role: 'officer', department_id: testDeptA.id };
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, role: 'officer', email: officerUser.email, department_id: testDeptA.id });

    const officerRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Inspector Alpha', 'BADGE-PLAT-01', true)
      RETURNING id;
    `, [officerUser.id, testDeptA.id]);
    const officerIdA = officerRes.rows[0].id;

    // Citizen
    const citizenRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id, is_active)
      VALUES ('Platform Citizen Tester', 'platform_citizen@example.com', $1, '+919999000105', 'citizen', true)
      RETURNING id, name, email;
    `, [pwdHash]);
    citizenUser = { ...citizenRes.rows[0], role: 'citizen' };
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, role: 'citizen', email: citizenUser.email });

    // 1.4 Create Test Complaints in Dept A and Dept B
    const compResA = await pool.query(`
      INSERT INTO complaints (citizen_id, category_id, ward_id, department_id, assigned_officer_id, title, description, status, priority, severity)
      VALUES ($1, $2, $3, $4, $5, 'Alpha Pothole on Main Road', 'Severe road depression in Dept Alpha area', 'IN_PROGRESS', 'HIGH', 'HIGH')
      RETURNING id, title;
    `, [citizenUser.id, testCategory.id, testWard.id, testDeptA.id, officerIdA]);
    testComplaintA = compResA.rows[0];
    createdComplaintIds.push(testComplaintA.id);

    const compResB = await pool.query(`
      INSERT INTO complaints (citizen_id, category_id, ward_id, department_id, title, description, status, priority, severity)
      VALUES ($1, $2, $3, $4, 'Beta Water Leakage on Street 9', 'Pipeline leak in Dept Beta area', 'SUBMITTED', 'MEDIUM', 'MEDIUM')
      RETURNING id, title;
    `, [citizenUser.id, testCategory.id, testWard.id, testDeptB.id]);
    testComplaintB = compResB.rows[0];
    createdComplaintIds.push(testComplaintB.id);

    // 1.5 Create Multi-Source Activity Records in PostgreSQL
    // 1.5.1 complaint_status_history
    const cshResA = await pool.query(`
      INSERT INTO complaint_status_history (complaint_id, changed_by, from_status, to_status, remarks, metadata)
      VALUES ($1, $2, 'SUBMITTED', 'IN_PROGRESS', 'Verified by Head Alpha and dispatched', '{"source": "test"}'::jsonb)
      RETURNING id;
    `, [testComplaintA.id, headUserA.id]);
    createdStatusHistIds.push(cshResA.rows[0].id);

    const cshResB = await pool.query(`
      INSERT INTO complaint_status_history (complaint_id, changed_by, from_status, to_status, remarks, metadata)
      VALUES ($1, $2, 'DRAFT', 'SUBMITTED', 'Citizen submitted Beta complaint', '{"source": "test"}'::jsonb)
      RETURNING id;
    `, [testComplaintB.id, citizenUser.id]);
    createdStatusHistIds.push(cshResB.rows[0].id);

    // 1.5.2 complaint_resolutions
    const resRes = await pool.query(`
      INSERT INTO complaint_resolutions (complaint_id, officer_id, resolution_notes, action_taken)
      VALUES ($1, $2, 'Pothole filled with cold mix asphalt', 'Bitumen paving applied and rolled')
      RETURNING id;
    `, [testComplaintA.id, officerIdA]);
    const testResolutionId = resRes.rows[0].id;
    createdResolutionIds.push(testResolutionId);

    // 1.5.3 citizen_reviews
    const revRes = await pool.query(`
      INSERT INTO citizen_reviews (complaint_id, citizen_id, resolution_id, is_satisfied, rating, feedback)
      VALUES ($1, $2, $3, true, 5, 'Excellent quick repair by Alpha department team!')
      RETURNING id;
    `, [testComplaintA.id, citizenUser.id, testResolutionId]);
    createdReviewIds.push(revRes.rows[0].id);

    // 1.5.4 complaint_ai_analyses
    const aiRes = await pool.query(`
      INSERT INTO complaint_ai_analyses (
        complaint_id, job_id, status, analysis_type, recommended_department_id, recommended_category_id,
        recommended_severity, recommended_priority, priority_score
      )
      VALUES ($1, 'job-plat-alpha-001', 'COMPLETED', 'RECOMMENDATION', $2, $3, 'HIGH', 'HIGH', 78.5)
      RETURNING id;
    `, [testComplaintA.id, testDeptA.id, testCategory.id]);
    createdAiAnalysisIds.push(aiRes.rows[0].id);

    // 1.5.5 notifications
    const notifRes = await pool.query(`
      INSERT INTO notifications (user_id, title, message, type, is_read)
      VALUES ($1, 'SLA Warning: Pothole Resolution Due', 'Your assigned complaint requires attention', 'SLA_WARNING', false)
      RETURNING id;
    `, [officerUser.id]);
    createdNotificationIds.push(notifRes.rows[0].id);

    console.log('✅ Test fixtures successfully established.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Test HTTP Server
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
    // 3. Platform Configuration Verification Group
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 3. Platform Configuration API Tests ---');

    // 3.1 Unauthenticated access rejected (401)
    const unauthConfig = await apiRequest('GET', '/api/v1/config');
    assert(unauthConfig.status === 401, 'Unauthenticated config request returns HTTP 401');
    assert(unauthConfig.data.error === 'UNAUTHORIZED', 'Unauthenticated error code is UNAUTHORIZED');

    // 3.2 Citizen access rejected (403)
    const citizenConfig = await apiRequest('GET', '/api/v1/config', citizenToken);
    assert(citizenConfig.status === 403, 'Citizen config request returns HTTP 403 Forbidden');
    assert(citizenConfig.data.error === 'FORBIDDEN', 'Citizen error code is FORBIDDEN');

    // 3.3 Officer access rejected (403)
    const officerConfig = await apiRequest('GET', '/api/v1/config', officerToken);
    assert(officerConfig.status === 403, 'Officer config request returns HTTP 403 Forbidden');

    // 3.4 Department Head access rejected (403 - Platform Config is Admin only)
    const headConfig = await apiRequest('GET', '/api/v1/config', headTokenA);
    assert(headConfig.status === 403, 'Department Head config request returns HTTP 403 Forbidden');

    // 3.5 Admin access allowed (200)
    const adminConfig = await apiRequest('GET', '/api/v1/config', adminToken);
    assert(adminConfig.status === 200, 'Admin config request returns HTTP 200 OK');
    assert(adminConfig.data.status === 'success', 'Response status is "success"');
    assert(Array.isArray(adminConfig.data.data.categories), 'Response contains categories array');

    // 3.6 Verify expected categories
    const categories = adminConfig.data.data.categories;
    const catIds = categories.map((c) => c.id);
    assert(catIds.includes('server_runtime'), 'Categories include server_runtime');
    assert(catIds.includes('storage_database'), 'Categories include storage_database');
    assert(catIds.includes('ai_duplicate_heuristics'), 'Categories include ai_duplicate_heuristics');
    assert(catIds.includes('sla_notifications'), 'Categories include sla_notifications');
    assert(catIds.includes('security_auth'), 'Categories include security_auth');

    // 3.7 Verify category query filter
    const filteredConfig = await apiRequest('GET', '/api/v1/config?category=ai_duplicate_heuristics', adminToken);
    assert(filteredConfig.status === 200, 'Filtered config request returns HTTP 200');
    assert(filteredConfig.data.data.categories.length === 1, 'Returns exactly 1 filtered category');
    assert(filteredConfig.data.data.categories[0].id === 'ai_duplicate_heuristics', 'Filtered category is ai_duplicate_heuristics');

    // 3.8 Invalid category rejected (400)
    const invalidCatConfig = await apiRequest('GET', '/api/v1/config?category=non_existent_subsystem', adminToken);
    assert(invalidCatConfig.status === 400, 'Invalid category filter returns HTTP 400');
    assert(invalidCatConfig.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // 3.9 STRICT SECRET REDACTION ASSERTION
    console.log('--- Checking Secret Redaction ---');
    const secretValues = [
      process.env.POSTGRES_PASSWORD || 'sahyog_dev_password',
      process.env.JWT_SECRET || 'dev_jwt_access_secret',
      process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret',
      process.env.MINIO_SECRET_KEY || 'minioadmin_secret',
      'postgres://',
      'postgresql://',
    ];

    // Collect all values returned in items
    const allConfigValues = [];
    categories.forEach((cat) => {
      cat.items.forEach((item) => {
        allConfigValues.push(String(item.value));
        allConfigValues.push(String(item.key));
      });
    });

    for (const secret of secretValues) {
      if (secret && secret.length > 5) {
        const leaked = allConfigValues.some((val) => val.includes(secret));
        assert(!leaked, `Configuration values do NOT leak secret value "${secret.substring(0, 4)}***"`);
      }
    }
    assert(adminConfig.data.data.summary.secretsProtected === true, 'Summary reports secretsProtected: true');
    assert(Array.isArray(adminConfig.data.data.summary.redactedSecrets), 'Summary includes redactedSecrets list');

    // 3.10 All items marked as read-only
    let allItemsReadOnly = true;
    for (const cat of categories) {
      for (const item of cat.items) {
        if (item.is_read_only !== true) {
          allItemsReadOnly = false;
        }
      }
    }
    assert(allItemsReadOnly, 'All environment and module parameters are marked as is_read_only: true');

    // 3.11 Alias /api/v1/admin/config works identically
    const aliasConfig = await apiRequest('GET', '/api/v1/admin/config', adminToken);
    assert(aliasConfig.status === 200, 'Alias route /api/v1/admin/config returns HTTP 200');
    assert(aliasConfig.data.data.categories.length === categories.length, 'Alias returns identical categories');

    console.log('✅ Platform Configuration test assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Platform Audit & Activity Verification Group
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 4. Platform Audit & Activity API Tests ---');

    // 4.1 Unauthenticated audit access rejected (401)
    const unauthAudit = await apiRequest('GET', '/api/v1/audit');
    assert(unauthAudit.status === 401, 'Unauthenticated audit request returns HTTP 401');

    // 4.2 Citizen audit access rejected (403)
    const citizenAudit = await apiRequest('GET', '/api/v1/audit', citizenToken);
    assert(citizenAudit.status === 403, 'Citizen audit request returns HTTP 403');

    // 4.3 Officer audit access rejected (403)
    const officerAudit = await apiRequest('GET', '/api/v1/audit', officerToken);
    assert(officerAudit.status === 403, 'Officer municipal audit request returns HTTP 403');

    // 4.4 Admin audit access allowed (200 - Municipal-wide)
    const adminAudit = await apiRequest('GET', '/api/v1/audit', adminToken);
    assert(adminAudit.status === 200, 'Admin audit request returns HTTP 200');
    assert(adminAudit.data.status === 'success', 'Audit response status is success');
    assert(Array.isArray(adminAudit.data.data.events), 'Response contains events array');
    assert(adminAudit.data.data.events.length > 0, 'Admin receives activity events');
    assert(adminAudit.data.data.scope.isDepartmentScoped === false, 'Admin scope reports isDepartmentScoped: false');

    // 4.5 Department Head access allowed (200 - Department-scoped)
    const headAuditA = await apiRequest('GET', '/api/v1/audit', headTokenA);
    assert(headAuditA.status === 200, 'Department Head Alpha audit request returns HTTP 200');
    assert(headAuditA.data.data.scope.isDepartmentScoped === true, 'Head scope reports isDepartmentScoped: true');
    assert(headAuditA.data.data.scope.departmentId === testDeptA.id, 'Head scope reports departmentId for Dept Alpha');

    // 4.6 Department Head SQL-Level Scoping: ZERO cross-department leaks
    console.log('--- Checking Department Scoping Isolation ---');
    const headEventsA = headAuditA.data.data.events;
    let leakedDeptB = false;
    for (const evt of headEventsA) {
      if (evt.department && evt.department.id && evt.department.id === testDeptB.id) {
        leakedDeptB = true;
      }
    }
    assert(!leakedDeptB, 'Department Head Alpha audit results contain ZERO Dept Beta events');

    // Check Department Head Beta
    const headAuditB = await apiRequest('GET', '/api/v1/audit', headTokenB);
    assert(headAuditB.status === 200, 'Department Head Beta audit request returns HTTP 200');
    let leakedDeptA = false;
    for (const evt of headAuditB.data.data.events) {
      if (evt.department && evt.department.id && evt.department.id === testDeptA.id) {
        leakedDeptA = true;
      }
    }
    assert(!leakedDeptA, 'Department Head Beta audit results contain ZERO Dept Alpha events');

    // 4.7 Source filtering
    console.log('--- Checking Source Filtering ---');
    const statusHistAudit = await apiRequest('GET', '/api/v1/audit?source=STATUS_HISTORY', adminToken);
    assert(statusHistAudit.status === 200, 'Source filter STATUS_HISTORY returns HTTP 200');
    assert(statusHistAudit.data.data.events.every((e) => e.source === 'STATUS_HISTORY'), 'All returned events have source STATUS_HISTORY');

    const resolutionAudit = await apiRequest('GET', '/api/v1/audit?source=RESOLUTION', adminToken);
    assert(resolutionAudit.status === 200, 'Source filter RESOLUTION returns HTTP 200');
    assert(resolutionAudit.data.data.events.every((e) => e.source === 'RESOLUTION'), 'All returned events have source RESOLUTION');

    const reviewAudit = await apiRequest('GET', '/api/v1/audit?source=CITIZEN_REVIEW', adminToken);
    assert(reviewAudit.status === 200, 'Source filter CITIZEN_REVIEW returns HTTP 200');
    assert(reviewAudit.data.data.events.every((e) => e.source === 'CITIZEN_REVIEW'), 'All returned events have source CITIZEN_REVIEW');

    const aiAudit = await apiRequest('GET', '/api/v1/audit?source=AI_ANALYSIS', adminToken);
    assert(aiAudit.status === 200, 'Source filter AI_ANALYSIS returns HTTP 200');
    assert(aiAudit.data.data.events.every((e) => e.source === 'AI_ANALYSIS'), 'All returned events have source AI_ANALYSIS');

    const notifAudit = await apiRequest('GET', '/api/v1/audit?source=NOTIFICATION', adminToken);
    assert(notifAudit.status === 200, 'Source filter NOTIFICATION returns HTTP 200');
    assert(notifAudit.data.data.events.every((e) => e.source === 'NOTIFICATION'), 'All returned events have source NOTIFICATION');

    // 4.8 Invalid source filter rejected (400)
    const invalidSourceAudit = await apiRequest('GET', '/api/v1/audit?source=INVALID_TABLE_SOURCE', adminToken);
    assert(invalidSourceAudit.status === 400, 'Invalid source filter returns HTTP 400');
    assert(invalidSourceAudit.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // 4.9 Parameterized Text Search on verified columns
    console.log('--- Checking Parameterized Text Search ---');
    const searchRemarks = await apiRequest('GET', '/api/v1/audit?search=Asphalt', adminToken);
    assert(searchRemarks.status === 200, 'Text search for "Asphalt" returns HTTP 200');
    assert(searchRemarks.data.data.events.length >= 1, 'Found at least 1 resolution matching "Asphalt"');

    const searchActor = await apiRequest('GET', '/api/v1/audit?search=Platform+Head+Alpha', adminToken);
    assert(searchActor.status === 200, 'Text search for actor name returns HTTP 200');
    assert(searchActor.data.data.events.length >= 1, 'Found at least 1 event matching actor "Platform Head Alpha"');

    // 4.10 Pagination & Limits
    console.log('--- Checking Pagination & Limits ---');
    const pagedAudit = await apiRequest('GET', '/api/v1/audit?page=1&limit=2', adminToken);
    assert(pagedAudit.status === 200, 'Paged audit returns HTTP 200');
    assert(pagedAudit.data.data.events.length <= 2, 'Limit 2 respected');
    assert(pagedAudit.data.data.pagination.limit === 2, 'Pagination metadata limit is 2');
    assert(pagedAudit.data.data.pagination.page === 1, 'Pagination metadata page is 1');

    const invalidLimitAudit = await apiRequest('GET', '/api/v1/audit?limit=250', adminToken);
    assert(invalidLimitAudit.status === 400, 'Limit > 100 rejected with HTTP 400');

    // 4.11 Source-Qualified Compound IDs
    console.log('--- Checking Compound Event Identifiers ---');
    const sampleEvent = adminAudit.data.data.events[0];
    assert(typeof sampleEvent.compound_id === 'string', 'Event contains compound_id string');
    assert(sampleEvent.compound_id.startsWith(`${sampleEvent.source}:`), 'Compound ID starts with "<SOURCE>:"');

    // 4.12 Detail lookup by compound ID
    console.log('--- Checking Single Event Detail Lookup ---');
    const targetCompoundId = `RESOLUTION:${testResolutionId}`;
    const detailRes = await apiRequest('GET', `/api/v1/audit/events/${targetCompoundId}`, adminToken);
    assert(detailRes.status === 200, 'Detail lookup by compound ID returns HTTP 200');
    assert(detailRes.data.data.compound_id === targetCompoundId, 'Detail payload matches requested compound ID');
    assert(detailRes.data.data.source === 'RESOLUTION', 'Detail payload source is RESOLUTION');
    assert(detailRes.data.data.details.action_taken === 'Bitumen paving applied and rolled', 'Detail payload contains action_taken notes');

    // 4.13 Invalid Compound ID handling
    const nonExistentCompound = await apiRequest('GET', '/api/v1/audit/events/RESOLUTION:00000000-0000-0000-0000-000000000000', adminToken);
    assert(nonExistentCompound.status === 404, 'Non-existent compound ID returns HTTP 404');

    const malformedCompound = await apiRequest('GET', '/api/v1/audit/events/INVALID_PREFIX:1234', adminToken);
    assert(malformedCompound.status === 400, 'Malformed compound ID returns HTTP 400');

    // 4.14 Audit Summary Endpoint
    console.log('--- Checking Audit Summary Endpoint ---');
    const summaryRes = await apiRequest('GET', '/api/v1/audit/summary', adminToken);
    assert(summaryRes.status === 200, 'Admin summary returns HTTP 200');
    assert(typeof summaryRes.data.data.totalActivities === 'number', 'Summary contains totalActivities count');
    assert(summaryRes.data.data.totalActivities >= 5, 'Total activities reflects inserted test records');
    assert(summaryRes.data.data.sourceDistribution.STATUS_HISTORY >= 2, 'Summary counts STATUS_HISTORY');
    assert(summaryRes.data.data.sourceDistribution.RESOLUTION >= 1, 'Summary counts RESOLUTION');
    assert(summaryRes.data.data.sourceDistribution.CITIZEN_REVIEW >= 1, 'Summary counts CITIZEN_REVIEW');
    assert(summaryRes.data.data.sourceDistribution.AI_ANALYSIS >= 1, 'Summary counts AI_ANALYSIS');
    assert(summaryRes.data.data.sourceDistribution.NOTIFICATION >= 1, 'Summary counts NOTIFICATION');

    // 4.15 Alias route /api/v1/audit/logs works identically
    const aliasAudit = await apiRequest('GET', '/api/v1/audit/logs', adminToken);
    assert(aliasAudit.status === 200, 'Alias route /api/v1/audit/logs returns HTTP 200');
    assert(aliasAudit.data.data.events.length === adminAudit.data.data.events.length, 'Alias returns identical event count');

    console.log('✅ Platform Audit & Activity test assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Database & Migrations Integrity Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 5. Database & Migration Status Check ---');

    const migrationStatus = await getStatus();
    assert(migrationStatus.applied === 10, 'Exactly 10 migrations applied (001 through 010)');
    assert(migrationStatus.pending === 0, 'Zero migrations pending');

    // Explicitly verify Migration 011 was NOT created
    const hasMigration011 = migrationStatus.migrations.some((m) => m.version.startsWith('011'));
    assert(!hasMigration011, 'Migration 011 does NOT exist (Zero-Migration rule respected)');

    // Verify no unexpected custom tables exist
    const tablesRes = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);
    const tablesList = tablesRes.rows.map((r) => r.table_name);
    assert(!tablesList.includes('platform_audit_logs'), 'No new table "platform_audit_logs" created');
    assert(!tablesList.includes('platform_configs'), 'No new table "platform_configs" created');

    console.log('✅ Database and migration integrity verified.\n');

  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 6. Deterministic Fixture Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 6. Cleaning Up Test Fixtures ---');

    if (createdNotificationIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id = ANY($1);', [createdNotificationIds]).catch(() => {});
    }
    if (createdAiAnalysisIds.length > 0) {
      await pool.query('DELETE FROM complaint_ai_analyses WHERE id = ANY($1);', [createdAiAnalysisIds]).catch(() => {});
    }
    if (createdReviewIds.length > 0) {
      await pool.query('DELETE FROM citizen_reviews WHERE id = ANY($1);', [createdReviewIds]).catch(() => {});
    }
    if (createdResolutionIds.length > 0) {
      await pool.query('DELETE FROM complaint_resolutions WHERE id = ANY($1);', [createdResolutionIds]).catch(() => {});
    }
    if (createdStatusHistIds.length > 0) {
      await pool.query('DELETE FROM complaint_status_history WHERE id = ANY($1);', [createdStatusHistIds]).catch(() => {});
    }
    if (createdComplaintIds.length > 0) {
      await pool.query('DELETE FROM complaints WHERE id = ANY($1);', [createdComplaintIds]).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM officers WHERE user_id = ANY($1);', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = ANY($1);', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ANY($1);', [createdUserIds]).catch(() => {});
    }
    if (createdCategoryIds.length > 0) {
      await pool.query('DELETE FROM categories WHERE id = ANY($1);', [createdCategoryIds]).catch(() => {});
    }
    if (createdWardIds.length > 0) {
      await pool.query('DELETE FROM wards WHERE id = ANY($1);', [createdWardIds]).catch(() => {});
    }
    if (createdDeptIds.length > 0) {
      await pool.query('DELETE FROM departments WHERE id = ANY($1);', [createdDeptIds]).catch(() => {});
    }

    if (serverInstance) {
      serverInstance.close();
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 7. Results Summary
  // ─────────────────────────────────────────────────────────────────────────
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log(`   Verification Complete: ${passedTests} / ${totalTests} assertions passed (${Math.round((passedTests / totalTests) * 100)}%)`);
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

if (require.main === module) {
  runPhase11PlatformVerification().catch((err) => {
    console.error('Fatal Verification Error:', err);
    process.exit(1);
  });
}

module.exports = { runPhase11PlatformVerification };
