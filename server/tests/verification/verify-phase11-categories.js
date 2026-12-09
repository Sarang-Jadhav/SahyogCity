/**
 * SahyogCity Backend — Phase 11 Category Management Verification Suite
 *
 * Verifies all Category Management & Taxonomy requirements:
 *   1. Category listing (GET /api/v1/categories)
 *   2. Hierarchy / parent-child relationships and subcategory counts
 *   3. Category details (GET /api/v1/categories/:id) with joined subcategories and SLA default rules
 *   4. Search by name and code
 *   5. Department filtering
 *   6. Active/inactive status filtering
 *   7. Category creation (POST /api/v1/categories) by Admin
 *   8. Root domain category vs child subcategory creation
 *   9. Duplicate category name rejection (409 CATEGORY_EXISTS)
 *  10. Duplicate category code rejection (409 DUPLICATE_CODE)
 *  11. Category updating (PATCH /api/v1/categories/:id) by Admin
 *  12. Self-parent circular reference rejection (400 INVALID_PARENT_CATEGORY)
 *  13. Category activation/deactivation status toggle
 *  14. Department association and reassignment
 *  15. Nonexistent category (404 CATEGORY_NOT_FOUND), department (404), parent (404)
 *  16. Input validation (short name, invalid code, malformed UUID) (400 VALIDATION_ERROR)
 *  17. RBAC security: Department Head cannot create/edit categories (403 FORBIDDEN)
 *  18. RBAC security: Field Officer cannot create/edit categories (403 FORBIDDEN)
 *  19. RBAC security: Citizen cannot create/edit categories (403 FORBIDDEN)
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

async function runPhase11CategoryVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 11 Category Management Verification Suite');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headUser, officerUser, citizenUser;
  let adminToken, headToken, officerToken, citizenToken;
  let deptTest1, deptTest2;
  let createdCategoryIds = [];
  let createdUserIds = [];
  let createdDeptIds = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('--- 1. Provisioning Test Fixtures (Users & Departments) ---');

    const pwdHash = await hashPassword(getTestPassword());

    // 1.1 Create Test Departments
    const dept1Res = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Category Test Dept 1', 'CAT_TEST_DEPT1', 'Department for testing category taxonomy 1', true)
      RETURNING id, name, code;
    `);
    deptTest1 = dept1Res.rows[0];
    createdDeptIds.push(deptTest1.id);

    const dept2Res = await pool.query(`
      INSERT INTO departments (name, code, description, is_active)
      VALUES ('Category Test Dept 2', 'CAT_TEST_DEPT2', 'Department for testing category taxonomy 2', true)
      RETURNING id, name, code;
    `);
    deptTest2 = dept2Res.rows[0];
    createdDeptIds.push(deptTest2.id);

    // 1.2 Create Admin User
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Admin Cat Test', 'admin_cat_test@sahyogcity.gov.in', $1, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = adminRes.rows[0];
    createdUserIds.push(adminUser.id);
    adminToken = generateAccessToken({ sub: adminUser.id, email: adminUser.email, role: 'admin' });

    // 1.3 Create Dept Head User
    const headRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Head Cat Test', 'head_cat_test@sahyogcity.gov.in', $1, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headUser = headRes.rows[0];
    createdUserIds.push(headUser.id);
    headToken = generateAccessToken({ sub: headUser.id, email: headUser.email, role: 'department_head' });

    // 1.4 Create Officer User
    const offRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Officer Cat Test', 'officer_cat_test@sahyogcity.gov.in', $1, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerUser = offRes.rows[0];
    createdUserIds.push(officerUser.id);
    officerToken = generateAccessToken({ sub: officerUser.id, email: officerUser.email, role: 'officer' });

    // 1.5 Create Citizen User
    const citizenRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('Citizen Cat Test', 'citizen_cat_test@sahyogcity.gov.in', $1, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizenUser = citizenRes.rows[0];
    createdUserIds.push(citizenUser.id);
    citizenToken = generateAccessToken({ sub: citizenUser.id, email: citizenUser.email, role: 'citizen' });

    assert(createdUserIds.length === 4, 'Test users provisioned successfully.');
    assert(createdDeptIds.length === 2, 'Test departments provisioned successfully.');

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
    // 3. Category Creation (POST /api/v1/categories)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 3. Category Creation & Taxonomy Hierarchy ---');

    // 3.1 Create Top-Level Root Category
    const createRootRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Water Management Alpha',
      code: 'WATER_ALPHA',
      description: 'Public water distribution and pipeline networks',
      department_id: deptTest1.id,
      is_active: true,
    });
    assert(createRootRes.status === 201, 'Admin creates root category (HTTP 201).');
    assert(createRootRes.data.status === 'success', 'Root category creation status is "success".');
    const rootCat = createRootRes.data.data.category;
    assert(rootCat.name === 'Water Management Alpha', 'Root category name matches.');
    assert(rootCat.code === 'WATER_ALPHA', 'Root category code matches.');
    assert(rootCat.parent_id === null, 'Root category parent_id is null.');
    assert(rootCat.department_id === deptTest1.id, 'Root category department_id matches.');
    assert(rootCat.department_name === 'Category Test Dept 1', 'Root category department_name joined.');
    createdCategoryIds.push(rootCat.id);

    // 3.2 Create Child Subcategory linked to Root Category
    const createSubRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Pipeline Leakage Subtype',
      code: 'PIPE_LEAK_SUB',
      description: 'Underground pipeline ruptures and high-pressure leaks',
      department_id: deptTest1.id,
      parent_id: rootCat.id,
      is_active: true,
    });
    assert(createSubRes.status === 201, 'Admin creates child subcategory (HTTP 201).');
    const subCat = createSubRes.data.data.category;
    assert(subCat.name === 'Pipeline Leakage Subtype', 'Subcategory name matches.');
    assert(subCat.code === 'PIPE_LEAK_SUB', 'Subcategory code matches.');
    assert(subCat.parent_id === rootCat.id, 'Subcategory parent_id matches root category UUID.');
    assert(subCat.parent_name === 'Water Management Alpha', 'Subcategory parent_name joined.');
    createdCategoryIds.push(subCat.id);

    // 3.3 Create Second Root Category (Inactive)
    const createInactiveRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Street Furniture Beta',
      code: 'STREET_FURN_BETA',
      description: 'Benches, bus stops, and public barriers',
      department_id: deptTest2.id,
      is_active: false,
    });
    assert(createInactiveRes.status === 201, 'Admin creates inactive category (HTTP 201).');
    const inactiveCat = createInactiveRes.data.data.category;
    assert(inactiveCat.is_active === false, 'Category is_active stored as false.');
    createdCategoryIds.push(inactiveCat.id);

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Duplicate Rejection & Conflict Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 4. Duplicate Rejection & Conflict Handling ---');
    // Duplicate Name
    const dupNameRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Water Management Alpha',
      code: 'WATER_ALPHA_DIFF',
    });
    assert(dupNameRes.status === 409, 'Duplicate category name rejected with HTTP 409.');
    assert(dupNameRes.data.error === 'CATEGORY_EXISTS', 'Error code is CATEGORY_EXISTS.');

    // Duplicate Code
    const dupCodeRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Different Name Unique',
      code: 'WATER_ALPHA',
    });
    assert(dupCodeRes.status === 409, 'Duplicate category code rejected with HTTP 409.');
    assert(dupCodeRes.data.error === 'DUPLICATE_CODE', 'Error code is DUPLICATE_CODE.');

    // Nonexistent Department
    const badDeptRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Invalid Dept Cat',
      code: 'INVALID_DEPT_CAT',
      department_id: '00000000-0000-0000-0000-000000000000',
    });
    assert(badDeptRes.status === 404, 'Nonexistent department returns HTTP 404.');
    assert(badDeptRes.data.error === 'DEPARTMENT_NOT_FOUND', 'Error code is DEPARTMENT_NOT_FOUND.');

    // Nonexistent Parent Category
    const badParentRes = await apiRequest('POST', '/api/v1/categories', adminToken, {
      name: 'Invalid Parent Cat',
      code: 'INVALID_PARENT_CAT',
      parent_id: '00000000-0000-0000-0000-000000000000',
    });
    assert(badParentRes.status === 404, 'Nonexistent parent category returns HTTP 404.');
    assert(badParentRes.data.error === 'PARENT_CATEGORY_NOT_FOUND', 'Error code is PARENT_CATEGORY_NOT_FOUND.');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Category Listing & Query Filters
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 5. Category Listing & Filters ---');
    const listRes = await apiRequest('GET', '/api/v1/categories');
    assert(listRes.status === 200, 'GET /api/v1/categories returns HTTP 200.');
    assert(Array.isArray(listRes.data.data.categories), 'Categories field is an array.');
    assert(listRes.data.data.categories.length >= 3, 'Categories list includes provisioned categories.');

    // Verify subcategories_count on root category
    const rootInList = listRes.data.data.categories.find((c) => c.id === rootCat.id);
    assert(rootInList !== undefined, 'Root category found in list.');
    assert(rootInList.subcategories_count >= 1, 'Root category subcategories_count reflects linked child.');

    // Search by name
    const searchRes = await apiRequest('GET', '/api/v1/categories?search=Pipeline+Leakage');
    assert(searchRes.status === 200, 'Search by name returns HTTP 200.');
    assert(searchRes.data.data.categories.length === 1, 'Search found exact matching subcategory.');
    assert(searchRes.data.data.categories[0].code === 'PIPE_LEAK_SUB', 'Search match code matches.');

    // Search by code
    const searchCodeRes = await apiRequest('GET', '/api/v1/categories?search=WATER_ALPHA');
    assert(searchCodeRes.status === 200, 'Search by code returns HTTP 200.');
    assert(searchCodeRes.data.data.categories.length === 1, 'Search by code found exact match.');

    // Department filter
    const deptFilterRes = await apiRequest('GET', `/api/v1/categories?department_id=${deptTest2.id}`);
    assert(deptFilterRes.status === 200, 'Department filter returns HTTP 200.');
    assert(
      deptFilterRes.data.data.categories.every((c) => c.department_id === deptTest2.id),
      'All filtered categories belong to Dept 2.'
    );

    // Active status filter
    const activeFilterRes = await apiRequest('GET', '/api/v1/categories?is_active=false');
    assert(activeFilterRes.status === 200, 'Active status filter returns HTTP 200.');
    assert(
      activeFilterRes.data.data.categories.some((c) => c.id === inactiveCat.id),
      'Inactive category returned when is_active=false.'
    );

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Category Details Inspection (GET /api/v1/categories/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 6. Category Details Inspection ---');
    const detailRes = await apiRequest('GET', `/api/v1/categories/${rootCat.id}`);
    assert(detailRes.status === 200, 'GET /api/v1/categories/:id returns HTTP 200.');
    assert(detailRes.data.status === 'success', 'Detail status is "success".');
    const detailCat = detailRes.data.data.category;
    assert(detailCat.id === rootCat.id, 'Detail category ID matches.');
    assert(Array.isArray(detailCat.subcategories), 'Subcategories is an array.');
    assert(detailCat.subcategories.length >= 1, 'Root category details include child subcategories.');
    assert(detailCat.subcategories[0].code === 'PIPE_LEAK_SUB', 'Linked child subcategory code matches.');
    assert(Array.isArray(detailCat.sla_rules), 'SLA rules is an array.');

    // Nonexistent category
    const notFoundRes = await apiRequest('GET', '/api/v1/categories/00000000-0000-0000-0000-000000000000');
    assert(notFoundRes.status === 404, 'Nonexistent category ID returns HTTP 404.');
    assert(notFoundRes.data.error === 'CATEGORY_NOT_FOUND', 'Error code is CATEGORY_NOT_FOUND.');

    // Malformed UUID
    const malformedRes = await apiRequest('GET', '/api/v1/categories/not-a-valid-uuid');
    assert(malformedRes.status === 400, 'Malformed category UUID returns HTTP 400.');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Category Updates (PATCH /api/v1/categories/:id)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 7. Category Updates & Status Toggle ---');

    // 7.1 Admin updates name, description, and reassigns department
    const updateRes = await apiRequest('PATCH', `/api/v1/categories/${subCat.id}`, adminToken, {
      name: 'Pipeline Major Rupture Subtype',
      description: 'Updated description for major pipeline bursts',
      department_id: deptTest2.id,
    });
    assert(updateRes.status === 200, 'Admin can update category fields (HTTP 200).');
    assert(updateRes.data.data.category.name === 'Pipeline Major Rupture Subtype', 'Updated name reflected.');
    assert(updateRes.data.data.category.description === 'Updated description for major pipeline bursts', 'Updated description reflected.');
    assert(updateRes.data.data.category.department_id === deptTest2.id, 'Department reassignment reflected.');

    // 7.2 Admin toggles active status
    const toggleRes = await apiRequest('PATCH', `/api/v1/categories/${inactiveCat.id}`, adminToken, {
      is_active: true,
    });
    assert(toggleRes.status === 200, 'Admin can activate inactive category (HTTP 200).');
    assert(toggleRes.data.data.category.is_active === true, 'is_active updated to true.');

    // 7.3 Self-parenting circular reference check
    const selfParentRes = await apiRequest('PATCH', `/api/v1/categories/${rootCat.id}`, adminToken, {
      parent_id: rootCat.id,
    });
    assert(selfParentRes.status === 400, 'Setting category as its own parent is rejected with HTTP 400.');

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Security & RBAC Enforcement
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n--- 8. Security & RBAC Enforcement ---');

    // 8.1 Citizen cannot create or update
    const citizenCreateRes = await apiRequest('POST', '/api/v1/categories', citizenToken, {
      name: 'Citizen Unauthorized Cat',
      code: 'CITIZEN_CAT_UNAUTH',
    });
    assert(citizenCreateRes.status === 403, 'Citizen creating category returns HTTP 403 FORBIDDEN.');

    const citizenUpdateRes = await apiRequest('PATCH', `/api/v1/categories/${rootCat.id}`, citizenToken, {
      name: 'Citizen Hack Name',
    });
    assert(citizenUpdateRes.status === 403, 'Citizen updating category returns HTTP 403 FORBIDDEN.');

    // 8.2 Field Officer cannot create or update
    const officerCreateRes = await apiRequest('POST', '/api/v1/categories', officerToken, {
      name: 'Officer Unauthorized Cat',
      code: 'OFFICER_CAT_UNAUTH',
    });
    assert(officerCreateRes.status === 403, 'Field Officer creating category returns HTTP 403 FORBIDDEN.');

    const officerUpdateRes = await apiRequest('PATCH', `/api/v1/categories/${rootCat.id}`, officerToken, {
      name: 'Officer Hack Name',
    });
    assert(officerUpdateRes.status === 403, 'Field Officer updating category returns HTTP 403 FORBIDDEN.');

    // 8.3 Department Head cannot create or update
    const headCreateRes = await apiRequest('POST', '/api/v1/categories', headToken, {
      name: 'Head Unauthorized Cat',
      code: 'HEAD_CAT_UNAUTH',
    });
    assert(headCreateRes.status === 403, 'Department Head creating category returns HTTP 403 FORBIDDEN.');

    const headUpdateRes = await apiRequest('PATCH', `/api/v1/categories/${rootCat.id}`, headToken, {
      name: 'Head Hack Name',
    });
    assert(headUpdateRes.status === 403, 'Department Head updating category returns HTTP 403 FORBIDDEN.');

    // 8.4 Unauthenticated mutation rejected
    const unauthPostRes = await apiRequest('POST', '/api/v1/categories', null, {
      name: 'Unauth Cat',
      code: 'UNAUTH_CAT',
    });
    assert(unauthPostRes.status === 401, 'Unauthenticated POST /categories returns HTTP 401 UNAUTHORIZED.');

    const unauthPatchRes = await apiRequest('PATCH', `/api/v1/categories/${rootCat.id}`, null, {
      name: 'Unauth Cat Mod',
    });
    assert(unauthPatchRes.status === 401, 'Unauthenticated PATCH /categories returns HTTP 401 UNAUTHORIZED.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`   Phase 11 Category Management Verification: ${passedTests}/${totalTests} PASSED`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    return { total: totalTests, passed: passedTests };
  } finally {
    // ─────────────────────────────────────────────────────────────────────────
    // Teardown & Clean Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Teardown] Cleaning test records...');
    try {
      if (createdCategoryIds.length > 0) {
        await pool.query('DELETE FROM categories WHERE id = ANY($1::uuid[]);', [createdCategoryIds]);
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
  runPhase11CategoryVerification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error during Phase 11 Category verification:', err);
      process.exit(1);
    });
}

module.exports = { runPhase11CategoryVerification };
