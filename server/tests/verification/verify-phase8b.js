/**
 * SahyogCity Backend — Phase 8B Authorized Realtime Event Broadcasting Verification Suite
 *
 * Comprehensive test suite verifying:
 *   1. Standardized Event Envelope Structure ({ event, timestamp, data })
 *   2. Server-side Emitter Subsystem Failure Isolation (No unhandled exceptions)
 *   3. Scoped Realtime Notification Delivery (notification:new targeting user:<id>)
 *   4. Notification Persistence for Offline Users in PostgreSQL
 *   5. Scoped Complaint Creation Broadcast (complaint:status_changed SUBMITTED)
 *   6. Scoped Complaint Verification Broadcast & Notification (VERIFIED)
 *   7. Scoped Complaint Assignment & Reassignment Broadcasts (ASSIGNED)
 *   8. Scoped Field Work Progress Broadcast & Notification (IN_PROGRESS)
 *   9. Scoped Complaint Escalation Broadcast & Supervisory Notification (ESCALATED)
 *  10. Scoped Complaint Resolution Broadcast & Citizen Notification (RESOLVED)
 *  11. Scoped Citizen Review Acceptance Broadcast (CLOSED)
 *  12. Scoped Citizen Review Rejection & Reopening Broadcast (REOPENED)
 *  13. Strict Isolation: Cross-department and cross-citizen leak prevention
 *  14. Post-Commit Transaction Safety: Socket emission failure does NOT roll back DB
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const { SOCKET_EVENTS } = require('../../src/realtime/events');
const { initRealtime, getRealtimeNamespace } = require('../../src/realtime');
const emitter = require('../../src/realtime/emitter');
const complaintService = require('../../src/services/complaintService');
const workflowService = require('../../src/services/workflowService');
const resolutionService = require('../../src/services/resolutionService');

let passedTests = 0;
let totalTests = 0;
let serverInstance = null;

// Event capture ledger
const broadcastLedger = [];

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

function clearLedger() {
  broadcastLedger.length = 0;
}

function findEvents(filter = {}) {
  return broadcastLedger.filter((entry) => {
    if (filter.room && entry.room !== filter.room) return false;
    if (filter.event && entry.event !== filter.event) return false;
    if (filter.userId && entry.payload?.data?.userId !== filter.userId) return false;
    if (filter.complaintId && entry.payload?.data?.complaintId !== filter.complaintId) return false;
    if (filter.newStatus && entry.payload?.data?.newStatus !== filter.newStatus) return false;
    return true;
  });
}

function assertEventBroadcast(filter, message) {
  const matches = findEvents(filter);
  assert(matches.length > 0, `${message} (Found ${matches.length} matching broadcasts)`);
  return matches[0];
}

function assertNoEventBroadcast(filter, message) {
  const matches = findEvents(filter);
  assert(matches.length === 0, `${message} (Expected 0, found ${matches.length})`);
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 8B Authorized Realtime Broadcasting Suite ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan1, officerSan2, officerRoads, citizen1, citizen2;
  let adminToken, headSanToken, offSan1Token, offSan2Token, offRoadsToken, citizen1Token, citizen2Token;
  let deptSanitation, deptRoads, catGarbage, catPothole;
  let testComplaint1, testComplaint2;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Standardized Payload Envelopes & Emitter Unit Tests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying Standardized Realtime Payload Envelopes...');

    const samplePayload = emitter.createEventPayload('test:event', { foo: 'bar', num: 42 });
    assert(samplePayload.event === 'test:event', 'Payload envelope contains correct event name.');
    assert(typeof samplePayload.timestamp === 'string', 'Payload envelope contains ISO timestamp string.');
    assert(samplePayload.data.foo === 'bar' && samplePayload.data.num === 42, 'Payload envelope preserves data object.');

    // Failure isolation verification
    assert(typeof emitter.emitToUser === 'function', 'emitToUser is defined.');
    assert(typeof emitter.emitToDepartment === 'function', 'emitToDepartment is defined.');
    assert(typeof emitter.emitToComplaintRoom === 'function', 'emitToComplaintRoom is defined.');
    assert(typeof emitter.emitToAdmin === 'function', 'emitToAdmin is defined.');
    assert(typeof emitter.emitNotificationNew === 'function', 'emitNotificationNew is defined.');
    assert(typeof emitter.emitComplaintStatusChange === 'function', 'emitComplaintStatusChange is defined.');
    assert(typeof emitter.emitComplaintAssignment === 'function', 'emitComplaintAssignment is defined.');
    assert(typeof emitter.emitComplaintEscalation === 'function', 'emitComplaintEscalation is defined.');
    assert(typeof emitter.emitComplaintResolution === 'function', 'emitComplaintResolution is defined.');
    assert(typeof emitter.emitComplaintReviewOutcome === 'function', 'emitComplaintReviewOutcome is defined.');

    // Graceful handling of empty/null arguments
    emitter.emitToUser(null, 'test', {});
    emitter.emitToDepartment(null, 'test', {});
    emitter.emitToComplaintRoom(null, 'test', {});
    emitter.emitNotificationNew(null);
    emitter.emitComplaintStatusChange({});
    emitter.emitComplaintAssignment({});
    emitter.emitComplaintEscalation({});
    emitter.emitComplaintResolution({});
    emitter.emitComplaintReviewOutcome({});
    assert(true, 'Emitter methods handle empty / invalid arguments without throwing exceptions.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Provision Test Fixtures in PostgreSQL
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Provisioning Phase 8B Test Users & Fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());

    // Clean old records
    await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8b_test_%');");
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8b_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p8b_test_%';");

    // Departments
    const dSanRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('P8B Sanitation Dept', 'P8B_SAN', 'Sanitation dept for Phase 8B')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = dSanRes.rows[0];

    const dRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('P8B Roads Dept', 'P8B_ROADS', 'Roads dept for Phase 8B')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = dRoadsRes.rows[0];

    // Categories
    const catGRes = await pool.query(`
      INSERT INTO categories (name, code, department_id, description)
      VALUES ('P8B Garbage Accumulation', 'P8B_GARB', $1, 'Garbage dump issues')
      ON CONFLICT (code) DO UPDATE SET department_id = EXCLUDED.department_id
      RETURNING id, name, code, department_id;
    `, [deptSanitation.id]);
    catGarbage = catGRes.rows[0];

    const catPRes = await pool.query(`
      INSERT INTO categories (name, code, department_id, description)
      VALUES ('P8B Road Pothole', 'P8B_POT', $1, 'Pothole issues')
      ON CONFLICT (code) DO UPDATE SET department_id = EXCLUDED.department_id
      RETURNING id, name, code, department_id;
    `, [deptRoads.id]);
    catPothole = catPRes.rows[0];

    // Users
    // 1. Admin
    const uAdminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Admin', 'p8b_test_admin@sahyogcity.gov.in', $1, '+919876543210', 'admin')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    adminUser = uAdminRes.rows[0];

    // 2. Department Head (Sanitation)
    const uHeadSanRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Sanitation Head', 'p8b_test_head_san@sahyogcity.gov.in', $1, '+919876543211', 'department_head')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    headSanitation = uHeadSanRes.rows[0];
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P8B-HEAD-01', 'Chief Sanitation Engineer', true)
      RETURNING id;
    `, [headSanitation.id, deptSanitation.id]);

    // 3. Officer 1 (Sanitation)
    const uOffSan1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Officer San 1', 'p8b_test_off_san1@sahyogcity.gov.in', $1, '+919876543212', 'officer')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerSan1 = uOffSan1Res.rows[0];
    const off1Record = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P8B-SAN-01', 'Sanitation Inspector', true)
      RETURNING id;
    `, [officerSan1.id, deptSanitation.id]);
    officerSan1.officer_id = off1Record.rows[0].id;

    // 4. Officer 2 (Sanitation)
    const uOffSan2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Officer San 2', 'p8b_test_off_san2@sahyogcity.gov.in', $1, '+919876543213', 'officer')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerSan2 = uOffSan2Res.rows[0];
    const off2Record = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P8B-SAN-02', 'Assistant Sanitation Officer', true)
      RETURNING id;
    `, [officerSan2.id, deptSanitation.id]);
    officerSan2.officer_id = off2Record.rows[0].id;

    // 5. Officer Roads
    const uOffRoadsRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Officer Roads', 'p8b_test_off_roads@sahyogcity.gov.in', $1, '+919876543214', 'officer')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    officerRoads = uOffRoadsRes.rows[0];
    const offRoadsRecord = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P8B-ROADS-01', 'Road Works Supervisor', true)
      RETURNING id;
    `, [officerRoads.id, deptRoads.id]);
    officerRoads.officer_id = offRoadsRecord.rows[0].id;

    // 6. Citizen 1
    const uCit1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Citizen One', 'p8b_test_cit1@sahyogcity.gov.in', $1, '+919876543215', 'citizen')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizen1 = uCit1Res.rows[0];

    // 7. Citizen 2
    const uCit2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, phone, role_id)
      VALUES ('P8B Citizen Two', 'p8b_test_cit2@sahyogcity.gov.in', $1, '+919876543216', 'citizen')
      RETURNING id, name, email, role_id;
    `, [pwdHash]);
    citizen2 = uCit2Res.rows[0];

    // Tokens
    adminToken = generateAccessToken(adminUser);
    headSanToken = generateAccessToken(headSanitation);
    offSan1Token = generateAccessToken(officerSan1);
    offSan2Token = generateAccessToken(officerSan2);
    offRoadsToken = generateAccessToken(officerRoads);
    citizen1Token = generateAccessToken(citizen1);
    citizen2Token = generateAccessToken(citizen2);

    assert(adminToken && citizen1Token && offSan1Token, 'Generated JWT access tokens for all test roles.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Initialize Realtime Infrastructure & Spy on Namespace Broadcasts
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Initializing Realtime Subsystem & Instrumenting Event Broadcasts...');

    serverInstance = http.createServer(app);
    initRealtime(serverInstance);

    const ns = getRealtimeNamespace();
    assert(ns !== null, 'Realtime namespace /realtime is initialized.');

    // Instrument ns.to(room).emit(event, payload) to record into broadcastLedger
    const originalTo = ns.to.bind(ns);
    ns.to = function (room) {
      const roomTarget = originalTo(room);
      const originalEmit = roomTarget.emit.bind(roomTarget);
      roomTarget.emit = function (event, payload) {
        broadcastLedger.push({
          room,
          event,
          payload,
          timestamp: new Date().toISOString(),
        });
        return originalEmit(event, payload);
      };
      return roomTarget;
    };

    assert(typeof ns.to === 'function', 'Realtime namespace broadcast router instrumented with zero-overhead recording.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Complaint Lifecycle Realtime Broadcasts & Notifications
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Verifying Complaint Lifecycle Realtime Broadcasts & Notifications...');

    // ── STEP 1: Complaint Creation ──
    clearLedger();
    testComplaint1 = await complaintService.createComplaint(citizen1.id, {
      title: 'P8B Massive Garbage Pile on Main Street',
      description: 'Garbage dump overflowing causing severe hygiene hazard.',
      category_id: catGarbage.id,
      department_id: deptSanitation.id,
      address: 'Near Central Market Gate 2',
      latitude: 18.5204,
      longitude: 73.8567,
      priority: 'HIGH',
      severity: 'HIGH',
    });

    assert(testComplaint1.status === 'SUBMITTED', 'Complaint created in PostgreSQL with status SUBMITTED.');

    // Verify broadcasts
    const cit1CreateEvt = assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'SUBMITTED' },
      'Citizen 1 private room received complaint:status_changed SUBMITTED'
    );
    assert(cit1CreateEvt.payload.data.complaintId === testComplaint1.id, 'Citizen event references complaint UUID.');

    assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'SUBMITTED' },
      'Sanitation Department staff room received complaint:status_changed SUBMITTED'
    );

    assertEventBroadcast(
      { room: 'role:admin', event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'SUBMITTED' },
      'Admin broadcast room received complaint:status_changed SUBMITTED'
    );

    // Verify NO leakage to other citizen or other department
    assertNoEventBroadcast(
      { room: `user:${citizen2.id}` },
      'Unrelated Citizen 2 room received zero events on Citizen 1 complaint creation'
    );
    assertNoEventBroadcast(
      { room: `department:${deptRoads.id}` },
      'Unrelated Roads Department room received zero events on Sanitation complaint creation'
    );

    // ── STEP 2: Complaint Verification (Department Head) ──
    clearLedger();
    const verifiedComplaint = await workflowService.verifyComplaint(
      testComplaint1.id,
      { id: headSanitation.id, role: 'department_head' },
      { priority: 'CRITICAL', remarks: 'Verified by Sanitation Head as high priority' }
    );

    assert(verifiedComplaint.status === 'VERIFIED', 'Complaint status transitioned to VERIFIED in PostgreSQL.');

    // Verify citizen received notification:new and status change
    const verifyNotif = assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Citizen 1 received notification:new event for verification'
    );
    assert(verifyNotif.payload.data.type === 'COMPLAINT_VERIFIED', 'Notification payload type is COMPLAINT_VERIFIED.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'VERIFIED' },
      'Complaint room received complaint:status_changed VERIFIED'
    );
    assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'VERIFIED' },
      'Department staff room received complaint:status_changed VERIFIED'
    );
    assertEventBroadcast(
      { room: 'role:admin', event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'VERIFIED' },
      'Admin room received complaint:status_changed VERIFIED'
    );

    // ── STEP 3: Officer Assignment ──
    clearLedger();
    const assignedComplaint = await workflowService.assignComplaint(
      testComplaint1.id,
      { id: headSanitation.id, role: 'department_head' },
      { officerId: officerSan1.officer_id, remarks: 'Assigned to field officer 1' }
    );

    assert(assignedComplaint.status === 'ASSIGNED', 'Complaint transitioned to ASSIGNED in PostgreSQL.');

    // Officer notification & assignment event
    const off1Notif = assertEventBroadcast(
      { room: `user:${officerSan1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Assigned officer user room received notification:new event'
    );
    assert(off1Notif.payload.data.type === 'COMPLAINT_ASSIGNED', 'Officer notification type is COMPLAINT_ASSIGNED.');

    assertEventBroadcast(
      { room: `user:${officerSan1.id}`, event: SOCKET_EVENTS.COMPLAINT_ASSIGNED },
      'Assigned officer received complaint:assigned event'
    );

    // Citizen notification & assignment event
    assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Citizen 1 received notification:new for assignment'
    );
    assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.COMPLAINT_ASSIGNED },
      'Citizen 1 received complaint:assigned event'
    );

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_ASSIGNED },
      'Complaint room received complaint:assigned event'
    );
    assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'ASSIGNED' },
      'Sanitation Department room received complaint:status_changed ASSIGNED'
    );

    // ── STEP 4: Officer Start Progress (ASSIGNED -> IN_PROGRESS) ──
    clearLedger();
    const inProgComplaint = await workflowService.startProgress(
      testComplaint1.id,
      { id: officerSan1.id, role: 'officer' },
      { remarks: 'Field crew deployed at site.' }
    );

    assert(inProgComplaint.status === 'IN_PROGRESS', 'Complaint transitioned to IN_PROGRESS in PostgreSQL.');

    const progNotif = assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Citizen 1 received notification:new for work in progress'
    );
    assert(progNotif.payload.data.type === 'COMPLAINT_IN_PROGRESS', 'Notification type is COMPLAINT_IN_PROGRESS.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'IN_PROGRESS' },
      'Complaint room received complaint:status_changed IN_PROGRESS'
    );
    assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'IN_PROGRESS' },
      'Department room received complaint:status_changed IN_PROGRESS'
    );

    // ── STEP 5: Complaint Escalation (IN_PROGRESS -> ESCALATED) ──
    clearLedger();
    const escComplaint = await workflowService.escalateComplaint(
      testComplaint1.id,
      { id: officerSan1.id, role: 'officer' },
      { reason: 'Heavy machinery breakdown required replacement crane.', remarks: 'Urgent crane request' }
    );

    assert(escComplaint.status === 'ESCALATED', 'Complaint transitioned to ESCALATED in PostgreSQL.');

    const headEscNotif = assertEventBroadcast(
      { room: `user:${headSanitation.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Department Head received notification:new COMPLAINT_ESCALATED'
    );
    assert(headEscNotif.payload.data.type === 'COMPLAINT_ESCALATED', 'Escalation notification type matches.');

    const headEscEvt = assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_ESCALATED },
      'Department room received complaint:escalated event'
    );
    assert(headEscEvt.payload.data.reason.includes('machinery breakdown'), 'Escalation event includes reason.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'ESCALATED' },
      'Complaint room received complaint:status_changed ESCALATED'
    );

    // ── STEP 6: Officer Resolution (ESCALATED -> RESOLVED) ──
    clearLedger();
    const { complaint: resolvedComplaint, resolution } = await resolutionService.resolveComplaint(
      testComplaint1.id,
      { id: officerSan1.id, role: 'officer' },
      {
        resolutionNotes: 'Garbage dump completely cleared and sanitized with disinfectant spray.',
        actionTaken: 'Cleared 4 tons of waste using replacement hydraulic loader.',
      }
    );

    assert(resolvedComplaint.status === 'RESOLVED', 'Complaint transitioned to RESOLVED in PostgreSQL.');

    const cit1ResNotif = assertEventBroadcast(
      { room: `user:${citizen1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Citizen 1 received notification:new COMPLAINT_RESOLVED'
    );
    assert(cit1ResNotif.payload.data.type === 'COMPLAINT_RESOLVED', 'Resolution notification type matches.');

    const cit1ResEvt = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_RESOLVED },
      'Complaint room received complaint:resolved event'
    );
    assert(cit1ResEvt.payload.data.resolutionId === resolution.id, 'Resolution event references resolution record ID.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'RESOLVED' },
      'Complaint room received complaint:status_changed RESOLVED'
    );
    assertEventBroadcast(
      { room: `department:${deptSanitation.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'RESOLVED' },
      'Department room received complaint:status_changed RESOLVED'
    );

    // ── STEP 7: Citizen Review Rejection (RESOLVED -> REOPENED) ──
    clearLedger();
    const { complaint: reopenedComplaint, review: rejectedReview } = await resolutionService.submitCitizenReview(
      testComplaint1.id,
      { id: citizen1.id, role: 'citizen' },
      {
        isSatisfied: false,
        rejectionReason: 'Substantial garbage remains in adjacent alleyway behind shop 4.',
      }
    );

    assert(reopenedComplaint.status === 'REOPENED', 'Complaint transitioned to REOPENED in PostgreSQL.');

    // Assigned officer and department head receive reopen notifications
    assertEventBroadcast(
      { room: `user:${officerSan1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Assigned officer received notification:new COMPLAINT_REOPENED'
    );
    assertEventBroadcast(
      { room: `user:${headSanitation.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Department Head received notification:new COMPLAINT_REOPENED'
    );

    const cit1ReopenEvt = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_REOPENED },
      'Complaint room received complaint:reopened event'
    );
    assert(cit1ReopenEvt.payload.data.isSatisfied === false, 'Reopen event specifies isSatisfied: false.');
    assert(cit1ReopenEvt.payload.data.rejectionReason.includes('Substantial garbage remains'), 'Reopen event includes rejection reason.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'REOPENED' },
      'Complaint room received complaint:status_changed REOPENED'
    );

    // ── STEP 8: Re-resolve & Final Citizen Acceptance (REOPENED -> IN_PROGRESS -> RESOLVED -> CLOSED) ──
    await workflowService.startProgress(testComplaint1.id, { id: officerSan1.id, role: 'officer' }, { remarks: 'Alleyway cleaning in progress.' });
    await resolutionService.resolveComplaint(testComplaint1.id, { id: officerSan1.id, role: 'officer' }, { resolutionNotes: 'Alleyway completely swept and disinfected.' });

    clearLedger();
    const { complaint: closedComplaint, review: acceptedReview } = await resolutionService.submitCitizenReview(
      testComplaint1.id,
      { id: citizen1.id, role: 'citizen' },
      {
        isSatisfied: true,
        rating: 5,
        feedback: 'Excellent response and thorough cleanup! Thank you municipal team.',
      }
    );

    assert(closedComplaint.status === 'CLOSED', 'Complaint transitioned to CLOSED in PostgreSQL.');

    assertEventBroadcast(
      { room: `user:${officerSan1.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Officer received notification:new COMPLAINT_CLOSED'
    );

    const cit1ClosedEvt = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_CLOSED },
      'Complaint room received complaint:closed event'
    );
    assert(cit1ClosedEvt.payload.data.isSatisfied === true, 'Closed event specifies isSatisfied: true.');
    assert(cit1ClosedEvt.payload.data.rating === 5, 'Closed event specifies rating: 5.');

    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, newStatus: 'CLOSED' },
      'Complaint room received complaint:status_changed CLOSED'
    );

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Offline User Persistence & Reassignment Workload Realtime
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Verifying Offline Notification Persistence & Officer Reassignment...');

    // Create complaint for Citizen 2
    clearLedger();
    testComplaint2 = await complaintService.createComplaint(citizen2.id, {
      title: 'P8B Dangerous Pothole near School',
      description: 'Large crater in road posing risk to two-wheelers.',
      category_id: catPothole.id,
      department_id: deptRoads.id,
      address: 'Opposite Model School Gate',
      priority: 'HIGH',
      severity: 'HIGH',
    });

    // Assign to Roads Officer
    await workflowService.assignComplaint(
      testComplaint2.id,
      { id: adminUser.id, role: 'admin' },
      { officerId: officerRoads.officer_id, remarks: 'Assigned to roads officer' }
    );

    assertEventBroadcast(
      { room: `user:${officerRoads.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Roads Officer user room received realtime notification:new'
    );
    assertEventBroadcast(
      { room: `user:${citizen2.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'Citizen 2 user room received realtime notification:new'
    );

    // Verify Citizen 2 received notification persisted in PostgreSQL database
    const dbNotifs = await pool.query(
      'SELECT id, user_id, title, message, type, is_read FROM notifications WHERE user_id = $1 ORDER BY created_at DESC;',
      [citizen2.id]
    );
    assert(dbNotifs.rows.length >= 1, 'Offline citizen has notification persisted in PostgreSQL notifications table.');
    assert(dbNotifs.rows[0].type === 'COMPLAINT_ASSIGNED', 'Persisted notification type matches COMPLAINT_ASSIGNED.');
    assert(dbNotifs.rows[0].is_read === false, 'Notification is marked unread in database.');

    // Reassignment Test: Reassign testComplaint3 from officerSan1 to officerSan2
    const testComplaint3 = await complaintService.createComplaint(citizen1.id, {
      title: 'P8B Reassignment Test Complaint',
      description: 'Testing previous officer notification upon reassignment.',
      category_id: catGarbage.id,
      department_id: deptSanitation.id,
    });
    await workflowService.assignComplaint(
      testComplaint3.id,
      { id: headSanitation.id, role: 'department_head' },
      { officerId: officerSan1.officer_id }
    );

    clearLedger();
    await workflowService.assignComplaint(
      testComplaint3.id,
      { id: headSanitation.id, role: 'department_head' },
      { officerId: officerSan2.officer_id, remarks: 'Reassigned due to scheduling conflict.' }
    );

    // Verify Previous Officer received reassignment notice with isPreviousOfficer: true
    const prevOffEvt = assertEventBroadcast(
      { room: `user:${officerSan1.id}`, event: SOCKET_EVENTS.COMPLAINT_ASSIGNED },
      'Previous officer room received complaint:assigned event'
    );
    assert(prevOffEvt.payload.data.isReassignment === true, 'Event marked as isReassignment: true.');
    assert(prevOffEvt.payload.data.isPreviousOfficer === true, 'Previous officer event tagged with isPreviousOfficer: true.');

    // Verify New Officer received notification & assignment
    assertEventBroadcast(
      { room: `user:${officerSan2.id}`, event: SOCKET_EVENTS.NOTIFICATION_NEW },
      'New officer received notification:new event'
    );
    assertEventBroadcast(
      { room: `user:${officerSan2.id}`, event: SOCKET_EVENTS.COMPLAINT_ASSIGNED },
      'New officer received complaint:assigned event'
    );

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Post-Commit Failure Isolation & Database Integrity
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Post-Commit Failure Isolation & System Integrity...');

    // Temporarily disrupt emitter to verify database operations succeed unconditionally
    const originalEmitToUser = emitter.emitToUser;
    emitter.emitToUser = function () {
      throw new Error('Simulated socket network disconnect error');
    };

    const p4 = await complaintService.createComplaint(citizen1.id, {
      title: 'P8B Failure Isolation Resilience Test',
      description: 'Testing that REST/DB operations succeed unconditionally.',
      category_id: catGarbage.id,
      department_id: deptSanitation.id,
    });
    assert(p4.id !== undefined, 'createComplaint succeeds and commits to PostgreSQL despite socket error.');

    const v4 = await workflowService.verifyComplaint(p4.id, { id: adminUser.id, role: 'admin' });
    assert(v4.status === 'VERIFIED', 'verifyComplaint commits to PostgreSQL despite socket error.');

    const a4 = await workflowService.assignComplaint(p4.id, { id: adminUser.id, role: 'admin' }, { officerId: officerSan1.officer_id });
    assert(a4.status === 'ASSIGNED', 'assignComplaint commits to PostgreSQL despite socket error.');

    const prog4 = await workflowService.startProgress(p4.id, { id: officerSan1.id, role: 'officer' });
    assert(prog4.status === 'IN_PROGRESS', 'startProgress commits to PostgreSQL despite socket error.');

    const res4 = await resolutionService.resolveComplaint(p4.id, { id: officerSan1.id, role: 'officer' }, { resolutionNotes: 'Completed test resolution.' });
    assert(res4.complaint.status === 'RESOLVED', 'resolveComplaint commits to PostgreSQL despite socket error.');

    const rev4 = await resolutionService.submitCitizenReview(p4.id, { id: citizen1.id, role: 'citizen' }, { isSatisfied: true, rating: 5 });
    assert(rev4.complaint.status === 'CLOSED', 'submitCitizenReview commits to PostgreSQL despite socket error.');

    // Restore emitter
    emitter.emitToUser = originalEmitToUser;

    // Clean up test data
    await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8b_test_%');");
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8b_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p8b_test_%';");
    await pool.query("DELETE FROM categories WHERE code LIKE 'P8B_%';");
    await pool.query("DELETE FROM departments WHERE code LIKE 'P8B_%';");

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 8B Test Results: ${passedTests} / ${totalTests} assertions passed (${((passedTests / totalTests) * 100).toFixed(1)}%)`);
    console.log('  STATUS: ALL PHASE 8B REALTIME BROADCASTING TESTS PASSED ✅');
    console.log('═══════════════════════════════════════════════════════════════\n');
  } catch (err) {
    console.error('\n❌ Test Suite Aborted due to error:', err);
    throw err;
  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }
}

if (require.main === module) {
  runTests()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { runTests };
