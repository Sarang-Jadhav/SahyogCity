/**
 * SahyogCity Backend — Phase 6 Authority Workflow Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Complaint Verification (POST /api/v1/complaints/:id/verify)
 *   2. Department & Officer Assignment with Workload Balancing (POST /api/v1/complaints/:id/assign)
 *   3. SLA Resolution Deadline Calculation from sla_rules
 *   4. Officer Progress Lifecycle Transition (POST /api/v1/complaints/:id/start-progress)
 *   5. Complaint Escalation Workflow (POST /api/v1/complaints/:id/escalate)
 *   6. Audit History Trail (complaint_status_history) & Notification Dispatch (notifications)
 *   7. Officer Dashboard Metrics (GET /api/v1/complaints/authority/officer-dashboard)
 *   8. Department Head Dashboard Overview & Officer Roster (GET /api/v1/complaints/authority/head-dashboard)
 *   9. Granular RBAC, Department Isolation & Privilege Protection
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
  console.log('     SahyogCity — Phase 6 Authority Workflow Test Suite        ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, headRoads, officerSan1, officerSan2, officerRoads, citizen1, citizen2;
  let adminToken, headSanToken, headRoadsToken, offSan1Token, offSan2Token, citizen1Token, citizen2Token;
  let deptSanitation, deptRoads, catGarbage, catRoadRepair;
  let testComplaint1, testComplaint2, testComplaint3;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Fixtures Setup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Provisioning Phase 6 Test Fixtures & SLA Rules in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());
    const timestamp = Date.now();

    // Clean prior test artifacts
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p6_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p6_test_%';");

    // 1. Departments
    const d1Res = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase6 Sanitation', 'P6_SAN', 'Sanitation dept for phase 6 tests')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = d1Res.rows[0];

    const d2Res = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase6 Roads', 'P6_ROADS', 'Roads dept for phase 6 tests')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = d2Res.rows[0];

    // 2. Categories
    const c1Res = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('P6 Garbage Accumulation', 'P6_GARBAGE', '${deptSanitation.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catGarbage = c1Res.rows[0];

    const c2Res = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('P6 Road Pothole', 'P6_POTHOLE', '${deptRoads.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catRoadRepair = c2Res.rows[0];

    // 3. SLA Rules (Category specific: Garbage HIGH -> 24 hours)
    await pool.query(`
      INSERT INTO sla_rules (category_id, priority, resolution_time_hours, warning_threshold_hours, escalation_hours)
      VALUES ('${catGarbage.id}', 'HIGH', 24, 18, 30)
      ON CONFLICT (category_id, priority) WHERE category_id IS NOT NULL DO UPDATE SET resolution_time_hours = 24;
    `);

    // Global priority SLA rule (CRITICAL -> 12 hours)
    await pool.query(`
      INSERT INTO sla_rules (category_id, priority, resolution_time_hours, warning_threshold_hours, escalation_hours)
      VALUES (NULL, 'CRITICAL', 12, 8, 16)
      ON CONFLICT (priority) WHERE category_id IS NULL DO UPDATE SET resolution_time_hours = 12;
    `);

    // 4. Users & Officers
    // Admin
    const uAdmin = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Admin', 'p6_test_admin@sahyogcity.test', '${pwdHash}', 'admin')
      RETURNING id, name, email, role_id;
    `);
    adminUser = uAdmin.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    // Head Sanitation
    const uHeadSan = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Head Sanitation', 'p6_test_head_san@sahyogcity.test', '${pwdHash}', 'department_head')
      RETURNING id, name, email, role_id;
    `);
    headSanitation = uHeadSan.rows[0];
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: 'department_head', email: headSanitation.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${headSanitation.id}', '${deptSanitation.id}', 'P6-HEAD-SAN', 'Sanitation Chief', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id;
    `);

    // Head Roads
    const uHeadRoads = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Head Roads', 'p6_test_head_roads@sahyogcity.test', '${pwdHash}', 'department_head')
      RETURNING id, name, email, role_id;
    `);
    headRoads = uHeadRoads.rows[0];
    headRoadsToken = generateAccessToken({ sub: headRoads.id, role: 'department_head', email: headRoads.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${headRoads.id}', '${deptRoads.id}', 'P6-HEAD-RDS', 'Roads Chief', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id;
    `);

    // Officer Sanitation 1
    const uOffSan1 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Officer San 1', 'p6_test_off_san1@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUser1 = uOffSan1.rows[0];
    offSan1Token = generateAccessToken({ sub: offUser1.id, role: 'officer', email: offUser1.email });
    const off1Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available, current_workload)
      VALUES ('${offUser1.id}', '${deptSanitation.id}', 'P6-OFF-SAN-1', 'Sanitation Inspector', true, 0)
      ON CONFLICT (user_id) DO UPDATE SET current_workload = 0, is_available = true
      RETURNING id, user_id, department_id, current_workload;
    `);
    officerSan1 = off1Res.rows[0];

    // Officer Sanitation 2
    const uOffSan2 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Officer San 2', 'p6_test_off_san2@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUser2 = uOffSan2.rows[0];
    offSan2Token = generateAccessToken({ sub: offUser2.id, role: 'officer', email: offUser2.email });
    const off2Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available, current_workload)
      VALUES ('${offUser2.id}', '${deptSanitation.id}', 'P6-OFF-SAN-2', 'Sanitation Officer', true, 0)
      ON CONFLICT (user_id) DO UPDATE SET current_workload = 0, is_available = true
      RETURNING id, user_id, department_id, current_workload;
    `);
    officerSan2 = off2Res.rows[0];

    // Officer Roads (Unavailable officer for edge case test)
    const uOffRoads = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Officer Roads', 'p6_test_off_rds@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUser3 = uOffRoads.rows[0];
    const off3Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available, current_workload)
      VALUES ('${offUser3.id}', '${deptRoads.id}', 'P6-OFF-RDS-1', 'Road Inspector', false, 0)
      ON CONFLICT (user_id) DO UPDATE SET is_available = false
      RETURNING id, user_id, department_id;
    `);
    officerRoads = off3Res.rows[0];

    // Citizens
    const uCit1 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Citizen 1', 'p6_test_cit1@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen1 = uCit1.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    const uCit2 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P6 Citizen 2', 'p6_test_cit2@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen2 = uCit2.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: 'citizen', email: citizen2.email });

    // 5. Test Complaints
    const comp1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', 'Overflowing Garbage at Block B',
        'Large trash pile near commercial market', 'Block B Market', 'SUBMITTED', 'HIGH', 'HIGH'
      ) RETURNING id, citizen_id, title, status, priority, severity;
    `);
    testComplaint1 = comp1Res.rows[0];

    const comp2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen2.id}', '${catRoadRepair.id}', '${deptRoads.id}', 'Dangerous Pothole on Flyover',
        'Deep pothole causing vehicle damage', 'East Flyover', 'SUBMITTED', 'CRITICAL', 'CRITICAL'
      ) RETURNING id, citizen_id, title, status, priority, severity;
    `);
    testComplaint2 = comp2Res.rows[0];

    assert(testComplaint1 && testComplaint2, 'Phase 6 test fixtures initialized successfully.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Complaint Verification (POST /:id/verify)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Testing Complaint Verification Workflow...');

    // 2.1 Citizen cannot verify complaint (403)
    const citVerifyRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/verify`, citizen1Token, {
      remarks: 'Attempting unauthorized verification',
    });
    assert(citVerifyRes.status === 403, 'Citizen verification request rejected with 403 Forbidden.');

    // 2.2 Field Officer cannot verify complaint (403)
    const offVerifyRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/verify`, offSan1Token, {
      remarks: 'Officer attempting unauthorized verification',
    });
    assert(offVerifyRes.status === 403, 'Officer verification request rejected with 403 Forbidden.');

    // 2.3 Department Head of Roads cannot verify Sanitation complaint (403)
    const crossDeptVerifyRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/verify`, headRoadsToken, {
      remarks: 'Roads head attempting to verify sanitation issue',
    });
    assert(crossDeptVerifyRes.status === 403, 'Department Head cannot verify complaints outside their department (403).');

    // 2.4 Lifecycle check: Verification of RESOLVED and CLOSED complaints rejected (400)
    const resolvedCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', 'Resolved Garbage Issue',
        'Already cleared', 'Block B Market', 'RESOLVED', 'HIGH', 'HIGH'
      ) RETURNING id;
    `);
    const resolvedComp = resolvedCompRes.rows[0];

    const closedCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', 'Closed Garbage Issue',
        'Case closed', 'Block B Market', 'CLOSED', 'HIGH', 'HIGH'
      ) RETURNING id;
    `);
    const closedComp = closedCompRes.rows[0];

    const verifyResolvedRes = await apiRequest('POST', `/api/v1/complaints/${resolvedComp.id}/verify`, headSanToken, {
      remarks: 'Verifying resolved complaint',
    });
    assert(verifyResolvedRes.status === 400, 'Verification of RESOLVED complaint rejected with HTTP 400.');
    assert(verifyResolvedRes.data.error === 'INVALID_STATUS_TRANSITION', 'Returned INVALID_STATUS_TRANSITION code.');

    const verifyClosedRes = await apiRequest('POST', `/api/v1/complaints/${closedComp.id}/verify`, headSanToken, {
      remarks: 'Verifying closed complaint',
    });
    assert(verifyClosedRes.status === 400, 'Verification of CLOSED complaint rejected with HTTP 400.');
    assert(verifyClosedRes.data.error === 'INVALID_STATUS_TRANSITION', 'Returned INVALID_STATUS_TRANSITION code.');

    // 2.5 Department Head (Sanitation) verifies Sanitation complaint (200 OK)
    const headVerifyRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/verify`, headSanToken, {
      priority: 'HIGH',
      severity: 'CRITICAL',
      remarks: 'Verified by Sanitation Head Rajesh.',
    });
    assert(headVerifyRes.status === 200, 'Department Head verifies complaint successfully (HTTP 200).');
    assert(headVerifyRes.data.data.complaint.status === 'VERIFIED', 'Complaint status transitioned to "VERIFIED".');
    assert(headVerifyRes.data.data.complaint.severity === 'CRITICAL', 'Severity updated to "CRITICAL".');
    assert(headVerifyRes.data.data.complaint.sla_deadline !== null, 'SLA deadline calculated and attached.');

    // 2.4 Verify status history audit entry
    const histRes = await pool.query(
      'SELECT from_status, to_status, remarks FROM complaint_status_history WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;',
      [testComplaint1.id]
    );
    assert(histRes.rows.length === 1, 'Status history entry recorded.');
    assert(histRes.rows[0].from_status === 'SUBMITTED', 'History from_status is "SUBMITTED".');
    assert(histRes.rows[0].to_status === 'VERIFIED', 'History to_status is "VERIFIED".');

    // 2.5 Verify notification created for citizen
    const notifRes = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_VERIFIED' ORDER BY created_at DESC LIMIT 1;",
      [citizen1.id]
    );
    assert(notifRes.rows.length === 1, 'In-app notification created for citizen on verification.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Department & Officer Assignment with Workload Balancing
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Officer Assignment & Workload Tracking...');

    // 3.1 Lifecycle check: Assignment of RESOLVED and CLOSED complaints rejected (400)
    const assignResolvedRes = await apiRequest('POST', `/api/v1/complaints/${resolvedComp.id}/assign`, headSanToken, {
      officer_id: officerSan1.id,
      remarks: 'Assigning resolved complaint',
    });
    assert(assignResolvedRes.status === 400, 'Assignment of RESOLVED complaint rejected with HTTP 400.');
    assert(assignResolvedRes.data.error === 'INVALID_STATUS_TRANSITION', 'Returned INVALID_STATUS_TRANSITION code.');

    const assignClosedRes = await apiRequest('POST', `/api/v1/complaints/${closedComp.id}/assign`, headSanToken, {
      officer_id: officerSan1.id,
      remarks: 'Assigning closed complaint',
    });
    assert(assignClosedRes.status === 400, 'Assignment of CLOSED complaint rejected with HTTP 400.');
    assert(assignClosedRes.data.error === 'INVALID_STATUS_TRANSITION', 'Returned INVALID_STATUS_TRANSITION code.');

    // 3.2 Assign unavailable officer should fail (400)
    const unavailAssignRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint2.id}/assign`, headRoadsToken, {
      officer_id: officerRoads.id,
      remarks: 'Assigning to unavailable officer',
    });
    assert(unavailAssignRes.status === 400, 'Assigning unavailable officer rejected with HTTP 400.');
    assert(unavailAssignRes.data.error === 'OFFICER_UNAVAILABLE', 'Returned OFFICER_UNAVAILABLE error code.');

    // 3.3 Assign cross-department officer should fail (400)
    const crossOffAssignRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/assign`, headSanToken, {
      officer_id: officerRoads.id, // Roads officer assigned to sanitation complaint
      remarks: 'Assigning wrong department officer',
    });
    assert(crossOffAssignRes.status === 400, 'Assigning cross-department officer rejected with HTTP 400.');

    // 3.4 Successful Assignment to Officer San 1
    const initialOff1Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;

    const assignRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/assign`, headSanToken, {
      officer_id: officerSan1.id,
      remarks: 'Assigned to Inspector San 1 for immediate dispatch.',
    });
    assert(assignRes.status === 200, 'Complaint assigned to Officer 1 successfully (HTTP 200).');
    assert(assignRes.data.data.complaint.status === 'ASSIGNED', 'Status transitioned to "ASSIGNED".');
    assert(assignRes.data.data.complaint.assigned_officer_id === officerSan1.id, 'assigned_officer_id matches Officer 1.');

    // 3.5 Verify Officer 1 workload counter incremented by 1
    const newOff1Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;
    assert(newOff1Workload === initialOff1Workload + 1, `Officer 1 workload incremented by 1 (was ${initialOff1Workload}, now ${newOff1Workload}).`);

    // 3.6 Reassignment to Officer San 2 (Workload balancing check)
    const initialOff2Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan2.id])).rows[0].current_workload;

    const reassignRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/assign`, headSanToken, {
      officer_id: officerSan2.id,
      remarks: 'Reassigning from Officer 1 to Officer 2.',
    });
    assert(reassignRes.status === 200, 'Complaint reassigned to Officer 2 successfully (HTTP 200).');

    const decrementedOff1Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan1.id])).rows[0].current_workload;
    const incrementedOff2Workload = (await pool.query('SELECT current_workload FROM officers WHERE id = $1;', [officerSan2.id])).rows[0].current_workload;

    assert(decrementedOff1Workload === initialOff1Workload, 'Previous Officer 1 workload decremented back to original count.');
    assert(incrementedOff2Workload === initialOff2Workload + 1, 'New Officer 2 workload incremented by 1.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Officer Progress Execution (POST /:id/start-progress)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Officer Progress Execution (IN_PROGRESS)...');

    // 4.1 Officer 1 (not assigned) cannot start progress (403)
    const unauthorizedStartRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/start-progress`, offSan1Token, {
      remarks: 'Officer 1 attempting to start unassigned task',
    });
    assert(unauthorizedStartRes.status === 403, 'Unassigned officer rejected with 403 NOT_ASSIGNED_OFFICER.');

    // 4.2 Assigned Officer 2 starts progress (200 OK)
    const startRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/start-progress`, offSan2Token, {
      remarks: 'Arrived at location, waste clearance initiated.',
    });
    assert(startRes.status === 200, 'Assigned officer started work (HTTP 200).');
    assert(startRes.data.data.complaint.status === 'IN_PROGRESS', 'Complaint status transitioned to "IN_PROGRESS".');

    // 4.3 Verify status history recorded
    const inProgressHist = await pool.query(
      'SELECT from_status, to_status FROM complaint_status_history WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;',
      [testComplaint1.id]
    );
    assert(inProgressHist.rows[0].from_status === 'ASSIGNED', 'History from_status is "ASSIGNED".');
    assert(inProgressHist.rows[0].to_status === 'IN_PROGRESS', 'History to_status is "IN_PROGRESS".');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Escalation Workflow (POST /:id/escalate)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Escalation Workflow...');

    // 5.1 Escalation with missing reason rejected (400)
    const noReasonEscalateRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/escalate`, offSan2Token, {
      remarks: 'Escalation without reason',
    });
    assert(noReasonEscalateRes.status === 400, 'Escalation with missing reason rejected with HTTP 400.');
    assert(noReasonEscalateRes.data.error === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code for missing reason.');

    // 5.2 Escalation with whitespace-only reason rejected (400)
    const emptyReasonEscalateRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/escalate`, offSan2Token, {
      reason: '   ',
      remarks: 'Escalation with whitespace reason',
    });
    assert(emptyReasonEscalateRes.status === 400, 'Escalation with whitespace-only reason rejected with HTTP 400.');

    // 5.3 Valid Escalation (200 OK)
    const escalateRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/escalate`, offSan2Token, {
      reason: 'Heavy machinery required for waste removal beyond field team capacity.',
      remarks: 'Escalated to Sanitation Chief.',
    });
    assert(escalateRes.status === 200, 'Complaint escalated successfully (HTTP 200).');
    assert(escalateRes.data.data.complaint.status === 'ESCALATED', 'Complaint status transitioned to "ESCALATED".');

    // Verify Department Head received escalation notification
    const headNotifRes = await pool.query(
      "SELECT title, type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_ESCALATED' ORDER BY created_at DESC LIMIT 1;",
      [headSanitation.id]
    );
    assert(headNotifRes.rows.length === 1, 'Department Head received COMPLAINT_ESCALATED in-app notification.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Officer & Department Head Dashboard APIs
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Testing Officer & Department Head Dashboard Metrics...');

    // 6.1 Officer Dashboard (GET /authority/officer-dashboard)
    const offDashRes = await apiRequest('GET', '/api/v1/complaints/authority/officer-dashboard', offSan2Token);
    assert(offDashRes.status === 200, 'Officer dashboard retrieved successfully (HTTP 200).');
    assert(offDashRes.data.data.officer.badge_number === 'P6-OFF-SAN-2', 'Officer profile returned in dashboard.');
    assert(offDashRes.data.data.metrics.total_assigned >= 1, 'Officer total_assigned count reflects assigned complaints.');
    assert(Array.isArray(offDashRes.data.data.activeComplaints), 'Active complaints array present.');

    // 6.2 Citizen accessing officer dashboard rejected (403)
    const citDashRes = await apiRequest('GET', '/api/v1/complaints/authority/officer-dashboard', citizen1Token);
    assert(citDashRes.status === 403, 'Citizen denied access to authority dashboard (403 Forbidden).');

    // 6.3 Department Head Dashboard (GET /authority/head-dashboard)
    const headDashRes = await apiRequest('GET', '/api/v1/complaints/authority/head-dashboard', headSanToken);
    assert(headDashRes.status === 200, 'Department Head dashboard retrieved successfully (HTTP 200).');
    assert(headDashRes.data.data.department.code === 'P6_SAN', 'Department metadata matches.');
    assert(headDashRes.data.data.metrics.total_complaints >= 1, 'Department metrics populated.');
    assert(Array.isArray(headDashRes.data.data.officers), 'Officer workload roster returned.');
    assert(headDashRes.data.data.officers.some((o) => o.badge_number === 'P6-OFF-SAN-2'), 'Roster includes Officer San 2.');

    // 6.4 Officer accessing head dashboard rejected (403)
    const offToHeadRes = await apiRequest('GET', '/api/v1/complaints/authority/head-dashboard', offSan1Token);
    assert(offToHeadRes.status === 403, 'Field Officer denied access to Department Head dashboard (403 Forbidden).');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(` ✅ ALL PHASE 6 TESTS PASSED: ${passedTests}/${totalTests} assertions`);
    console.log('═══════════════════════════════════════════════════════════════\n');
  } finally {
    try {
      await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p6_test_%');");
      await pool.query("DELETE FROM users WHERE email LIKE 'p6_test_%';");
      await pool.query("DELETE FROM categories WHERE code LIKE 'P6_%';");
      await pool.query("DELETE FROM departments WHERE code LIKE 'P6_%';");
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
    console.error('\n❌ Phase 6 Test execution encountered an error:', err);
    process.exit(1);
  } finally {
    if (serverInstance) serverInstance.close();
  }
}

main();
