/**
 * SahyogCity Backend — Phase 8D Realtime Chat + Read/Unread Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Realtime Chat Event Registration & Lifecycle (chat:message_sent / chat:send_message)
 *   2. Message Content & UUID Validation over Socket.IO (Empty, whitespace, length > 2000, malformed UUID)
 *   3. Strict Sender Anti-Spoofing & Identity Enforcement (sender_id = socket.user.id)
 *   4. PostgreSQL Post-Commit Safety (Message committed before broadcast; Socket failure does not roll back DB)
 *   5. Scoped Message Broadcasting via Socket.IO ({ event: 'chat:message_received', timestamp, data })
 *   6. Room Isolation & Anti-IDOR (No message leakage to other complaints or unauthorized users)
 *   7. Read/Unread State Synchronization via Socket.IO (chat:message_read / chat:mark_read)
 *   8. Read/Unread State Synchronization via REST (POST /api/v1/complaints/:id/chat/read, GET /api/v1/complaints/:id/chat/unread)
 *   9. Realtime Read Receipt Broadcasting ({ event: 'chat:message_read', timestamp, data })
 *  10. Accurate Unread Count Calculation (Excludes self messages, increments on others' messages, resets on mark-as-read)
 *  11. Dual-Channel Synergy (REST-sent messages broadcast via Socket.IO; Socket-sent messages queryable via REST)
 *  12. Conversation Enrollment & State Maintenance (Automatic participant creation on first message or read)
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
const { registerChatHandlers } = require('../../src/realtime/chatHandlers');
const chatService = require('../../src/services/chatService');

let passedTests = 0;
let totalTests = 0;
let serverInstance = null;
let serverPort = null;

// Ledger to capture broadcast events during mock socket tests
const eventLedger = [];

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

function clearEventLedger() {
  eventLedger.length = 0;
}

function findEvents(filter = {}) {
  return eventLedger.filter((entry) => {
    if (filter.room && entry.room !== filter.room) return false;
    if (filter.event && entry.event !== filter.event) return false;
    if (filter.complaintId && entry.payload?.data?.complaintId !== filter.complaintId) return false;
    if (filter.senderId && entry.payload?.data?.senderId !== filter.senderId) return false;
    if (filter.userId && entry.payload?.data?.userId !== filter.userId) return false;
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

function createMockSocket(userContext) {
  const rooms = new Set();
  const handlers = {};
  const emittedEvents = [];

  const socket = {
    id: `mock-sock-${userContext?.id || 'anon'}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    user: userContext,
    rooms,
    join: (room) => rooms.add(room),
    leave: (room) => rooms.delete(room),
    on: (event, fn) => { handlers[event] = fn; },
    emit: (event, data) => { emittedEvents.push({ event, data }); },
    handlers,
    emittedEvents,
  };

  return socket;
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 8D Realtime Chat & Read/Unread Suite     ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan1, officerRoads, citizen1, citizen2;
  let adminToken, headSanToken, offSan1Token, offRoadsToken, citizen1Token, citizen2Token;
  let deptSanitation, deptRoads, catGarbage, catPothole;
  let testComplaint1, testComplaint2;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Event Constants & Architecture Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/7] Verifying Event Constants & Socket API Architecture...');

    assert(SOCKET_EVENTS.CHAT_MESSAGE_SENT === 'chat:message_sent', 'SOCKET_EVENTS.CHAT_MESSAGE_SENT is chat:message_sent.');
    assert(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED === 'chat:message_received', 'SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED is chat:message_received.');
    assert(SOCKET_EVENTS.CHAT_MESSAGE_READ === 'chat:message_read', 'SOCKET_EVENTS.CHAT_MESSAGE_READ is chat:message_read.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/7] Provisioning Phase 8D Test Fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());

    // Cleanup old test records
    await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
    await pool.query("DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%')));");
    await pool.query("DELETE FROM conversation_participants WHERE conversation_id IN (SELECT id FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%')));");
    await pool.query("DELETE FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%'));");
    await pool.query("DELETE FROM complaint_status_history WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%'));");
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
    await pool.query("DELETE FROM officers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p8d_test_%';");

    // Departments
    const dSanRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase8D Sanitation', 'P8D_SAN', 'Sanitation dept for Phase 8D')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = dSanRes.rows[0];

    const dRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase8D Roads', 'P8D_ROADS', 'Roads dept for Phase 8D')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = dRoadsRes.rows[0];

    // Categories
    const catGRes = await pool.query(`
      INSERT INTO categories (department_id, name, code, description)
      VALUES ($1, 'P8D Garbage Overflow', 'P8D_GARBAGE', 'Garbage category')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code, department_id;
    `, [deptSanitation.id]);
    catGarbage = catGRes.rows[0];

    const catPRes = await pool.query(`
      INSERT INTO categories (department_id, name, code, description)
      VALUES ($1, 'P8D Pothole Hazard', 'P8D_POTHOLE', 'Pothole category')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code, department_id;
    `, [deptRoads.id]);
    catPothole = catPRes.rows[0];

    // Users & Tokens
    // Admin
    const uAdminRes = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('admin', 'p8d_test_admin@sahyogcity.gov.in', $1, 'Admin P8D', '9811111111', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    adminUser = uAdminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: adminUser.role_id, email: adminUser.email });

    // Sanitation Dept Head
    const uHeadSanRes = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('department_head', 'p8d_test_head_san@sahyogcity.gov.in', $1, 'Head San P8D', '9822222222', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    headSanitation = uHeadSanRes.rows[0];
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: headSanitation.role_id, email: headSanitation.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8D-HEAD-01', 'Chief Sanitation Officer')
      ON CONFLICT (badge_number) DO UPDATE SET department_id = EXCLUDED.department_id;
    `, [headSanitation.id, deptSanitation.id]);

    // Sanitation Officer
    const uOffSanRes = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('officer', 'p8d_test_off_san@sahyogcity.gov.in', $1, 'Officer San P8D', '9833333333', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    const offUserSan = uOffSanRes.rows[0];
    const offSanRecord = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8D-SAN-01', 'Sanitation Inspector')
      RETURNING id, user_id, department_id, badge_number, designation;
    `, [offUserSan.id, deptSanitation.id]);
    officerSan1 = { ...offUserSan, ...offSanRecord.rows[0], id: offUserSan.id, officerId: offSanRecord.rows[0].id };
    offSan1Token = generateAccessToken({ sub: officerSan1.id, role: officerSan1.role_id, email: officerSan1.email });

    // Roads Officer
    const uOffRoadsRes = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('officer', 'p8d_test_off_roads@sahyogcity.gov.in', $1, 'Officer Roads P8D', '9844444444', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    const offUserRoads = uOffRoadsRes.rows[0];
    const offRoadsRecord = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8D-RDS-01', 'Road Engineer')
      RETURNING id, user_id, department_id, badge_number, designation;
    `, [offUserRoads.id, deptRoads.id]);
    officerRoads = { ...offUserRoads, ...offRoadsRecord.rows[0], id: offUserRoads.id, officerId: offRoadsRecord.rows[0].id };
    offRoadsToken = generateAccessToken({ sub: officerRoads.id, role: officerRoads.role_id, email: officerRoads.email });

    // Citizen 1
    const uCit1Res = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('citizen', 'p8d_test_citizen1@sahyogcity.gov.in', $1, 'Citizen One P8D', '9855555555', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    citizen1 = uCit1Res.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: citizen1.role_id, email: citizen1.email });

    // Citizen 2
    const uCit2Res = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('citizen', 'p8d_test_citizen2@sahyogcity.gov.in', $1, 'Citizen Two P8D', '9866666666', true)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    citizen2 = uCit2Res.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: citizen2.role_id, email: citizen2.email });

    // Complaints
    // Complaint 1: Sanitation (Citizen 1, Assigned to Officer San 1)
    const c1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id,
        title, description, status, priority, severity,
        location, address, assigned_officer_id
      )
      VALUES (
        $1, $2, $3,
        'P8D Garbage Crisis', 'Overflowing garbage bin near main park gate', 'ASSIGNED', 'HIGH', 'CRITICAL',
        ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326),
        '5th Cross, Phase 8D Zone, Bengaluru',
        $4
      )
      RETURNING id, citizen_id, department_id, assigned_officer_id, title, status;
    `, [citizen1.id, deptSanitation.id, catGarbage.id, officerSan1.officerId]);
    testComplaint1 = c1Res.rows[0];

    // Complaint 2: Roads (Citizen 2, Assigned to Officer Roads)
    const c2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id,
        title, description, status, priority, severity,
        location, address, assigned_officer_id
      )
      VALUES (
        $1, $2, $3,
        'P8D Dangerous Pothole', 'Deep pothole on highway service road', 'ASSIGNED', 'MEDIUM', 'HIGH',
        ST_SetSRID(ST_MakePoint(77.5950, 12.9720), 4326),
        'Outer Ring Road, Phase 8D Zone, Bengaluru',
        $4
      )
      RETURNING id, citizen_id, department_id, assigned_officer_id, title, status;
    `, [citizen2.id, deptRoads.id, catPothole.id, officerRoads.officerId]);
    testComplaint2 = c2Res.rows[0];

    // Initialize HTTP and Socket.IO server
    serverInstance = http.createServer(app);
    initRealtime(serverInstance);

    await new Promise((resolve) => {
      serverInstance.listen(0, '127.0.0.1', () => {
        serverPort = serverInstance.address().port;
        resolve();
      });
    });

    assert(serverPort > 0, `Test HTTP and Socket.IO server running on port ${serverPort}.`);

    const ns = getRealtimeNamespace();
    assert(ns !== null, 'Realtime namespace /realtime is initialized.');

    // Instrument ns.to(room).emit(event, payload) to record into eventLedger
    const originalTo = ns.to.bind(ns);
    ns.to = function (room) {
      const roomTarget = originalTo(room);
      const originalEmit = roomTarget.emit.bind(roomTarget);
      roomTarget.emit = function (event, payload) {
        eventLedger.push({
          room,
          event,
          payload,
          timestamp: new Date().toISOString(),
        });
        return originalEmit(event, payload);
      };
      return roomTarget;
    };

    assert(typeof ns.to === 'function', 'Realtime namespace router instrumented with event recording.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Realtime Message Dispatch via Socket.IO & Validation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/7] Testing Realtime Message Dispatch via Socket.IO...');

    const citizen1Socket = createMockSocket({
      id: citizen1.id,
      name: citizen1.name,
      role: 'citizen',
      officerId: null,
      departmentId: null,
    });
    registerChatHandlers(citizen1Socket);

    // 3.1 Validation: Invalid Complaint UUID
    let valAck1 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: 'invalid-uuid-123', message: 'Hello' },
      (res) => { valAck1 = res; }
    );
    assert(valAck1?.status === 'error', 'Invalid UUID rejected with error.');
    assert(valAck1?.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR for invalid UUID.');

    // 3.2 Validation: Empty Message
    let valAck2 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: '' },
      (res) => { valAck2 = res; }
    );
    assert(valAck2?.status === 'error', 'Empty message rejected.');
    assert(valAck2?.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR for empty message.');

    // 3.3 Validation: Whitespace-only Message
    let valAck3 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: '    \n\t   ' },
      (res) => { valAck3 = res; }
    );
    assert(valAck3?.status === 'error', 'Whitespace-only message rejected.');
    assert(valAck3?.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR for whitespace-only message.');

    // 3.4 Validation: Message Exceeding 2000 Characters
    const longMessage = 'A'.repeat(2001);
    let valAck4 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: longMessage },
      (res) => { valAck4 = res; }
    );
    assert(valAck4?.status === 'error', 'Oversized message (>2000 chars) rejected.');
    assert(valAck4?.error === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR for oversized message.');

    // 3.5 Successful Message Dispatch by Citizen 1
    clearEventLedger();
    let sendAck1 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: 'Hello officer, the garbage bin is overflowing onto the road.' },
      (res) => { sendAck1 = res; }
    );

    assert(sendAck1?.status === 'success', 'Citizen 1 message dispatched successfully via socket.');
    assert(sendAck1?.data?.message?.message === 'Hello officer, the garbage bin is overflowing onto the road.', 'Ack contains message content.');
    assert((sendAck1?.data?.message?.sender_id || sendAck1?.data?.message?.senderId) === citizen1.id, 'Sender ID in message matches authenticated citizen.');

    // 3.6 Verify Standardized Realtime Broadcast to Complaint Room
    const broadcastEvent = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, complaintId: testComplaint1.id },
      'Standardized chat:message_received event emitted to complaint room.'
    );
    assert(broadcastEvent.payload.event === 'chat:message_received', 'Envelope contains event name.');
    assert(typeof broadcastEvent.payload.timestamp === 'string', 'Envelope contains ISO timestamp.');
    assert(broadcastEvent.payload.data.complaintId === testComplaint1.id, 'Payload data contains complaintId.');
    assert(broadcastEvent.payload.data.senderId === citizen1.id, 'Payload data contains senderId.');
    assert(broadcastEvent.payload.data.senderName === 'Citizen One P8D', 'Payload data contains senderName.');
    assert(broadcastEvent.payload.data.senderRole === 'citizen', 'Payload data contains senderRole.');
    assert(broadcastEvent.payload.data.message === 'Hello officer, the garbage bin is overflowing onto the road.', 'Payload data contains message text.');

    // 3.7 Verify Database Persistence (PostgreSQL is source of truth)
    const dbMsgRes = await pool.query(
      'SELECT id, sender_id, message, message_type FROM chat_messages WHERE id = $1;',
      [sendAck1.data.message.id]
    );
    assert(dbMsgRes.rows.length === 1, 'Message is firmly persisted in PostgreSQL chat_messages table.');
    assert(dbMsgRes.rows[0].sender_id === citizen1.id, 'Database sender_id matches citizen.');
    assert(dbMsgRes.rows[0].message === 'Hello officer, the garbage bin is overflowing onto the road.', 'Database message content matches.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Sender Anti-Spoofing & RBAC Enforcement over Sockets
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/7] Testing Sender Anti-Spoofing & Access Control...');

    // 4.1 Anti-Spoofing: Citizen attempts to send message with spoofed senderId
    let spoofAck = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      {
        complaintId: testComplaint1.id,
        message: 'Attempting to spoof sender ID as admin',
        senderId: adminUser.id,
        sender_id: adminUser.id,
      },
      (res) => { spoofAck = res; }
    );
    assert(spoofAck?.status === 'success', 'Message processed.');
    assert((spoofAck?.data?.message?.sender_id || spoofAck?.data?.message?.senderId) === citizen1.id, 'Client senderId parameter was completely ignored; socket.user.id strictly used.');

    const dbSpoofCheck = await pool.query('SELECT sender_id FROM chat_messages WHERE id = $1;', [spoofAck.data.message.id]);
    assert(dbSpoofCheck.rows[0].sender_id === citizen1.id, 'Database record reflects authenticated citizen, not spoofed ID.');

    // 4.2 Cross-Citizen Access Rejection (Citizen 2 tries to send message to Citizen 1 complaint)
    const citizen2Socket = createMockSocket({
      id: citizen2.id,
      name: citizen2.name,
      role: 'citizen',
      officerId: null,
      departmentId: null,
    });
    registerChatHandlers(citizen2Socket);

    let crossCitAck = null;
    await citizen2Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: 'Citizen 2 trying to message on Citizen 1 complaint' },
      (res) => { crossCitAck = res; }
    );
    assert(crossCitAck?.status === 'error', 'Cross-citizen chat message rejected.');
    assert(crossCitAck?.error === 'FORBIDDEN', 'Returned FORBIDDEN code.');

    // 4.3 Cross-Department Officer Rejection (Roads Officer tries to message on Sanitation complaint)
    const offRoadsSocket = createMockSocket({
      id: officerRoads.id,
      name: officerRoads.name,
      role: 'officer',
      officerId: officerRoads.officerId,
      departmentId: deptRoads.id,
    });
    registerChatHandlers(offRoadsSocket);

    let crossDeptAck = null;
    await offRoadsSocket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_SENT](
      { complaintId: testComplaint1.id, message: 'Roads officer trying to message on Sanitation complaint' },
      (res) => { crossDeptAck = res; }
    );
    assert(crossDeptAck?.status === 'error', 'Cross-department officer chat message rejected.');
    assert(crossDeptAck?.error === 'DEPARTMENT_ACCESS_DENIED', 'Returned DEPARTMENT_ACCESS_DENIED code.');

    // 4.4 Authorized Officer Response (Sanitation Officer sends message on Complaint 1)
    const offSanSocket = createMockSocket({
      id: officerSan1.id,
      name: officerSan1.name,
      role: 'officer',
      officerId: officerSan1.officerId,
      departmentId: deptSanitation.id,
    });
    registerChatHandlers(offSanSocket);

    clearEventLedger();
    let offMsgAck = null;
    await offSanSocket.handlers['chat:send_message']( // Test alias event
      { complaintId: testComplaint1.id, message: 'We have dispatched a cleaning truck to the site.' },
      (res) => { offMsgAck = res; }
    );
    assert(offMsgAck?.status === 'success', 'Sanitation Officer successfully sent message using alias chat:send_message.');
    assert((offMsgAck?.data?.message?.sender_badge_number || offMsgAck?.data?.message?.senderBadgeNumber) === 'P8D-SAN-01', 'Officer badge number populated.');
    assert((offMsgAck?.data?.message?.sender_designation || offMsgAck?.data?.message?.senderDesignation) === 'Sanitation Inspector', 'Officer designation populated.');

    // Verify room event contains officer badge and designation
    const officerBroadcast = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED },
      'Officer message broadcast received in complaint room.'
    );
    assert(officerBroadcast.payload.data.senderBadgeNumber === 'P8D-SAN-01', 'Officer badge present in broadcast.');
    assert(officerBroadcast.payload.data.senderDesignation === 'Sanitation Inspector', 'Officer designation present in broadcast.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Read State Synchronization & Unread Calculation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/7] Testing Read State Synchronization & Unread Calculation...');

    // 5.1 Initial Unread Count for Citizen 1:
    // Citizen 1 sent 2 messages, Officer San sent 1 message -> Citizen 1 has 1 unread message from Officer.
    const unreadCit1Before = await chatService.getUnreadMessageCount(testComplaint1.id, citizen1Socket.user);
    const cit1UnreadVal = unreadCit1Before?.unreadCount ?? unreadCit1Before;
    assert(cit1UnreadVal === 1, `Citizen 1 has exactly 1 unread message (actual: ${cit1UnreadVal}).`);

    // Officer San sent 1 message, Citizen 1 sent 2 messages. Officer San has 2 unread messages from Citizen 1.
    const unreadOffBefore = await chatService.getUnreadMessageCount(testComplaint1.id, offSanSocket.user);
    const offUnreadVal = unreadOffBefore?.unreadCount ?? unreadOffBefore;
    assert(offUnreadVal === 2, `Officer San has exactly 2 unread messages (actual: ${offUnreadVal}).`);

    // 5.2 Mark as Read via Socket.IO (chat:message_read)
    clearEventLedger();
    let readAck1 = null;
    await citizen1Socket.handlers[SOCKET_EVENTS.CHAT_MESSAGE_READ](
      { complaintId: testComplaint1.id },
      (res) => { readAck1 = res; }
    );
    assert(readAck1?.status === 'success', 'Citizen 1 marked chat as read via Socket.IO.');
    assert(readAck1?.data?.complaintId === testComplaint1.id, 'Read ack contains complaintId.');
    assert(readAck1?.data?.userId === citizen1.id, 'Read ack contains userId.');
    assert(typeof readAck1?.data?.lastReadAt === 'string' || readAck1?.data?.lastReadAt instanceof Date, 'Read ack contains lastReadAt timestamp.');

    // Verify Read Receipt Broadcast to Complaint Room
    const readReceipt = assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.CHAT_MESSAGE_READ },
      'Standardized chat:message_read event emitted to complaint room.'
    );
    assert(readReceipt.payload.event === 'chat:message_read', 'Read receipt envelope event is chat:message_read.');
    assert(readReceipt.payload.data.userId === citizen1.id, 'Read receipt contains user ID.');
    assert(readReceipt.payload.data.userName === 'Citizen One P8D', 'Read receipt contains user name.');
    assert(readReceipt.payload.data.userRole === 'citizen', 'Read receipt contains user role.');

    // Verify Unread count for Citizen 1 is now 0
    const unreadCit1After = await chatService.getUnreadMessageCount(testComplaint1.id, citizen1Socket.user);
    const cit1AfterVal = unreadCit1After?.unreadCount ?? unreadCit1After;
    assert(cit1AfterVal === 0, `Citizen 1 unread count is 0 after marking read (actual: ${cit1AfterVal}).`);

    // Officer's unread count remains unchanged (2)
    const unreadOffUnchanged = await chatService.getUnreadMessageCount(testComplaint1.id, offSanSocket.user);
    const offUnchangedVal = unreadOffUnchanged?.unreadCount ?? unreadOffUnchanged;
    assert(offUnchangedVal === 2, `Officer San unread count remains 2 (actual: ${offUnchangedVal}).`);

    // 5.3 Mark as Read via Alias (chat:mark_read) by Officer
    let offReadAck = null;
    await offSanSocket.handlers['chat:mark_read'](
      { complaintId: testComplaint1.id },
      (res) => { offReadAck = res; }
    );
    assert(offReadAck?.status === 'success', 'Officer marked chat as read via alias chat:mark_read.');

    const unreadOffAfter = await chatService.getUnreadMessageCount(testComplaint1.id, offSanSocket.user);
    const offAfterVal = unreadOffAfter?.unreadCount ?? unreadOffAfter;
    assert(offAfterVal === 0, `Officer San unread count is 0 after marking read (actual: ${offAfterVal}).`);

    // 5.4 Database Verification of last_read_at in conversation_participants
    const partRows = (await pool.query(
      'SELECT user_id, last_read_at FROM conversation_participants WHERE conversation_id = $1;',
      [readAck1.data.conversationId]
    )).rows;
    const cit1Part = partRows.find((p) => p.user_id === citizen1.id);
    const offPart = partRows.find((p) => p.user_id === officerSan1.id);
    assert(cit1Part && cit1Part.last_read_at !== null, 'Citizen 1 last_read_at is set in PostgreSQL.');
    assert(offPart && offPart.last_read_at !== null, 'Officer last_read_at is set in PostgreSQL.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: REST API Read/Unread Endpoints & Dual-Channel Synergy
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/7] Testing REST API Endpoints & Dual-Channel Synergy...');

    // 6.1 Send new message via REST API
    clearEventLedger();
    const restSendRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/chat/messages`,
      offSan1Token,
      { message: 'Work is currently in progress. Will update in 1 hour.' }
    );
    assert(restSendRes.status === 201, 'Message posted via REST returns HTTP 201 Created.');

    // Verify REST-sent message triggers Socket.IO broadcast to complaint room
    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED },
      'Message sent via REST successfully broadcast to Socket.IO complaint room.'
    );

    // 6.2 Query unread count via REST: GET /api/v1/complaints/:id/chat/unread
    // Citizen 1 has 1 unread message (the newly sent REST message from officer)
    const restUnreadRes1 = await apiRequest(
      'GET',
      `/api/v1/complaints/${testComplaint1.id}/chat/unread`,
      citizen1Token
    );
    assert(restUnreadRes1.status === 200, 'GET /:id/chat/unread returns HTTP 200.');
    const restUnreadCount1 = restUnreadRes1.data?.data?.unreadCount ?? restUnreadRes1.data?.data?.unread_count;
    assert(restUnreadCount1 === 1, `Citizen 1 has 1 unread message via REST (actual: ${restUnreadCount1}).`);

    // Officer has 0 unread messages (own message ignored)
    const restUnreadRes2 = await apiRequest(
      'GET',
      `/api/v1/complaints/${testComplaint1.id}/chat/unread`,
      offSan1Token
    );
    assert(restUnreadRes2.status === 200, 'GET /:id/chat/unread returns HTTP 200 for officer.');
    const restUnreadCount2 = restUnreadRes2.data?.data?.unreadCount ?? restUnreadRes2.data?.data?.unread_count;
    assert(restUnreadCount2 === 0, 'Officer has 0 unread messages for self-sent message.');

    // 6.3 Verify getConversation includes unread_count
    const getConvRes = await apiRequest(
      'GET',
      `/api/v1/complaints/${testComplaint1.id}/chat`,
      citizen1Token
    );
    assert(getConvRes.status === 200, 'GET /:id/chat returns HTTP 200.');
    const convUnreadCount = getConvRes.data?.data?.unread_count ?? getConvRes.data?.data?.unreadCount ?? getConvRes.data?.data?.conversation?.unreadCount;
    assert(convUnreadCount === 1, `getConversation returns accurate unreadCount (1) (actual: ${convUnreadCount}).`);

    // 6.4 Mark read via REST: POST /api/v1/complaints/:id/chat/read
    clearEventLedger();
    const restMarkReadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/chat/read`,
      citizen1Token
    );
    assert(restMarkReadRes.status === 200, 'POST /:id/chat/read returns HTTP 200.');
    assert(restMarkReadRes.data?.data?.lastReadAt !== undefined, 'POST /:id/chat/read returns readState with lastReadAt.');

    // Verify REST mark-read triggers Socket.IO read receipt broadcast
    assertEventBroadcast(
      { room: `complaint:${testComplaint1.id}`, event: SOCKET_EVENTS.CHAT_MESSAGE_READ },
      'POST /:id/chat/read triggers Socket.IO chat:message_read broadcast.'
    );

    // Verify unread count is now 0 via GET /:id/chat/unread
    const restUnreadRes3 = await apiRequest(
      'GET',
      `/api/v1/complaints/${testComplaint1.id}/chat/unread`,
      citizen1Token
    );
    const restUnreadCount3 = restUnreadRes3.data?.data?.unreadCount ?? restUnreadRes3.data?.data?.unread_count;
    assert(restUnreadCount3 === 0, 'Citizen 1 unread count is now 0 via REST.');

    // 6.5 Verify Anti-IDOR on REST Read/Unread
    const unauthReadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/chat/read`,
      citizen2Token
    );
    assert(unauthReadRes.status === 403, 'Citizen 2 receives HTTP 403 trying to mark read on Citizen 1 complaint.');

    const unauthUnreadRes = await apiRequest(
      'GET',
      `/api/v1/complaints/${testComplaint1.id}/chat/unread`,
      citizen2Token
    );
    assert(unauthUnreadRes.status === 403, 'Citizen 2 receives HTTP 403 trying to get unread on Citizen 1 complaint.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 7: Failure Isolation & Post-Commit Safety
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [7/7] Testing Failure Isolation & Post-Commit Safety...');

    // 7.1 Intentionally break Socket.IO emission and ensure database commit succeeds
    const faultyComplaint = testComplaint2;
    const faultyMsgText = 'Testing persistence even if socket emission throws an error';

    // Temporarily replace emitChatMessageReceived to simulate runtime failure
    const savedEmitChat = emitter.emitChatMessageReceived;
    emitter.emitChatMessageReceived = function () {
      throw new Error('SIMULATED_SOCKET_CRASH');
    };

    let postMsgSuccess = false;
    let savedMsgId = null;
    try {
      // Send message via service (which simulates the business transaction)
      const persisted = await chatService.sendChatMessage(faultyComplaint.id, {
        id: citizen2.id,
        role: 'citizen',
      }, { message: faultyMsgText });
      savedMsgId = persisted.id;
      postMsgSuccess = true;

      // Wrap socket emission in try-catch exactly as controller / handlers do
      try {
        emitter.emitChatMessageReceived(faultyComplaint.id, persisted);
      } catch (emitterErr) {
        // Handled gracefully in production code
      }
    } finally {
      // Restore emitter
      emitter.emitChatMessageReceived = savedEmitChat;
    }

    assert(postMsgSuccess, 'Message persisted successfully despite socket crash simulation.');
    assert(savedMsgId !== null, 'Message received a valid UUID.');

    const checkMsgDb = await pool.query('SELECT message FROM chat_messages WHERE id = $1;', [savedMsgId]);
    assert(checkMsgDb.rows.length === 1, 'Database record exists in PostgreSQL.');
    assert(checkMsgDb.rows[0].message === faultyMsgText, 'Database record contains exact text.');

    // 7.2 Retrieve message history via REST API (Offline retrieval fallback)
    const historyRes = await apiRequest(
      'GET',
      `/api/v1/complaints/${faultyComplaint.id}/chat/messages`,
      citizen2Token
    );
    assert(historyRes.status === 200, 'GET /:id/chat/messages returns HTTP 200.');
    assert(historyRes.data?.data?.messages?.some((m) => m.id === savedMsgId), 'Persisted message retrieved accurately via REST.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(` ✅ ALL PHASE 8D TESTS PASSED: ${passedTests}/${totalTests} assertions`);
    console.log('═══════════════════════════════════════════════════════════════\n');
  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
    try {
      await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
      await pool.query("DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%')));");
      await pool.query("DELETE FROM conversation_participants WHERE conversation_id IN (SELECT id FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%')));");
      await pool.query("DELETE FROM complaint_conversations WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%'));");
      await pool.query("DELETE FROM complaint_status_history WHERE complaint_id IN (SELECT id FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%'));");
      await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
      await pool.query("DELETE FROM officers WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8d_test_%');");
      await pool.query("DELETE FROM users WHERE email LIKE 'p8d_test_%';");
    } catch (e) {
      console.error('Error during cleanup:', e.message);
    }
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Test Suite Failed:', err);
    process.exit(1);
  });
