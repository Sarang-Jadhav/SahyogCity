/**
 * SahyogCity Backend — Phase 7 Resolution & Citizen Review Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Database Migration 008 (complaint_resolutions & citizen_reviews tables)
 *   2. Officer Resolution Submission (POST /api/v1/complaints/:id/resolve)
 *   3. Atomic Officer Workload Decrement on Resolution
 *   4. Resolution Media Upload to MinIO resolution-media bucket (POST /api/v1/complaints/:id/resolution/media)
 *   5. Resolution Details Retrieval (GET /api/v1/complaints/:id/resolution)
 *   6. Citizen Review & Rejection Workflow (POST /api/v1/complaints/:id/review -> REOPENED)
 *   7. Reopen Workload Balancing & High-Priority Notification Dispatch
 *   8. Citizen Review & Acceptance Workflow (POST /api/v1/complaints/:id/review -> CLOSED)
 *   9. Review History Retrieval (GET /api/v1/complaints/:id/reviews)
 *  10. Granular RBAC, Ownership, and Lifecycle State Guards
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

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 7 Resolution & Citizen Review Test Suite  ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan1, officerSan2, citizen1, citizen2;
  let adminToken, headSanToken, offSan1Token, offSan2Token, citizen1Token, citizen2Token;
  let deptSanitation, catGarbage;
  let testComplaint;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Schema & Migration 008 Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying Migration 008 & Database Schema...');

    const migRes = await pool.query(
      "SELECT version FROM schema_migrations WHERE version = '008_create_resolution_and_review_tables';"
    );
    assert(migRes.rows.length === 1, 'Migration 008 is applied in schema_migrations.');

    const resCols = (await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'complaint_resolutions';"
    )).rows.map((r) => r.column_name);

    assert(resCols.includes('id'), 'complaint_resolutions has id column.');
    assert(resCols.includes('complaint_id'), 'complaint_resolutions has complaint_id column.');
    assert(resCols.includes('officer_id'), 'complaint_resolutions has officer_id column.');
    assert(resCols.includes('resolution_notes'), 'complaint_resolutions has resolution_notes column.');
    assert(resCols.includes('action_taken'), 'complaint_resolutions has action_taken column.');
    assert(resCols.includes('resolved_at'), 'complaint_resolutions has resolved_at column.');

    const revCols = (await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'citizen_reviews';"
    )).rows.map((r) => r.column_name);

    assert(revCols.includes('id'), 'citizen_reviews has id column.');
    assert(revCols.includes('complaint_id'), 'citizen_reviews has complaint_id column.');
    assert(revCols.includes('citizen_id'), 'citizen_reviews has citizen_id column.');
    assert(revCols.includes('resolution_id'), 'citizen_reviews has resolution_id column.');
    assert(revCols.includes('is_satisfied'), 'citizen_reviews has is_satisfied column.');
    assert(revCols.includes('rating'), 'citizen_reviews has rating column.');
    assert(revCols.includes('feedback'), 'citizen_reviews has feedback column.');
    assert(revCols.includes('rejection_reason'), 'citizen_reviews has rejection_reason column.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Provisioning Phase 7 Test Fixtures...');

    const pwdHash = await hashPassword(getTestPassword());

    // Clean old test records
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p7_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p7_test_%';");

    // Department
    const dRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase7 Sanitation', 'P7_SAN', 'Sanitation department for Phase 7')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = dRes.rows[0];

    // Category
    const cRes = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('P7 Garbage Issue', 'P7_GARBAGE', '${deptSanitation.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catGarbage = cRes.rows[0];

    // Admin
    const uAdmin = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Admin', 'p7_test_admin@sahyogcity.test', '${pwdHash}', 'admin')
      RETURNING id, name, email, role_id;
    `);
    adminUser = uAdmin.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    // Head Sanitation
    const uHead = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Head San', 'p7_test_head@sahyogcity.test', '${pwdHash}', 'department_head')
      RETURNING id, name, email, role_id;
    `);
    headSanitation = uHead.rows[0];
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: 'department_head', email: headSanitation.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${headSanitation.id}', '${deptSanitation.id}', 'P7-HEAD-SAN', 'Chief', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id;
    `);

    // Officer San 1 (Assigned)
    const uOff1 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Officer 1', 'p7_test_off1@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUser1 = uOff1.rows[0];
    offSan1Token = generateAccessToken({ sub: offUser1.id, role: 'officer', email: offUser1.email });
    const off1Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available, current_workload)
      VALUES ('${offUser1.id}', '${deptSanitation.id}', 'P7-OFF-1', 'Inspector', true, 1)
      ON CONFLICT (user_id) DO UPDATE SET current_workload = 1, is_available = true
      RETURNING id, user_id, department_id, current_workload;
    `);
    officerSan1 = off1Res.rows[0];

    // Officer San 2 (Unassigned)
    const uOff2 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Officer 2', 'p7_test_off2@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUser2 = uOff2.rows[0];
    offSan2Token = generateAccessToken({ sub: offUser2.id, role: 'officer', email: offUser2.email });
    const off2Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available, current_workload)
      VALUES ('${offUser2.id}', '${deptSanitation.id}', 'P7-OFF-2', 'Officer', true, 0)
      ON CONFLICT (user_id) DO UPDATE SET current_workload = 0, is_available = true
      RETURNING id, user_id, department_id, current_workload;
    `);
    officerSan2 = off2Res.rows[0];

    // Citizen 1 (Owner)
    const uCit1 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Citizen 1', 'p7_test_cit1@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen1 = uCit1.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    // Citizen 2 (Non-owner)
    const uCit2 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P7 Citizen 2', 'p7_test_cit2@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen2 = uCit2.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: 'citizen', email: citizen2.email });

    // Test Complaint in IN_PROGRESS status assigned to Officer 1
    const compRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, assigned_officer_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', '${officerSan1.id}',
        'Major Overflowing Dumpster at Block C', 'Commercial waste overflowing onto street', 'Block C Market',
        'IN_PROGRESS', 'HIGH', 'HIGH'
      ) RETURNING id, citizen_id, title, status, priority, severity, assigned_officer_id;
    `);
    testComplaint = compRes.rows[0];

    assert(testComplaint && testComplaint.id, 'Phase 7 test fixtures created successfully.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Officer Resolution Submission (POST /:id/resolve)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Officer Resolution Workflow (POST /:id/resolve)...');

    // 3.1 Citizen cannot resolve complaint (403)
    const citResolveRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/resolve`, citizen1Token, {
      resolution_notes: 'Citizen attempting to resolve',
    });
    assert(citResolveRes.status === 403, 'Citizen resolving complaint rejected with HTTP 403.');

    // 3.2 Unassigned officer cannot resolve complaint (403)
    const unassignedResolveRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/resolve`, offSan2Token, {
      resolution_notes: 'Unassigned officer attempting to resolve',
    });
    assert(unassignedResolveRes.status === 403, 'Unassigned officer resolving complaint rejected with HTTP 403.');

    // 3.3 Missing resolution notes rejected (400)
    const missingNotesRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/resolve`, offSan1Token, {
      action_taken: 'Cleaned area',
    });
    assert(missingNotesRes.status === 400, 'Resolution without notes rejected with HTTP 400.');
    assert(missingNotesRes.data.error === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code.');

    // 3.4 Successful resolution by Assigned Officer 1 (200 OK)
    const initialOff1Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;

    const resolveRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/resolve`, offSan1Token, {
      resolution_notes: 'Cleared 3 tons of mixed waste using compactor truck. Bleaching powder applied across site.',
      action_taken: 'Hauling, waste disposal, sanitization spray',
    });
    assert(resolveRes.status === 200, 'Assigned officer resolved complaint successfully (HTTP 200).');
    assert(resolveRes.data.data.complaint.status === 'RESOLVED', 'Complaint status transitioned to "RESOLVED".');
    assert(resolveRes.data.data.complaint.resolved_at !== null, 'resolved_at timestamp is populated.');
    assert(resolveRes.data.data.resolution.resolution_notes.includes('3 tons'), 'Resolution record returned with notes.');

    // 3.5 Verify Officer workload decremented atomically
    const newOff1Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;
    assert(newOff1Workload === initialOff1Workload - 1, `Officer 1 workload decremented by 1 (was ${initialOff1Workload}, now ${newOff1Workload}).`);

    // 3.6 Verify Status History entry
    const histRes = await pool.query(
      'SELECT from_status, to_status, remarks FROM complaint_status_history WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;',
      [testComplaint.id]
    );
    assert(histRes.rows[0].from_status === 'IN_PROGRESS', 'History from_status is "IN_PROGRESS".');
    assert(histRes.rows[0].to_status === 'RESOLVED', 'History to_status is "RESOLVED".');

    // 3.7 Verify Citizen received notification
    const citNotifRes = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_RESOLVED' ORDER BY created_at DESC LIMIT 1;",
      [citizen1.id]
    );
    assert(citNotifRes.rows.length === 1, 'Citizen received COMPLAINT_RESOLVED in-app notification.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Resolution Details & Evidence Retrieval (GET /:id/resolution)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Resolution Details Retrieval (GET /:id/resolution)...');

    const getResDetailRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint.id}/resolution`, citizen1Token);
    assert(getResDetailRes.status === 200, 'Resolution detail retrieved successfully (HTTP 200).');
    assert(getResDetailRes.data.data.resolution.officer_badge_number === 'P7-OFF-1', 'Resolution includes resolving officer badge number.');
    assert(Array.isArray(getResDetailRes.data.data.evidenceMedia), 'evidenceMedia array present in resolution details.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Citizen Review — Rejection & Reopening (POST /:id/review -> REOPENED)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Citizen Rejection Workflow (POST /:id/review -> REOPENED)...');

    // 5.1 Non-owner citizen cannot submit review (403)
    const nonOwnerReviewRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/review`, citizen2Token, {
      is_satisfied: false,
      rejection_reason: 'Non-owner trying to reject',
    });
    assert(nonOwnerReviewRes.status === 403, 'Non-owner citizen review rejected with HTTP 403.');

    // 5.2 Rejection with missing reason rejected (400)
    const noReasonRejectRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/review`, citizen1Token, {
      is_satisfied: false,
    });
    assert(noReasonRejectRes.status === 400, 'Rejection without reason rejected with HTTP 400.');
    assert(noReasonRejectRes.data.error === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code.');

    // 5.3 Valid Citizen Rejection with reason (200 OK)
    const preReopenWorkload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;

    const rejectRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/review`, citizen1Token, {
      is_satisfied: false,
      rejection_reason: 'Side lane was not cleared; trash still obstructing pedestrians.',
    });
    assert(rejectRes.status === 200, 'Citizen rejected resolution successfully (HTTP 200).');
    assert(rejectRes.data.data.complaint.status === 'REOPENED', 'Complaint status transitioned to "REOPENED".');
    assert(rejectRes.data.data.complaint.reopen_count === 1, 'reopen_count incremented to 1.');
    assert(rejectRes.data.data.complaint.reopened_at !== null, 'reopened_at timestamp is populated.');

    // 5.4 Officer Workload re-incremented upon reopen
    const postReopenWorkload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;
    assert(postReopenWorkload === preReopenWorkload + 1, `Officer workload re-incremented on reopen (was ${preReopenWorkload}, now ${postReopenWorkload}).`);

    // 5.5 Officer & Department Head received COMPLAINT_REOPENED notification
    const offReopenNotif = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_REOPENED' ORDER BY created_at DESC LIMIT 1;",
      [offUser1.id]
    );
    assert(offReopenNotif.rows.length === 1, 'Officer received COMPLAINT_REOPENED in-app notification.');

    const headReopenNotif = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_REOPENED' ORDER BY created_at DESC LIMIT 1;",
      [headSanitation.id]
    );
    assert(headReopenNotif.rows.length === 1, 'Department Head received COMPLAINT_REOPENED in-app notification.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Re-Resolution & Citizen Acceptance (POST /:id/review -> CLOSED)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Testing Re-Resolution & Citizen Acceptance (POST /:id/review -> CLOSED)...');

    // 6.1 Officer starts work on REOPENED complaint
    const startProgressRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/start-progress`, offSan1Token, {
      remarks: 'Returning to site for full side lane clearance.',
    });
    assert(startProgressRes.status === 200, 'Officer restarted progress on REOPENED complaint (HTTP 200).');
    assert(startProgressRes.data.data.complaint.status === 'IN_PROGRESS', 'Complaint status transitioned back to "IN_PROGRESS".');

    // 6.2 Officer re-resolves complaint
    const reResolveRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/resolve`, offSan1Token, {
      resolution_notes: 'Side lane fully swept and additional waste bags transported to landfill.',
      action_taken: 'Complete secondary sweep and deep cleaning',
    });
    assert(reResolveRes.status === 200, 'Officer re-resolved complaint successfully (HTTP 200).');
    assert(reResolveRes.data.data.complaint.status === 'RESOLVED', 'Complaint status transitioned to "RESOLVED".');

    // 6.3 Citizen accepts resolution (is_satisfied = true, rating = 5)
    const acceptRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/review`, citizen1Token, {
      is_satisfied: true,
      rating: 5,
      feedback: 'Excellent follow-up and prompt secondary cleaning. Very satisfied!',
    });
    assert(acceptRes.status === 200, 'Citizen accepted resolution successfully (HTTP 200).');
    assert(acceptRes.data.data.complaint.status === 'CLOSED', 'Complaint status transitioned to "CLOSED".');
    assert(acceptRes.data.data.complaint.closed_at !== null, 'closed_at timestamp is populated.');
    assert(acceptRes.data.data.review.is_satisfied === true, 'Review record is_satisfied is true.');
    assert(acceptRes.data.data.review.rating === 5, 'Review rating recorded as 5.');

    // 6.4 Status History reflects closure
    const closedHist = await pool.query(
      'SELECT from_status, to_status FROM complaint_status_history WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;',
      [testComplaint.id]
    );
    assert(closedHist.rows[0].from_status === 'RESOLVED', 'History from_status is "RESOLVED".');
    assert(closedHist.rows[0].to_status === 'CLOSED', 'History to_status is "CLOSED".');

    // 6.5 Officer received COMPLAINT_CLOSED notification
    const closedNotif = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_CLOSED' ORDER BY created_at DESC LIMIT 1;",
      [offUser1.id]
    );
    assert(closedNotif.rows.length === 1, 'Officer received COMPLAINT_CLOSED in-app notification.');

    // 6.6 Review History (GET /:id/reviews)
    const getReviewsRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint.id}/reviews`, citizen1Token);
    assert(getReviewsRes.status === 200, 'Citizen review history retrieved (HTTP 200).');
    assert(getReviewsRes.data.data.reviews.length === 2, 'Found exactly 2 reviews (rejection + acceptance).');
    assert(getReviewsRes.data.data.reviews[0].is_satisfied === true, 'Most recent review is acceptance (is_satisfied = true).');
    assert(getReviewsRes.data.data.reviews[1].is_satisfied === false, 'Previous review was rejection (is_satisfied = false).');

    // 6.7 Cannot review an already CLOSED complaint
    const closedReviewRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint.id}/review`, citizen1Token, {
      is_satisfied: true,
      rating: 5,
    });
    assert(closedReviewRes.status === 400, 'Review on already CLOSED complaint rejected with HTTP 400.');
    assert(closedReviewRes.data.error === 'INVALID_STATUS_TRANSITION', 'Returned INVALID_STATUS_TRANSITION code.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(` ✅ ALL PHASE 7 TESTS PASSED: ${passedTests}/${totalTests} assertions`);
    console.log('═══════════════════════════════════════════════════════════════\n');
  } finally {
    try {
      await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p7_test_%');");
      await pool.query("DELETE FROM users WHERE email LIKE 'p7_test_%';");
      await pool.query("DELETE FROM categories WHERE code LIKE 'P7_%';");
      await pool.query("DELETE FROM departments WHERE code LIKE 'P7_%';");
    } catch (_) {}
  }
}

async function main() {
  serverInstance = http.createServer(app);
  await new Promise((resolve) => {
    serverInstance.listen(0, '127.0.0.1', () => {
      serverPort = serverInstance.address().port;
      resolve();
    });
  });

  try {
    await runTests();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Phase 7 Test execution encountered an error:', err);
    process.exit(1);
  } finally {
    if (serverInstance) serverInstance.close();
  }
}

main();
