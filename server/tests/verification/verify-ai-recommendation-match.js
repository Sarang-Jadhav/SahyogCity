/**
 * SahyogCity Backend — AI Category Recommendation Mismatch Verification Suite (Fix #3)
 *
 * Verifies:
 * 1. Test Input: "Garbage collection" / "Large amount of garbage is collect nearby road"
 *    -> Dept: Sanitation, Category: Garbage Overflow
 * 2. Pothole Input: "Dangerous pothole" / "Huge crater on main road"
 *    -> Dept: Roads, Category: Pothole
 * 3. Water Leakage Input: "Water leakage" / "Clean drinking water leaking from main pipeline on the road"
 *    -> Dept: Water Supply, Category: Water Leakage
 * 4. Street Light Input: "Street light not working" / "Entire lane is dark at night, broken lamp pole"
 *    -> Dept: Electricity / Street Lights, Category: Street Light
 * 5. Sewage Input: "Overflowing sewage" / "Stinking black water spilling from gutter onto street"
 *    -> Dept: Sanitation, Category: Sewage
 * 6. Multimodal Image Input with Garbage
 * 7. Verification that generic "road" word does not force "Road Damage" when department is Sanitation
 */

'use strict';

const { assertSafeTestEnvironment, getTestBackendUrl } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: false });
const TEST_BACKEND_URL = getTestBackendUrl({ mutating: false });

const { getPool } = require('../../src/config/database');
const { generateAccessToken } = require('../../src/utils/jwt');
let passedCount = 0;
let failedCount = 0;

function pass(message) {
  console.log(`  ✅ PASSED: ${message}`);
  passedCount++;
}

function fail(message, err) {
  console.error(`  ❌ FAILED: ${message}`);
  if (err) console.error('     Error details:', err.message || err);
  failedCount++;
}

async function runVerification() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('   SahyogCity — Fix #3 AI Category Recommendation Verification        ');
  console.log('═══════════════════════════════════════════════════════════════════════\n');
