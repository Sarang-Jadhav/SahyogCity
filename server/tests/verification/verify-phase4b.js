/**
 * SahyogCity Backend — Phase 4B Complaint Core Verification Suite
 *
 * Comprehensive end-to-end integration test suite verifying:
 *   1. Category APIs (GET /api/v1/categories, GET /api/v1/categories/:id)
 *   2. Complaint Creation (POST /api/v1/complaints) with PostGIS location & auto-ward detection
 *   3. Audit Trail Logging (complaint_status_history creation)
 *   4. Role-Based Scoping for Complaint Listing (GET /api/v1/complaints)
 *      - Citizen: Own complaints only
 *      - Officer: Assigned or Department-scoped complaints
 *      - Department Head: Department-scoped complaints
 *      - Admin: Global municipal-wide complaints
 *   5. Filtering & Pagination (status, priority, severity, category, ward, search)
 *   6. Single Complaint Lookup & Authorization (GET /api/v1/complaints/:id)
 *   7. Status History Retrieval (GET /api/v1/complaints/:id/history)
 *   8. Complaint Updates & State-Locking (PATCH /api/v1/complaints/:id)
 *   9. Citizen Dashboard Statistics (GET /api/v1/complaints/stats)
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
  if (token) headers.Authorization = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 4B Complaint Core Verification Suite     ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  // Test entities
  let adminUser, citizen1, citizen2, officer1, officer2, deptHead1;
  let adminToken, citizen1Token, citizen2Token, officer1Token, officer2Token, deptHead1Token;
  let deptSanitation, deptRoads;
  let ward1, ward2;
  let catPothole, catGarbage;
  let createdComplaints = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // SETUP: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Setup] Provisioning test fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());

    // 1. Departments
    let dRes = await pool.query("SELECT id, name, code FROM departments WHERE code = 'SANITATION';");
    if (dRes.rows.length === 0) {
      dRes = await pool.query(
        "INSERT INTO departments (name, code, description) VALUES ('Sanitation Department', 'SANITATION', 'Waste management') RETURNING id, name, code;"
      );
    }
    deptSanitation = dRes.rows[0];

    let d2Res = await pool.query("SELECT id, name, code FROM departments WHERE code = 'ROADS';");
    if (d2Res.rows.length === 0) {
      d2Res = await pool.query(
        "INSERT INTO departments (name, code, description) VALUES ('Roads & Bridges', 'ROADS', 'Road infrastructure') RETURNING id, name, code;"
      );
    }
    deptRoads = d2Res.rows[0];

    // 2. Wards with Polygon Boundaries
    let w1Res = await pool.query("SELECT id, name, ward_number FROM wards WHERE ward_number = 'WARD-4B-01';");
    if (w1Res.rows.length === 0) {
      w1Res = await pool.query(`
        INSERT INTO wards (name, ward_number, boundary) 
        VALUES (
          'Ward 4B North',
          'WARD-4B-01',
          ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[77.10,28.60],[77.30,28.60],[77.30,28.80],[77.10,28.80],[77.10,28.60]]]}'), 4326)
        )
        RETURNING id, name, ward_number;
      `);
    }
    ward1 = w1Res.rows[0];

    let w2Res = await pool.query("SELECT id, name, ward_number FROM wards WHERE ward_number = 'WARD-4B-02';");
    if (w2Res.rows.length === 0) {
      w2Res = await pool.query(`
        INSERT INTO wards (name, ward_number, boundary) 
        VALUES (
          'Ward 4B South',
          'WARD-4B-02',
          ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[77.10,28.40],[77.30,28.40],[77.30,28.59],[77.10,28.59],[77.10,28.40]]]}'), 4326)
        )
        RETURNING id, name, ward_number;
      `);
    }
    ward2 = w2Res.rows[0];

    // 3. Categories
    let c1Res = await pool.query("SELECT id, name, code FROM categories WHERE code = 'POTHOLE';");
    if (c1Res.rows.length === 0) {
      c1Res = await pool.query(`
        INSERT INTO categories (name, code, description, department_id, is_active)
        VALUES ('Pothole Repair', 'POTHOLE', 'Road surface pothole issues', $1, true)
        RETURNING id, name, code;
      `, [deptRoads.id]);
    } else {
      await pool.query('UPDATE categories SET department_id = $1 WHERE id = $2;', [deptRoads.id, c1Res.rows[0].id]);
    }
    catPothole = c1Res.rows[0];

    let c2Res = await pool.query("SELECT id, name, code FROM categories WHERE code = 'GARBAGE';");
    if (c2Res.rows.length === 0) {
      c2Res = await pool.query(`
        INSERT INTO categories (name, code, description, department_id, is_active)
        VALUES ('Garbage Accumulation', 'GARBAGE', 'Uncollected solid waste', $1, true)
        RETURNING id, name, code;
      `, [deptSanitation.id]);
    } else {
      await pool.query('UPDATE categories SET department_id = $1 WHERE id = $2;', [deptSanitation.id, c2Res.rows[0].id]);
    }
    catGarbage = c2Res.rows[0];

    // 4. Users (Admin, 2 Citizens, 2 Officers, 1 Dept Head)
    const timestamp = Date.now();

    // Admin
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [`Admin 4B ${timestamp}`, `admin4b_${timestamp}@sahyogcity.test`, pwdHash]);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    // Citizen 1
    const cit1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [`Citizen 1 4B ${timestamp}`, `citizen1_4b_${timestamp}@sahyogcity.test`, pwdHash]);
    citizen1 = cit1Res.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    // Citizen 2
    const cit2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'citizen', true)
      RETURNING id, name, email, role_id;
    `, [`Citizen 2 4B ${timestamp}`, `citizen2_4b_${timestamp}@sahyogcity.test`, pwdHash]);
    citizen2 = cit2Res.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: 'citizen', email: citizen2.email });

    // Officer 1 (Sanitation)
    const off1UserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [`Officer 1 4B ${timestamp}`, `officer1_4b_${timestamp}@sahyogcity.test`, pwdHash]);
    const off1User = off1UserRes.rows[0];
    const off1Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number)
      VALUES ($1, $2, 'Sanitation Inspector', $3)
      RETURNING id, user_id, department_id;
    `, [off1User.id, deptSanitation.id, `SAN-${timestamp}`]);
    officer1 = { ...off1User, officer_id: off1Res.rows[0].id, department_id: deptSanitation.id };
    officer1Token = generateAccessToken({ sub: officer1.id, role: 'officer', email: officer1.email });

    // Officer 2 (Roads)
    const off2UserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'officer', true)
      RETURNING id, name, email, role_id;
    `, [`Officer 2 4B ${timestamp}`, `officer2_4b_${timestamp}@sahyogcity.test`, pwdHash]);
    const off2User = off2UserRes.rows[0];
    const off2Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number)
      VALUES ($1, $2, 'Junior Road Engineer', $3)
      RETURNING id, user_id, department_id;
    `, [off2User.id, deptRoads.id, `ROA-${timestamp}`]);
    officer2 = { ...off2User, officer_id: off2Res.rows[0].id, department_id: deptRoads.id };
    officer2Token = generateAccessToken({ sub: officer2.id, role: 'officer', email: officer2.email });

    // Dept Head 1 (Sanitation Head)
    const head1UserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'department_head', true)
      RETURNING id, name, email, role_id;
    `, [`Sanitation Head 4B ${timestamp}`, `san_head_4b_${timestamp}@sahyogcity.test`, pwdHash]);
    const head1User = head1UserRes.rows[0];
    const head1Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, designation, badge_number)
      VALUES ($1, $2, 'Chief Sanitation Officer', $3)
      RETURNING id, user_id, department_id;
    `, [head1User.id, deptSanitation.id, `SAN-HEAD-${timestamp}`]);
    deptHead1 = { ...head1User, officer_id: head1Res.rows[0].id, department_id: deptSanitation.id };
    deptHead1Token = generateAccessToken({ sub: deptHead1.id, role: 'department_head', email: deptHead1.email });

    // Start Express server on random port
    await new Promise((resolve) => {
      serverInstance = http.createServer(app);
      serverInstance.listen(0, '127.0.0.1', () => {
        serverPort = serverInstance.address().port;
        console.log(`[Setup] Express test server listening on http://127.0.0.1:${serverPort}\n`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 1: Category API Endpoints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('=== TEST GROUP 1: Category API Endpoints ===');

    {
      const res = await apiRequest('GET', '/api/v1/categories');
      assert(res.status === 200, 'GET /api/v1/categories returns 200 OK');
      assert(res.data.status === 'success', 'Response status is "success"');
      assert(Array.isArray(res.data.data.categories), 'Response contains categories array');
      assert(res.data.data.categories.length >= 2, 'Categories list contains preloaded categories');
    }

    {
      // Filter by department_id
      const res = await apiRequest('GET', `/api/v1/categories?department_id=${deptSanitation.id}`);
      assert(res.status === 200, 'GET /api/v1/categories?department_id=... returns 200 OK');
      const allMatch = res.data.data.categories.every((c) => c.department_id === deptSanitation.id);
      assert(allMatch, 'All returned categories belong to the queried department');
    }

    {
      // Search filter
      const res = await apiRequest('GET', '/api/v1/categories?search=Pothole');
      assert(res.status === 200, 'GET /api/v1/categories?search=Pothole returns 200 OK');
      assert(res.data.data.categories.some((c) => c.code === 'POTHOLE'), 'Search returned Pothole category');
    }

    {
      // Single category by ID
      const res = await apiRequest('GET', `/api/v1/categories/${catPothole.id}`);
      assert(res.status === 200, 'GET /api/v1/categories/:id returns 200 OK');
      assert(res.data.data.category.id === catPothole.id, 'Category ID matches requested ID');
      assert(res.data.data.category.name === catPothole.name, 'Category name is correct');
      assert(res.data.data.category.department_name !== undefined, 'Category has joined department_name');
    }

    {
      // 404 for non-existent category
      const fakeUuid = '00000000-0000-0000-0000-000000000000';
      const res = await apiRequest('GET', `/api/v1/categories/${fakeUuid}`);
      assert(res.status === 404, 'GET /api/v1/categories/:id with unknown ID returns 404');
      assert(res.data.error === 'CATEGORY_NOT_FOUND', 'Returns CATEGORY_NOT_FOUND error code');
    }

    {
      // 400 for invalid UUID format
      const res = await apiRequest('GET', '/api/v1/categories/invalid-uuid');
      assert(res.status === 400, 'GET /api/v1/categories/:id with invalid UUID returns 400');
      assert(res.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR error code');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 2: Complaint Validation & Submission
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 2: Complaint Validation & Submission ===');

    {
      // Reject unauthenticated submission
      const res = await apiRequest('POST', '/api/v1/complaints', null, {
        title: 'Unauthorized Complaint',
        description: 'Should be rejected',
      });
      assert(res.status === 401, 'POST /api/v1/complaints without auth returns 401');
    }

    {
      // Validation failure: missing title and description
      const res = await apiRequest('POST', '/api/v1/complaints', citizen1Token, {});
      assert(res.status === 400, 'POST /api/v1/complaints with empty body returns 400');
      assert(res.data.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');
      assert(Array.isArray(res.data.details), 'Details array provided in validation error');
    }

    {
      // Validation failure: invalid coordinates (lat > 90)
      const res = await apiRequest('POST', '/api/v1/complaints', citizen1Token, {
        title: 'Broken Street Light',
        description: 'Street light is flickering all night long on Main Road',
        latitude: 195.5,
        longitude: 77.20,
      });
      assert(res.status === 400, 'POST /api/v1/complaints with invalid latitude returns 400');
    }

    {
      // Validation failure: only one coordinate provided
      const res = await apiRequest('POST', '/api/v1/complaints', citizen1Token, {
        title: 'Broken Street Light',
        description: 'Street light is flickering all night long on Main Road',
        latitude: 28.70,
      });
      assert(res.status === 400, 'POST /api/v1/complaints with only latitude returns 400');
    }

    // Create Complaint 1: Citizen 1, Pothole category (Roads dept), explicit ward 1, with PostGIS coordinates
    let comp1;
    {
      const payload = {
        title: 'Huge pothole on Ring Road near flyover',
        description: 'A deep pothole of about 2 feet width has formed causing severe traffic slowdown and accident hazard.',
        category_id: catPothole.id,
        ward_id: ward1.id,
        latitude: 28.705,
        longitude: 77.205,
        address: 'Opposite Metro Pillar 120, Ring Road',
        priority: 'HIGH',
        severity: 'HIGH',
      };

      const res = await apiRequest('POST', '/api/v1/complaints', citizen1Token, payload);
      assert(res.status === 201, 'POST /api/v1/complaints returns 201 Created');
      assert(res.data.status === 'success', 'Response status is "success"');
      comp1 = res.data.data.complaint;
      createdComplaints.push(comp1.id);

      assert(comp1.title === payload.title, 'Created complaint title matches');
      assert(comp1.citizen_id === citizen1.id, 'Citizen ID matches authenticated user');
      assert(comp1.citizen_name === citizen1.name, 'Citizen name is populated via join');
      assert(comp1.status === 'SUBMITTED', 'Initial complaint status is "SUBMITTED"');
      assert(comp1.priority === 'HIGH', 'Priority is HIGH');
      assert(comp1.severity === 'HIGH', 'Severity is HIGH');
      assert(comp1.category_id === catPothole.id, 'Category ID is set');
      assert(comp1.department_id === deptRoads.id, 'Department ID auto-populated from category');
      assert(comp1.ward_id === ward1.id, 'Ward ID matches requested ward');
      assert(Math.abs(comp1.latitude - 28.705) < 0.0001, 'Latitude properly retrieved via PostGIS ST_Y');
      assert(Math.abs(comp1.longitude - 77.205) < 0.0001, 'Longitude properly retrieved via PostGIS ST_X');
    }

    // Create Complaint 2: Citizen 1, Garbage category (Sanitation), AUTO-WARD detection via PostGIS ST_Covers
    let comp2;
    {
      // Coordinates (77.15, 28.75) fall inside Ward 4B North (77.10-77.30, 28.60-28.80)
      const payload = {
        title: 'Overflowing garbage dump in residential market',
        description: 'The community dumpsters have not been cleared for 4 days, causing foul smell and health hazard.',
        category_id: catGarbage.id,
        latitude: 28.75,
        longitude: 77.15,
        address: 'Sector 4 Market Square',
        priority: 'MEDIUM',
        severity: 'MEDIUM',
      };

      const res = await apiRequest('POST', '/api/v1/complaints', citizen1Token, payload);
      assert(res.status === 201, 'POST /api/v1/complaints (with auto-ward) returns 201 Created');
      comp2 = res.data.data.complaint;
      createdComplaints.push(comp2.id);

      assert(comp2.ward_id === ward1.id, 'PostGIS ST_Covers auto-detected ward1 boundary correctly');
      assert(comp2.department_id === deptSanitation.id, 'Department ID auto-populated from Sanitation category');
      assert(comp2.status === 'SUBMITTED', 'Status is SUBMITTED');
    }

    // Create Complaint 3: Citizen 2, Garbage category (Sanitation), assigned directly to Officer 1
    let comp3;
    {
      const payload = {
        title: 'Hazardous chemical waste dumped near park',
        description: 'Unidentified drums of chemical runoff left unattended near children play area.',
        category_id: catGarbage.id,
        ward_id: ward2.id,
        latitude: 28.45,
        longitude: 77.15,
        address: 'South Park Gate 2',
        priority: 'CRITICAL',
        severity: 'CRITICAL',
      };

      const res = await apiRequest('POST', '/api/v1/complaints', citizen2Token, payload);
      assert(res.status === 201, 'Citizen 2 POST /api/v1/complaints returns 201 Created');
      comp3 = res.data.data.complaint;
      createdComplaints.push(comp3.id);

      // Manually assign to officer 1 for scoping test
      await pool.query(
        "UPDATE complaints SET assigned_officer_id = $1, status = 'ASSIGNED' WHERE id = $2;",
        [officer1.officer_id, comp3.id]
      );
      // Also log transition in history for verification
      await pool.query(
        "INSERT INTO complaint_status_history (complaint_id, changed_by, from_status, to_status, remarks) VALUES ($1, $2, 'SUBMITTED', 'ASSIGNED', 'Assigned to Officer 1');",
        [comp3.id, adminUser.id]
      );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 3: Status History Audit Trail
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 3: Status History Audit Trail ===');

    {
      const res = await apiRequest('GET', `/api/v1/complaints/${comp1.id}/history`, citizen1Token);
      assert(res.status === 200, 'GET /api/v1/complaints/:id/history returns 200 OK');
      assert(Array.isArray(res.data.data.history), 'History is returned as an array');
      assert(res.data.data.history.length === 1, 'Contains 1 initial status entry');

      const entry = res.data.data.history[0];
      assert(entry.complaint_id === comp1.id, 'Entry references correct complaint ID');
      assert(entry.from_status === null, 'Initial from_status is null');
      assert(entry.to_status === 'SUBMITTED', 'Initial to_status is SUBMITTED');
      assert(entry.changed_by === citizen1.id, 'changed_by matches citizen1 ID');
      assert(entry.changed_by_name === citizen1.name, 'changed_by_name is populated via join');
    }

    {
      const res = await apiRequest('GET', `/api/v1/complaints/${comp3.id}/history`, citizen2Token);
      assert(res.status === 200, 'GET /api/v1/complaints/:id/history for multi-state complaint returns 200');
      assert(res.data.data.history.length === 2, 'Contains 2 chronological history entries');
      assert(res.data.data.history[0].to_status === 'SUBMITTED', 'First history entry is SUBMITTED');
      assert(res.data.data.history[1].to_status === 'ASSIGNED', 'Second history entry is ASSIGNED');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 4: Role-Based Scoping for Listing
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 4: Role-Based Scoping for Complaint Listing ===');

    {
      // 1. Citizen 1 scoping: must only see Citizen 1's complaints (comp1, comp2)
      const res = await apiRequest('GET', '/api/v1/complaints', citizen1Token);
      assert(res.status === 200, 'Citizen 1 GET /api/v1/complaints returns 200');
      const allMine = res.data.data.complaints.every((c) => c.citizen_id === citizen1.id);
      assert(allMine, 'Citizen 1 sees ONLY complaints submitted by Citizen 1');
      assert(res.data.data.complaints.some((c) => c.id === comp1.id), 'Citizen 1 sees comp1');
      assert(res.data.data.complaints.some((c) => c.id === comp2.id), 'Citizen 1 sees comp2');
      assert(!res.data.data.complaints.some((c) => c.id === comp3.id), 'Citizen 1 CANNOT see Citizen 2 complaint (comp3)');
    }

    {
      // 2. Citizen 2 scoping: must only see Citizen 2's complaints (comp3)
      const res = await apiRequest('GET', '/api/v1/complaints', citizen2Token);
      assert(res.status === 200, 'Citizen 2 GET /api/v1/complaints returns 200');
      const allMine = res.data.data.complaints.every((c) => c.citizen_id === citizen2.id);
      assert(allMine, 'Citizen 2 sees ONLY complaints submitted by Citizen 2');
      assert(res.data.data.complaints.some((c) => c.id === comp3.id), 'Citizen 2 sees comp3');
      assert(!res.data.data.complaints.some((c) => c.id === comp1.id), 'Citizen 2 CANNOT see Citizen 1 complaints');
    }

    {
      // 3. Officer 1 (Sanitation) scoping:
      // Can see comp2 (Sanitation dept) and comp3 (Sanitation dept + assigned), but NOT comp1 (Roads dept)
      const res = await apiRequest('GET', '/api/v1/complaints', officer1Token);
      assert(res.status === 200, 'Officer 1 GET /api/v1/complaints returns 200');
      const complaints = res.data.data.complaints;
      assert(complaints.some((c) => c.id === comp2.id), 'Officer 1 sees unassigned Sanitation complaint (comp2)');
      assert(complaints.some((c) => c.id === comp3.id), 'Officer 1 sees assigned Sanitation complaint (comp3)');
      assert(!complaints.some((c) => c.id === comp1.id), 'Officer 1 CANNOT see Roads department complaint (comp1)');
    }

    {
      // 4. Officer 2 (Roads) scoping:
      // Can see comp1 (Roads dept), but NOT comp2 or comp3 (Sanitation dept)
      const res = await apiRequest('GET', '/api/v1/complaints', officer2Token);
      assert(res.status === 200, 'Officer 2 GET /api/v1/complaints returns 200');
      const complaints = res.data.data.complaints;
      assert(complaints.some((c) => c.id === comp1.id), 'Officer 2 sees Roads complaint (comp1)');
      assert(!complaints.some((c) => c.id === comp2.id), 'Officer 2 CANNOT see Sanitation complaint (comp2)');
      assert(!complaints.some((c) => c.id === comp3.id), 'Officer 2 CANNOT see Sanitation complaint (comp3)');
    }

    {
      // 5. Department Head 1 (Sanitation Head) scoping:
      // Can see comp2 and comp3 (Sanitation dept), but NOT comp1 (Roads dept)
      const res = await apiRequest('GET', '/api/v1/complaints', deptHead1Token);
      assert(res.status === 200, 'Department Head GET /api/v1/complaints returns 200');
      const complaints = res.data.data.complaints;
      assert(complaints.some((c) => c.id === comp2.id), 'Department Head sees comp2');
      assert(complaints.some((c) => c.id === comp3.id), 'Department Head sees comp3');
      assert(!complaints.some((c) => c.id === comp1.id), 'Department Head CANNOT see other dept complaints');
    }

    {
      // 6. Admin scoping: Global municipal access
      const res = await apiRequest('GET', '/api/v1/complaints', adminToken);
      assert(res.status === 200, 'Admin GET /api/v1/complaints returns 200');
      const complaints = res.data.data.complaints;
      assert(complaints.some((c) => c.id === comp1.id), 'Admin sees comp1 (Roads)');
      assert(complaints.some((c) => c.id === comp2.id), 'Admin sees comp2 (Sanitation)');
      assert(complaints.some((c) => c.id === comp3.id), 'Admin sees comp3 (Sanitation)');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 5: Query Filtering & Pagination
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 5: Query Filtering & Pagination ===');

    {
      // Filter by status=ASSIGNED
      const res = await apiRequest('GET', '/api/v1/complaints?status=ASSIGNED', adminToken);
      assert(res.status === 200, 'Filter by status=ASSIGNED returns 200');
      assert(res.data.data.complaints.every((c) => c.status === 'ASSIGNED'), 'All results have status ASSIGNED');
      assert(res.data.data.complaints.some((c) => c.id === comp3.id), 'comp3 returned in ASSIGNED list');
    }

    {
      // Filter by priority=CRITICAL
      const res = await apiRequest('GET', '/api/v1/complaints?priority=CRITICAL', adminToken);
      assert(res.status === 200, 'Filter by priority=CRITICAL returns 200');
      assert(res.data.data.complaints.every((c) => c.priority === 'CRITICAL'), 'All results have priority CRITICAL');
    }

    {
      // Filter by department_id
      const res = await apiRequest('GET', `/api/v1/complaints?department_id=${deptSanitation.id}`, adminToken);
      assert(res.status === 200, 'Admin filter by department_id returns 200');
      assert(res.data.data.complaints.every((c) => c.department_id === deptSanitation.id), 'All results belong to Sanitation department');
    }

    {
      // Pagination: limit=1
      const res = await apiRequest('GET', '/api/v1/complaints?limit=1&page=1', adminToken);
      assert(res.status === 200, 'Pagination query returns 200');
      assert(res.data.data.complaints.length === 1, 'Exact page limit returned');
      assert(res.data.data.total >= 3, 'Total count reflects all complaints');
      assert(res.data.data.totalPages >= 3, 'totalPages correctly calculated');
      assert(res.data.data.page === 1, 'Current page is 1');
      assert(res.data.data.limit === 1, 'Current limit is 1');
    }

    {
      // Search query filter
      const res = await apiRequest('GET', '/api/v1/complaints?search=flyover', adminToken);
      assert(res.status === 200, 'Search query filter returns 200');
      assert(res.data.data.complaints.some((c) => c.id === comp1.id), 'Search matched complaint containing "flyover"');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 6: Single Complaint Lookup & Authorization
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 6: Single Complaint Lookup & Authorization ===');

    {
      // Citizen 1 can view own complaint (comp1)
      const res = await apiRequest('GET', `/api/v1/complaints/${comp1.id}`, citizen1Token);
      assert(res.status === 200, 'Citizen 1 GET own complaint returns 200 OK');
      assert(res.data.data.complaint.id === comp1.id, 'Complaint ID matches');
      assert(res.data.data.complaint.citizen_name === citizen1.name, 'Citizen name populated');
      assert(res.data.data.complaint.category_name === catPothole.name, 'Category name populated');
      assert(res.data.data.complaint.department_name === deptRoads.name, 'Department name populated');
      assert(res.data.data.complaint.ward_name === ward1.name, 'Ward name populated');
    }

    {
      // Citizen 1 CANNOT view Citizen 2's complaint (comp3) → 403 Forbidden
      const res = await apiRequest('GET', `/api/v1/complaints/${comp3.id}`, citizen1Token);
      assert(res.status === 403, 'Citizen 1 GET another citizen complaint returns 403 Forbidden');
      assert(res.data.error === 'FORBIDDEN', 'Returns FORBIDDEN error code');
    }

    {
      // Officer 1 (Sanitation) CANNOT view Roads complaint (comp1) → 403
      const res = await apiRequest('GET', `/api/v1/complaints/${comp1.id}`, officer1Token);
      assert(res.status === 403, 'Officer 1 GET outside-department complaint returns 403 Forbidden');
      assert(res.data.error === 'DEPARTMENT_ACCESS_DENIED', 'Returns DEPARTMENT_ACCESS_DENIED');
    }

    {
      // Officer 1 (Sanitation) CAN view Sanitation complaint (comp2) → 200 OK
      const res = await apiRequest('GET', `/api/v1/complaints/${comp2.id}`, officer1Token);
      assert(res.status === 200, 'Officer 1 GET within-department complaint returns 200 OK');
    }

    {
      // Admin can view any complaint
      const res = await apiRequest('GET', `/api/v1/complaints/${comp1.id}`, adminToken);
      assert(res.status === 200, 'Admin GET any complaint returns 200 OK');
    }

    {
      // 404 for non-existent complaint
      const fakeUuid = '00000000-0000-0000-0000-000000000000';
      const res = await apiRequest('GET', `/api/v1/complaints/${fakeUuid}`, adminToken);
      assert(res.status === 404, 'GET unknown complaint ID returns 404');
      assert(res.data.error === 'COMPLAINT_NOT_FOUND', 'Returns COMPLAINT_NOT_FOUND');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 7: Complaint Updates & Lifecycle Protection
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 7: Complaint Updates & Lifecycle Protection ===');

    {
      // Citizen 1 can update details of own SUBMITTED complaint (comp1)
      const updatePayload = {
        title: 'Huge pothole on Ring Road near flyover [URGENT]',
        description: 'Updated: The pothole depth has increased to 3 feet and traffic is completely blocked.',
        address: 'Opposite Metro Pillar 120-121, Ring Road',
      };

      const res = await apiRequest('PATCH', `/api/v1/complaints/${comp1.id}`, citizen1Token, updatePayload);
      assert(res.status === 200, 'Citizen 1 PATCH own SUBMITTED complaint returns 200 OK');
      assert(res.data.data.complaint.title === updatePayload.title, 'Title successfully updated');
      assert(res.data.data.complaint.description === updatePayload.description, 'Description successfully updated');
      assert(res.data.data.complaint.address === updatePayload.address, 'Address successfully updated');
    }

    {
      // Citizen 2 CANNOT update comp3 because its status is ASSIGNED (Locked)
      const res = await apiRequest('PATCH', `/api/v1/complaints/${comp3.id}`, citizen2Token, {
        title: 'Attempting to change assigned complaint',
      });
      assert(res.status === 400, 'Citizen PATCH on ASSIGNED complaint returns 400 Bad Request');
      assert(res.data.error === 'COMPLAINT_LOCKED', 'Returns COMPLAINT_LOCKED error code');
    }

    {
      // Citizen 1 CANNOT update Citizen 2's complaint → 403 Forbidden
      const res = await apiRequest('PATCH', `/api/v1/complaints/${comp3.id}`, citizen1Token, {
        title: 'Malicious update attempt',
      });
      assert(res.status === 403, 'Citizen 1 PATCH another citizen complaint returns 403 Forbidden');
    }

    {
      // Admin can update complaint attributes (including priority/severity)
      const res = await apiRequest('PATCH', `/api/v1/complaints/${comp1.id}`, adminToken, {
        priority: 'CRITICAL',
        severity: 'CRITICAL',
      });
      assert(res.status === 200, 'Admin PATCH complaint returns 200 OK');
      assert(res.data.data.complaint.priority === 'CRITICAL', 'Admin elevated priority to CRITICAL');
      assert(res.data.data.complaint.severity === 'CRITICAL', 'Admin elevated severity to CRITICAL');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 8: Citizen Dashboard Summary Statistics
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 8: Citizen Dashboard Summary Statistics ===');

    {
      // Citizen 1 has 2 complaints (comp1, comp2 - both SUBMITTED / active)
      const res = await apiRequest('GET', '/api/v1/complaints/stats', citizen1Token);
      assert(res.status === 200, 'GET /api/v1/complaints/stats returns 200 OK');
      assert(res.data.status === 'success', 'Response status is "success"');
      const stats = res.data.data.stats;
      assert(stats.total === 2, `Citizen 1 total complaints is 2 (got ${stats.total})`);
      assert(stats.active === 2, `Citizen 1 active complaints is 2 (got ${stats.active})`);
      assert(
        stats.submitted >= 0 && stats.submitted <= stats.total,
        `Citizen 1 submitted count is valid (got ${stats.submitted})`
      );
      assert(stats.resolved === 0, `Citizen 1 resolved complaints is 0 (got ${stats.resolved})`);
      assert(stats.closed === 0, `Citizen 1 closed complaints is 0 (got ${stats.closed})`);
    }

    {
      // Citizen 2 has 1 complaint (comp3 - ASSIGNED)
      const res = await apiRequest('GET', '/api/v1/complaints/stats', citizen2Token);
      assert(res.status === 200, 'Citizen 2 GET /api/v1/complaints/stats returns 200 OK');
      const stats = res.data.data.stats;
      assert(stats.total === 1, `Citizen 2 total complaints is 1 (got ${stats.total})`);
      assert(stats.active === 1, `Citizen 2 active complaints is 1 (got ${stats.active})`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CLEANUP
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[Cleanup] Removing test fixtures...');
    if (createdComplaints.length > 0) {
      await pool.query('DELETE FROM complaint_status_history WHERE complaint_id = ANY($1);', [createdComplaints]);
      await pool.query('DELETE FROM complaints WHERE id = ANY($1);', [createdComplaints]);
    }

    const testUserIds = [citizen1.id, citizen2.id, officer1.id, officer2.id, deptHead1.id, adminUser.id];
    await pool.query('DELETE FROM officers WHERE user_id = ANY($1);', [testUserIds]);
    await pool.query('DELETE FROM users WHERE id = ANY($1);', [testUserIds]);
    console.log('[Cleanup] Test fixtures cleaned up successfully.');

  } catch (err) {
    console.error('\n❌ Test execution encountered an error:', err);
    process.exitCode = 1;
  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`   PHASE 4B TEST RESULTS: ${passedTests} / ${totalTests} ASSERTIONS PASSED`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  if (passedTests === totalTests && totalTests > 0) {
    console.log('🎉 ALL PHASE 4B COMPLAINT CORE INTEGRATION TESTS PASSED!\n');
    process.exit(0);
  } else {
    console.error('❌ SOME TESTS FAILED.\n');
    process.exit(1);
  }
}

runTests();
