/**
 * SahyogCity Backend — Phase 11 Ward Management Verification Suite
 *
 * Verifies all Ward Management & PostGIS Boundary Console requirements:
 *   1. Ward listing (GET /api/v1/wards)
 *   2. PostGIS GeoJSON boundary and centroid extraction
 *   3. PostGIS area calculation (ST_Area(boundary::geography))
 *   4. Complaint counts and active complaints aggregation per ward
 *   5. Ward details (GET /api/v1/wards/:id) with joined assignment routing rules
 *   6. Search by ward number and name
 *   7. Active/inactive status filtering
 *   8. Ward creation (POST /api/v1/wards) with GeoJSON boundary by Admin
 *   9. MultiPolygon boundary normalization (ST_Multi(ST_SetSRID(...)))
 *  10. Duplicate ward number rejection (409 DUPLICATE_WARD_NUMBER)
 *  11. Duplicate ward name rejection (409 WARD_EXISTS)
 *  12. Ward updating (PATCH /api/v1/wards/:id) by Admin
 *  13. Boundary replacement & active status toggling
 *  14. Nonexistent ward (404 WARD_NOT_FOUND)
 *  15. Input validation (short name, invalid ward number, malformed UUID) (400 VALIDATION_ERROR)
 *  16. GeoJSON geometry validation (Polygon/MultiPolygon check) (400 VALIDATION_ERROR)
 *  17. RBAC security: Department Head cannot create/edit wards (403 FORBIDDEN)
 *  18. RBAC security: Field Officer cannot create/edit wards (403 FORBIDDEN)
 *  19. RBAC security: Citizen cannot create/edit wards (403 FORBIDDEN)
 *  20. Security: Unauthenticated mutations rejected (401 UNAUTHORIZED)
 *  21. Safe deterministic cleanup
 *  22. Clean process termination with exit code 0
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

async function runPhase11WardVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('     SahyogCity — Phase 11 Ward Management Verification Suite');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUser, officerUser, citizenUser;
  let adminToken, headToken, officerToken, citizenToken;
  let testDept, testCategory, testRule;
  let createdWardIds = [];
  let createdUserIds = [];
  let createdDeptIds = [];
  let createdCategoryIds = [];
  let createdRuleIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users, Depts, Categories) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Test Department
    const deptRes = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Ward Test Dept', 'WARD_TEST_DEPT', 'Department for testing ward routing rules', true)
      RETURNING id, name, code;
    `);
    testDept = deptRes.rows[0];
    createdDeptIds.push(testDept.id);

    // 1.2 Create Test Category
    const catRes = await pool.query(`
      INSERT INTO categories (name, code, description, department_id, is_active)
      VALUES ('Ward Test Category', 'WARD_TEST_CAT', 'Category for testing ward routing', $1, true)
      RETURNING id, name, code;
    `, [testDept.id]);
    testCategory = catRes.rows[0];
    createdCategoryIds.push(testCategory.id);

    // 1.3 Create Test Users
    const uAdmin = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Ward Admin Tester', 'ward_admin_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = uAdmin.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    const uHead = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Ward Head Tester', 'ward_head_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUser = uHead.rows[0];
    createdUserIds.push(headUser.id);
    headToken = generateAccessToken({ sub: headUser.id, email: headUser.email, role: 'department_head' });

    const uOff = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Ward Officer Tester', 'ward_off_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUser = uOff.rows[0];
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    const uCit = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Ward Citizen Tester', 'ward_cit_test@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser = uCit.rows[0];
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    // 1.4 Create a Seed Ward with Polygon boundary for test suite baseline
    const seedBoundaryGeoJSON = JSON.stringify({
      type: 'Polygon',
      coordinates: [
        [
          [73.8400, 18.5100],
          [73.8600, 18.5100],
          [73.8600, 18.5300],
          [73.8400, 18.5300],
          [73.8400, 18.5100]
        ]
      ]
    });

    const seedWardRes = await pool.query(`
      INSERT INTO wards (name, ward_number, description, is_active, boundary)
      VALUES ('Seed Test Ward Alpha', 'WARD_SEED_01', 'Initial test ward for suite verification', true, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)))
      RETURNING id, name, ward_number;
    `, [seedBoundaryGeoJSON]);
    const seedWard = seedWardRes.rows[0];
    createdWardIds.push(seedWard.id);

    // 1.5 Create an Assignment Rule attached to seedWard
    const ruleRes = await pool.query(`
      INSERT INTO assignment_rules (ward_id, department_id, category_id, priority, is_active)
      VALUES ($1, $2, $3, 10, true)
      RETURNING id;
    `, [seedWard.id, testDept.id, testCategory.id]);
    testRule = ruleRes.rows[0];
    createdRuleIds.push(testRule.id);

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
    // 3. Test Ward Listing (GET /api/v1/wards)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 3. Testing Ward Listing (GET /api/v1/wards) ---');

    const listRes = await apiRequest('GET', '/api/v1/wards', adminToken);
    assert(listRes.status === 200, 'GET /api/v1/wards returns HTTP 200');
    assert(listRes.data.status === 'success', 'Response status is "success"');
    assert(Array.isArray(listRes.data.data?.wards), 'data.wards is an array');
    assert(listRes.data.data.wards.length >= 1, 'Contains at least 1 ward');

    const listedSeed = listRes.data.data.wards.find(w => w.id === seedWard.id);
    assert(listedSeed !== undefined, 'Seed ward is included in listing');
    assert(listedSeed.ward_number === 'WARD_SEED_01', 'Seed ward number matches');
    assert(listedSeed.geojson !== null && listedSeed.geojson.type === 'MultiPolygon', 'Seed ward geojson is MultiPolygon');
    assert(listedSeed.centroid !== null && listedSeed.centroid.type === 'Point', 'Seed ward centroid is a Point');
    assert(parseFloat(listedSeed.area_sqkm) > 0, `Seed ward area_sqkm is computed (${listedSeed.area_sqkm} km²)`);
    assert(typeof listedSeed.complaint_count === 'number', 'complaint_count is a number');
    assert(typeof listedSeed.active_complaints_count === 'number', 'active_complaints_count is a number');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Test Filtering & Search
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Testing Ward Search & Filtering ---');

    const searchRes = await apiRequest('GET', '/api/v1/wards?search=SEED_01', adminToken);
    assert(searchRes.status === 200, 'Search query returns HTTP 200');
    assert(searchRes.data.data.wards.some(w => w.id === seedWard.id), 'Search by ward_number finds the seed ward');

    const searchNameRes = await apiRequest('GET', '/api/v1/wards?search=Seed%20Test', adminToken);
    assert(searchNameRes.status === 200, 'Search by name returns HTTP 200');
    assert(searchNameRes.data.data.wards.some(w => w.id === seedWard.id), 'Search by name finds seed ward');

    const activeFilterRes = await apiRequest('GET', '/api/v1/wards?is_active=true', adminToken);
    assert(activeFilterRes.status === 200, 'Filter is_active=true returns HTTP 200');
    assert(activeFilterRes.data.data.wards.every(w => w.is_active === true), 'All returned wards are active');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Test Ward Details (GET /api/v1/wards/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Testing Ward Details & Linked Routing Rules ---');

    const detailRes = await apiRequest('GET', `/api/v1/wards/${seedWard.id}`, adminToken);
    assert(detailRes.status === 200, 'GET /api/v1/wards/:id returns HTTP 200');
    assert(detailRes.data.data.ward.id === seedWard.id, 'Retrieved ward matches ID');
    assert(Array.isArray(detailRes.data.data.ward.assignment_rules), 'assignment_rules is an array');
    assert(detailRes.data.data.ward.assignment_rules.length >= 1, 'Contains associated assignment rules');
    
    const ruleItem = detailRes.data.data.ward.assignment_rules.find(r => r.id === testRule.id);
    assert(ruleItem !== undefined, 'Linked rule found in details response');
    assert(ruleItem.department_name === 'Ward Test Dept', 'Linked rule includes department name');
    assert(ruleItem.category_name === 'Ward Test Category', 'Linked rule includes category name');
    assert(ruleItem.priority === 10, 'Linked rule priority matches');

    // Nonexistent UUID
    const nonExistentId = '00000000-0000-0000-0000-000000000000';
    const notFoundRes = await apiRequest('GET', `/api/v1/wards/${nonExistentId}`, adminToken);
    assert(notFoundRes.status === 404, 'Nonexistent ward returns HTTP 404');
    assert(notFoundRes.data.error === 'WARD_NOT_FOUND', 'Error code is WARD_NOT_FOUND');

    // Invalid UUID
    const invalidIdRes = await apiRequest('GET', '/api/v1/wards/not-a-uuid', adminToken);
    assert(invalidIdRes.status === 400, 'Invalid UUID parameter returns HTTP 400');
    assert(invalidIdRes.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Test Admin Ward Creation (POST /api/v1/wards)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Testing Ward Creation (Admin Only) ---');

    const newPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [73.8500, 18.5200],
          [73.8700, 18.5200],
          [73.8700, 18.5400],
          [73.8500, 18.5400],
          [73.8500, 18.5200]
        ]
      ]
    };

    const createPayload = {
      name: 'Created Test Ward Beta',
      ward_number: 'WARD_TEST_BETA',
      description: 'A newly created test ward with polygon boundary',
      is_active: true,
      boundary: newPolygon,
    };

    const createRes = await apiRequest('POST', '/api/v1/wards', adminToken, createPayload);
    assert(createRes.status === 201, 'POST /api/v1/wards returns HTTP 201');
    assert(createRes.data.status === 'success', 'Create response status is "success"');
    assert(createRes.data.data?.ward?.id !== undefined, 'Created ward has ID');
    assert(createRes.data.data.ward.name === 'Created Test Ward Beta', 'Ward name matches');
    assert(createRes.data.data.ward.ward_number === 'WARD_TEST_BETA', 'Ward number matches');
    assert(createRes.data.data.ward.geojson !== null, 'Created ward has PostGIS GeoJSON boundary');
    assert(parseFloat(createRes.data.data.ward.area_sqkm) > 0, `Created ward area is computed (${createRes.data.data.ward.area_sqkm} km²)`);

    const createdWardId = createRes.data.data.ward.id;
    createdWardIds.push(createdWardId);

    // Duplicate ward_number rejection
    const dupNumberRes = await apiRequest('POST', '/api/v1/wards', adminToken, {
      name: 'Different Name But Same Number',
      ward_number: 'WARD_TEST_BETA',
    });
    assert(dupNumberRes.status === 409, 'Duplicate ward_number returns HTTP 409');
    assert(dupNumberRes.data.error === 'DUPLICATE_WARD_NUMBER', 'Error code is DUPLICATE_WARD_NUMBER');

    // Duplicate name rejection
    const dupNameRes = await apiRequest('POST', '/api/v1/wards', adminToken, {
      name: 'Created Test Ward Beta',
      ward_number: 'WARD_DIFFERENT_NUM',
    });
    assert(dupNameRes.status === 409, 'Duplicate ward name returns HTTP 409');
    assert(dupNameRes.data.error === 'WARD_EXISTS', 'Error code is WARD_EXISTS');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Test Admin Ward Updating (PATCH /api/v1/wards/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Testing Ward Updates (Admin Only) ---');

    const updatePayload = {
      name: 'Updated Test Ward Beta Prime',
      description: 'Updated description for test ward',
      is_active: false,
    };

    const updateRes = await apiRequest('PATCH', `/api/v1/wards/${createdWardId}`, adminToken, updatePayload);
    assert(updateRes.status === 200, 'PATCH /api/v1/wards/:id returns HTTP 200');
    assert(updateRes.data.data.ward.name === 'Updated Test Ward Beta Prime', 'Ward name updated');
    assert(updateRes.data.data.ward.description === 'Updated description for test ward', 'Description updated');
    assert(updateRes.data.data.ward.is_active === false, 'is_active set to false');

    // Reactivate ward
    const reactivateRes = await apiRequest('PATCH', `/api/v1/wards/${createdWardId}`, adminToken, { is_active: true });
    assert(reactivateRes.status === 200, 'Reactivate ward returns HTTP 200');
    assert(reactivateRes.data.data.ward.is_active === true, 'is_active restored to true');

    // Update boundary with new polygon
    const updatedPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [73.8000, 18.5000],
          [73.8300, 18.5000],
          [73.8300, 18.5300],
          [73.8000, 18.5300],
          [73.8000, 18.5000]
        ]
      ]
    };
    const updateBoundaryRes = await apiRequest('PATCH', `/api/v1/wards/${createdWardId}`, adminToken, { boundary: updatedPolygon });
    assert(updateBoundaryRes.status === 200, 'Updating boundary returns HTTP 200');
    assert(updateBoundaryRes.data.data.ward.geojson !== null, 'Updated boundary geojson present');

    // Duplicate ward_number on update
    const dupUpdateRes = await apiRequest('PATCH', `/api/v1/wards/${createdWardId}`, adminToken, { ward_number: 'WARD_SEED_01' });
    assert(dupUpdateRes.status === 409, 'Duplicate ward_number on update returns HTTP 409');
    assert(dupUpdateRes.data.error === 'DUPLICATE_WARD_NUMBER', 'Error code is DUPLICATE_WARD_NUMBER');

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Test Validation Rules
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Testing Input & Geometry Validation ---');

    // Missing name
    const noNameRes = await apiRequest('POST', '/api/v1/wards', adminToken, { ward_number: 'WARD_VALID_NUM' });
    assert(noNameRes.status === 400, 'Missing name returns HTTP 400');
    assert(noNameRes.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // Missing ward_number
    const noNumRes = await apiRequest('POST', '/api/v1/wards', adminToken, { name: 'Valid Name' });
    assert(noNumRes.status === 400, 'Missing ward_number returns HTTP 400');

    // Invalid geometry type (Point instead of Polygon)
    const invalidGeomRes = await apiRequest('POST', '/api/v1/wards', adminToken, {
      name: 'Invalid Geom Ward',
      ward_number: 'WARD_INVALID_GEOM',
      boundary: { type: 'Point', coordinates: [73.85, 18.52] },
    });
    assert(invalidGeomRes.status === 400, 'Invalid geometry type (Point) returns HTTP 400');
    assert(invalidGeomRes.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // ─────────────────────────────────────────────────────────────────────────
    // 9. Test RBAC Security Permissions
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 9. Testing RBAC Security & Non-Admin Blocks ---');

    // Dept Head create block (403)
    const headCreateRes = await apiRequest('POST', '/api/v1/wards', headToken, {
      name: 'Head Ward Blocked',
      ward_number: 'WARD_HEAD_BLOCKED',
    });
    assert(headCreateRes.status === 403, 'Department Head create returns HTTP 403');
    assert(headCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Field Officer create block (403)
    const offCreateRes = await apiRequest('POST', '/api/v1/wards', officerToken, {
      name: 'Officer Ward Blocked',
      ward_number: 'WARD_OFF_BLOCKED',
    });
    assert(offCreateRes.status === 403, 'Field Officer create returns HTTP 403');
    assert(offCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Citizen create block (403)
    const citCreateRes = await apiRequest('POST', '/api/v1/wards', citizenToken, {
      name: 'Citizen Ward Blocked',
      ward_number: 'WARD_CIT_BLOCKED',
    });
    assert(citCreateRes.status === 403, 'Citizen create returns HTTP 403');
    assert(citCreateRes.data.error === 'FORBIDDEN', 'Error code is FORBIDDEN');

    // Dept Head update block (403)
    const headUpdateRes = await apiRequest('PATCH', `/api/v1/wards/${seedWard.id}`, headToken, { name: 'Head Name Mod' });
    assert(headUpdateRes.status === 403, 'Department Head update returns HTTP 403');

    // Citizen update block (403)
    const citUpdateRes = await apiRequest('PATCH', `/api/v1/wards/${seedWard.id}`, citizenToken, { name: 'Citizen Name Mod' });
    assert(citUpdateRes.status === 403, 'Citizen update returns HTTP 403');

    // Unauthenticated create block (401)
    const unauthCreateRes = await apiRequest('POST', '/api/v1/wards', null, {
      name: 'Unauth Ward Blocked',
      ward_number: 'WARD_UNAUTH',
    });
    assert(unauthCreateRes.status === 401, 'Unauthenticated create returns HTTP 401');
    assert(unauthCreateRes.data.error === 'UNAUTHORIZED', 'Error code is UNAUTHORIZED');

    // Unauthenticated update block (401)
    const unauthUpdateRes = await apiRequest('PATCH', `/api/v1/wards/${seedWard.id}`, null, { name: 'Unauth Mod' });
    assert(unauthUpdateRes.status === 401, 'Unauthenticated update returns HTTP 401');
    assert(unauthUpdateRes.data.error === 'UNAUTHORIZED', 'Error code is UNAUTHORIZED');

    console.log('\n--- All Ward Management & PostGIS tests passed! ---');

  } catch (err) {
    console.error('\n❌ Verification Failed:', err);
    throw err;
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // 10. Deterministic Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 10. Cleaning Up Test Fixtures ---');
    try {
      if (createdRuleIds.length > 0) {
        await pool.query('DELETE FROM assignment_rules WHERE id = ANY($1);', [createdRuleIds]);
      }
      if (createdWardIds.length > 0) {
        // Also ensure any assignment rules pointing to created wards are deleted
        await pool.query('DELETE FROM assignment_rules WHERE ward_id = ANY($1);', [createdWardIds]);
        await pool.query('DELETE FROM wards WHERE id = ANY($1);', [createdWardIds]);
      }
      if (createdCategoryIds.length > 0) {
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
  runPhase11WardVerification()
    .then(() => {
      console.log('Process completed with exit code 0.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal Verification Error:', err.message);
      process.exit(1);
    });
}

module.exports = { runPhase11WardVerification };
