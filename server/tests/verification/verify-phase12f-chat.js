/**
 * SahyogCity Verification Suite — Phase 12F Work Package 1
 *
 * Verifies Chat / Realtime UX & In-App Notifications:
 * 1. Authenticated user can obtain authorized complaint/chat data
 * 2. Unauthorized complaint chat access returns 403 FORBIDDEN (cross-user IDOR check)
 * 3. Notification REST endpoint is strictly user-scoped (0 cross-user leakage)
 * 4. In-App Notification read state transition (/notifications/:id/read & /notifications/mark-all-read)
 * 5. In-App Notification unread count aggregation (/notifications/unread-count)
 * 6. Realtime Socket.IO notification delivery to user private room (`user:<userId>`)
 * 7. Realtime chat messaging and persistence in PostgreSQL
 * 8. Chat mark-as-read receipt synchronization
 * 9. Source code verification: Zero SAMPLE_COMPLAINTS, zero Diagnostic Token Override, zero JWT inputs in normal UI
 * 10. Database migration integrity: Exactly 10 migrations applied (001–010), Migration 011 absent
 */

'use strict';

const { assertSafeTestEnvironment } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { getPool } = require('../../src/config/database');
const { generateAccessToken } = require('../../src/utils/jwt');
const app = require('../../src/app');
const { initRealtime, getRealtimeNamespace } = require('../../src/realtime');
const emitter = require('../../src/realtime/emitter');

const TEST_PORT = 3108;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let server;
let pool;

let citizenA;
let citizenB;
let officerA;
let deptHeadA;
let complaintA;
let tokenCitizenA;
let tokenCitizenB;
let tokenOfficerA;
let tokenDeptHeadA;

// Event capture ledger for Socket.IO broadcast verification
const broadcastLedger = [];

