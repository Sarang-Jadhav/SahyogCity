/**
 * SahyogCity Backend — Phase 11 SLA Rules Management Verification Suite
 *
 * Verifies all SLA Rules Management & Policy Console requirements:
 *   1. SLA rule listing (GET /api/v1/sla-rules and /api/v1/sla)
 *   2. Joined category taxonomy & department metadata
 *   3. Category filtering (specific category vs. global defaults)
 *   4. Priority filtering (LOW, MEDIUM, HIGH, CRITICAL)
 *   5. Active/inactive status filtering
 *   6. Search query across category name, code, department, and priority
 *   7. SLA rule details (GET /api/v1/sla-rules/:id)
 *   8. Admin category-specific SLA rule creation (POST /api/v1/sla-rules)
 *   9. Admin global default SLA rule creation (category_id: null)
 *  10. Duplicate category + priority rejection (409 DUPLICATE_SLA_RULE)
 *  11. Duplicate global priority rule rejection (409 DUPLICATE_SLA_RULE)
 *  12. Non-existent category reference rejection (404 CATEGORY_NOT_FOUND)
 *  13. Admin SLA rule updating (PATCH /api/v1/sla-rules/:id)
 *  14. SLA rule activation/deactivation status toggle
 *  15. Hierarchy constraint validation: resolution_time_hours > 0
 *  16. Hierarchy constraint validation: 0 < warning_threshold_hours <= resolution_time_hours
 *  17. Hierarchy constraint validation: escalation_hours >= resolution_time_hours
 *  18. Priority enum validation
 *  19. Nonexistent SLA rule handling (404 SLA_RULE_NOT_FOUND)
 *  20. RBAC security: Department Head cannot create/edit SLA rules (403 FORBIDDEN)
 *  21. RBAC security: Field Officer cannot create/edit SLA rules (403 FORBIDDEN)
 *  22. RBAC security: Citizen cannot create/edit SLA rules (403 FORBIDDEN)
 *  23. Security: Unauthenticated mutations rejected (401 UNAUTHORIZED)
 *  24. Phase 6 dynamic SLA calculation regression validation (workflowService.calculateSlaDeadline)
 *  25. Safe deterministic cleanup
 *  26. Clean process termination with exit code 0
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const { calculateSlaDeadline } = require('../../src/services/workflowService');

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

async function runPhase11SlaVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 11 SLA Rules Management Test Suite');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUser, officerUser, citizenUser;
  let adminToken, headToken, officerToken, citizenToken;
  let testDept, testCatAlpha, testCatBeta;
  let createdSlaIds = [];
  let createdUserIds = [];
  let createdDeptIds = [];
  let createdCategoryIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users, Dept, Categories) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Test Department
    const deptRes = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('SLA Test Department', 'SLA_TEST_DEPT', 'Department for SLA rules testing', true)
      RETURNING id, name, code;
    `);
    testDept = deptRes.rows[0];
    createdDeptIds.push(testDept.id);

    // 1.2 Create Test Categories
    const catAlphaRes = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('SLA Test Alpha Cat', 'SLA_CAT_ALPHA', 'Category Alpha for SLA policy testing', $1, true)
      RETURNING id, name, code;
    `, [testDept.id]);
    testCatAlpha = catAlphaRes.rows[0];
    createdCategoryIds.push(testCatAlpha.id);

    const catBetaRes = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('SLA Test Beta Cat', 'SLA_CAT_BETA', 'Category Beta for SLA policy testing', $1, true)
      RETURNING id, name, code;
    `, [testDept.id]);
    testCatBeta = catBetaRes.rows[0];
    createdCategoryIds.push(testCatBeta.id);

    // 1.3 Create Test Users
    const uAdmin = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('SLA Admin Tester', 'sla_admin_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = uAdmin.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    const uHead = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('SLA Head Tester', 'sla_head_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUser = uHead.rows[0];
    createdUserIds.push(headUser.id);
    headToken = generateAccessToken({ sub: headUser.id, email: headUser.email, role: 'department_head' });

    const uOff = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('SLA Officer Tester', 'sla_off_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUser = uOff.rows[0];
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    const uCit = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('SLA Citizen Tester', 'sla_cit_test@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser = uCit.rows[0];
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    // 1.4 Seed SLA Rules
    const seedRuleRes = await pool.query(`
      INSERT INTO sla_rules (category_id, priority, resolution_time_hours, warning_threshold_hours, escalation_hours, is_active)
      VALUES ($1, 'HIGH', 24, 18, 36, true)
      RETURNING id;
    `, [testCatAlpha.id]);
    const seedRule = seedRuleRes.rows[0];
    createdSlaIds.push(seedRule.id);

    console.log('  Fixtures provisioned successfully.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Start Express Test Server
    // ─────────────────────────────────────────────────────────────────────────
    await new Promise((resolve, reject) => {
      serverInstance = http.createServer(app);
      serverInstance.listen(0, '127.0.0.1', () => {
        serverPort = serverInstance.address().port;
        console.log(`--- 2. Express test server listening on port ${serverPort} ---\n`);
        resolve();
      });
      serverInstance.on('error', reject);
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Test SLA Rules Listing (GET /api/v1/sla-rules and /api/v1/sla)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 3. Testing SLA Rules Listing & Endpoint Aliases ---');

    const listRes = await apiRequest('GET', '/api/v1/sla-rules', adminToken);
    assert(listRes.status === 200, 'GET /api/v1/sla-rules returns HTTP 200');
    assert(listRes.data.status === 'success', 'Response status is "success"');
    assert(Array.isArray(listRes.data.data?.sla_rules), 'data.sla_rules is an array');
    assert(listRes.data.data.sla_rules.length >= 1, 'Contains at least 1 SLA rule');

    const listedSeed = listRes.data.data.sla_rules.find((r) => r.id === seedRule.id);
    assert(listedSeed !== undefined, 'Seed SLA rule found in listing');
    assert(listedSeed.category_name === 'SLA Test Alpha Cat', 'Joined category_name matches');
    assert(listedSeed.category_code === 'SLA_CAT_ALPHA', 'Joined category_code matches');
    assert(listedSeed.department_name === 'SLA Test Department', 'Joined department_name matches');
    assert(listedSeed.priority === 'HIGH', 'Priority is HIGH');
    assert(listedSeed.resolution_time_hours === 24, 'Resolution time hours is 24');
    assert(listedSeed.warning_threshold_hours === 18, 'Warning threshold hours is 18');
    assert(listedSeed.escalation_hours === 36, 'Escalation hours is 36');

    // Test alias /api/v1/sla
    const aliasRes = await apiRequest('GET', '/api/v1/sla', adminToken);
    assert(aliasRes.status === 200, 'GET /api/v1/sla alias returns HTTP 200');
    assert(aliasRes.data.data.sla_rules.length === listRes.data.data.sla_rules.length, 'Alias returns identical rule count');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Test Filtering & Search
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Testing SLA Rule Filters & Search ---');

    // Filter by category_id
    const catFilterRes = await apiRequest('GET', `/api/v1/sla-rules?category_id=${testCatAlpha.id}`, adminToken);
    assert(catFilterRes.status === 200, 'Filter by category_id returns HTTP 200');
    assert(catFilterRes.data.data.sla_rules.every((r) => r.category_id === testCatAlpha.id), 'All filtered rules belong to Category Alpha');

    // Filter by priority
    const prioFilterRes = await apiRequest('GET', '/api/v1/sla-rules?priority=HIGH', adminToken);
    assert(prioFilterRes.status === 200, 'Filter by priority=HIGH returns HTTP 200');
    assert(prioFilterRes.data.data.sla_rules.every((r) => r.priority === 'HIGH'), 'All filtered rules have priority HIGH');

    // Filter by is_active=true
    const activeFilterRes = await apiRequest('GET', '/api/v1/sla-rules?is_active=true', adminToken);
    assert(activeFilterRes.status === 200, 'Filter by is_active=true returns HTTP 200');
    assert(activeFilterRes.data.data.sla_rules.every((r) => r.is_active === true), 'All filtered rules are active');

    // Search query
    const searchRes = await apiRequest('GET', '/api/v1/sla-rules?search=SLA_CAT_ALPHA', adminToken);
    assert(searchRes.status === 200, 'Search query returns HTTP 200');
    assert(searchRes.data.data.sla_rules.some((r) => r.id === seedRule.id), 'Search found seed SLA rule');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Test SLA Rule Details (GET /api/v1/sla-rules/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Testing SLA Rule Details Retrieval ---');

    const detailRes = await apiRequest('GET', `/api/v1/sla-rules/${seedRule.id}`, adminToken);
    assert(detailRes.status === 200, 'GET /api/v1/sla-rules/:id returns HTTP 200');
    assert(detailRes.data.data.sla_rule.id === seedRule.id, 'Retrieved rule ID matches target');
    assert(detailRes.data.data.sla_rule.category_name === 'SLA Test Alpha Cat', 'Detail includes category_name');

    // Nonexistent UUID
    const nonExistentId = '00000000-0000-0000-0000-000000000000';
    const notFoundRes = await apiRequest('GET', `/api/v1/sla-rules/${nonExistentId}`, adminToken);
    assert(notFoundRes.status === 404, 'Nonexistent SLA rule returns HTTP 404');
    assert(notFoundRes.data.error === 'SLA_RULE_NOT_FOUND', 'Error code is SLA_RULE_NOT_FOUND');

    // Invalid UUID
    const invalidIdRes = await apiRequest('GET', '/api/v1/sla-rules/invalid-uuid', adminToken);
    assert(invalidIdRes.status === 400, 'Invalid UUID parameter returns HTTP 400');
    assert(invalidIdRes.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Test Admin SLA Rule Creation (POST /api/v1/sla-rules)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Testing SLA Rule Creation (Admin Only) ---');

    // 6.1 Create Category-Specific Rule (CRITICAL)
    const createCatPayload = {
      category_id: testCatAlpha.id,
      priority: 'CRITICAL',
      resolution_time_hours: 12,
      warning_threshold_hours: 6,
      escalation_hours: 18,
      is_active: true,
    };

    const createCatRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, createCatPayload);
    assert(createCatRes.status === 201, 'POST /api/v1/sla-rules returns HTTP 201');
    assert(createCatRes.data.status === 'success', 'Response status is "success"');
    assert(createCatRes.data.data?.sla_rule?.id !== undefined, 'Created rule has ID');
    assert(createCatRes.data.data.sla_rule.priority === 'CRITICAL', 'Priority is CRITICAL');
    assert(createCatRes.data.data.sla_rule.resolution_time_hours === 12, 'Resolution hours is 12');
    assert(createCatRes.data.data.sla_rule.warning_threshold_hours === 6, 'Warning threshold is 6');
    assert(createCatRes.data.data.sla_rule.escalation_hours === 18, 'Escalation hours is 18');

    const createdCatRuleId = createCatRes.data.data.sla_rule.id;
    createdSlaIds.push(createdCatRuleId);

    // 6.2 Create Global System Default Rule (MEDIUM)
    const createGlobalPayload = {
      category_id: null,
      priority: 'MEDIUM',
      resolution_time_hours: 48,
      warning_threshold_hours: 36,
      escalation_hours: 60,
      is_active: true,
    };

    const createGlobalRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, createGlobalPayload);
    assert(createGlobalRes.status === 201, 'Global SLA rule created with HTTP 201');
    assert(createGlobalRes.data.data.sla_rule.category_id === null, 'category_id is null for global rule');
    assert(createGlobalRes.data.data.sla_rule.priority === 'MEDIUM', 'Global priority is MEDIUM');

    const createdGlobalRuleId = createGlobalRes.data.data.sla_rule.id;
    createdSlaIds.push(createdGlobalRuleId);

    // 6.3 Duplicate category + priority collision rejection
    const dupCatRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: testCatAlpha.id,
      priority: 'CRITICAL',
      resolution_time_hours: 10,
    });
    assert(dupCatRes.status === 409, 'Duplicate category + priority rejected with HTTP 409');
    assert(dupCatRes.data.error === 'DUPLICATE_SLA_RULE', 'Error code is DUPLICATE_SLA_RULE');

    // 6.4 Duplicate global priority collision rejection
    const dupGlobalRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: null,
      priority: 'MEDIUM',
      resolution_time_hours: 36,
    });
    assert(dupGlobalRes.status === 409, 'Duplicate global priority rule rejected with HTTP 409');
    assert(dupGlobalRes.data.error === 'DUPLICATE_SLA_RULE', 'Error code is DUPLICATE_SLA_RULE');

    // 6.5 Non-existent category reference
    const nonExistentCatRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: nonExistentId,
      priority: 'LOW',
      resolution_time_hours: 72,
    });
    assert(nonExistentCatRes.status === 404, 'Non-existent category reference returns HTTP 404');
    assert(nonExistentCatRes.data.error === 'CATEGORY_NOT_FOUND', 'Error code is CATEGORY_NOT_FOUND');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Test Admin SLA Rule Updating (PATCH /api/v1/sla-rules/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Testing SLA Rule Updates (Admin Only) ---');

    const updatePayload = {
      resolution_time_hours: 14,
      warning_threshold_hours: 8,
      escalation_hours: 20,
      is_active: false,
    };

    const updateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${createdCatRuleId}`, adminToken, updatePayload);
    assert(updateRes.status === 200, 'PATCH /api/v1/sla-rules/:id returns HTTP 200');
    assert(updateRes.data.data.sla_rule.resolution_time_hours === 14, 'Resolution time updated to 14');
    assert(updateRes.data.data.sla_rule.warning_threshold_hours === 8, 'Warning threshold updated to 8');
    assert(updateRes.data.data.sla_rule.escalation_hours === 20, 'Escalation hours updated to 20');
    assert(updateRes.data.data.sla_rule.is_active === false, 'is_active toggled to false');

    // Reactivate rule
    const reactivateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${createdCatRuleId}`, adminToken, { is_active: true });
    assert(reactivateRes.status === 200, 'Reactivation returns HTTP 200');
    assert(reactivateRes.data.data.sla_rule.is_active === true, 'is_active restored to true');

    // Duplicate collision on update
    const dupUpdateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${createdCatRuleId}`, adminToken, { priority: 'HIGH' });
    assert(dupUpdateRes.status === 409, 'Updating priority to existing rule collision returns HTTP 409');
    assert(dupUpdateRes.data.error === 'DUPLICATE_SLA_RULE', 'Error code is DUPLICATE_SLA_RULE');

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Test Hierarchy & Numerical Constraints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Testing Numerical Constraints & Hierarchy Validation ---');

    // resolution_time_hours <= 0
    const zeroRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 0,
    });
    assert(zeroRes.status === 400, 'resolution_time_hours = 0 rejected with HTTP 400');
    assert(zeroRes.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // warning_threshold_hours > resolution_time_hours
    const warnOverRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 24,
      warning_threshold_hours: 30,
    });
    assert(warnOverRes.status === 400, 'warning_threshold_hours > resolution_time_hours rejected with HTTP 400');

    // escalation_hours < resolution_time_hours
    const escUnderRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 24,
      escalation_hours: 20,
    });
    assert(escUnderRes.status === 400, 'escalation_hours < resolution_time_hours rejected with HTTP 400');

    // Invalid priority string
    const invalidPrioRes = await apiRequest('POST', '/api/v1/sla-rules', adminToken, {
      category_id: testCatBeta.id,
      priority: 'SUPER_URGENT',
      resolution_time_hours: 24,
    });
    assert(invalidPrioRes.status === 400, 'Invalid priority enum rejected with HTTP 400');

    // ─────────────────────────────────────────────────────────────────────────
    // 9. Test RBAC Security & Non-Admin Blocks
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Testing RBAC Security & Mutation Blocks ---');

    // Dept Head create block (403)
    const headCreateRes = await apiRequest('POST', '/api/v1/sla-rules', headToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 72,
    });
    assert(headCreateRes.status === 403, 'Department Head create returns HTTP 403');
    assert(headCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Field Officer create block (403)
    const offCreateRes = await apiRequest('POST', '/api/v1/sla-rules', officerToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 72,
    });
    assert(offCreateRes.status === 403, 'Field Officer create returns HTTP 403');
    assert(offCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Citizen create block (403)
    const citCreateRes = await apiRequest('POST', '/api/v1/sla-rules', citizenToken, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 72,
    });
    assert(citCreateRes.status === 403, 'Citizen create returns HTTP 403');
    assert(citCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Dept Head update block (403)
    const headUpdateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${seedRule.id}`, headToken, { resolution_time_hours: 30 });
    assert(headUpdateRes.status === 403, 'Department Head update returns HTTP 403');

    // Citizen update block (403)
    const citUpdateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${seedRule.id}`, citizenToken, { resolution_time_hours: 30 });
    assert(citUpdateRes.status === 403, 'Citizen update returns HTTP 403');

    // Unauthenticated create block (401)
    const unauthCreateRes = await apiRequest('POST', '/api/v1/sla-rules', null, {
      category_id: testCatBeta.id,
      priority: 'LOW',
      resolution_time_hours: 72,
    });
    assert(unauthCreateRes.status === 401, 'Unauthenticated create returns HTTP 401');
    assert(unauthCreateRes.data.error === 'UNAUTHORIZED', 'Error code is UNAUTHORIZED');

    // Unauthenticated update block (401)
    const unauthUpdateRes = await apiRequest('PATCH', `/api/v1/sla-rules/${seedRule.id}`, null, { resolution_time_hours: 30 });
    assert(unauthUpdateRes.status === 401, 'Unauthenticated update returns HTTP 401');

    // ─────────────────────────────────────────────────────────────────────────
    // 10. Phase 6 SLA Calculation Regression Safety
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 10. Testing Phase 6 SLA Deadline Calculation Regression ---');

    const baseDate = new Date('2026-09-24T10:00:00Z');

    // 10.1 Category Alpha + HIGH (resolves via seedRule -> 24h)
    const deadlineAlpha = await calculateSlaDeadline(testCatAlpha.id, 'HIGH', baseDate);
    const expectedAlpha = new Date(baseDate.getTime() + 24 * 60 * 60 * 1000);
    assert(deadlineAlpha.getTime() === expectedAlpha.getTime(), 'Dynamic calculation respects category-specific SLA rule (24h)');

    // 10.2 Category Beta + MEDIUM (no Beta rule, resolves via createdGlobalRule -> 48h)
    const deadlineBeta = await calculateSlaDeadline(testCatBeta.id, 'MEDIUM', baseDate);
    const expectedBeta = new Date(baseDate.getTime() + 48 * 60 * 60 * 1000);
    assert(deadlineBeta.getTime() === expectedBeta.getTime(), 'Dynamic calculation falls back to global priority rule (48h)');

    // 10.3 Unknown category + LOW (no db rule, falls back to default fallback 72h)
    const deadlineFallback = await calculateSlaDeadline(nonExistentId, 'LOW', baseDate);
    const expectedFallback = new Date(baseDate.getTime() + 72 * 60 * 60 * 1000);
    assert(deadlineFallback.getTime() === expectedFallback.getTime(), 'Dynamic calculation safely falls back to hardcoded default (72h)');

    console.log('\n--- All SLA Rules Management & Policy tests passed! ---');

  } catch (err) {
    console.error('\n❌ Verification Failed:', err);
    throw err;
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 11. Deterministic Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 11. Cleaning Up Test Fixtures ---');
    try {
      if (createdSlaIds.length > 0) {
        await pool.query('DELETE FROM sla_rules WHERE id = ANY($1);', [createdSlaIds]);
      }
      if (createdCategoryIds.length > 0) {
        // Also cleanup any SLA rules pointing to these categories
        await pool.query('DELETE FROM sla_rules WHERE category_id = ANY($1);', [createdCategoryIds]);
        await pool.query('DELETE FROM categories WHERE id = ANY($1);', [createdCategoryIds]);
      }
      if (createdDeptIds.length > 0) {
        await pool.query('DELETE FROM departments WHERE id = ANY($1);', [createdDeptIds]);
      }
      if (createdUserIds.length > 0) {
        await pool.query('DELETE FROM users WHERE id = ANY($1);', [createdUserIds]);
      }
      console.log('  Cleanup completed cleanly.');
    } catch (cleanupErr) {
      console.warn('  Cleanup warning:', cleanupErr.message);
    }

    if (serverInstance) {
      serverInstance.close();
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`   Verification Summary: ${passedTests} / ${totalTests} assertions passed.`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  if (passedTests !== totalTests || totalTests === 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runPhase11SlaVerification()
    .then(() => {
      console.log('Process completed with exit code 0.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal Verification Error:', err.message);
      process.exit(1);
    });
}

module.exports = { runPhase11SlaVerification };
