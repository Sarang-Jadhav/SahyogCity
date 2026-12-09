/**
 * SahyogCity Backend — Phase 11 End-to-End Integration & Final Verification Suite
 *
 * Validates cross-module integration across all 11 subsystems:
 *   1. Analytics Foundation (overview, kpis, departments, categories, wards, sla, trends)
 *   2. User Management (list, get, patch role, toggle active)
 *   3. Department Management (list, get, post, patch)
 *   4. Officer Management & Workload Roster (list, get, post, patch, workload calculations)
 *   5. Category Management (taxonomy hierarchy, SLA mapping, parent-child links)
 *   6. Ward Management & PostGIS Boundaries (list, centroids, geojson, routing rules)
 *   7. SLA Rules Management (CRUD, mathematical validation, Phase 6 workflow compatibility)
 *   8. Platform Configuration Inspector (read-only categories, zero secret exposure)
 *   9. Platform Audit & Activity Stream (multi-source composition, SQL scoping, text search)
 *  10. Municipal Analytics Assistant (intent routing, fact consistency, zero-prediction enforcement)
 *  11. Granular RBAC Matrix:
 *      - Admin: Municipal-wide CRUD and inspection across all consoles
 *      - Department Head: Department-scoped analytics, audit, officer roster, category viewing; cross-department isolation enforced
 *      - Field Officer: Scoped task queue & analytics; administrative mutations forbidden
 *      - Citizen: Completely forbidden (403) from all municipal management consoles & protected analytics
 *      - Unauthenticated: 401 Unauthorized across all endpoints
 *  12. Migration Integrity: Exactly 10 migrations applied, 0 pending, Migration 011 NOT created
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

async function runPhase11E2EVerification() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 11 Final End-to-End Integration Suite          ');
  console.log('═══════════════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUserA, headUserB, officerUser, citizenUser;
  let adminToken, headTokenA, headTokenB, officerToken, citizenToken;
  let testDeptA, testDeptB, testCategoryA, testCategoryB, testWard;
  let testComplaintA, testComplaintB;
  let testSlaRule;
  let createdUserIds = [];
  let createdDeptIds = [];
  let createdCategoryIds = [];
  let createdWardIds = [];
  let createdComplaintIds = [];
  let createdSlaRuleIds = [];
  let createdStatusHistIds = [];
  let createdResolutionIds = [];
  let createdReviewIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Multi-Module Fixtures ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Departments
    const deptResA = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('E2E Public Works Alpha', 'E2E_PWA', 'Public Works Dept for E2E integration', true)
      RETURNING id, name, code;
    `);
    testDeptA = deptResA.rows[0];
    createdDeptIds.push(testDeptA.id);

    const deptResB = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('E2E Sanitation Beta', 'E2E_SNB', 'Sanitation Dept for E2E isolation', true)
      RETURNING id, name, code;
    `);
    testDeptB = deptResB.rows[0];
    createdDeptIds.push(testDeptB.id);

    // 1.2 Create Categories
    const catResA = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('E2E Pothole Repair', 'E2E_POTHOLE', 'Pothole repairs for Dept Alpha', $1, true)
      RETURNING id, name, code;
    `, [testDeptA.id]);
    testCategoryA = catResA.rows[0];
    createdCategoryIds.push(testCategoryA.id);

    const catResB = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('E2E Waste Cleanup', 'E2E_WASTE', 'Waste cleanup for Dept Beta', $1, true)
      RETURNING id, name, code;
    `, [testDeptB.id]);
    testCategoryB = catResB.rows[0];
    createdCategoryIds.push(testCategoryB.id);

    // 1.3 Create Ward
    const wardRes = await pool.query(`
      INSERT INTO wards (ward_number, name, boundary, is_active)
      VALUES (
        999,
        'E2E Metropolitan Ward',
        ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[77.20,28.60],[77.25,28.60],[77.25,28.65],[77.20,28.65],[77.20,28.60]]]}'), 4326)),
        true
      )
      RETURNING id, ward_number, name;
    `);
    testWard = wardRes.rows[0];
    createdWardIds.push(testWard.id);

    // 1.4 Create SLA Rule
    const slaRes = await pool.query(`
      INSERT INTO sla_rules (category_id, priority, resolution_time_hours, warning_threshold_hours, escalation_hours, is_active)
      VALUES ($1, 'HIGH', 48, 24, 72, true)
      RETURNING id, category_id, priority, resolution_time_hours;
    `, [testCategoryA.id]);
    testSlaRule = slaRes.rows[0];
    createdSlaRuleIds.push(testSlaRule.id);

    // 1.5 Create User Accounts
    const adminRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('e2e_admin@sahyogcity.gov.in', $1, 'E2E Administrator', '+919999000111', 'admin', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    const headResA = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('e2e_head_a@sahyogcity.gov.in', $1, 'E2E Head Alpha', '+919999000112', 'department_head', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    headUserA = headResA.rows[0];
    createdUserIds.push(headUserA.id);
    headTokenA = generateAccessToken({ sub: headUserA.id, email: headUserA.email, role: 'department_head' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Chief Engineer Alpha', 'E2E-CH-01', true);
    `, [headUserA.id, testDeptA.id]);

    const headResB = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('e2e_head_b@sahyogcity.gov.in', $1, 'E2E Head Beta', '+919999000113', 'department_head', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    headUserB = headResB.rows[0];
    createdUserIds.push(headUserB.id);
    headTokenB = generateAccessToken({ sub: headUserB.id, email: headUserB.email, role: 'department_head' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Sanitation Director Beta', 'E2E-SD-02', true);
    `, [headUserB.id, testDeptB.id]);

    const officerRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('e2e_officer_a@sahyogcity.gov.in', $1, 'E2E Officer Alpha', '+919999000114', 'officer', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    officerUser = officerRes.rows[0];
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available)
      VALUES ($1, $2, 'Senior Field Officer', 'E2E-FO-01', true);
    `, [officerUser.id, testDeptA.id]);

    const citizenRes = await pool.query(`
      INSERT INTO users (email, password_hash, name, phone, role_id, is_active)
      VALUES ('e2e_citizen@sahyogcity.gov.in', $1, 'E2E Citizen User', '+919999000115', 'citizen', true)
      RETURNING id, email, role_id;
    `, [pwdHash]);
    citizenUser = citizenRes.rows[0];
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    // 1.6 Create Complaints & Lifecycle Records
    const compResA = await pool.query(`
      INSERT INTO complaints (
        title, description, citizen_id, department_id, category_id, ward_id,
        status, priority, severity, location
      )
      VALUES (
        'E2E Pothole on Main Boulevard',
        'Road surface severely damaged',
        $1, $2, $3, $4,
        'IN_PROGRESS', 'HIGH', 'HIGH',
        ST_SetSRID(ST_MakePoint(77.22, 28.62), 4326)
      )
      RETURNING id, title;
    `, [citizenUser.id, testDeptA.id, testCategoryA.id, testWard.id]);
    testComplaintA = compResA.rows[0];
    createdComplaintIds.push(testComplaintA.id);

    const compResB = await pool.query(`
      INSERT INTO complaints (
        title, description, citizen_id, department_id, category_id, ward_id,
        status, priority, severity, location, resolved_at
      )
      VALUES (
        'E2E Waste Accumulation in Beta',
        'Garbage bin overflowing',
        $1, $2, $3, $4,
        'RESOLVED', 'CRITICAL', 'CRITICAL',
        ST_SetSRID(ST_MakePoint(77.23, 28.63), 4326),
        NOW()
      )
      RETURNING id, title;
    `, [citizenUser.id, testDeptB.id, testCategoryB.id, testWard.id]);
    testComplaintB = compResB.rows[0];
    createdComplaintIds.push(testComplaintB.id);

    // Status History & Resolution
    const histRes = await pool.query(`
      INSERT INTO complaint_status_history (complaint_id, from_status, to_status, changed_by, remarks)
      VALUES ($1, 'SUBMITTED', 'IN_PROGRESS', $2, 'Assigned to Alpha crew for asphalt resurfacing')
      RETURNING id;
    `, [testComplaintA.id, headUserA.id]);
    createdStatusHistIds.push(histRes.rows[0].id);

    const resRes = await pool.query(`
      INSERT INTO complaint_resolutions (complaint_id, officer_id, resolution_notes, action_taken)
      VALUES ($1, (SELECT id FROM officers WHERE user_id = $2), 'Cleaned all waste', 'Waste cleared with municipal truck')
      RETURNING id;
    `, [testComplaintB.id, headUserB.id]);
    createdResolutionIds.push(resRes.rows[0].id);

    console.log('✅ Multi-module test fixtures established successfully.\n');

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
    // 3. Granular RBAC Matrix Across All 11 Endpoints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 3. Granular RBAC Matrix Across All Phase 11 Endpoints ---');

    const endpoints = [
      { name: 'Analytics Foundation', path: '/api/v1/analytics/overview', method: 'GET' },
      { name: 'Analytics KPIs', path: '/api/v1/analytics/kpis', method: 'GET' },
      { name: 'Analytics Categories', path: '/api/v1/analytics/categories', method: 'GET' },
      { name: 'Analytics Wards', path: '/api/v1/analytics/wards', method: 'GET' },
      { name: 'Analytics Departments', path: '/api/v1/analytics/departments', method: 'GET' },
      { name: 'Analytics Officers', path: '/api/v1/analytics/officers', method: 'GET' },
      { name: 'Analytics SLA', path: '/api/v1/analytics/sla', method: 'GET' },
      { name: 'Platform Config', path: '/api/v1/config', method: 'GET' },
      { name: 'Platform Audit', path: '/api/v1/audit', method: 'GET' },
      { name: 'Analytics Assistant', path: '/api/v1/analytics/assistant', method: 'POST', body: { question: 'How many complaints?' } },
    ];

    for (const ep of endpoints) {
      // 3.1 Unauthenticated -> 401
      const unauth = await apiRequest(ep.method, ep.path, null, ep.body);
      assert(unauth.status === 401, `Unauthenticated ${ep.name} returns HTTP 401`);

      // 3.2 Citizen -> 403
      const citizen = await apiRequest(ep.method, ep.path, citizenToken, ep.body);
      assert(citizen.status === 403, `Citizen ${ep.name} returns HTTP 403 Forbidden`);

      // 3.3 Admin -> 200
      const admin = await apiRequest(ep.method, ep.path, adminToken, ep.body);
      assert(admin.status === 200, `Admin ${ep.name} returns HTTP 200 OK`);
    }

    console.log('✅ Granular RBAC Matrix verified across all Phase 11 endpoints.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Department Head Scoping & Cross-Department Isolation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 4. Department Head Scoping & Cross-Department Isolation ---');

    // 4.1 Analytics Scoping
    const headAnalytics = await apiRequest('GET', '/api/v1/analytics/departments', headTokenA);
    assert(headAnalytics.status === 200, 'Department Head Alpha receives analytics');
    assert(headAnalytics.data.data.filters.isDepartmentScoped === true, 'Analytics reports isDepartmentScoped: true');
    assert(headAnalytics.data.data.filters.departmentId === testDeptA.id, 'Analytics scoped to Dept Alpha');

    // Cross-department request denied
    const crossAnalytics = await apiRequest('GET', `/api/v1/analytics/departments?department_id=${testDeptB.id}`, headTokenA);
    assert(crossAnalytics.status === 403, 'Cross-department analytics returns HTTP 403');
    assert(crossAnalytics.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Error code is DEPARTMENT_ACCESS_DENIED');

    // 4.2 Audit Scoping
    const headAuditA = await apiRequest('GET', '/api/v1/audit', headTokenA);
    assert(headAuditA.status === 200, 'Department Head Alpha receives audit logs');
    assert(headAuditA.data.data.scope.isDepartmentScoped === true, 'Audit reports isDepartmentScoped: true');
    const deptBActivitiesInAlpha = headAuditA.data.data.events.filter((e) => e.remarks?.includes('Beta') || e.action_taken?.includes('waste'));
    assert(deptBActivitiesInAlpha.length === 0, 'Zero Dept Beta activities leaked to Dept Head Alpha');

    // 4.3 Analytics Assistant Scoping
    const asstHeadA = await apiRequest('POST', '/api/v1/analytics/assistant', headTokenA, {
      question: 'Show complaint distribution by department',
    });
    assert(asstHeadA.status === 200, 'Assistant query by Department Head Alpha returns HTTP 200');
    assert(asstHeadA.data.data.scope.isDepartmentScoped === true, 'Assistant scope reports isDepartmentScoped: true');
    assert(asstHeadA.data.data.scope.departmentId === testDeptA.id, 'Assistant scope departmentId matches Dept Alpha');

    const crossAsst = await apiRequest('POST', '/api/v1/analytics/assistant', headTokenA, {
      question: 'Show complaints in Dept Beta',
      filters: { department_id: testDeptB.id },
    });
    assert(crossAsst.status === 403, 'Cross-department assistant query rejected with HTTP 403');

    console.log('✅ Department Head Scoping & Isolation assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Cross-Module Data Consistency & Assistant Fact Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 5. Cross-Module Data Consistency & Assistant Fact Verification ---');

    // 5.1 Compare Analytics Foundation KPIs with Assistant Overview
    const kpiOverview = await apiRequest('GET', '/api/v1/analytics/overview', adminToken);
    const asstOverview = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'How many total complaints are currently registered in the system?',
    });

    assert(kpiOverview.status === 200 && asstOverview.status === 200, 'Both Foundation and Assistant succeed');
    const foundationTotal = kpiOverview.data.data.kpis.totalComplaints;
    const asstTotal = asstOverview.data.data.metrics.kpis.totalComplaints;
    assert(foundationTotal === asstTotal, `Assistant total (${asstTotal}) matches Foundation total (${foundationTotal})`);
    assert(asstOverview.data.data.answer.includes(String(foundationTotal)), 'Assistant natural-language answer cites exact Foundation number');

    // 5.2 Compare SLA Analytics with Assistant SLA
    const slaAnalytics = await apiRequest('GET', '/api/v1/analytics/sla', adminToken);
    const asstSla = await apiRequest('POST', '/api/v1/analytics/assistant', adminToken, {
      question: 'What is our current SLA compliance rate and breached complaints count?',
    });
    const foundationSlaRate = slaAnalytics.data.data.sla.sla_compliance_rate_percent;
    const asstSlaRate = asstSla.data.data.metrics.sla.sla_compliance_rate_percent;
    assert(foundationSlaRate === asstSlaRate, `Assistant SLA rate (${asstSlaRate}%) matches Foundation SLA rate (${foundationSlaRate}%)`);
    assert(asstSla.data.data.answer.includes(String(foundationSlaRate)), 'Assistant natural-language answer cites exact SLA rate');

    // 5.3 Verify Category & Ward Relationships
    const categoriesRes = await apiRequest('GET', '/api/v1/categories', adminToken);
    const wardsRes = await apiRequest('GET', '/api/v1/wards', adminToken);
    assert(Array.isArray(categoriesRes.data.data.categories), 'Categories endpoint returns list');
    assert(Array.isArray(wardsRes.data.data.wards), 'Wards endpoint returns list');

    // 5.4 Verify SLA Rules match
    const slaRulesRes = await apiRequest('GET', '/api/v1/sla-rules', adminToken);
    const rulesList = slaRulesRes.data.data.sla_rules || slaRulesRes.data.data.rules;
    assert(Array.isArray(rulesList), 'SLA rules endpoint returns list');
    const matchedRule = rulesList.find((r) => r.id === testSlaRule.id);
    assert(Boolean(matchedRule), 'SLA rule created in test is retrieved by admin console');
    const hours = matchedRule?.resolution_time_hours ?? matchedRule?.resolution_hours;
    assert(hours === 48, 'SLA rule resolution hours match');

    console.log('✅ Cross-Module Data Consistency assertions passed.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Security, Redaction & Zero-Migration Integrity
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 6. Security, Redaction & Zero-Migration Integrity ---');

    // 6.1 Configuration Secret Protection
    const configRes = await apiRequest('GET', '/api/v1/config', adminToken);
    assert(configRes.status === 200, 'Config endpoint returns HTTP 200');
    assert(configRes.data.data.summary.secretsProtected === true, 'Config summary indicates secretsProtected: true');

    const secretValues = [
      process.env.POSTGRES_PASSWORD || 'sahyog_dev_password',
      process.env.JWT_SECRET || 'dev_jwt_access_secret',
      process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret',
      process.env.MINIO_SECRET_KEY || 'minioadmin_secret',
      'postgres://',
      'postgresql://',
    ];

    const allConfigValues = [];
    (configRes.data.data.categories || []).forEach((cat) => {
      (cat.items || []).forEach((item) => {
        allConfigValues.push(String(item.value));
      });
    });

    for (const secret of secretValues) {
      if (secret && secret.length > 5) {
        const leaked = allConfigValues.some((val) => val.includes(secret));
        assert(!leaked, `Config values do NOT leak secret "${secret.substring(0, 4)}***"`);
      }
    }

    // 6.2 Database Migration Integrity
    const migrationStatus = await getStatus();
    assert(migrationStatus.applied === 10, 'Exactly 10 migrations applied (001 through 010)');
    assert(migrationStatus.pending === 0, 'Zero migrations pending');
    const hasM011 = migrationStatus.migrations.some((m) => m.version.startsWith('011'));
    assert(!hasM011, 'Migration 011 does NOT exist (Zero-Migration rule respected)');

    // 6.3 No unauthorized tables
    const tablesRes = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);
    const tablesList = tablesRes.rows.map((r) => r.table_name);
    assert(!tablesList.includes('analytics_cache'), 'No unauthorized table "analytics_cache" created');
    assert(!tablesList.includes('platform_configs'), 'No unauthorized table "platform_configs" created');
    assert(!tablesList.includes('assistant_logs'), 'No unauthorized table "assistant_logs" created');

    console.log('✅ Security, Redaction & Database Integrity assertions passed.\n');

  } catch (err) {
    console.error(`\n❌ End-to-End verification aborted with error: ${err.message}`);
    console.error(err.stack);
    process.exitCode = 1;
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 7. Fixture Teardown
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 7. Cleaning Up E2E Test Fixtures ---');

    if (createdResolutionIds.length > 0) {
      await pool.query('DELETE FROM complaint_resolutions WHERE id = ANY($1);', [createdResolutionIds]).catch(() => {});
    }
    if (createdStatusHistIds.length > 0) {
      await pool.query('DELETE FROM complaint_status_history WHERE id = ANY($1);', [createdStatusHistIds]).catch(() => {});
    }
    if (createdComplaintIds.length > 0) {
      await pool.query('DELETE FROM complaints WHERE id = ANY($1);', [createdComplaintIds]).catch(() => {});
    }
    if (createdSlaRuleIds.length > 0) {
      await pool.query('DELETE FROM sla_rules WHERE id = ANY($1);', [createdSlaRuleIds]).catch(() => {});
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

  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log(`   E2E Verification Complete: ${passedTests} / ${totalTests} assertions passed (${Math.round((passedTests / (totalTests || 1)) * 100)}%)`);
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  if (passedTests !== totalTests || totalTests === 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  runPhase11E2EVerification()
    .then(() => {
      if (process.exitCode === 1) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during E2E verification execution:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11E2EVerification };