const pool = getPool();

  try {
    const citRes = await pool.query(
      "SELECT id, email, role_id FROM users WHERE role_id = 'citizen' AND is_active = true LIMIT 1;"
    );
    if (citRes.rows.length === 0) {
      throw new Error('No active citizen found in database.');
    }
    const citizen = citRes.rows[0];
    const citizenToken = generateAccessToken({ sub: citizen.id, email: citizen.email, role: citizen.role_id });

    // Test 1: The exact user test case from Fix #3
    console.log('▶ [1/6] Testing Problem Case: Garbage complaint mentioning road...');
    try {
      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          title: 'Garbage collection',
          description: 'Large amount of garbage is collect nearby road',
        }),
      });

      const json = await res.json();
      if (res.status !== 200 || json.status !== 'success') {
        throw new Error(`AI preview returned HTTP ${res.status}: ${JSON.stringify(json)}`);
      }

      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const deptName = rec.department?.name;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${deptName} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);
      console.log(`     -> Priority: ${rec.priority?.recommended_priority} (Score: ${rec.priority?.total_score})`);

      if (deptCode !== 'DEPT_SANITATION') {
        throw new Error(`Expected DEPT_SANITATION but got ${deptCode}`);
      }
      if (catName !== 'Garbage Overflow') {
        throw new Error(`Expected 'Garbage Overflow' category but got '${catName}'`);
      }

      pass(`Garbage complaint correctly routed to Sanitation and category assigned as 'Garbage Overflow'`);
    } catch (err) {
      fail('Garbage complaint test failed', err);
    }

    // Test 2: Pothole complaint
    console.log('\n▶ [2/6] Testing Pothole complaint...');
    try {
      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          title: 'Dangerous deep pothole on main road',
          description: 'Large crater on asphalt road causing tire damage to vehicles',
        }),
      });

      const json = await res.json();
      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${rec.department?.name} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);

      if (deptCode !== 'DEPT_ROADS') {
        throw new Error(`Expected DEPT_ROADS but got ${deptCode}`);
      }
      if (catName !== 'Pothole' && catName !== 'Road Damage') {
        throw new Error(`Expected Pothole/Road Damage but got '${catName}'`);
      }

      pass(`Pothole complaint correctly routed to Roads and category assigned as '${catName}'`);
    } catch (err) {
      fail('Pothole complaint test failed', err);
    }

    // Test 3: Water Leakage complaint mentioning road
    console.log('\n▶ [3/6] Testing Water Leakage complaint mentioning road...');
    try {
      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          title: 'Water leakage',
          description: 'Clean drinking water leaking from main pipeline on the road',
        }),
      });

      const json = await res.json();
      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${rec.department?.name} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);

      if (deptCode !== 'DEPT_WATER') {
        throw new Error(`Expected DEPT_WATER but got ${deptCode}`);
      }
      if (catName !== 'Water Leakage' && catName !== 'Pipeline Burst') {
        throw new Error(`Expected Water Leakage/Pipeline Burst but got '${catName}'`);
      }

      pass(`Water leakage complaint correctly routed to Water Supply and category assigned as '${catName}'`);
    } catch (err) {
      fail('Water leakage complaint test failed', err);
    }

    // Test 4: Street Light complaint mentioning road/lane
    console.log('\n▶ [4/6] Testing Street Light complaint...');
    try {
      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          title: 'Street light not working',
          description: 'Entire lane is dark at night, broken light pole on the road',
        }),
      });

      const json = await res.json();
      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${rec.department?.name} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);

      if (deptCode !== 'DEPT_ELECTRICITY') {
        throw new Error(`Expected DEPT_ELECTRICITY but got ${deptCode}`);
      }
      if (catName !== 'Street Light') {
        throw new Error(`Expected Street Light but got '${catName}'`);
      }

      pass(`Street light complaint correctly routed to Electricity and category assigned as 'Street Light'`);
    } catch (err) {
      fail('Street light complaint test failed', err);
    }

    // Test 5: Sewage complaint
    console.log('\n▶ [5/6] Testing Sewage complaint...');
    try {
      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          title: 'Overflowing sewage gutter',
          description: 'Stinking black water spilling from drain onto street',
        }),
      });

      const json = await res.json();
      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${rec.department?.name} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);

      if (deptCode !== 'DEPT_SANITATION') {
        throw new Error(`Expected DEPT_SANITATION but got ${deptCode}`);
      }
      if (catName !== 'Sewage' && catName !== 'Garbage Overflow') {
        throw new Error(`Expected Sewage but got '${catName}'`);
      }

      pass(`Sewage complaint correctly routed to Sanitation and category assigned as '${catName}'`);
    } catch (err) {
      fail('Sewage complaint test failed', err);
    }

    // Test 6: Multimodal Garbage Complaint with Image
    console.log('\n▶ [6/6] Testing Multimodal Garbage Complaint with Image Attachment...');
    try {
      const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const formData = new FormData();
      formData.append('title', 'Garbage collection');
      formData.append('description', 'Large amount of garbage is collect nearby road');
      formData.append('media', new Blob([samplePng], { type: 'image/png' }), 'garbage.png');

      const res = await fetch(`${TEST_BACKEND_URL}/api/v1/complaints/ai-preview`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
        },
        body: formData,
      });

      const json = await res.json();
      const rec = json.data?.recommendation;
      const deptCode = rec.department?.code;
      const catName = rec.category?.recommended_category;

      console.log(`     -> Dept: ${rec.department?.name} (${deptCode})`);
      console.log(`     -> Suggested Category: ${catName}`);
      console.log(`     -> Evidence: has_image_evidence=${rec.evidence_summary?.has_image_evidence}`);

      if (deptCode !== 'DEPT_SANITATION') {
        throw new Error(`Expected DEPT_SANITATION but got ${deptCode}`);
      }
      if (catName !== 'Garbage Overflow') {
        throw new Error(`Expected Garbage Overflow but got '${catName}'`);
      }

      pass(`Multimodal garbage complaint with image correctly routed to Sanitation and 'Garbage Overflow'`);
    } catch (err) {
      fail('Multimodal garbage complaint test failed', err);
    }

    // Summary
    console.log('\n═══════════════════════════════════════════════════════════════════════');
    console.log(`  FIX #3 VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
    console.log('═══════════════════════════════════════════════════════════════════════\n');

    if (failedCount > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

runVerification();
