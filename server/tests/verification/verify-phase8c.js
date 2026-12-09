/**
 * SahyogCity Backend — Phase 8C Chat Database & REST APIs Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Database Migration 009 (complaint_conversations, conversation_participants, chat_messages)
 *   2. Database Constraints (UNIQUE per complaint, UNIQUE participant, message length check)
 *   3. Conversation Creation & Retrieval (GET / POST /api/v1/complaints/:id/chat)
 *   4. Automatic Participant Enrollment (Citizen, Assigned Officer, Dept Head / Admin)
 *   5. Secure Message Posting (POST /api/v1/complaints/:id/chat/messages)
 *   6. Sender Identity Integrity (Guaranteed req.user.id, anti-spoofing)
 *   7. Message Content Validation (Empty, whitespace, length bounds)
 *   8. Deterministic Paginated History (GET /api/v1/complaints/:id/chat/messages)
 *   9. Strict Scoped Authorization & Anti-IDOR (No cross-citizen / cross-department leakage)
 *  10. Conversation & Message Lifecycle Edge Cases
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const chatService = require('../../src/services/chatService');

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
  console.log('  SahyogCity — Phase 8C Chat Database & REST APIs Test Suite   ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();

  let adminUser, headSanitation, officerSan1, officerSan2, officerRoads, citizen1, citizen2;
  let adminToken, headSanToken, offSan1Token, offSan2Token, offRoadsToken, citizen1Token, citizen2Token;
  let deptSanitation, deptRoads, catGarbage, catPothole;
  let testComplaint1, testComplaint2;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Schema & Migration 009 Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying Migration 009 & Database Schema...');

    const migRes = await pool.query(
      "SELECT version FROM schema_migrations WHERE version = '009_create_chat_tables';"
    );
    assert(migRes.rows.length === 1, 'Migration 009 is recorded in schema_migrations.');

    // 1.1 complaint_conversations table
    const convCols = (await pool.query(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'complaint_conversations';"
    )).rows.map((r) => r.column_name);

    assert(convCols.includes('id'), 'complaint_conversations has "id" column.');
    assert(convCols.includes('complaint_id'), 'complaint_conversations has "complaint_id" column.');
    assert(convCols.includes('title'), 'complaint_conversations has "title" column.');
    assert(convCols.includes('is_active'), 'complaint_conversations has "is_active" column.');
    assert(convCols.includes('created_at'), 'complaint_conversations has "created_at" column.');
    assert(convCols.includes('updated_at'), 'complaint_conversations has "updated_at" column.');

    // 1.2 conversation_participants table
    const partCols = (await pool.query(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'conversation_participants';"
    )).rows.map((r) => r.column_name);

    assert(partCols.includes('id'), 'conversation_participants has "id" column.');
    assert(partCols.includes('conversation_id'), 'conversation_participants has "conversation_id" column.');
    assert(partCols.includes('user_id'), 'conversation_participants has "user_id" column.');
    assert(partCols.includes('role'), 'conversation_participants has "role" column.');
    assert(partCols.includes('joined_at'), 'conversation_participants has "joined_at" column.');
    assert(partCols.includes('last_read_at'), 'conversation_participants has "last_read_at" column.');

    // 1.3 chat_messages table
    const msgCols = (await pool.query(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'chat_messages';"
    )).rows.map((r) => r.column_name);

    assert(msgCols.includes('id'), 'chat_messages has "id" column.');
    assert(msgCols.includes('conversation_id'), 'chat_messages has "conversation_id" column.');
    assert(msgCols.includes('sender_id'), 'chat_messages has "sender_id" column.');
    assert(msgCols.includes('message'), 'chat_messages has "message" column.');
    assert(msgCols.includes('message_type'), 'chat_messages has "message_type" column.');
    assert(msgCols.includes('metadata'), 'chat_messages has "metadata" column.');
    assert(msgCols.includes('created_at'), 'chat_messages has "created_at" column.');
    assert(msgCols.includes('updated_at'), 'chat_messages has "updated_at" column.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Provision Test Fixtures
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Provisioning Phase 8C Test Fixtures in PostgreSQL...');

    const pwdHash = await hashPassword(getTestPassword());

    // Clean old records
    await pool.query("DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p8c_test_%');");
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'p8c_test_%');");
    await pool.query("DELETE FROM users WHERE email LIKE 'p8c_test_%';");

    // Departments
    const dSanRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase8C Sanitation', 'P8C_SAN', 'Sanitation department for Phase 8C')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = dSanRes.rows[0];

    const dRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Phase8C Roads', 'P8C_ROADS', 'Roads department for Phase 8C')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = dRoadsRes.rows[0];

    // Categories
    const cGRes = await pool.query(`
      INSERT INTO categories (department_id, name, code, description)
      VALUES ($1, 'P8C Garbage Collection', 'P8C_GARBAGE', 'Garbage collection category')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `, [deptSanitation.id]);
    catGarbage = cGRes.rows[0];

    const cPRes = await pool.query(`
      INSERT INTO categories (department_id, name, code, description)
      VALUES ($1, 'P8C Pothole Repair', 'P8C_POTHOLE', 'Pothole repair category')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `, [deptRoads.id]);
    catPothole = cPRes.rows[0];

    // Users
    // 1. Admin
    const uAdmin = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('admin', 'p8c_test_admin@sahyogcity.gov.in', $1, 'P8C System Admin', '9811111111', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    adminUser = uAdmin.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: adminUser.role_id, email: adminUser.email });

    // 2. Dept Head Sanitation
    const uHeadSan = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('department_head', 'p8c_test_head_san@sahyogcity.gov.in', $1, 'P8C Sanitation Head', '9822222222', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    headSanitation = uHeadSan.rows[0];
    headSanToken = generateAccessToken({ sub: headSanitation.id, role: headSanitation.role_id, email: headSanitation.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8C-HEAD-01', 'Chief Sanitation Officer')
      ON CONFLICT (badge_number) DO UPDATE SET department_id = EXCLUDED.department_id;
    `, [headSanitation.id, deptSanitation.id]);

    // 3. Officer San 1 (Assigned)
    const uOffSan1 = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('officer', 'p8c_test_off_san1@sahyogcity.gov.in', $1, 'P8C San Officer 1', '9833333333', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    officerSan1 = uOffSan1.rows[0];
    offSan1Token = generateAccessToken({ sub: officerSan1.id, role: officerSan1.role_id, email: officerSan1.email });
    const oSan1Res = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8C-OFF-01', 'Field Inspector')
      RETURNING id;
    `, [officerSan1.id, deptSanitation.id]);
    const officerSan1RecordId = oSan1Res.rows[0].id;

    // 4. Officer San 2 (Unassigned in same dept)
    const uOffSan2 = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('officer', 'p8c_test_off_san2@sahyogcity.gov.in', $1, 'P8C San Officer 2', '9844444444', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    officerSan2 = uOffSan2.rows[0];
    offSan2Token = generateAccessToken({ sub: officerSan2.id, role: officerSan2.role_id, email: officerSan2.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8C-OFF-02', 'Assistant Inspector')
      ON CONFLICT (badge_number) DO NOTHING;
    `, [officerSan2.id, deptSanitation.id]);

    // 5. Officer Roads (Unrelated department)
    const uOffRoads = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('officer', 'p8c_test_off_roads@sahyogcity.gov.in', $1, 'P8C Roads Officer', '9855555555', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    officerRoads = uOffRoads.rows[0];
    offRoadsToken = generateAccessToken({ sub: officerRoads.id, role: officerRoads.role_id, email: officerRoads.email });
    await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ($1, $2, 'P8C-ROADS-01', 'Road Surveyor')
      ON CONFLICT (badge_number) DO NOTHING;
    `, [officerRoads.id, deptRoads.id]);

    // 6. Citizen 1 (Owner of Complaint 1)
    const uCit1 = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('citizen', 'p8c_test_citizen1@sahyogcity.gov.in', $1, 'P8C Citizen One', '9866666666', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    citizen1 = uCit1.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: citizen1.role_id, email: citizen1.email });

    // 7. Citizen 2 (Unrelated citizen)
    const uCit2 = await pool.query(`
      INSERT INTO users (role_id, email, password_hash, name, phone, is_active)
      VALUES ('citizen', 'p8c_test_citizen2@sahyogcity.gov.in', $1, 'P8C Citizen Two', '9877777777', TRUE)
      RETURNING id, role_id, email, name;
    `, [pwdHash]);
    citizen2 = uCit2.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: citizen2.role_id, email: citizen2.email });

    // Provision Complaint 1 (Assigned to Officer 1 in Sanitation Dept)
    const comp1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id,
        title, description, status, priority, severity,
        location, address, assigned_officer_id
      )
      VALUES (
        $1, $2, $3,
        'Overflowing Garbage on 5th Cross',
        'Large pile of trash accumulating on the sidewalk for 3 days.',
        'ASSIGNED', 'MEDIUM', 'MEDIUM',
        ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326),
        '5th Cross, Phase 8C Zone, Bengaluru',
        $4
      )
      RETURNING id, title, status;
    `, [citizen1.id, deptSanitation.id, catGarbage.id, officerSan1RecordId]);
    testComplaint1 = comp1Res.rows[0];

    // Provision Complaint 2 (Citizen 2 complaint, unassigned)
    const comp2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id,
        title, description, status, priority, severity,
        location, address
      )
      VALUES (
        $1, $2, $3,
        'Pothole on Main Road',
        'Deep pothole causing traffic issues.',
        'SUBMITTED', 'HIGH', 'HIGH',
        ST_SetSRID(ST_MakePoint(77.6000, 12.9800), 4326),
        'Main Road, Phase 8C Zone, Bengaluru'
      )
      RETURNING id, title, status;
    `, [citizen2.id, deptRoads.id, catPothole.id]);
    testComplaint2 = comp2Res.rows[0];

    assert(Boolean(testComplaint1?.id && testComplaint2?.id), 'Test complaints provisioned in PostgreSQL.');

    // ─────────────────────────────────────────────────────────────────────────
    // Start HTTP server for REST API tests
    // ─────────────────────────────────────────────────────────────────────────
    serverInstance = http.createServer(app);
    await new Promise((resolve) => {
      serverInstance.listen(0, () => {
        serverPort = serverInstance.address().port;
        console.log(`  ℹ️  Test HTTP server running on port ${serverPort}`);
        resolve();
      });
    });

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Conversation REST API & Authorization
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Verifying Conversation Creation & RBAC Authorization...');

    // 3.1 Unauthenticated request rejected
    const unauthRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat`);
    assert(unauthRes.status === 401, 'Unauthenticated GET /chat returns HTTP 401.');

    // 3.2 GET /chat before creation -> 404 NOT_FOUND
    const notFoundRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat`, citizen1Token);
    assert(notFoundRes.status === 404, 'GET /chat before creation returns HTTP 404 CONVERSATION_NOT_FOUND.');

    // 3.3 Unauthorized Citizen 2 attempting POST /chat on Complaint 1 -> 403 Forbidden
    const unauthCitRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat`, citizen2Token);
    assert(unauthCitRes.status === 403, 'Unauthorized Citizen 2 cannot initialize chat for Citizen 1 complaint (HTTP 403).');

    // 3.4 Cross-department Officer Roads attempting POST /chat -> 403 Forbidden
    const crossDeptOffRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat`, offRoadsToken);
    assert(crossDeptOffRes.status === 403, 'Cross-department Officer Roads cannot access Sanitation complaint chat (HTTP 403).');

    // 3.5 Citizen 1 initializes conversation for Complaint 1
    const createRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat`, citizen1Token);
    assert(createRes.status === 200, 'Citizen 1 successfully initializes complaint conversation (HTTP 200).');
    assert(createRes.data.data?.id !== undefined, 'Created conversation has a valid UUID id.');
    assert(createRes.data.data?.complaint_id === testComplaint1.id, 'Conversation complaint_id matches complaint.');
    assert(Array.isArray(createRes.data.data?.participants), 'Conversation includes participants list.');

    const convId = createRes.data.data.id;
    const participants = createRes.data.data.participants;

    // Verify initial participants: Citizen 1 and Assigned Officer 1
    const pCitizen = participants.find((p) => p.user_id === citizen1.id);
    const pOfficer = participants.find((p) => p.user_id === officerSan1.id);
    assert(pCitizen !== undefined, 'Citizen 1 is enrolled as conversation participant.');
    assert(pOfficer !== undefined, 'Assigned Officer 1 is enrolled as conversation participant.');
    assert(pOfficer?.officer_badge_number === 'P8C-OFF-01', 'Participant officer projection contains badge number.');

    // 3.6 Idempotency: Calling POST /chat again returns existing conversation
    const createAgainRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat`, citizen1Token);
    assert(createAgainRes.status === 200, 'Calling POST /chat again succeeds idempotently.');
    assert(createAgainRes.data.data.id === convId, 'Idempotent POST /chat returns the same conversation ID.');

    // 3.7 GET /chat retrieves conversation with participants
    const getConvRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat`, citizen1Token);
    assert(getConvRes.status === 200, 'Citizen 1 can fetch conversation via GET /chat (HTTP 200).');
    assert(getConvRes.data.data.id === convId, 'Fetched conversation matches created conversation.');

    // 3.8 Department Head of Sanitation can access conversation and is auto-enrolled
    const headConvRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat`, headSanToken);
    assert(headConvRes.status === 200, 'Department Head can access complaint conversation (HTTP 200).');
    const headParticipant = headConvRes.data.data.participants.find((p) => p.user_id === headSanitation.id);
    assert(headParticipant !== undefined, 'Department Head is automatically enrolled as participant upon access.');

    // 3.9 System Admin can access conversation
    const adminConvRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat`, adminToken);
    assert(adminConvRes.status === 200, 'System Admin can access any complaint conversation (HTTP 200).');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Message Posting & Input Validation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Verifying Message Dispatching & Validation...');

    // 4.1 Missing message field
    const emptyPayloadRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, {});
    assert(emptyPayloadRes.status === 400, 'Empty body returns HTTP 400 VALIDATION_ERROR.');

    // 4.2 Empty string message
    const emptyStrRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, { message: '   ' });
    assert(emptyStrRes.status === 400, 'Whitespace-only message returns HTTP 400 VALIDATION_ERROR.');

    // 4.3 Oversized message (> 2000 chars)
    const longMsg = 'A'.repeat(2001);
    const overLengthRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, { message: longMsg });
    assert(overLengthRes.status === 400, 'Message exceeding 2000 characters returns HTTP 400 VALIDATION_ERROR.');

    // 4.4 Non-string message
    const nonStrRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, { message: 12345 });
    assert(nonStrRes.status === 400, 'Non-string message returns HTTP 400 VALIDATION_ERROR.');

    // 4.5 Unauthorized citizen cannot send message
    const unauthSendRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen2Token, {
      message: 'Intrusion message',
    });
    assert(unauthSendRes.status === 403, 'Unauthorized Citizen 2 cannot post message to Complaint 1 (HTTP 403).');

    // 4.6 Cross-department officer cannot send message
    const crossOffSendRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, offRoadsToken, {
      message: 'Cross dept message',
    });
    assert(crossOffSendRes.status === 403, 'Cross-department Officer Roads cannot post message (HTTP 403).');

    // 4.7 Valid message by Citizen 1
    const citMsgRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, {
      message: 'Hello Officer, the garbage has not been cleared for 3 days and is smelling bad.',
    });
    assert(citMsgRes.status === 201, 'Citizen 1 sends message successfully (HTTP 201).');
    const msg1 = citMsgRes.data.data?.message;
    assert(msg1?.sender_id === citizen1.id, 'Message sender_id is set to Citizen 1 ID.');
    assert(msg1?.sender_name === citizen1.name, 'Message sender_name is populated from user record.');
    assert(msg1?.sender_role === 'citizen', 'Message sender_role is citizen.');
    assert(msg1?.message === 'Hello Officer, the garbage has not been cleared for 3 days and is smelling bad.', 'Message content matches.');

    // 4.8 Anti-Spoofing: Attempt to spoof sender_id in request body
    const spoofRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, {
      sender_id: adminUser.id,
      userId: adminUser.id,
      message: 'Attempting to spoof admin identity',
    });
    assert(spoofRes.status === 201, 'Request accepted but spoofed fields are ignored (HTTP 201).');
    assert(spoofRes.data.data?.message?.sender_id === citizen1.id, 'Sender ID is strictly derived from req.user.id (Anti-Spoofing verified).');

    // 4.9 Assigned Officer 1 replies
    const offMsgRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, offSan1Token, {
      message: 'We have dispatched the sanitation truck to 5th Cross. Work is underway.',
    });
    assert(offMsgRes.status === 201, 'Assigned Officer 1 sends reply successfully (HTTP 201).');
    const msg2 = offMsgRes.data.data?.message;
    assert(msg2?.sender_id === officerSan1.id, 'Officer message sender_id is Officer 1 ID.');
    assert(msg2?.sender_badge_number === 'P8C-OFF-01', 'Officer message contains badge number projection.');
    assert(msg2?.sender_designation === 'Field Inspector', 'Officer message contains designation projection.');

    // 4.10 Department Head posts guidance
    const headMsgRes = await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, headSanToken, {
      message: 'Supervisory Note: Please ensure complete sanitization of the spot.',
    });
    assert(headMsgRes.status === 201, 'Department Head posts message successfully (HTTP 201).');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Paginated Message History & Ordering
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Verifying Paginated Message History & Ordering...');

    // Post 2 additional messages to reach 5 total messages
    await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, citizen1Token, {
      message: 'Thank you! The truck has arrived.',
    });
    await apiRequest('POST', `/api/v1/complaints/${testComplaint1.id}/chat/messages`, offSan1Token, {
      message: 'Cleaning completed. Preparing resolution report now.',
    });

    // 5.1 Pagination validation
    const badPageRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?page=0`, citizen1Token);
    assert(badPageRes.status === 400, 'GET /messages with page=0 returns HTTP 400.');

    const badLimitRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?limit=150`, citizen1Token);
    assert(badLimitRes.status === 400, 'GET /messages with limit=150 returns HTTP 400.');

    // 5.2 Page 1 with limit=2
    const page1Res = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?page=1&limit=2`, citizen1Token);
    assert(page1Res.status === 200, 'Page 1 message history returns HTTP 200.');
    assert(page1Res.data.data.total === 6, 'Total message count is 6.');
    assert(page1Res.data.data.page === 1, 'Response confirms page 1.');
    assert(page1Res.data.data.limit === 2, 'Response confirms limit 2.');
    assert(page1Res.data.data.totalPages === 3, 'Response calculates totalPages = 3.');
    assert(page1Res.data.data.messages.length === 2, 'Page 1 returns exactly 2 messages.');
    assert(page1Res.data.data.messages[0].message.includes('garbage has not been cleared'), 'First message is chronological message #1.');

    // 5.3 Page 2 with limit=2
    const page2Res = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?page=2&limit=2`, citizen1Token);
    assert(page2Res.status === 200, 'Page 2 message history returns HTTP 200.');
    assert(page2Res.data.data.messages.length === 2, 'Page 2 returns exactly 2 messages.');
    assert(page2Res.data.data.messages[0].message.includes('dispatched the sanitation truck'), 'Page 2 starts with chronological message #3.');

    // 5.4 Page 3 with limit=2
    const page3Res = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?page=3&limit=2`, citizen1Token);
    assert(page3Res.status === 200, 'Page 3 message history returns HTTP 200.');
    assert(page3Res.data.data.messages.length === 2, 'Page 3 returns exactly 2 messages.');
    assert(page3Res.data.data.messages[1].message.includes('Cleaning completed'), 'Page 3 ends with chronological message #6.');

    // 5.5 Chronological Ordering Check across all messages
    const allMsgsRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/chat/messages?page=1&limit=10`, citizen1Token);
    assert(allMsgsRes.status === 200, 'Full messages list returns HTTP 200.');
    const allMsgs = allMsgsRes.data.data.messages;
    assert(allMsgs.length === 6, 'Full query returns all 6 messages.');
    for (let i = 0; i < allMsgs.length - 1; i++) {
      const t1 = new Date(allMsgs[i].created_at).getTime();
      const t2 = new Date(allMsgs[i + 1].created_at).getTime();
      assert(t1 <= t2, `Message ${i + 1} timestamp <= Message ${i + 2} timestamp (Deterministic chronological ordering).`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Edge Cases & Database Integrity
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Database Constraints & Edge Cases...');

    // 6.1 GET /messages on a complaint with NO conversation yet -> returns empty list gracefully
    const emptyCompChatRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint2.id}/chat/messages`, citizen2Token);
    assert(emptyCompChatRes.status === 200, 'GET /messages on complaint without conversation returns HTTP 200.');
    assert(emptyCompChatRes.data.data.total === 0, 'Total is 0 for complaint with no conversation.');
    assert(Array.isArray(emptyCompChatRes.data.data.messages) && emptyCompChatRes.data.data.messages.length === 0, 'Messages array is empty.');

    // 6.2 Non-existent complaint UUID -> 404
    const nonExistentUuid = '00000000-0000-0000-0000-000000000000';
    const notFoundCompRes = await apiRequest('GET', `/api/v1/complaints/${nonExistentUuid}/chat`, adminToken);
    assert(notFoundCompRes.status === 404, 'Non-existent complaint UUID returns HTTP 404.');

    // 6.3 Invalid UUID format -> 400
    const invalidUuidRes = await apiRequest('GET', '/api/v1/complaints/not-a-uuid/chat', adminToken);
    assert(invalidUuidRes.status === 400, 'Invalid UUID parameter returns HTTP 400.');

    // 6.4 Direct Database Constraint: Check message length check constraint in PostgreSQL
    let checkConstraintFired = false;
    try {
      await pool.query(`
        INSERT INTO chat_messages (conversation_id, sender_id, message)
        VALUES ($1, $2, '   ');
      `, [convId, citizen1.id]);
    } catch (err) {
      if (err.message.includes('check') || err.code === '23514') {
        checkConstraintFired = true;
      }
    }
    assert(checkConstraintFired, 'PostgreSQL check constraint chk_chat_messages_message enforces non-empty trimmed message at DB level.');

    // 6.5 Direct Database Constraint: Unique conversation participant constraint
    let uniqueConstraintFired = false;
    try {
      await pool.query(`
        INSERT INTO conversation_participants (conversation_id, user_id, role)
        VALUES ($1, $2, 'citizen');
      `, [convId, citizen1.id]);
    } catch (err) {
      if (err.message.includes('unique') || err.code === '23505') {
        uniqueConstraintFired = true;
      }
    }
    assert(uniqueConstraintFired, 'PostgreSQL unique constraint uq_conversation_participant prevents duplicate participant enrollment at DB level.');

    // 6.6 Cascade Delete Safety: Deleting a complaint automatically cascades to conversation and messages
    const cascadeCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, department_id, category_id,
        title, description, status, priority, severity,
        location, address
      )
      VALUES (
        $1, $2, $3,
        'Cascade Test Complaint',
        'Testing cascade deletion of chat data.',
        'SUBMITTED', 'LOW', 'LOW',
        ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326),
        'Cascade Road, Phase 8C Zone'
      )
      RETURNING id;
    `, [citizen1.id, deptSanitation.id, catGarbage.id]);
    const cascadeCompId = cascadeCompRes.rows[0].id;

    // Create chat and message on this complaint
    const cascadeConv = await chatService.getOrCreateConversation(cascadeCompId, citizen1);
    await chatService.sendChatMessage(cascadeCompId, citizen1, { message: 'Message to be cascaded.' });

    // Verify conversation exists
    const beforeDelRes = await pool.query('SELECT COUNT(*)::INT as cnt FROM complaint_conversations WHERE id = $1;', [cascadeConv.id]);
    assert(beforeDelRes.rows[0].cnt === 1, 'Cascade test conversation exists in DB.');

    // Delete complaint
    await pool.query('DELETE FROM complaints WHERE id = $1;', [cascadeCompId]);

    // Verify conversation and message were cascaded
    const afterDelConvRes = await pool.query('SELECT COUNT(*)::INT as cnt FROM complaint_conversations WHERE id = $1;', [cascadeConv.id]);
    const afterDelMsgRes = await pool.query('SELECT COUNT(*)::INT as cnt FROM chat_messages WHERE conversation_id = $1;', [cascadeConv.id]);
    assert(afterDelConvRes.rows[0].cnt === 0, 'Conversation row was automatically cascaded on complaint deletion.');
    assert(afterDelMsgRes.rows[0].cnt === 0, 'Chat messages rows were automatically cascaded on conversation deletion.');

    // ─────────────────────────────────────────────────────────────────────────
    // Final Summary
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 8C Verification Passed: ${passedTests}/${totalTests} tests ✅`);
    console.log('═══════════════════════════════════════════════════════════════\n');

  } finally {
    if (serverInstance) {
      await new Promise((resolve) => serverInstance.close(resolve));
    }
  }
}

runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Phase 8C Verification Suite Failed:', err);
    process.exit(1);
  });
