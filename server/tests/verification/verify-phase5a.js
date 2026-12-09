/**
 * SahyogCity Backend — Phase 5A GIS & Map Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Nearby Complaint Search Validation (GET /api/v1/complaints/nearby)
 *   2. PostGIS Great-Circle Distance & Proximity Precision (ST_DWithin, ST_Distance)
 *   3. Multi-point distance ordering (ORDER BY distance_meters ASC)
 *   4. Category and Status Filtering on Spatial Search
 *   5. Data Privacy & Anonymization on Public Proximity Queries
 *   6. GiST Spatial Index Verification on PostGIS geometry columns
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
  console.log('       SahyogCity — Phase 5A GIS & Spatial Map Test Suite      ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, citizen1, citizen2;
  let adminToken, citizen1Token, citizen2Token;
  let deptSanitation, catGarbage, catRoadRepair;
  let testComplaints = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // SETUP: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Setup] Provisioning GIS test fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());
    const timestamp = Date.now();

    // 1. Department
    let dRes = await pool.query("SELECT id, name, code FROM departments WHERE code = 'SANITATION';");
    if (dRes.rows.length === 0) {
      dRes = await pool.query(
        "INSERT INTO departments (name, code, description) VALUES ('Sanitation Department', 'SANITATION', 'Waste management') RETURNING id, name, code;"
      );
    }
    deptSanitation = dRes.rows[0];

    // 2. Categories
    let c1Res = await pool.query("SELECT id, name, code FROM categories WHERE code = 'GARBAGE';");
    if (c1Res.rows.length === 0) {
      c1Res = await pool.query(`
        INSERT INTO categories (name, code, description, department_id, is_active)
        VALUES ('Garbage Accumulation', 'GARBAGE', 'Uncollected solid waste', $1, true)
        RETURNING id, name, code;
      `, [deptSanitation.id]);
    }
    catGarbage = c1Res.rows[0];

    let c2Res = await pool.query("SELECT id, name, code FROM categories WHERE code = 'POTHOLE';");
    if (c2Res.rows.length === 0) {
      c2Res = await pool.query(`
        INSERT INTO categories (name, code, description, department_id, is_active)
        VALUES ('Pothole Repair', 'POTHOLE', 'Road damage', $1, true)
        RETURNING id, name, code;
      `, [deptSanitation.id]);
    }
    catRoadRepair = c2Res.rows[0];

    // 3. Users (Admin, 2 Citizens)
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ($1, $2, $3, 'admin', true)
      RETURNING id, name, email, role_id;
    `, [`Admin 5A ${timestamp}`, `admin5a_${timestamp}@sahyogcity.test`, pwdHash]);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    const cit1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active, phone)
      VALUES ($1, $2, $3, 'citizen', true, '+919876543210')
      RETURNING id, name, email, role_id;
    `, [`Citizen 1 5A ${timestamp}`, `citizen1_5a_${timestamp}@sahyogcity.test`, pwdHash]);
    citizen1 = cit1Res.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    const cit2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active, phone)
      VALUES ($1, $2, $3, 'citizen', true, '+919876543211')
      RETURNING id, name, email, role_id;
    `, [`Citizen 2 5A ${timestamp}`, `citizen2_5a_${timestamp}@sahyogcity.test`, pwdHash]);
    citizen2 = cit2Res.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: 'citizen', email: citizen2.email });

    // 4. Seed Spatial Complaints at exact distances from Reference Center: (28.613900, 77.209000)
    // Ref Center: Connaught Place, New Delhi (28.613900 N, 77.209000 E)
    // Point A (~233m away North): 28.616000 N, 77.209000 E
    // Point B (~789m away North): 28.621000 N, 77.209000 E
    // Point C (~2457m away North): 28.636000 N, 77.209000 E
    // Point D (~15130m away North): 28.750000 N, 77.209000 E (Far outside 5km)

    const points = [
      {
        title: 'Point A — Pothole 230m away',
        lat: 28.6160,
        lng: 77.2090,
        cat: catRoadRepair.id,
        status: 'SUBMITTED',
        citizen: citizen1.id,
      },
      {
        title: 'Point B — Garbage Dump 790m away',
        lat: 28.6210,
        lng: 77.2090,
        cat: catGarbage.id,
        status: 'IN_PROGRESS',
        citizen: citizen2.id,
      },
      {
        title: 'Point C — Street Light 2.4km away',
        lat: 28.6360,
        lng: 77.2090,
        cat: catRoadRepair.id,
        status: 'SUBMITTED',
        citizen: citizen1.id,
      },
      {
        title: 'Point D — Far Complaint 15km away',
        lat: 28.7500,
        lng: 77.2090,
        cat: catGarbage.id,
        status: 'RESOLVED',
        citizen: citizen2.id,
      },
    ];

    for (const pt of points) {
      const insRes = await pool.query(`
        INSERT INTO complaints (
          citizen_id, category_id, department_id, title, description, location, address, status, priority, severity
        ) VALUES (
          $1, $2, $3, $4, 'Test complaint description for GIS proximity test',
          ST_SetSRID(ST_MakePoint($5, $6), 4326),
          'Test Address', $7, 'MEDIUM', 'MEDIUM'
        )
        RETURNING id;
      `, [pt.citizen, pt.cat, deptSanitation.id, pt.title, pt.lng, pt.lat, pt.status]);

      testComplaints.push(insRes.rows[0].id);
    }

    // Start Express test server
    await new Promise((resolve) => {
      serverInstance = http.createServer(app);
      serverInstance.listen(0, '127.0.0.1', () => {
        serverPort = serverInstance.address().port;
        console.log(`[Setup] Express test server listening on http://127.0.0.1:${serverPort}\n`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 1: Spatial Query Validation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('=== TEST GROUP 1: Spatial Query Validation (GET /nearby) ===');

    {
      // Missing auth
      const res = await apiRequest('GET', '/api/v1/complaints/nearby?latitude=28.6139&longitude=77.2090');
      assert(res.status === 401, 'GET /nearby without auth returns 401');
      assert(res.data.error === 'UNAUTHORIZED', 'Returns UNAUTHORIZED error code');
    }

    {
      // Missing latitude & longitude
      const res = await apiRequest('GET', '/api/v1/complaints/nearby', citizen1Token);
      assert(res.status === 400, 'GET /nearby without coordinates returns 400');
      assert(res.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR');
      assert(res.data.details.some((d) => d.field === 'latitude'), 'Missing latitude flagged');
      assert(res.data.details.some((d) => d.field === 'longitude'), 'Missing longitude flagged');
    }

    {
      // Latitude out of range
      const res = await apiRequest('GET', '/api/v1/complaints/nearby?latitude=99.9&longitude=77.2090', citizen1Token);
      assert(res.status === 400, 'Latitude > 90 returns 400');
      assert(res.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR');
    }

    {
      // Longitude out of range
      const res = await apiRequest('GET', '/api/v1/complaints/nearby?latitude=28.6139&longitude=-190', citizen1Token);
      assert(res.status === 400, 'Longitude < -180 returns 400');
      assert(res.data.error === 'VALIDATION_ERROR', 'Returns VALIDATION_ERROR');
    }

    {
      // Radius out of bounds (< 10m or > 50000m)
      const res1 = await apiRequest('GET', '/api/v1/complaints/nearby?latitude=28.6139&longitude=77.2090&radius=5', citizen1Token);
      assert(res1.status === 400, 'Radius < 10m returns 400');

      const res2 = await apiRequest('GET', '/api/v1/complaints/nearby?latitude=28.6139&longitude=77.2090&radius=60000', citizen1Token);
      assert(res2.status === 400, 'Radius > 50000m returns 400');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 2: PostGIS Proximity Precision & ST_DWithin
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 2: PostGIS Proximity Precision & ST_DWithin ===');

    const centerLat = 28.6139;
    const centerLng = 77.2090;

    {
      // Radius = 500 meters: Should ONLY match Point A (~233m)
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=500`,
        citizen1Token
      );

      assert(res.status === 200, 'GET /nearby with 500m radius returns 200 OK');
      assert(res.data.status === 'success', 'Response status is "success"');
      assert(res.data.data.radius_meters === 500, 'radius_meters is 500');

      const complaints = res.data.data.complaints.filter((c) => testComplaints.includes(c.id));
      assert(complaints.length === 1, `500m radius returned exactly 1 test complaint (got ${complaints.length})`);
      assert(complaints[0].title.includes('Point A'), 'Point A is returned in 500m radius');
      assert(complaints[0].distance_meters > 200 && complaints[0].distance_meters < 260, `Point A distance is ~233m (got ${complaints[0].distance_meters}m)`);
    }

    {
      // Radius = 1000 meters: Should match Point A (~233m) and Point B (~789m)
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=1000`,
        citizen1Token
      );

      assert(res.status === 200, 'GET /nearby with 1000m radius returns 200 OK');
      const complaints = res.data.data.complaints.filter((c) => testComplaints.includes(c.id));
      assert(complaints.length === 2, `1000m radius returned exactly 2 test complaints (got ${complaints.length})`);

      // Verify ordering: closest first
      assert(complaints[0].title.includes('Point A'), 'Closest complaint is Point A');
      assert(complaints[1].title.includes('Point B'), 'Second closest complaint is Point B');
      assert(complaints[0].distance_meters < complaints[1].distance_meters, 'Complaints ordered by distance ascending');
    }

    {
      // Radius = 3000 meters: Should match Point A, Point B, Point C, but EXCLUDE Point D (15km away)
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=3000`,
        citizen1Token
      );

      assert(res.status === 200, 'GET /nearby with 3000m radius returns 200 OK');
      const complaints = res.data.data.complaints.filter((c) => testComplaints.includes(c.id));
      assert(complaints.length === 3, `3000m radius returned 3 test complaints (got ${complaints.length})`);
      assert(!complaints.some((c) => c.title.includes('Point D')), 'Point D (15km) is strictly excluded by ST_DWithin');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 3: Spatial Filtering & Pagination
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 3: Spatial Filtering & Pagination ===');

    {
      // Filter by category: GARBAGE in 3000m radius -> should only match Point B
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=3000&category_id=${catGarbage.id}`,
        citizen1Token
      );

      assert(res.status === 200, 'Spatial search with category filter returns 200 OK');
      const complaints = res.data.data.complaints.filter((c) => testComplaints.includes(c.id));
      assert(complaints.length === 1, 'Only 1 complaint matches category filter');
      assert(complaints[0].category_id === catGarbage.id, 'Returned complaint matches requested category');
      assert(complaints[0].title.includes('Point B'), 'Point B returned');
    }

    {
      // Filter by status: IN_PROGRESS in 3000m radius -> should only match Point B
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=3000&status=IN_PROGRESS`,
        citizen1Token
      );

      assert(res.status === 200, 'Spatial search with status filter returns 200 OK');
      const complaints = res.data.data.complaints.filter((c) => testComplaints.includes(c.id));
      assert(complaints.length === 1, 'Only 1 complaint matches IN_PROGRESS status');
      assert(complaints[0].status === 'IN_PROGRESS', 'Returned complaint has IN_PROGRESS status');
    }

    {
      // Limit = 1: Should return only the single closest complaint (Point A)
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=3000&limit=1`,
        citizen1Token
      );

      assert(res.status === 200, 'Spatial search with limit=1 returns 200 OK');
      assert(res.data.data.complaints.length === 1, 'Exactly 1 complaint returned');
      assert(res.data.data.complaints[0].title.includes('Point A'), 'Closest complaint (Point A) returned when limited to 1');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 4: Privacy & Data Protection in Nearby Search
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 4: Privacy & Data Protection in Nearby Search ===');

    {
      // Citizen 1 searches nearby: Point B belongs to Citizen 2
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=1000`,
        citizen1Token
      );

      const compB = res.data.data.complaints.find((c) => c.title.includes('Point B'));
      assert(compB !== undefined, 'Point B found in nearby search');
      assert(compB.citizen_phone === null, 'Other citizen phone number is NULL (not exposed)');
      assert(compB.citizen_email === null, 'Other citizen email address is NULL (not exposed)');
      assert(compB.citizen_name.includes('***'), 'Other citizen name is masked for privacy');

      // But Citizen 1's own complaint (Point A) retains full citizen name for them
      const compA = res.data.data.complaints.find((c) => c.title.includes('Point A'));
      assert(compA !== undefined, 'Point A found');
      assert(compA.citizen_name === citizen1.name, 'Citizen 1 sees their own unmasked name on own complaint');
    }

    {
      // Admin searches nearby: Full administrative transparency
      const res = await apiRequest(
        'GET',
        `/api/v1/complaints/nearby?latitude=${centerLat}&longitude=${centerLng}&radius=1000`,
        adminToken
      );

      const compB = res.data.data.complaints.find((c) => c.title.includes('Point B'));
      assert(compB.citizen_name === citizen2.name, 'Admin sees full citizen name');
      assert(compB.citizen_email !== null, 'Admin sees citizen email');
      assert(compB.citizen_phone !== null, 'Admin sees citizen phone');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // TEST GROUP 5: GiST Spatial Index Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n=== TEST GROUP 5: GiST Spatial Index Verification ===');

    {
      const idxRes = await pool.query(`
        SELECT indexname, indexdef 
        FROM pg_indexes 
        WHERE tablename = 'complaints' AND indexname = 'idx_complaints_location';
      `);

      assert(idxRes.rows.length === 1, 'GiST index idx_complaints_location exists on complaints table');
      assert(idxRes.rows[0].indexdef.includes('USING gist (location)'), 'Index uses GIST method on location geometry');
    }

    {
      const wardIdxRes = await pool.query(`
        SELECT indexname, indexdef 
        FROM pg_indexes 
        WHERE tablename = 'wards' AND indexname = 'idx_wards_boundary';
      `);

      assert(wardIdxRes.rows.length === 1, 'GiST index idx_wards_boundary exists on wards table');
      assert(wardIdxRes.rows[0].indexdef.includes('USING gist (boundary)'), 'Index uses GIST method on ward boundary geometry');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CLEANUP
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[Cleanup] Removing GIS test fixtures...');
    if (testComplaints.length > 0) {
      await pool.query('DELETE FROM complaints WHERE id = ANY($1);', [testComplaints]);
    }
    const testUserIds = [citizen1.id, citizen2.id, adminUser.id];
    await pool.query('DELETE FROM users WHERE id = ANY($1);', [testUserIds]);
    console.log('[Cleanup] GIS test fixtures cleaned up successfully.');

  } catch (err) {
    console.error('\n❌ Test execution encountered an error:', err);
    process.exitCode = 1;
  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`   PHASE 5A TEST RESULTS: ${passedTests} / ${totalTests} ASSERTIONS PASSED`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  if (passedTests === totalTests && totalTests > 0) {
    console.log('🎉 ALL PHASE 5A GIS & SPATIAL MAP TESTS PASSED!\n');
    process.exit(0);
  } else {
    console.error('❌ SOME TESTS FAILED.\n');
    process.exit(1);
  }
}

runTests();
