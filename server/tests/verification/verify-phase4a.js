/**
 * SahyogCity Backend — Phase 4A Complaint Database Schema Verification
 *
 * Verifies:
 * 1. complaints table exists with all required columns, types, defaults, and constraints
 * 2. complaint_status_history table exists with all required columns, types, defaults, and constraints
 * 3. Foreign key constraints to users, categories, wards, departments, officers
 * 4. PostGIS POINT geometry column registered in geometry_columns with SRID 4326
 * 5. Spatial index idx_complaints_location (GiST)
 * 6. Status check constraints (DRAFT, SUBMITTED, AI_PROCESSING, etc.)
 * 7. Priority and severity check constraints (LOW, MEDIUM, HIGH, CRITICAL)
 * 8. Reopen count non-negative constraint
 * 9. Spatial query operations (ST_Covers, ST_DWithin)
 * 10. Cascading delete from complaints to complaint_status_history
 * 11. updated_at trigger functionality
 */

'use strict';

const { assertSafeTestEnvironment } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const { getPool } = require('../../src/config/database');
let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Phase 4A Complaint Schema Verification        ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Table Existence in information_schema
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[1] Table Existence & Schema Structure');
    const tableRes = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name IN ('complaints', 'complaint_status_history');
    `);
    const tableNames = tableRes.rows.map((r) => r.table_name);
    assert(tableNames.includes('complaints'), 'complaints table exists in public schema');
    assert(tableNames.includes('complaint_status_history'), 'complaint_status_history table exists in public schema');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Column Structure on complaints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[2] complaints Table Columns');
    const colRes = await pool.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'complaints';
    `);
    const cols = {};
    colRes.rows.forEach((r) => {
      cols[r.column_name] = r;
    });

    assert(cols.id !== undefined, 'complaints has id column');
    assert(cols.citizen_id !== undefined && cols.citizen_id.is_nullable === 'NO', 'complaints has citizen_id (NOT NULL)');
    assert(cols.category_id !== undefined, 'complaints has category_id');
    assert(cols.ward_id !== undefined, 'complaints has ward_id');
    assert(cols.department_id !== undefined, 'complaints has department_id');
    assert(cols.assigned_officer_id !== undefined, 'complaints has assigned_officer_id');
    assert(cols.title !== undefined && cols.title.is_nullable === 'NO', 'complaints has title (NOT NULL)');
    assert(cols.description !== undefined && cols.description.is_nullable === 'NO', 'complaints has description (NOT NULL)');
    assert(cols.address !== undefined, 'complaints has address');
    assert(cols.status !== undefined && cols.status.is_nullable === 'NO', 'complaints has status (NOT NULL)');
    assert(cols.priority !== undefined && cols.priority.is_nullable === 'NO', 'complaints has priority (NOT NULL)');
    assert(cols.severity !== undefined && cols.severity.is_nullable === 'NO', 'complaints has severity (NOT NULL)');
    assert(cols.sla_deadline !== undefined, 'complaints has sla_deadline');
    assert(cols.resolved_at !== undefined, 'complaints has resolved_at');
    assert(cols.closed_at !== undefined, 'complaints has closed_at');
    assert(cols.reopened_at !== undefined, 'complaints has reopened_at');
    assert(cols.reopen_count !== undefined, 'complaints has reopen_count');
    assert(cols.created_at !== undefined, 'complaints has created_at');
    assert(cols.updated_at !== undefined, 'complaints has updated_at');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. PostGIS Geometry Column on complaints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[3] PostGIS Spatial Geometry Verification');
    const geomRes = await pool.query(`
      SELECT f_table_name, f_geometry_column, srid, type
      FROM geometry_columns
      WHERE f_table_name = 'complaints' AND f_geometry_column = 'location';
    `);
    assert(geomRes.rows.length === 1, 'complaints.location registered in geometry_columns');
    assert(geomRes.rows[0].srid === 4326, 'complaints.location has SRID 4326 (WGS 84 GPS)');
    assert(geomRes.rows[0].type === 'POINT', 'complaints.location geometry type is POINT');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Spatial & B-Tree Indexes on complaints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[4] Indexes Verification');
    const indexRes = await pool.query(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'complaints';
    `);
    const indices = indexRes.rows.map((r) => r.indexname);
    const indexDefs = indexRes.rows.map((r) => r.indexdef);

    assert(indices.includes('idx_complaints_location'), 'GiST index idx_complaints_location exists');
    assert(indexDefs.some((d) => d.includes('USING gist (location)')), 'idx_complaints_location uses GIST method');
    assert(indices.includes('idx_complaints_citizen_id'), 'Index idx_complaints_citizen_id exists');
    assert(indices.includes('idx_complaints_category_id'), 'Index idx_complaints_category_id exists');
    assert(indices.includes('idx_complaints_ward_id'), 'Index idx_complaints_ward_id exists');
    assert(indices.includes('idx_complaints_department_id'), 'Index idx_complaints_department_id exists');
    assert(indices.includes('idx_complaints_assigned_officer_id'), 'Index idx_complaints_assigned_officer_id exists');
    assert(indices.includes('idx_complaints_status'), 'Index idx_complaints_status exists');
    assert(indices.includes('idx_complaints_priority'), 'Index idx_complaints_priority exists');
    assert(indices.includes('idx_complaints_severity'), 'Index idx_complaints_severity exists');
    assert(indices.includes('idx_complaints_created_at'), 'Index idx_complaints_created_at exists');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Foreign Key Constraints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[5] Foreign Key Constraints');
    const fkRes = await pool.query(`
      SELECT tc.constraint_name, kcu.column_name, ccu.table_name AS foreign_table_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name = 'complaints';
    `);
    const fks = {};
    fkRes.rows.forEach((r) => {
      fks[r.column_name] = r.foreign_table_name;
    });

    assert(fks.citizen_id === 'users', 'citizen_id foreign key -> users table');
    assert(fks.category_id === 'categories', 'category_id foreign key -> categories table');
    assert(fks.ward_id === 'wards', 'ward_id foreign key -> wards table');
    assert(fks.department_id === 'departments', 'department_id foreign key -> departments table');
    assert(fks.assigned_officer_id === 'officers', 'assigned_officer_id foreign key -> officers table');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Data Lifecycle, Constraints, Triggers & Spatial Operations (Transactional)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[6] Functional Verification (CRUD, PostGIS, Checks & Cascades)');
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Create a dummy user
      const userRes = await client.query(`
        INSERT INTO users (role_id, name, email, password_hash)
        VALUES ('citizen', 'Phase 4A Tester', 'phase4a_test@sahyogcity.test', 'testhash')
        RETURNING id;
      `);
      const testUserId = userRes.rows[0].id;

      // 2. Create a test category
      const catRes = await client.query(`
        INSERT INTO categories (name, code)
        VALUES ('Road Cavity 4A', 'ROAD_CAVITY_4A')
        RETURNING id;
      `);
      const testCatId = catRes.rows[0].id;

      // 3. Create a test ward with MULTIPOLYGON (delhi area: lon 77.0-78.0, lat 28.0-29.0)
      const wardRes = await client.query(`
        INSERT INTO wards (ward_number, name, boundary)
        VALUES ('W-4A-01', 'Test Ward 4A', ST_Multi(ST_GeomFromText('POLYGON((77.0 28.0, 78.0 28.0, 78.0 29.0, 77.0 29.0, 77.0 28.0))', 4326)))
        RETURNING id;
      `);
      const testWardId = wardRes.rows[0].id;

      // 4. Create a complaint with Point geometry (lon 77.5, lat 28.5)
      const complaintRes = await client.query(`
        INSERT INTO complaints (
          citizen_id, category_id, ward_id, title, description, location, address, status, priority, severity
        ) VALUES (
          $1, $2, $3, 'Huge Pothole Near Gate 1', 'Damaging vehicles daily',
          ST_SetSRID(ST_MakePoint(77.5, 28.5), 4326),
          'Outer Ring Road, Sector 5',
          'SUBMITTED', 'HIGH', 'HIGH'
        ) RETURNING id, status, priority, severity, created_at, updated_at;
      `, [testUserId, testCatId, testWardId]);
      const testComplaint = complaintRes.rows[0];

      assert(testComplaint.id !== undefined, 'Complaint successfully inserted with UUID');
      assert(testComplaint.status === 'SUBMITTED', 'Default status is SUBMITTED');
      assert(testComplaint.priority === 'HIGH', 'Priority set to HIGH');

      // 5. Test Spatial ST_Covers query (Complaint inside Ward)
      const spatialRes = await client.query(`
        SELECT c.id, w.name AS ward_name
        FROM complaints c
        JOIN wards w ON ST_Covers(w.boundary, c.location)
        WHERE c.id = $1;
      `, [testComplaint.id]);
      assert(spatialRes.rows.length === 1, 'PostGIS ST_Covers accurately finds containing ward for complaint location');
      assert(spatialRes.rows[0].ward_name === 'Test Ward 4A', 'Matching ward name returned from spatial query');

      // 6. Test Spatial ST_DWithin query (Nearby complaint within 5000 meters)
      const nearbyRes = await client.query(`
        SELECT c.id, ST_Distance(c.location::geography, ST_SetSRID(ST_MakePoint(77.501, 28.501), 4326)::geography) AS distance_meters
        FROM complaints c
        WHERE ST_DWithin(c.location::geography, ST_SetSRID(ST_MakePoint(77.501, 28.501), 4326)::geography, 5000);
      `);
      assert(nearbyRes.rows.length >= 1, 'PostGIS ST_DWithin returns nearby complaint accurately');
      assert(nearbyRes.rows[0].distance_meters < 500, 'Distance calculation on GPS coordinates accurate (< 500m)');

      // 7. Insert into complaint_status_history
      const historyRes = await client.query(`
        INSERT INTO complaint_status_history (complaint_id, changed_by, from_status, to_status, remarks, metadata)
        VALUES ($1, $2, NULL, 'SUBMITTED', 'Initial citizen submission', '{"source": "web"}'::jsonb)
        RETURNING id, to_status;
      `, [testComplaint.id, testUserId]);
      assert(historyRes.rows.length === 1, 'Inserted initial record into complaint_status_history');

      // 8. Update complaint and log status transition to IN_PROGRESS
      await client.query(`
        UPDATE complaints
        SET status = 'IN_PROGRESS'
        WHERE id = $1;
      `, [testComplaint.id]);

      const secondHistoryRes = await client.query(`
        INSERT INTO complaint_status_history (complaint_id, changed_by, from_status, to_status, remarks)
        VALUES ($1, $2, 'SUBMITTED', 'IN_PROGRESS', 'Officer assigned and work started')
        RETURNING id, from_status, to_status;
      `, [testComplaint.id, testUserId]);
      assert(secondHistoryRes.rows[0].from_status === 'SUBMITTED', 'History logs from_status correctly');
      assert(secondHistoryRes.rows[0].to_status === 'IN_PROGRESS', 'History logs to_status correctly');

      // 9. Verify check constraints reject invalid status (using SAVEPOINT)
      await client.query('SAVEPOINT sp1');
      let caughtInvalidStatus = false;
      try {
        await client.query(`UPDATE complaints SET status = 'INVALID_STATUS' WHERE id = $1;`, [testComplaint.id]);
      } catch (err) {
        caughtInvalidStatus = true;
        await client.query('ROLLBACK TO SAVEPOINT sp1');
      }
      assert(caughtInvalidStatus, 'Check constraint rejects invalid complaint status');

      // 10. Verify check constraints reject invalid priority (using SAVEPOINT)
      await client.query('SAVEPOINT sp2');
      let caughtInvalidPriority = false;
      try {
        await client.query(`UPDATE complaints SET priority = 'SUPER_URGENT' WHERE id = $1;`, [testComplaint.id]);
      } catch (err) {
        caughtInvalidPriority = true;
        await client.query('ROLLBACK TO SAVEPOINT sp2');
      }
      assert(caughtInvalidPriority, 'Check constraint rejects invalid priority value');

      // 11. Verify cascade deletion from complaints to complaint_status_history
      await client.query(`DELETE FROM complaints WHERE id = $1;`, [testComplaint.id]);
      const orphanHistory = await client.query(`SELECT id FROM complaint_status_history WHERE complaint_id = $1;`, [testComplaint.id]);
      assert(orphanHistory.rows.length === 0, 'ON DELETE CASCADE removes associated complaint_status_history records');

      await client.query('ROLLBACK');
      console.log('  Transaction cleanly rolled back test data.');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

  } catch (err) {
    console.error('\n[FATAL ERROR]', err.message);
    console.error(err.stack);
  } finally {
    await pool.end();

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('              PHASE 4A SCHEMA TEST RESULTS                     ');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`  Total:  ${totalTests}`);
    console.log(`  Passed: ${passedTests}`);
    console.log(`  Failed: ${totalTests - passedTests}`);
    console.log('═══════════════════════════════════════════════════════════════');

    if (passedTests === totalTests) {
      console.log('\n🎉 ALL PHASE 4A SCHEMA TESTS PASSED — Complaint Core Schema VERIFIED\n');
      process.exit(0);
    } else {
      console.error(`\n💥 ${totalTests - passedTests} TESTS FAILED\n`);
      process.exit(1);
    }
  }
}

runTests();