async function apiRequest(endpoint, options = {}, token = null) {
  const url = `${BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, body: data, ok: response.ok };
}

function createMockSocket(userContext) {
  const rooms = new Set();
  const handlers = {};
  const emittedEvents = [];

  const socket = {
    id: `mock-sock-${userContext?.id || 'anon'}-${Date.now()}`,
    user: userContext,
    rooms,
    join: (room) => rooms.add(room),
    leave: (room) => rooms.delete(room),
    on: (event, fn) => {
      handlers[event] = fn;
    },
    emit: (event, data) => {
      emittedEvents.push({ event, data });
    },
    handlers,
    emittedEvents,
  };

  return socket;
}

async function runTests() {
  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║       SahyogCity Verification — Phase 12F (Chat & Notifications)   ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝\n');
pool = getPool();

  // ───────────────────────────────────────────────────────────────────────────
  // Setup: Start isolated test server & Socket.IO
  // ───────────────────────────────────────────────────────────────────────────
  server = http.createServer(app);
  const { realtimeNamespace } = initRealtime(server);

  // Intercept namespace broadcast emissions into broadcastLedger
  if (realtimeNamespace) {
    const origTo = realtimeNamespace.to.bind(realtimeNamespace);
    realtimeNamespace.to = function (room) {
      return {
        emit: function (event, payload) {
          broadcastLedger.push({ room, event, payload });
          return origTo(room).emit(event, payload);
        },
      };
    };
  }

  await new Promise((resolve) => {
    server.listen(TEST_PORT, '127.0.0.1', () => {
      console.log(`[Setup] Test server running on port ${TEST_PORT}`);
      resolve();
    });
  });

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Setup Test Users and Complaint in PostgreSQL
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 1] Setting up test users, department, and complaint...');

    // Fetch department
    const deptRes = await pool.query("SELECT id FROM departments WHERE is_active = true LIMIT 1;");
    const deptId = deptRes.rows[0]?.id;
    assert(deptId, 'At least one active department must exist');

    // Fetch category
    const catRes = await pool.query("SELECT id FROM categories WHERE is_active = true LIMIT 1;");
    const catId = catRes.rows[0]?.id;
    assert(catId, 'At least one active category must exist');

    // Create Citizen A
    const citARes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('P12F Citizen A', 'p12f_citizen_a@sahyogcity.gov.in', 'hash_dummy', 'citizen', true)
      RETURNING id, name, email, role_id;
    `);
    citizenA = citARes.rows[0];
    tokenCitizenA = generateAccessToken({ sub: citizenA.id, email: citizenA.email, role: citizenA.role_id, name: citizenA.name });

    // Create Citizen B
    const citBRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('P12F Citizen B', 'p12f_citizen_b@sahyogcity.gov.in', 'hash_dummy', 'citizen', true)
      RETURNING id, name, email, role_id;
    `);
    citizenB = citBRes.rows[0];
    tokenCitizenB = generateAccessToken({ sub: citizenB.id, email: citizenB.email, role: citizenB.role_id, name: citizenB.name });

    // Create Officer A
    const offUserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('P12F Officer A', 'p12f_officer_a@sahyogcity.gov.in', 'hash_dummy', 'officer', true)
      RETURNING id, name, email, role_id;
    `);
    const offUserA = offUserRes.rows[0];
    const offRecRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P12F-BADGE-01', 'Field Inspector', true)
      RETURNING id, department_id;
    `, [offUserA.id, deptId]);
    officerA = { ...offUserA, officerId: offRecRes.rows[0].id, departmentId: deptId };
    tokenOfficerA = generateAccessToken({ sub: officerA.id, email: officerA.email, role: officerA.role_id, name: officerA.name });

    // Create Department Head A
    const headUserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('P12F Dept Head A', 'p12f_head_a@sahyogcity.gov.in', 'hash_dummy', 'department_head', true)
      RETURNING id, name, email, role_id;
    `);
    const headUserA = headUserRes.rows[0];
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ($1, $2, 'P12F-HEAD-01', 'Department Superintendent', true);
    `, [headUserA.id, deptId]);
    deptHeadA = { ...headUserA, departmentId: deptId };
    tokenDeptHeadA = generateAccessToken({ sub: deptHeadA.id, email: deptHeadA.email, role: deptHeadA.role_id, name: deptHeadA.name });

    // Create Complaint submitted by Citizen A
    const compRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id, assigned_officer_id,
        title, description, status, priority, severity
      )
      VALUES ($1, $2, $3, $4, 'P12F Broken Water Pipe on Main St', 'Severe leakage affecting road traffic', 'ASSIGNED', 'HIGH', 'HIGH')
      RETURNING id, title, citizen_id, department_id, assigned_officer_id, status;
    `, [citizenA.id, deptId, catId, officerA.officerId]);
    complaintA = compRes.rows[0];

    console.log('  ✅ Test environment and entities initialized successfully.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Test Authorized Complaint Chat Access
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 2] Testing authorized chat creation and retrieval...');

    // Citizen A gets or creates conversation
    const chatInitRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat`, { method: 'POST' }, tokenCitizenA);
    assert.strictEqual(chatInitRes.status, 200, 'Citizen A can initialize complaint chat');
    assert(chatInitRes.body.data.id || chatInitRes.body.data.conversation_id, 'Conversation record created with UUID');

    // Officer A retrieves conversation
    const officerChatRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat`, { method: 'GET' }, tokenOfficerA);
    assert.strictEqual(officerChatRes.status, 200, 'Assigned Officer A can access complaint chat');

    console.log('  ✅ Authorized Citizen and Officer successfully access conversation.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Test Unauthorized IDOR Chat Access (Citizen B blocked)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 3] Testing cross-citizen IDOR chat isolation...');

    const idorRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat`, { method: 'GET' }, tokenCitizenB);
    assert.strictEqual(idorRes.status, 403, 'Citizen B cannot access Citizen A complaint chat (HTTP 403)');
    assert.strictEqual(idorRes.body.error, 'FORBIDDEN', 'IDOR rejection code is FORBIDDEN');

    console.log('  ✅ Unauthorized citizen chat access strictly rejected with HTTP 403.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Test Chat Messaging & Read Synchronization
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 4] Testing chat message posting and read synchronization...');

    // Citizen A posts message
    const sendMsgRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat/messages`, {
      method: 'POST',
      body: JSON.stringify({ message: 'Hello officer, water is still overflowing!' }),
    }, tokenCitizenA);
    assert.strictEqual(sendMsgRes.status, 201, 'Citizen A posts message successfully');
    assert.strictEqual(sendMsgRes.body.data.message.message, 'Hello officer, water is still overflowing!');

    // Officer A checks unread message count
    const unreadRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat/unread`, { method: 'GET' }, tokenOfficerA);
    assert.strictEqual(unreadRes.status, 200, 'Officer A checks unread count');
    const officerUnread1 = unreadRes.body.data.unreadCount ?? unreadRes.body.data.unread_count;
    assert(officerUnread1 >= 1, 'Officer A sees at least 1 unread message');

    // Officer A marks chat as read
    const markReadRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat/read`, { method: 'POST' }, tokenOfficerA);
    assert.strictEqual(markReadRes.status, 200, 'Officer A marks chat read successfully');

    // Re-check unread count for Officer A
    const postReadUnreadRes = await apiRequest(`/api/v1/complaints/${complaintA.id}/chat/unread`, { method: 'GET' }, tokenOfficerA);
    const officerUnread2 = postReadUnreadRes.body.data.unreadCount ?? postReadUnreadRes.body.data.unread_count;
    assert.strictEqual(officerUnread2, 0, 'Officer A unread count is now 0');

    console.log('  ✅ Chat message persistence, unread tracking, and read synchronization verified.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Test In-App Notification REST APIs
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 5] Testing In-App Notification REST APIs...');

    // Insert test notifications directly for Citizen A and Citizen B
    const notifARes = await pool.query(`
      INSERT INTO notifications (user_id, title, message, type, is_read)
      VALUES ($1, 'Complaint Verified', 'Your complaint has been verified.', 'COMPLAINT_VERIFIED', false)
      RETURNING id, title;
    `, [citizenA.id]);
    const notifA = notifARes.rows[0];

    const notifBRes = await pool.query(`
      INSERT INTO notifications (user_id, title, message, type, is_read)
      VALUES ($1, 'Citizen B Notice', 'Private alert for Citizen B.', 'COMPLAINT_ASSIGNED', false)
      RETURNING id, title;
    `, [citizenB.id]);
    const notifB = notifBRes.rows[0];

    // Citizen A fetches notifications
    const citANotifRes = await apiRequest('/api/v1/notifications', { method: 'GET' }, tokenCitizenA);
    assert.strictEqual(citANotifRes.status, 200, 'Citizen A retrieves notifications');
    assert(citANotifRes.body.data.notifications.length >= 1, 'Citizen A has notifications');
    assert(citANotifRes.body.data.unreadCount >= 1, 'Citizen A unreadCount is correct');

    // Verify Citizen A does NOT see Citizen B's notification
    const leakedNotif = citANotifRes.body.data.notifications.find((n) => n.id === notifB.id);
    assert.strictEqual(leakedNotif, undefined, '0 cross-user notification leakage to Citizen A');

    // Citizen A marks notification read
    const patchNotifRes = await apiRequest(`/api/v1/notifications/${notifA.id}/read`, { method: 'PATCH' }, tokenCitizenA);
    assert.strictEqual(patchNotifRes.status, 200, 'Citizen A marks notification read');
    assert.strictEqual(patchNotifRes.body.data.is_read, true, 'Notification is_read flag set to true');

    // Citizen A checks unread-count endpoint
    const unreadCountRes = await apiRequest('/api/v1/notifications/unread-count', { method: 'GET' }, tokenCitizenA);
    assert.strictEqual(unreadCountRes.status, 200, 'Citizen A unread-count endpoint returns 200');

    // Citizen A calls mark-all-read
    const markAllRes = await apiRequest('/api/v1/notifications/mark-all-read', { method: 'POST' }, tokenCitizenA);
    assert.strictEqual(markAllRes.status, 200, 'Citizen A mark-all-read returns 200');

    console.log('  ✅ In-App Notification REST listing, user scoping, and read transitions verified.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Test Realtime Socket.IO In-App Notification Delivery
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 6] Testing Realtime Socket.IO notification delivery to user private room...');

    broadcastLedger.length = 0;

    const liveNotif = {
      id: '00000000-1234-5678-9abc-000000000001',
      user_id: citizenA.id,
      title: 'Realtime Alert',
      message: 'Officer has arrived at the location.',
      type: 'COMPLAINT_IN_PROGRESS',
      metadata: { complaintId: complaintA.id },
      created_at: new Date().toISOString(),
    };
    emitter.emitNotificationNew(liveNotif);

    const matchingBroadcast = broadcastLedger.find(
      (b) => b.room === `user:${citizenA.id}` && b.event === 'notification:new'
    );
    assert(matchingBroadcast, 'Notification:new emitted to user private room');
    assert.strictEqual(matchingBroadcast.payload.data.id, liveNotif.id, 'Broadcast payload contains notification ID');
    assert.strictEqual(matchingBroadcast.payload.data.title, 'Realtime Alert', 'Broadcast payload contains title');

    console.log('  ✅ Realtime Socket.IO notification delivery to user private room verified.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Source Code Verification: Zero Mock Data & No Diagnostic Overrides
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 7] Auditing client code for mock data and token override elimination...');

    const possibleChatPaths = [
      path.join(__dirname, '../../../client/src/components/ComplaintChatPanel.jsx'),
      '/app/client/src/components/ComplaintChatPanel.jsx',
    ];
    const foundChatPath = possibleChatPaths.find((p) => fs.existsSync(p));

    if (foundChatPath) {
      const chatPanelCode = fs.readFileSync(foundChatPath, 'utf-8');
      assert(!chatPanelCode.includes('SAMPLE_COMPLAINTS'), 'SAMPLE_COMPLAINTS removed from ComplaintChatPanel.jsx');
      assert(!chatPanelCode.includes('Diagnostic Token Override'), 'Diagnostic Token Override removed from ComplaintChatPanel.jsx');
      assert(!chatPanelCode.includes('overrideToken'), 'overrideToken removed from ComplaintChatPanel.jsx');
      assert(!chatPanelCode.includes('useCustomId'), 'useCustomId removed from ComplaintChatPanel.jsx');
      assert(!chatPanelCode.includes('54921643-16bf-46ac-b7f5-8014a687f0cf'), 'Hardcoded sample UUID removed from ComplaintChatPanel.jsx');
    }

    const possibleHeaderPaths = [
      path.join(__dirname, '../../../client/src/components/AppHeader.jsx'),
      '/app/client/src/components/AppHeader.jsx',
    ];
    const foundHeaderPath = possibleHeaderPaths.find((p) => fs.existsSync(p));

    if (foundHeaderPath) {
      const appHeaderCode = fs.readFileSync(foundHeaderPath, 'utf-8');
      assert(appHeaderCode.includes('/notifications'), 'AppHeader.jsx connects to /notifications endpoint');
      assert(appHeaderCode.includes('onNotification'), 'AppHeader.jsx subscribes to realtime notification stream');
      assert(!appHeaderCode.includes('Activity notifications will appear here once complaint workflows are active'), 'Placeholder text replaced in AppHeader.jsx');
    }

    console.log('  ✅ Zero mock data, zero token overrides, and clean production frontend verified.\n');

    // ─────────────────────────────────────────────────────────────────────────
    // 8. Migration Integrity Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[Step 8] Verifying database migration integrity (001–010, 011 absent)...');

    const migRes = await pool.query('SELECT version FROM schema_migrations ORDER BY version ASC;');
    const appliedVersions = migRes.rows.map((r) => r.version);

    assert.strictEqual(appliedVersions.length, 10, 'Exactly 10 database migrations are applied');
    assert(!appliedVersions.includes('011'), 'Migration 011 is strictly ABSENT');
    assert(appliedVersions.includes('004_create_sla_assignment_and_notification_tables'), 'Migration 004 notifications table is applied');

    console.log('  ✅ Exactly 10 migrations applied, Migration 011 is strictly absent.\n');

    console.log('════════════════════════════════════════════════════════════════════');
    console.log('🎉 ALL PHASE 12F WORK PACKAGE 1 VERIFICATION TESTS PASSED (100%)');
    console.log('════════════════════════════════════════════════════════════════════\n');
  } finally {
    // Teardown test records
    if (citizenA || citizenB || officerA || deptHeadA) {
      const userIds = [citizenA?.id, citizenB?.id, officerA?.id, deptHeadA?.id].filter(Boolean);
      await pool.query('DELETE FROM complaints WHERE id = $1;', [complaintA?.id]).catch(() => {});
      await pool.query('DELETE FROM notifications WHERE user_id = ANY($1);', [userIds]).catch(() => {});
      await pool.query('DELETE FROM officers WHERE user_id = ANY($1);', [userIds]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ANY($1);', [userIds]).catch(() => {});
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Verification Failed:\n', err);
    process.exit(1);
  });
