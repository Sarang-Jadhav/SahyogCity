/**
 * SahyogCity Backend — Phase 8A Realtime Infrastructure & Authentication Verification Suite
 *
 * Comprehensive test suite verifying:
 *   1. Centralized Socket.IO Event Constants Definition
 *   2. Socket.IO Handshake Authentication with JWT Access Tokens
 *   3. Token Extraction (auth payload, authorization header, query param)
 *   4. Rejection of Missing, Expired, Malformed, and Tampered Tokens
 *   5. Safe Context Attachment (User ID, Role, Officer ID, Department ID)
 *   6. Account Deactivation Enforcement in Realtime Handshake
 *   7. Server-Controlled Auto-Joined Rooms (user:<id>, department:<id>, role:admin)
 *   8. Authorized Complaint Room Subscription (join:complaint, leave:complaint)
 *   9. Strict RBAC & Ownership Scoping on Complaint Rooms (Citizen, Officer, Head, Admin)
 *  10. Rejection of Unauthorized Room Join Attempts (403 FORBIDDEN / DEPARTMENT_ACCESS_DENIED)
 *  11. Socket.IO Server Initialization & Engine Handshake Integration
 *  12. REST API & Existing Phase 1–7 Compatibility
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
const { socketAuthMiddleware, extractHandshakeToken } = require('../../src/realtime/socketAuth');
const { registerRoomHandlers } = require('../../src/realtime/roomHandlers');
const { initRealtime } = require('../../src/realtime');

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

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 8A Realtime Infrastructure Test Suite     ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan1, officerRoads, citizen1, citizen2, deactivatedCitizen;
  let adminToken, headSanToken, offSanToken, offRoadsToken, citizen1Token, citizen2Token, deactToken;
  let deptSanitation, deptRoads, catGarbage, catPothole;
  let compSanitation, compRoads;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Event Constants & Architecture Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying Socket.IO Event Constants Definition...');

    assert(SOCKET_EVENTS !== undefined, 'SOCKET_EVENTS object is defined.');
    assert(SOCKET_EVENTS.CONNECT === 'connect', 'CONNECT event is defined.');
    assert(SOCKET_EVENTS.DISCONNECT === 'disconnect', 'DISCONNECT event is defined.');
    assert(SOCKET_EVENTS.AUTHENTICATED === 'authenticated', 'AUTHENTICATED event is defined.');
    assert(SOCKET_EVENTS.ERROR === 'error', 'ERROR event is defined.');
    assert(SOCKET_EVENTS.ROOM_JOIN_COMPLAINT === 'join:complaint', 'ROOM_JOIN_COMPLAINT event is join:complaint.');
    assert(SOCKET_EVENTS.ROOM_LEAVE_COMPLAINT === 'leave:complaint', 'ROOM_LEAVE_COMPLAINT event is leave:complaint.');
    assert(SOCKET_EVENTS.ROOM_JOINED === 'room:joined', 'ROOM_JOINED event is room:joined.');
    assert(SOCKET_EVENTS.ROOM_LEFT === 'room:left', 'ROOM_LEFT event is room:left.');
    assert(SOCKET_EVENTS.NOTIFICATION_NEW === 'notification:new', 'NOTIFICATION_NEW event is reserved.');
    assert(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED === 'complaint:status_changed', 'COMPLAINT_STATUS_CHANGED event is reserved.');
    assert(SOCKET_EVENTS.COMPLAINT_RESOLVED === 'complaint:resolved', 'COMPLAINT_RESOLVED event is reserved.');
    assert(SOCKET_EVENTS.COMPLAINT_CLOSED === 'complaint:closed', 'COMPLAINT_CLOSED event is reserved.');
    assert(SOCKET_EVENTS.COMPLAINT_REOPENED === 'complaint:reopened', 'COMPLAINT_REOPENED event is reserved.');
    assert(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED === 'chat:message_received', 'CHAT_MESSAGE_RECEIVED event is reserved.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Provisioning Phase 8A Test Fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());

    // Clean old test records
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8a_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p8a_test_%';");

    // Departments
    const dSanRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('P8A Sanitation', 'P8A_SAN', 'Sanitation dept for Phase 8A')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = dSanRes.rows[0];

    const dRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('P8A Roads', 'P8A_ROADS', 'Roads dept for Phase 8A')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = dRoadsRes.rows[0];

    // Categories
    const cGarbageRes = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('P8A Garbage', 'P8A_GARBAGE', '${deptSanitation.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catGarbage = cGarbageRes.rows[0];

    const cPotholeRes = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('P8A Pothole', 'P8A_POTHOLE', '${deptRoads.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catPothole = cPotholeRes.rows[0];

    // Admin
    const uAdmin = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Admin', 'p8a_test_admin@sahyogcity.test', '${pwdHash}', 'admin')
      RETURNING id, name, email, role_id;
    `);
    adminUser = uAdmin.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: 'admin', email: adminUser.email });

    // Head Sanitation
    const uHead = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Head San', 'p8a_test_head@sahyogcity.test', '${pwdHash}', 'department_head')
      RETURNING id, name, email, role_id;
    `);
    headSanitation = uHead.rows[0];
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: 'department_head', email: headSanitation.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${headSanitation.id}', '${deptSanitation.id}', 'P8A-HEAD-SAN', 'Director', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id;
    `);

    // Officer San 1
    const uOffSan = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Officer San', 'p8a_test_offsan@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUserSan = uOffSan.rows[0];
    offSanToken = generateAccessToken({ sub: offUserSan.id, role: 'officer', email: offUserSan.email });
    const offSanRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${offUserSan.id}', '${deptSanitation.id}', 'P8A-OFF-SAN', 'Inspector', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id
      RETURNING id, user_id, department_id;
    `);
    officerSan1 = offSanRes.rows[0];

    // Officer Roads
    const uOffRoads = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Officer Roads', 'p8a_test_offroads@sahyogcity.test', '${pwdHash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const offUserRoads = uOffRoads.rows[0];
    offRoadsToken = generateAccessToken({ sub: offUserRoads.id, role: 'officer', email: offUserRoads.email });
    const offRoadsRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
      VALUES ('${offUserRoads.id}', '${deptRoads.id}', 'P8A-OFF-ROADS', 'Engineer', true)
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id
      RETURNING id, user_id, department_id;
    `);
    officerRoads = offRoadsRes.rows[0];

    // Citizen 1 (Owner)
    const uCit1 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Citizen 1', 'p8a_test_cit1@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen1 = uCit1.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email });

    // Citizen 2 (Non-owner)
    const uCit2 = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('P8A Citizen 2', 'p8a_test_cit2@sahyogcity.test', '${pwdHash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen2 = uCit2.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: 'citizen', email: citizen2.email });

    // Deactivated Citizen
    const uDeact = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id, is_active)
      VALUES ('P8A Deactivated', 'p8a_test_deact@sahyogcity.test', '${pwdHash}', 'citizen', false)
      RETURNING id, name, email, role_id;
    `);
    deactivatedCitizen = uDeact.rows[0];
    deactToken = generateAccessToken({ sub: deactivatedCitizen.id, role: 'citizen', email: deactivatedCitizen.email });

    // Test Complaint 1 (Sanitation, Citizen 1)
    const comp1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, assigned_officer_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', '${officerSan1.id}',
        'P8A Overflowing Dumpster', 'Sanitation issue', 'Market Street', 'IN_PROGRESS', 'HIGH', 'HIGH'
      ) RETURNING id, citizen_id, department_id, assigned_officer_id;
    `);
    compSanitation = comp1Res.rows[0];

    // Test Complaint 2 (Roads, Citizen 2)
    const comp2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, assigned_officer_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen2.id}', '${catPothole.id}', '${deptRoads.id}', '${officerRoads.id}',
        'P8A Road Damage', 'Deep pothole', 'Highway 10', 'ASSIGNED', 'CRITICAL', 'CRITICAL'
      ) RETURNING id, citizen_id, department_id, assigned_officer_id;
    `);
    compRoads = comp2Res.rows[0];

    assert(compSanitation && compRoads, 'Phase 8A test fixtures created successfully.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Token Extraction Utilities
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Handshake Token Extraction...');

    const tokenFromAuth = extractHandshakeToken({ auth: { token: 'sample.jwt.token' } });
    assert(tokenFromAuth === 'sample.jwt.token', 'Extracted token from handshake.auth.token.');

    const tokenFromBearerAuth = extractHandshakeToken({ auth: { token: 'Bearer sample.bearer.token' } });
    assert(tokenFromBearerAuth === 'sample.bearer.token', 'Extracted token from Bearer auth.');

    const tokenFromHeader = extractHandshakeToken({ headers: { authorization: 'Bearer header.token.val' } });
    assert(tokenFromHeader === 'header.token.val', 'Extracted token from headers.authorization.');

    const tokenFromQuery = extractHandshakeToken({ query: { token: 'query.token.val' } });
    assert(tokenFromQuery === 'query.token.val', 'Extracted token from query.token.');

    const tokenMissing = extractHandshakeToken({});
    assert(tokenMissing === null, 'Returns null when token is missing.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Socket.IO Authentication Middleware (socketAuthMiddleware)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Socket.IO Authentication Middleware...');

    // 4.1 Missing Token
    let authErr1 = null;
    const socketMock1 = { handshake: {} };
    await socketAuthMiddleware(socketMock1, (err) => { authErr1 = err; });
    assert(authErr1 !== null, 'Missing token is rejected.');
    assert(authErr1.data?.error === 'UNAUTHORIZED', 'Missing token returns UNAUTHORIZED code.');

    // 4.2 Malformed Token
    let authErr2 = null;
    const socketMock2 = { handshake: { auth: { token: 'not-a-valid-jwt-string' } } };
    await socketAuthMiddleware(socketMock2, (err) => { authErr2 = err; });
    assert(authErr2 !== null, 'Malformed token is rejected.');
    assert(authErr2.data?.error === 'INVALID_TOKEN', 'Malformed token returns INVALID_TOKEN code.');

    // 4.3 Expired Token
    let authErr3 = null;
    const expiredToken = generateAccessToken({ sub: citizen1.id, role: 'citizen', email: citizen1.email }, { expiresIn: '-1s' });
    const socketMock3 = { handshake: { auth: { token: expiredToken } } };
    await socketAuthMiddleware(socketMock3, (err) => { authErr3 = err; });
    assert(authErr3 !== null, 'Expired token is rejected.');
    assert(authErr3.data?.error === 'TOKEN_EXPIRED', 'Expired token returns TOKEN_EXPIRED code.');

    // 4.4 Tampered Signature
    let authErr4 = null;
    const tamperedToken = citizen1Token.slice(0, -6) + 'abcdef';
    const socketMock4 = { handshake: { auth: { token: tamperedToken } } };
    await socketAuthMiddleware(socketMock4, (err) => { authErr4 = err; });
    assert(authErr4 !== null, 'Tampered token signature is rejected.');
    assert(authErr4.data?.error === 'INVALID_TOKEN', 'Tampered token returns INVALID_TOKEN code.');

    // 4.5 Deactivated User Account
    let authErr5 = null;
    const socketMock5 = { handshake: { auth: { token: deactToken } } };
    await socketAuthMiddleware(socketMock5, (err) => { authErr5 = err; });
    assert(authErr5 !== null, 'Deactivated account token is rejected.');
    assert(authErr5.data?.error === 'ACCOUNT_DEACTIVATED', 'Deactivated account returns ACCOUNT_DEACTIVATED code.');

    // 4.6 Valid Citizen Authentication
    let authErr6 = null;
    const citizenSocket = { handshake: { auth: { token: citizen1Token } } };
    await socketAuthMiddleware(citizenSocket, (err) => { authErr6 = err; });
    assert(authErr6 === undefined, 'Valid citizen connection accepted.');
    assert(citizenSocket.user.id === citizen1.id, 'Citizen socket context has matching user ID.');
    assert(citizenSocket.user.role === 'citizen', 'Citizen socket context has role "citizen".');
    assert(citizenSocket.user.officerId === null, 'Citizen socket context has null officerId.');
    assert(citizenSocket.user.departmentId === null, 'Citizen socket context has null departmentId.');

    // 4.7 Valid Officer Authentication
    let authErr7 = null;
    const officerSocket = { handshake: { auth: { token: offSanToken } } };
    await socketAuthMiddleware(officerSocket, (err) => { authErr7 = err; });
    assert(authErr7 === undefined, 'Valid officer connection accepted.');
    assert(officerSocket.user.id === offUserSan.id, 'Officer socket context has matching user ID.');
    assert(officerSocket.user.role === 'officer', 'Officer socket context has role "officer".');
    assert(officerSocket.user.officerId === officerSan1.id, 'Officer socket context has resolved officerId.');
    assert(officerSocket.user.departmentId === deptSanitation.id, 'Officer socket context has resolved departmentId.');

    // 4.8 Valid Department Head Authentication
    let authErr8 = null;
    const headSocket = { handshake: { auth: { token: headSanToken } } };
    await socketAuthMiddleware(headSocket, (err) => { authErr8 = err; });
    assert(authErr8 === undefined, 'Valid Department Head connection accepted.');
    assert(headSocket.user.role === 'department_head', 'Department Head socket context has role "department_head".');
    assert(headSocket.user.departmentId === deptSanitation.id, 'Department Head socket context has resolved departmentId.');

    // 4.9 Valid Admin Authentication
    let authErr9 = null;
    const adminSocket = { handshake: { auth: { token: adminToken } } };
    await socketAuthMiddleware(adminSocket, (err) => { authErr9 = err; });
    assert(authErr9 === undefined, 'Valid Admin connection accepted.');
    assert(adminSocket.user.role === 'admin', 'Admin socket context has role "admin".');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Authorized Room Management & RBAC
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Authorized Room Management & Scoping...');

    function createMockSocket(userContext) {
      const rooms = new Set();
      const handlers = {};
      const emittedEvents = [];

      return {
        user: userContext,
        rooms,
        join: (room) => rooms.add(room),
        leave: (room) => rooms.delete(room),
        on: (event, fn) => { handlers[event] = fn; },
        emit: (event, data) => { emittedEvents.push({ event, data }); },
        handlers,
        emittedEvents,
      };
    }

    // 5.1 Auto-Joined User Rooms
    const mockCitizenSocket = createMockSocket(citizenSocket.user);
    registerRoomHandlers(mockCitizenSocket);
    assert(mockCitizenSocket.rooms.has(`user:${citizen1.id}`), 'Citizen socket auto-joined private user room.');
    assert(!mockCitizenSocket.rooms.has('role:admin'), 'Citizen socket did not join admin room.');

    const mockHeadSocket = createMockSocket(headSocket.user);
    registerRoomHandlers(mockHeadSocket);
    assert(mockHeadSocket.rooms.has(`user:${headSanitation.id}`), 'Head socket auto-joined user room.');
    assert(mockHeadSocket.rooms.has(`department:${deptSanitation.id}`), 'Head socket auto-joined department room.');

    const mockAdminSocket = createMockSocket(adminSocket.user);
    registerRoomHandlers(mockAdminSocket);
    assert(mockAdminSocket.rooms.has('role:admin'), 'Admin socket auto-joined role:admin room.');

    // 5.2 Invalid Complaint UUID
    let joinAck1 = null;
    await mockCitizenSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT]('not-a-uuid', (res) => { joinAck1 = res; });
    assert(joinAck1?.status === 'error', 'Invalid UUID rejected.');
    assert(joinAck1?.error === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code for invalid UUID.');

    // 5.3 Citizen 1 joins OWN complaint room -> Allowed
    let joinAck2 = null;
    await mockCitizenSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compSanitation.id, (res) => { joinAck2 = res; });
    assert(joinAck2?.status === 'success', 'Citizen 1 successfully joined own complaint room.');
    assert(mockCitizenSocket.rooms.has(`complaint:${compSanitation.id}`), 'Citizen 1 socket added to complaint room.');

    // 5.4 Citizen 1 joins Citizen 2's complaint room -> Denied (403 FORBIDDEN)
    let joinAck3 = null;
    await mockCitizenSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compRoads.id, (res) => { joinAck3 = res; });
    assert(joinAck3?.status === 'error', 'Citizen 1 denied access to Citizen 2 complaint room.');
    assert(joinAck3?.error === 'FORBIDDEN', 'Returned FORBIDDEN code.');
    assert(!mockCitizenSocket.rooms.has(`complaint:${compRoads.id}`), 'Citizen 1 socket NOT added to unauthorized room.');

    // 5.5 Officer San joins Sanitation complaint room -> Allowed
    const mockOffSanSocket = createMockSocket(officerSocket.user);
    registerRoomHandlers(mockOffSanSocket);
    let joinAck4 = null;
    await mockOffSanSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compSanitation.id, (res) => { joinAck4 = res; });
    assert(joinAck4?.status === 'success', 'Sanitation Officer joined Sanitation complaint room.');
    assert(mockOffSanSocket.rooms.has(`complaint:${compSanitation.id}`), 'Sanitation Officer added to complaint room.');

    // 5.6 Officer San joins Roads complaint room -> Denied (DEPARTMENT_ACCESS_DENIED)
    let joinAck5 = null;
    await mockOffSanSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compRoads.id, (res) => { joinAck5 = res; });
    assert(joinAck5?.status === 'error', 'Sanitation Officer denied access to Roads complaint room.');
    assert(joinAck5?.error === 'DEPARTMENT_ACCESS_DENIED', 'Returned DEPARTMENT_ACCESS_DENIED code.');
    assert(!mockOffSanSocket.rooms.has(`complaint:${compRoads.id}`), 'Officer socket NOT added to other department room.');

    // 5.7 Admin joins any complaint room -> Allowed
    let joinAck6 = null;
    await mockAdminSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compSanitation.id, (res) => { joinAck6 = res; });
    assert(joinAck6?.status === 'success', 'Admin joined Sanitation complaint room.');

    let joinAck7 = null;
    await mockAdminSocket.handlers[SOCKET_EVENTS.ROOM_JOIN_COMPLAINT](compRoads.id, (res) => { joinAck7 = res; });
    assert(joinAck7?.status === 'success', 'Admin joined Roads complaint room.');

    // 5.8 Leave Complaint Room
    let leaveAck = null;
    await mockAdminSocket.handlers[SOCKET_EVENTS.ROOM_LEAVE_COMPLAINT](compRoads.id, (res) => { leaveAck = res; });
    assert(leaveAck?.status === 'success', 'Leave complaint room acknowledged.');
    assert(!mockAdminSocket.rooms.has(`complaint:${compRoads.id}`), 'Socket successfully removed from complaint room.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Socket.IO Server Engine & HTTP Compatibility
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Testing Server Initialization & Compatibility...');

    const testHttpServer = http.createServer(app);
    const { io, realtimeNamespace } = initRealtime(testHttpServer);

    assert(io !== null, 'Socket.IO root server initialized.');
    assert(realtimeNamespace !== null, 'Socket.IO /realtime namespace initialized.');
    assert(realtimeNamespace.name === '/realtime', 'Namespace name is /realtime.');

    // Verify REST API remains intact
    await new Promise((resolve) => {
      testHttpServer.listen(0, '127.0.0.1', () => {
        serverPort = testHttpServer.address().port;
        resolve();
      });
    });

    const healthRes = await fetch(`http://127.0.0.1:${serverPort}/api/v1/health`);
    assert(healthRes.status === 200, 'REST API health endpoint responds with HTTP 200 OK.');

    const restAuthRes = await fetch(`http://127.0.0.1:${serverPort}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${citizen1Token}` },
    });
    assert(restAuthRes.status === 200, 'REST API authenticated route responds with HTTP 200 OK.');

    testHttpServer.close();

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(` ✅ ALL PHASE 8A TESTS PASSED: ${passedTests}/${totalTests} assertions`);
    console.log('═══════════════════════════════════════════════════════════════\n');
  } finally {
    try {
      await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8a_test_%');");
      await pool.query("DELETE FROM users WHERE email LIKE 'p8a_test_%';");
      await pool.query("DELETE FROM categories WHERE code LIKE 'P8A_%';");
      await pool.query("DELETE FROM departments WHERE code LIKE 'P8A_%';");
    } catch (_) {}
  }
}

async function main() {
  try {
    await runTests();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Phase 8A Test execution encountered an error:', err);
    process.exit(1);
  }
}

main();
