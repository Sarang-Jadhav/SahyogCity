/**
 * SahyogCity Backend — Stage A Security Corrections Isolated Verification Suite
 *
 * Strictly in-memory / mocked-PostgreSQL unit & integration suite (zero live DB writes).
 * Verifies Tasks A1–A6:
 * - A1: Cross-department & self authorization on /api/v1/officers/:id and officerService
 * - A2: Transactional refresh-token revocation & rollback atomicity
 * - A3: Live DB state validation in authenticate, optionalAuth, rbac, and refreshToken
 * - A4: Socket.IO handshake auth, session invalidation, and event revalidation
 * - A5: Authority relationship integrity and historical record preservation on demotion
 * - A6: Administrator self-protection and concurrent-safe last-admin protection
 */

'use strict';

const assert = require('assert');
const crypto = require('crypto');

// Ensure deterministic in-memory test JWT secrets before config loads
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'test';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
}
if (!process.env.JWT_REFRESH_SECRET) {
  process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
}

const database = require('../../src/config/database');
const { generateAccessToken, generateRefreshToken, hashToken } = require('../../src/utils/jwt');

// UUID fixtures (RFC4122-valid synthetic IDs)
const IDS = {
  deptA: '11111111-1111-4111-8111-111111111111',
  deptB: '22222222-2222-4222-8222-222222222222',
  deptInactive: '33333333-3333-4333-8333-333333333333',
  admin1: 'aaaa1111-1111-4111-8111-111111111111',
  admin2: 'aaaa2222-2222-4222-8222-222222222222',
  headA: 'bbbb1111-1111-4111-8111-111111111111',
  officerA1: 'cccc1111-1111-4111-8111-111111111111',
  officerA2: 'cccc2222-2222-4222-8222-222222222222',
  officerB1: 'dddd1111-1111-4111-8111-111111111111',
  brokenOfficer: 'eeee1111-1111-4111-8111-111111111111',
  citizen1: 'ffff1111-1111-4111-8111-111111111111',
  offRecHeadA: '10000000-1111-4111-8111-111111111111',
  offRecA1: '20000000-1111-4111-8111-111111111111',
  offRecA2: '30000000-1111-4111-8111-111111111111',
  offRecB1: '40000000-1111-4111-8111-111111111111',
};

function createInitialStore() {
  return {
    departments: [
      { id: IDS.deptA, name: 'Sanitation', code: 'SANITATION', is_active: true },
      { id: IDS.deptB, name: 'Roads', code: 'ROADS', is_active: true },
      { id: IDS.deptInactive, name: 'Archived Dept', code: 'ARCHIVED', is_active: false },
    ],
    users: [
      { id: IDS.admin1, role_id: 'admin', role_name: 'Administrator', name: 'Admin One', email: 'admin1@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.admin2, role_id: 'admin', role_name: 'Administrator', name: 'Admin Two', email: 'admin2@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.headA, role_id: 'department_head', role_name: 'Department Head', name: 'Head A', email: 'heada@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.officerA1, role_id: 'officer', role_name: 'Civic Officer', name: 'Officer A1', email: 'offa1@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.officerA2, role_id: 'officer', role_name: 'Civic Officer', name: 'Officer A2', email: 'offa2@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.officerB1, role_id: 'officer', role_name: 'Civic Officer', name: 'Officer B1', email: 'offb1@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.brokenOfficer, role_id: 'officer', role_name: 'Civic Officer', name: 'Broken Officer', email: 'broken@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: IDS.citizen1, role_id: 'citizen', role_name: 'Citizen', name: 'Citizen One', email: 'cit1@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
    ],
    officers: [
      { id: IDS.offRecHeadA, user_id: IDS.headA, department_id: IDS.deptA, designation: 'Sanitation Head', badge_number: 'HEAD-A', is_available: true, current_workload: 0, created_at: new Date(), updated_at: new Date() },
      { id: IDS.offRecA1, user_id: IDS.officerA1, department_id: IDS.deptA, designation: 'Sanitation Officer 1', badge_number: 'OFF-A1', is_available: true, current_workload: 0, created_at: new Date(), updated_at: new Date() },
      { id: IDS.offRecA2, user_id: IDS.officerA2, department_id: IDS.deptA, designation: 'Sanitation Officer 2', badge_number: 'OFF-A2', is_available: true, current_workload: 0, created_at: new Date(), updated_at: new Date() },
      { id: IDS.offRecB1, user_id: IDS.officerB1, department_id: IDS.deptB, designation: 'Roads Officer 1', badge_number: 'OFF-B1', is_available: true, current_workload: 0, created_at: new Date(), updated_at: new Date() },
    ],
    refresh_tokens: [],
    complaints: [
      { id: '77777777-7777-4777-8777-777777777777', citizen_id: IDS.citizen1, department_id: IDS.deptA, assigned_officer_id: IDS.offRecA2 },
    ],
    sqlLog: [],
    failNextRevokeAll: false,
    failNextStoreRefresh: false,
    failNextBatchAuth: false,
  };
}

function createFakePool(store) {
  let activeStore = store;
  let txBackup = null;

  function queryAgainst(state, sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    state.sqlLog.push(q);

    if (q === 'BEGIN' || q === 'BEGIN;') {
      txBackup = structuredClone(activeStore);
      return { rows: [], rowCount: 0 };
    }
    if (q === 'COMMIT' || q === 'COMMIT;') {
      txBackup = null;
      return { rows: [], rowCount: 0 };
    }
    if (q === 'ROLLBACK' || q === 'ROLLBACK;') {
      if (txBackup) {
        activeStore.departments = txBackup.departments;
        activeStore.users = txBackup.users;
        activeStore.officers = txBackup.officers;
        activeStore.refresh_tokens = txBackup.refresh_tokens;
        txBackup = null;
      }
      return { rows: [], rowCount: 0 };
    }

    // loadLiveAuthUsersBatch
    if (q.includes('FROM users u LEFT JOIN officers o ON o.user_id = u.id LEFT JOIN departments d ON d.id = o.department_id WHERE u.id = ANY($1::uuid[])')) {
      if (state.failNextBatchAuth) {
        state.failNextBatchAuth = false;
        throw new Error('Simulated batch DB lookup failure');
      }
      const idSet = new Set(params[0] || []);
      const rows = state.users
        .filter((u) => idSet.has(u.id))
        .map((u) => {
          const o = state.officers.find((x) => x.user_id === u.id) || null;
          const d = o ? state.departments.find((x) => x.id === o.department_id) : null;
          return {
            ...u,
            officer_id: o ? o.id : null,
            officer_department_id: o ? o.department_id : null,
            designation: o ? o.designation : null,
            badge_number: o ? o.badge_number : null,
            is_available: o ? o.is_available : null,
            department_is_active: d ? d.is_active : null,
          };
        });
      return { rows, rowCount: rows.length };
    }

    // loadLiveAuthUser
    if (q.includes('FROM users u LEFT JOIN officers o ON o.user_id = u.id LEFT JOIN departments d ON d.id = o.department_id WHERE u.id = $1')) {
      const u = state.users.find((x) => x.id === params[0]);
      if (!u) return { rows: [], rowCount: 0 };
      const o = state.officers.find((x) => x.user_id === u.id) || null;
      const d = o ? state.departments.find((x) => x.id === o.department_id) : null;
      return {
        rows: [{
          ...u,
          officer_id: o ? o.id : null,
          officer_department_id: o ? o.department_id : null,
          designation: o ? o.designation : null,
          badge_number: o ? o.badge_number : null,
          is_available: o ? o.is_available : null,
          department_is_active: d ? d.is_active : null,
        }],
        rowCount: 1,
      };
    }

    // getUserById
    if (q.includes('FROM users u JOIN roles r ON u.role_id = r.id LEFT JOIN officers o')) {
      const u = state.users.find((x) => x.id === params[0]);
      if (!u) return { rows: [], rowCount: 0 };
      const o = state.officers.find((x) => x.user_id === u.id) || null;
      const d = o ? state.departments.find((x) => x.id === o.department_id) : null;
      return {
        rows: [{
          ...u,
          officer_id: o ? o.id : null,
          department_id: o ? o.department_id : null,
          department_name: d ? d.name : null,
          designation: o ? o.designation : null,
          badge_number: o ? o.badge_number : null,
          is_available: o ? o.is_available : null,
          current_workload: o ? o.current_workload : null,
        }],
        rowCount: 1,
      };
    }

    // Lock target user + active admins in single canonical query
    if (q.includes("WHERE id = $1 OR (role_id = 'admin' AND is_active = TRUE) ORDER BY id ASC FOR UPDATE")) {
      const targetId = params[0];
      const rows = state.users
        .filter((x) => x.id === targetId || (x.role_id === 'admin' && x.is_active === true))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((u) => ({ id: u.id, role_id: u.role_id, is_active: u.is_active }));
      return { rows, rowCount: rows.length };
    }

    // Lock multiple users by array ordered by id ASC
    if (q.startsWith('SELECT id, role_id, is_active FROM users WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE')) {
      const idSet = new Set(params[0] || []);
      const rows = state.users
        .filter((x) => idSet.has(x.id))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((u) => ({ id: u.id, role_id: u.role_id, is_active: u.is_active }));
      return { rows, rowCount: rows.length };
    }

    // Lock single user id only
    if (q.startsWith('SELECT id FROM users WHERE id = $1 FOR UPDATE')) {
      const u = state.users.find((x) => x.id === params[0]);
      return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
    }

    // Lock target user
    if (q.startsWith('SELECT id, role_id, is_active FROM users WHERE id = $1')) {
      const u = state.users.find((x) => x.id === params[0]);
      return { rows: u ? [{ id: u.id, role_id: u.role_id, is_active: u.is_active }] : [], rowCount: u ? 1 : 0 };
    }

    // Officers lookup helpers inside updateOfficer
    if (q.startsWith('SELECT id, user_id FROM officers WHERE id = $1')) {
      const o = state.officers.find((x) => x.id === params[0]);
      return { rows: o ? [{ id: o.id, user_id: o.user_id }] : [], rowCount: o ? 1 : 0 };
    }
    if (q.includes('FROM officers o WHERE o.id = $1 FOR UPDATE')) {
      const o = state.officers.find((x) => x.id === params[0]);
      return { rows: o ? [o] : [], rowCount: o ? 1 : 0 };
    }

    // Complaint room authorization check
    if (q.startsWith('SELECT id, citizen_id, department_id, assigned_officer_id FROM complaints WHERE id = $1')) {
      const c = state.complaints.find((x) => x.id === params[0]);
      return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
    }

    // Active admins lock
    if (q.includes("SELECT id FROM users WHERE role_id = 'admin' AND is_active = TRUE")) {
      const admins = state.users.filter((x) => x.role_id === 'admin' && x.is_active === true);
      return { rows: admins.map((a) => ({ id: a.id })), rowCount: admins.length };
    }

    // Officer relationship check with active dept
    if (q.includes('FROM officers o JOIN departments d ON d.id = o.department_id WHERE o.user_id = $1')) {
      const o = state.officers.find((x) => x.user_id === params[0]);
      if (!o) return { rows: [], rowCount: 0 };
      const d = state.departments.find((x) => x.id === o.department_id);
      return {
        rows: [{
          id: o.id,
          department_id: o.department_id,
          designation: o.designation,
          badge_number: o.badge_number,
          is_available: o.is_available,
          department_is_active: d ? d.is_active : false,
        }],
        rowCount: 1,
      };
    }

    // Department check
    if (q.startsWith('SELECT id, name, is_active FROM departments WHERE id = $1') ||
        q.startsWith('SELECT id, is_active FROM departments WHERE id = $1')) {
      const d = state.departments.find((x) => x.id === params[0]);
      return { rows: d ? [d] : [], rowCount: d ? 1 : 0 };
    }

    // Existing officer checks
    if (q.startsWith('SELECT id FROM officers WHERE user_id = $1')) {
      const o = state.officers.find((x) => x.user_id === params[0]);
      return { rows: o ? [{ id: o.id }] : [], rowCount: o ? 1 : 0 };
    }
    if (q.startsWith('SELECT id FROM officers WHERE badge_number = $1 AND id != $2')) {
      const o = state.officers.find((x) => x.badge_number === params[0] && x.id !== params[1]);
      return { rows: o ? [{ id: o.id }] : [], rowCount: o ? 1 : 0 };
    }
    if (q.startsWith('SELECT id FROM officers WHERE badge_number = $1')) {
      const o = state.officers.find((x) => x.badge_number === params[0]);
      return { rows: o ? [{ id: o.id }] : [], rowCount: o ? 1 : 0 };
    }

    // getOfficerById
    if (q.includes('FROM officers o JOIN users u ON o.user_id = u.id JOIN departments d ON o.department_id = d.id WHERE o.id = $1')) {
      const o = state.officers.find((x) => x.id === params[0]);
      if (!o) return { rows: [], rowCount: 0 };
      const u = state.users.find((x) => x.id === o.user_id);
      const d = state.departments.find((x) => x.id === o.department_id);
      return {
        rows: [{
          id: o.id,
          user_id: o.user_id,
          user_name: u.name,
          user_email: u.email,
          user_phone: u.phone,
          user_role: u.role_id,
          user_is_active: u.is_active,
          department_id: o.department_id,
          department_name: d.name,
          department_code: d.code,
          designation: o.designation,
          badge_number: o.badge_number,
          is_available: o.is_available,
          current_workload: o.current_workload,
          created_at: o.created_at,
          updated_at: o.updated_at,
        }],
        rowCount: 1,
      };
    }

    // INSERT INTO officers
    if (q.startsWith('INSERT INTO officers')) {
      const created = {
        id: crypto.randomUUID(),
        user_id: params[0],
        department_id: params[1],
        designation: params[2],
        badge_number: params[3],
        is_available: params[4],
        current_workload: 0,
        created_at: new Date(),
        updated_at: new Date(),
      };
      state.officers.push(created);
      return { rows: [created], rowCount: 1 };
    }

    // UPDATE users SET role_id = $1 WHERE id = $2
    if (q === 'UPDATE users SET role_id = $1 WHERE id = $2;') {
      const u = state.users.find((x) => x.id === params[1]);
      if (u) u.role_id = params[0];
      return { rows: [], rowCount: u ? 1 : 0 };
    }

    if (q.startsWith('UPDATE users SET last_login_at = NOW() WHERE id = $1')) {
      const u = state.users.find((x) => x.id === params[0]);
      if (u) u.last_login_at = new Date();
      return { rows: u ? [{ last_login_at: u.last_login_at }] : [], rowCount: u ? 1 : 0 };
    }

    // Dynamic UPDATE users
    if (q.startsWith('UPDATE users SET ')) {
      const setPart = q.slice('UPDATE users SET '.length, q.indexOf(' WHERE id = '));
      const userId = params[params.length - 1];
      const u = state.users.find((x) => x.id === userId);
      if (!u) return { rows: [], rowCount: 0 };
      const assignments = setPart.split(',').map((s) => s.trim());
      for (const a of assignments) {
        const [col, ph] = a.split('=').map((s) => s.trim());
        const idx = parseInt(ph.slice(1), 10) - 1;
        u[col] = params[idx];
      }
      return { rows: [{ id: u.id }], rowCount: 1 };
    }

    // Dynamic UPDATE officers
    if (q.startsWith('UPDATE officers SET ')) {
      const setPart = q.slice('UPDATE officers SET '.length, q.indexOf(' WHERE id = '));
      const officerId = params[params.length - 1];
      const o = state.officers.find((x) => x.id === officerId);
      if (!o) return { rows: [], rowCount: 0 };
      const assignments = setPart.split(',').map((s) => s.trim());
      for (const a of assignments) {
        const [col, ph] = a.split('=').map((s) => s.trim());
        const idx = parseInt(ph.slice(1), 10) - 1;
        o[col] = params[idx];
      }
      return { rows: [{ id: o.id }], rowCount: 1 };
    }

    // Refresh tokens
    if (q.startsWith('INSERT INTO refresh_tokens')) {
      if (state.failNextStoreRefresh) {
        state.failNextStoreRefresh = false;
        throw new Error('Simulated refresh token insert failure');
      }
      const row = {
        id: crypto.randomUUID(),
        user_id: params[0],
        token_hash: params[1],
        expires_at: params[2],
        is_revoked: false,
        replaced_by_hash: null,
      };
      state.refresh_tokens.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (q.includes('FROM refresh_tokens WHERE token_hash = $1')) {
      const t = state.refresh_tokens.find((x) => x.token_hash === params[0]);
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }

    if (q.startsWith('UPDATE refresh_tokens SET is_revoked = TRUE, replaced_by_hash = $2')) {
      const requireActive = q.includes('AND is_revoked = FALSE');
      const t = state.refresh_tokens.find((x) => x.token_hash === params[0] && (!requireActive || x.is_revoked === false));
      if (t) {
        t.is_revoked = true;
        t.replaced_by_hash = params[1];
      }
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }

    if (q.startsWith('UPDATE refresh_tokens SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE')) {
      if (state.failNextRevokeAll) {
        state.failNextRevokeAll = false;
        throw new Error('Simulated refresh_tokens write failure');
      }
      let count = 0;
      for (const t of state.refresh_tokens) {
        if (t.user_id === params[0] && t.is_revoked === false) {
          t.is_revoked = true;
          count += 1;
        }
      }
      return { rows: [], rowCount: count };
    }

    throw new Error(`Unhandled mock SQL query: ${q}`);
  }

  return {
    query: async (sql, params) => queryAgainst(activeStore, sql, params),
    connect: async () => ({
      query: async (sql, params) => queryAgainst(activeStore, sql, params),
      release: () => {},
    }),
  };
}

function makeMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function runTests() {
  const store = createInitialStore();
  const fakePool = createFakePool(store);
  database.getPool = () => fakePool;

  const officerService = require('../../src/services/officerService');
  const userService = require('../../src/services/userService');
  const authService = require('../../src/services/authService');
  const { authenticate, optionalAuth } = require('../../src/middleware/auth');
  const { requireRole, requireDepartment } = require('../../src/middleware/rbac');
  const { socketAuthMiddleware, revalidateSocketSession } = require('../../src/realtime/socketAuth');
  const realtime = require('../../src/realtime');

  let passed = 0;
  function check(cond, msg) {
    assert(cond, msg);
    passed += 1;
  }

  // ── TASK A1: Cross-Department & Self Officer Access Control ──────────────────
  const admViewB = await officerService.getOfficerById(IDS.offRecB1, { callerRole: 'admin', callerUserId: IDS.admin1 });
  check(admViewB.user_id === IDS.officerB1, 'A1.1 Admin can view officer in any department');

  const headAViewOwn = await officerService.getOfficerById(IDS.offRecA1, { callerRole: 'department_head', callerUserId: IDS.headA });
  check(headAViewOwn.user_id === IDS.officerA1, 'A1.2 Department Head can view officer in own department');

  let blockedHeadCross = false;
  try {
    await officerService.getOfficerById(IDS.offRecB1, { callerRole: 'department_head', callerUserId: IDS.headA });
  } catch (err) {
    blockedHeadCross = err.statusCode === 403 && err.code === 'DEPARTMENT_ACCESS_DENIED';
  }
  check(blockedHeadCross, 'A1.3 Department Head blocked (403 DEPARTMENT_ACCESS_DENIED) from viewing other dept officer');

  let notFoundHead = false;
  try {
    await officerService.getOfficerById('99999999-9999-4999-8999-999999999999', { callerRole: 'department_head', callerUserId: IDS.headA });
  } catch (err) {
    notFoundHead = err.statusCode === 404 && err.code === 'OFFICER_NOT_FOUND';
  }
  check(notFoundHead, 'A1.4 Unknown officer UUID returns 404 cleanly');

  const offSelf = await officerService.getOfficerById(IDS.offRecA1, { callerRole: 'officer', callerUserId: IDS.officerA1 });
  check(offSelf.user_id === IDS.officerA1, 'A1.5 Officer can view own officer profile');

  let blockedOfficerPeer = false;
  try {
    await officerService.getOfficerById(IDS.offRecA2, { callerRole: 'officer', callerUserId: IDS.officerA1 });
  } catch (err) {
    blockedOfficerPeer = err.statusCode === 403 && err.code === 'FORBIDDEN';
  }
  check(blockedOfficerPeer, 'A1.6 Officer blocked (403) from viewing peer officer profile');

  // ── TASK A3: Live DB State Validation in authenticate / rbac / refreshToken ─
  const validOffToken = generateAccessToken({
    sub: IDS.officerA1,
    role: 'officer',
    email: 'offa1@example.test',
    department_id: IDS.deptA,
  });

  {
    const req = { headers: { authorization: `Bearer ${validOffToken}` } };
    const res = makeMockRes();
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    check(nextCalled && req.user.department_id === IDS.deptA && req.user.authority_valid === true, 'A3.1 Valid active officer passes authenticate with live claims');
  }

  // Missing officers record (brokenOfficer) blocked on requireStaff
  {
    const brokenToken = generateAccessToken({ sub: IDS.brokenOfficer, role: 'officer', email: 'broken@example.test' });
    const req = { headers: { authorization: `Bearer ${brokenToken}` } };
    const res = makeMockRes();
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    check(nextCalled && req.user.authority_valid === false, 'A3.2 authenticate marks incomplete officer as authority_valid=false');

    const staffRes = makeMockRes();
    let staffPassed = false;
    requireRole(['officer', 'department_head', 'admin'])(req, staffRes, () => { staffPassed = true; });
    check(!staffPassed && staffRes.statusCode === 403 && staffRes.body.error === 'OFFICER_NOT_FOUND', 'A3.3 requireStaff blocks incomplete authority account with 403 OFFICER_NOT_FOUND');

    const deptRes = makeMockRes();
    let deptPassed = false;
    await requireDepartment()(req, deptRes, () => { deptPassed = true; });
    check(!deptPassed && deptRes.statusCode === 403 && deptRes.body.error === 'OFFICER_NOT_FOUND', 'A3.4 requireDepartment blocks incomplete authority account');
  }

  // Stale department token after transfer + refresh token validation
  {
    const staleDeptToken = generateAccessToken({
      sub: IDS.officerA1,
      role: 'officer',
      email: 'offa1@example.test',
      department_id: IDS.deptB, // Mismatches DB (deptA)
    });
    const req = { headers: { authorization: `Bearer ${staleDeptToken}` } };
    const res = makeMockRes();
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    check(!nextCalled && res.statusCode === 401 && res.body.error === 'TOKEN_REVOKED', 'A3.5 Access token with stale department_id rejected with 401 TOKEN_REVOKED');

    const optReq = { headers: { authorization: `Bearer ${staleDeptToken}` } };
    await optionalAuth(optReq, makeMockRes(), () => {});
    check(optReq.user === undefined, 'A3.6 optionalAuth ignores stale access token');
  }

  // ── TASK A2 & A5 & A6: Authority Integrity, Revocation & Admin Protection ────
  // Seed active refresh tokens for officerA2 and admin2
  const rtOffA2 = generateRefreshToken({ sub: IDS.officerA2, type: 'refresh' });
  store.refresh_tokens.push({ id: crypto.randomUUID(), user_id: IDS.officerA2, token_hash: hashToken(rtOffA2), expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null });

  // A6.1 Non-admin cannot change role or is_active in userService directly
  let nonAdminBlocked = false;
  try {
    await userService.updateUser(IDS.officerA2, { role_id: 'admin' }, 'department_head', IDS.headA);
  } catch (err) {
    nonAdminBlocked = err.statusCode === 403 && err.code === 'FORBIDDEN';
  }
  check(nonAdminBlocked, 'A6.1 Department Head blocked from changing user role in userService');

  // A6.2 Admin self-deactivation & self-demotion forbidden
  let selfDeactBlocked = false;
  try {
    await userService.updateUser(IDS.admin1, { is_active: false }, 'admin', IDS.admin1);
  } catch (err) {
    selfDeactBlocked = err.statusCode === 403 && err.code === 'SELF_DEACTIVATION_FORBIDDEN';
  }
  check(selfDeactBlocked, 'A6.2 Admin cannot deactivate self');

  let selfDemoteBlocked = false;
  try {
    await userService.updateUser(IDS.admin1, { role_id: 'citizen' }, 'admin', IDS.admin1);
  } catch (err) {
    selfDemoteBlocked = err.statusCode === 403 && err.code === 'SELF_DEMOTION_FORBIDDEN';
  }
  check(selfDemoteBlocked, 'A6.3 Admin cannot demote self');

  // A6.4 Deactivating 1 of 2 admins succeeds, then deactivating last admin fails 409
  await userService.updateUser(IDS.admin2, { is_active: false }, 'admin', IDS.admin1);
  let lastAdminBlocked = false;
  try {
    await userService.updateUser(IDS.admin1, { is_active: false }, 'admin', IDS.admin2); // callerId differs from admin1
  } catch (err) {
    lastAdminBlocked = err.statusCode === 409 && err.code === 'LAST_ADMIN_PROTECTED';
  }
  check(lastAdminBlocked, 'A6.4 Last active administrator protected against deactivation (409 LAST_ADMIN_PROTECTED)');
  // Re-activate admin2 for remaining tests
  await userService.updateUser(IDS.admin2, { is_active: true }, 'admin', IDS.admin1);

  // A5.1 Citizen without officers record cannot be promoted via generic PATCH /users/:id
  let partialPromoteBlocked = false;
  try {
    await userService.updateUser(IDS.citizen1, { role_id: 'officer' }, 'admin', IDS.admin1);
  } catch (err) {
    partialPromoteBlocked = err.statusCode === 400 && err.code === 'AUTHORITY_RELATIONSHIP_REQUIRED';
  }
  check(partialPromoteBlocked, 'A5.1 Generic role update cannot promote citizen to officer without officers record');

  // A5.2 Officer with active officers+dept record CAN be promoted to department_head & revokes tokens
  const promoted = await userService.updateUser(IDS.officerA2, { role_id: 'department_head' }, 'admin', IDS.admin1);
  const offA2TokenRow = store.refresh_tokens.find((t) => t.user_id === IDS.officerA2);
  check(promoted.role_id === 'department_head' && offA2TokenRow.is_revoked === true, 'A5.2 Valid officer promoted to department_head and refresh tokens revoked atomically');

  // A2.1 Rollback atomicity when refresh token revocation fails
  store.failNextRevokeAll = true;
  let rollbackVerified = false;
  try {
    await userService.updateUser(IDS.officerA2, { is_active: false }, 'admin', IDS.admin1);
  } catch (_) {
    const stillActive = store.users.find((u) => u.id === IDS.officerA2).is_active;
    rollbackVerified = stillActive === true;
  }
  check(rollbackVerified, 'A2.1 Account deactivation rolls back atomically if token revocation fails');

  // A5.3 Demoting officerA2 to citizen preserves historical officers row while stripping live claims
  await userService.updateUser(IDS.officerA2, { role_id: 'citizen' }, 'admin', IDS.admin1);
  const retainedOfficerRow = store.officers.find((o) => o.user_id === IDS.officerA2);
  check(Boolean(retainedOfficerRow), 'A5.3 Demotion preserves historical officers record');
  const demotedToken = generateAccessToken({ sub: IDS.officerA2, role: 'citizen', email: 'offa2@example.test' });
  {
    const req = { headers: { authorization: `Bearer ${demotedToken}` } };
    await authenticate(req, makeMockRes(), () => {});
    check(req.user.role === 'citizen' && req.user.department_id === null && req.user.officer_id === null, 'A5.4 Demoted user receives zero officer/department privileges despite preserved row');
  }

  // Old department_head token for officerA2 rejected with 401 TOKEN_REVOKED
  {
    const staleRoleToken = generateAccessToken({ sub: IDS.officerA2, role: 'department_head', email: 'offa2@example.test', department_id: IDS.deptA });
    const req = { headers: { authorization: `Bearer ${staleRoleToken}` } };
    const res = makeMockRes();
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    check(!nextCalled && res.statusCode === 401 && res.body.error === 'TOKEN_REVOKED', 'A3.7 Old pre-demotion access token rejected with 401 TOKEN_REVOKED');
  }

  // A5.5 Inactive department rejected on createOfficer & updateOfficer, and dept transfer revokes tokens
  let inactiveDeptBlocked = false;
  try {
    await officerService.createOfficer({ userId: IDS.citizen1, departmentId: IDS.deptInactive, designation: 'Test' });
  } catch (err) {
    inactiveDeptBlocked = err.statusCode === 400 && err.code === 'DEPARTMENT_INACTIVE';
  }
  check(inactiveDeptBlocked, 'A5.5 createOfficer rejects inactive target department');

  let adminToOfficerBlocked = false;
  try {
    await officerService.createOfficer({ userId: IDS.admin2, departmentId: IDS.deptA, designation: 'Test' });
  } catch (err) {
    adminToOfficerBlocked = err.statusCode === 409 && err.code === 'ADMIN_ROLE_PROTECTED';
  }
  check(adminToOfficerBlocked, 'A5.6 createOfficer rejects converting administrator into officer');

  // Appointment of citizen1 revokes pre-existing citizen refresh token
  const rtCit = generateRefreshToken({ sub: IDS.citizen1, type: 'refresh' });
  store.refresh_tokens.push({ id: crypto.randomUUID(), user_id: IDS.citizen1, token_hash: hashToken(rtCit), expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null });
  const appointed = await officerService.createOfficer({ userId: IDS.citizen1, departmentId: IDS.deptA, designation: 'Junior Inspector', badgeNumber: 'CIT-01' });
  const citTokenRow = store.refresh_tokens.find((t) => t.user_id === IDS.citizen1);
  check(appointed.department_id === IDS.deptA && citTokenRow.is_revoked === true, 'A2.2 Citizen-to-officer appointment atomically revokes existing citizen refresh tokens');

  // Refresh token checks (valid user issues live department_id, deactivated user fails)
  const freshOffRt = generateRefreshToken({ sub: IDS.citizen1, type: 'refresh' });
  store.refresh_tokens.push({ id: crypto.randomUUID(), user_id: IDS.citizen1, token_hash: hashToken(freshOffRt), expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null });
  const refreshed = await authService.refreshToken({ refreshToken: freshOffRt });
  const refreshedPayload = require('../../src/utils/jwt').verifyAccessToken(refreshed.tokens.accessToken);
  check(refreshedPayload.role === 'officer' && refreshedPayload.department_id === IDS.deptA, 'A3.8 refreshToken mints access token with live role and department_id');

  // Deactivate officerA1 and confirm refresh + access rejection
  const rtOffA1 = generateRefreshToken({ sub: IDS.officerA1, type: 'refresh' });
  store.refresh_tokens.push({ id: crypto.randomUUID(), user_id: IDS.officerA1, token_hash: hashToken(rtOffA1), expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null });
  await userService.updateUser(IDS.officerA1, { is_active: false }, 'admin', IDS.admin1);
  check(store.refresh_tokens.find((t) => t.user_id === IDS.officerA1).is_revoked === true, 'A2.3 Deactivation revokes user refresh tokens');

  {
    const req = { headers: { authorization: `Bearer ${validOffToken}` } };
    const res = makeMockRes();
    await authenticate(req, res, () => {});
    check(res.statusCode === 401 && res.body.error === 'ACCOUNT_DEACTIVATED', 'A3.9 Deactivated user access token rejected immediately');
  }

  // ── TASK A4: Socket.IO Handshake & Live Session Revalidation ────────────────
  {
    // Stale role token rejected on handshake
    const staleRoleTok = generateAccessToken({ sub: IDS.citizen1, role: 'citizen', email: 'cit1@example.test' });
    const errSeen = await new Promise((resolve) => {
      socketAuthMiddleware({ handshake: { auth: { token: staleRoleTok } } }, resolve);
    });
    check(errSeen && errSeen.data?.error === 'TOKEN_REVOKED', 'A4.1 Socket.IO rejects stale role token at handshake');

    // Broken officer rejected on handshake
    const brokenTok = generateAccessToken({ sub: IDS.brokenOfficer, role: 'officer', email: 'broken@example.test' });
    const errBroken = await new Promise((resolve) => {
      socketAuthMiddleware({ handshake: { auth: { token: brokenTok } } }, resolve);
    });
    check(errBroken && errBroken.data?.error === 'OFFICER_NOT_FOUND', 'A4.2 Socket.IO rejects officer without valid officers row');

    // Active socket revalidation disconnects only transferred/deactivated socket
    const mockSockCitizen1 = {
      id: 'sock-1',
      user: { id: IDS.citizen1, role: 'officer', departmentId: IDS.deptA },
      rooms: new Set(['sock-1', `department:${IDS.deptA}`, 'complaint:abc']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };

    // Valid check returns user without disconnecting
    const okSockUser = await revalidateSocketSession(mockSockCitizen1);
    check(okSockUser && !mockSockCitizen1.disconnected, 'A4.3 Active socket passes revalidation when DB state matches');

    // Transfer citizen1 from deptA -> deptB; old socket still holds departmentId=deptA
    await officerService.updateOfficer(appointed.id, { department_id: IDS.deptB }, 'admin', IDS.admin1);
    let cbErr = null;
    const afterTransfer = await revalidateSocketSession(mockSockCitizen1, (r) => { cbErr = r; });
    check(
      afterTransfer === null &&
      mockSockCitizen1.disconnected === true &&
      mockSockCitizen1.left.includes(`department:${IDS.deptA}`) &&
      cbErr?.error === 'SESSION_INVALIDATED',
      'A4.4 Transferred user socket leaves old dept room and disconnects upon revalidation'
    );
  }

  // Note: invalidateUserSocketSessions returns 0 cleanly when io not initialized
  check(realtime.invalidateUserSocketSessions(IDS.citizen1) === 0, 'A4.5 invalidateUserSocketSessions safely no-ops when Socket.IO is not initialized');

  // Verify controller wiring & validator checks
  const officerController = require('../../src/controllers/officerController');
  const userController = require('../../src/controllers/userController');
  const { validateUpdateUser } = require('../../src/validators/userValidator');

  {
    const ctrlRes = makeMockRes();
    let ctrlErr = null;
    try {
      await officerController.getOfficerById(
        { params: { id: IDS.offRecB1 }, user: { id: IDS.headA, role: 'department_head' } },
        ctrlRes
      );
    } catch (e) {
      ctrlErr = e;
    }
    check(ctrlErr && ctrlErr.statusCode === 403 && ctrlErr.code === 'DEPARTMENT_ACCESS_DENIED', 'A1.7 officerController.getOfficerById enforces caller department scoping');
  }

  {
    const ctrlRes = makeMockRes();
    let ctrlErr = null;
    try {
      await userController.updateUser(
        { params: { id: IDS.admin1 }, body: { is_active: false }, user: { id: IDS.admin1, role: 'admin' } },
        ctrlRes
      );
    } catch (e) {
      ctrlErr = e;
    }
    check(ctrlErr && ctrlErr.statusCode === 403 && ctrlErr.code === 'SELF_DEACTIVATION_FORBIDDEN', 'A6.5 userController.updateUser passes callerId for admin self-protection');
  }

  {
    const valRes = makeMockRes();
    let valNext = false;
    validateUpdateUser(
      { params: { id: IDS.citizen1 }, body: { role_id: 'admin' }, user: { id: IDS.headA, role: 'department_head' } },
      valRes,
      () => { valNext = true; }
    );
    check(!valNext && valRes.statusCode === 403 && valRes.body.error === 'FORBIDDEN', 'A6.6 userValidator blocks department_head role updates with 403 FORBIDDEN');
  }

  // ── TASK A8: Canonical Deterministic Lock Ordering ──────────────────────────
  store.sqlLog.length = 0;
  await userService.updateUser(IDS.admin2, { role_id: 'citizen' }, 'admin', IDS.admin1);
  const usedSingleOrderedLock = store.sqlLog.some((sql) =>
    sql.includes("WHERE id = $1 OR (role_id = 'admin' AND is_active = TRUE) ORDER BY id ASC FOR UPDATE")
  );
  check(usedSingleOrderedLock, 'A8.1 updateUser locks target user and active admins in single ORDER BY id ASC FOR UPDATE query');
  await userService.updateUser(IDS.admin2, { role_id: 'admin' }, 'admin', IDS.admin1);

  // ── TASK A9: Transactional Refresh Rotation, Replay Commit & Rollback ───────
  {
    // Replay detection must COMMIT cascade revocation even though it throws TOKEN_REVOKED
    const seedRt = generateRefreshToken({ sub: IDS.citizen1, type: 'refresh' });
    const liveRt = generateRefreshToken({ sub: IDS.citizen1, type: 'refresh' });
    const seedHash = hashToken(seedRt);
    const liveHash = hashToken(liveRt);
    store.refresh_tokens.push(
      { id: crypto.randomUUID(), user_id: IDS.citizen1, token_hash: seedHash, expires_at: new Date(Date.now() + 60000), is_revoked: true, replaced_by_hash: liveHash },
      { id: crypto.randomUUID(), user_id: IDS.citizen1, token_hash: liveHash, expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null }
    );

    let replayErr = null;
    try {
      await authService.refreshToken({ refreshToken: seedRt });
    } catch (e) {
      replayErr = e;
    }
    const familyRevoked = store.refresh_tokens.find((t) => t.token_hash === liveHash).is_revoked === true;
    check(replayErr && replayErr.code === 'TOKEN_REVOKED' && familyRevoked, 'A9.1 Replay detection commits cascade revocation before returning TOKEN_REVOKED');

    // Rollback on replacement store failure keeps original active refresh token intact
    const rollbackRt = generateRefreshToken({ sub: IDS.citizen1, type: 'refresh' });
    const rollbackHash = hashToken(rollbackRt);
    store.refresh_tokens.push({ id: crypto.randomUUID(), user_id: IDS.citizen1, token_hash: rollbackHash, expires_at: new Date(Date.now() + 60000), is_revoked: false, replaced_by_hash: null });
    store.failNextStoreRefresh = true;
    let storeFailErr = null;
    try {
      await authService.refreshToken({ refreshToken: rollbackRt });
    } catch (e) {
      storeFailErr = e;
    }
    const oldStillActive = store.refresh_tokens.find((t) => t.token_hash === rollbackHash).is_revoked === false;
    check(Boolean(storeFailErr) && oldStillActive, 'A9.2 Refresh token insert failure rolls back revocation atomically');

    // Verify user-first, refresh-token-second lock ordering log on refreshToken
    store.sqlLog.length = 0;
    await authService.refreshToken({ refreshToken: rollbackRt });
    const userLockIdx = store.sqlLog.findIndex((s) => s.includes('SELECT id FROM users WHERE id = $1 FOR UPDATE'));
    const rtLockIdx = store.sqlLog.findIndex((s) => s.includes('FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE'));
    check(userLockIdx !== -1 && rtLockIdx !== -1 && userLockIdx < rtLockIdx, 'A9.3 refreshToken obeys user-first, refresh-token-second locking protocol');
  }

  // ── TASK A10: Department Head Officer Management Restrictions ───────────────
  {
    // Add peer dept head in Dept A & active officer in Dept A
    const peerHeadUserId = 'bbbb2222-2222-4222-8222-222222222222';
    const peerHeadOffId = '50000000-1111-4111-8111-111111111111';
    const activeOffAId = 'bbbb3333-3333-4333-8333-333333333333';
    const activeOffARecId = '60000000-1111-4111-8111-111111111111';
    store.users.push(
      { id: peerHeadUserId, role_id: 'department_head', role_name: 'Department Head', name: 'Peer Head', email: 'peerhead@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() },
      { id: activeOffAId, role_id: 'officer', role_name: 'Civic Officer', name: 'Active Officer A', email: 'activeoffa@example.test', phone: null, is_active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() }
    );
    store.officers.push(
      { id: peerHeadOffId, user_id: peerHeadUserId, department_id: IDS.deptA, designation: 'Co-Head', badge_number: 'HEAD-A2', is_available: true, current_workload: 0, created_at: new Date(), updated_at: new Date() },
      { id: activeOffARecId, user_id: activeOffAId, department_id: IDS.deptA, designation: 'Field Officer', badge_number: 'OFF-A3', is_available: true, current_workload: 1, created_at: new Date(), updated_at: new Date() }
    );

    // Eligible same-dept Civic Officer succeeds
    const okHeadUpdate = await officerService.updateOfficer(activeOffARecId, { is_available: false }, 'department_head', IDS.headA);
    check(okHeadUpdate.is_available === false, 'A10.1 Dept Head can modify eligible own-dept Civic Officer');

    // Dept Head cannot modify self
    let selfHeadBlocked = false;
    try {
      await officerService.updateOfficer(IDS.offRecHeadA, { is_available: false }, 'department_head', IDS.headA);
    } catch (e) {
      selfHeadBlocked = e.statusCode === 403 && e.code === 'FORBIDDEN';
    }
    check(selfHeadBlocked, 'A10.2 Dept Head blocked from modifying own authority record');

    // Dept Head cannot modify another Dept Head in same dept
    let peerHeadBlocked = false;
    try {
      await officerService.updateOfficer(peerHeadOffId, { is_available: false }, 'department_head', IDS.headA);
    } catch (e) {
      peerHeadBlocked = e.statusCode === 403 && e.code === 'FORBIDDEN';
    }
    check(peerHeadBlocked, 'A10.3 Dept Head blocked from modifying another Dept Head');

    // Dept Head cannot modify demoted Citizen's retained officer record (officerA2 was demoted to citizen)
    let demotedBlocked = false;
    try {
      await officerService.updateOfficer(IDS.offRecA2, { is_available: false }, 'department_head', IDS.headA);
    } catch (e) {
      demotedBlocked = e.statusCode === 403 && e.code === 'FORBIDDEN';
    }
    check(demotedBlocked, 'A10.4 Dept Head blocked from modifying demoted Citizen historical officer row');

    // Dept Head cannot modify inactive officer (officerA1 was deactivated)
    let inactiveBlocked = false;
    try {
      await officerService.updateOfficer(IDS.offRecA1, { is_available: false }, 'department_head', IDS.headA);
    } catch (e) {
      inactiveBlocked = e.statusCode === 403 && e.code === 'USER_INACTIVE';
    }
    check(inactiveBlocked, 'A10.5 Dept Head blocked from modifying inactive officer account');

    // Admin still able to update Dept Head record
    const adminUpdHead = await officerService.updateOfficer(peerHeadOffId, { designation: 'Senior Dept Head' }, 'admin', IDS.admin1);
    check(adminUpdHead.designation === 'Senior Dept Head', 'A10.6 Admin retains management access over Dept Head records');
  }

  // ── TASK A11: Socket.IO Access-Token Expiration & Timer Enforcement ─────────
  {
    const { scheduleSocketExpiryTimer, clearSocketExpiryTimer } = require('../../src/realtime/socketAuth');
    const jwtUtil = require('../../src/utils/jwt');

    const alreadyExpiredTok = jwtUtil.generateAccessToken(
      { sub: IDS.admin1, role: 'admin', email: 'admin1@example.test' },
      { expiresIn: -10 }
    );
    const handshakeErr = await new Promise((resolve) => {
      socketAuthMiddleware({ handshake: { auth: { token: alreadyExpiredTok } } }, resolve);
    });
    check(handshakeErr && handshakeErr.data?.error === 'TOKEN_EXPIRED', 'A11.1 Socket.IO handshake rejects expired JWT');

    // Connected socket holding short-lived JWT auto-disconnects when timer fires
    const shortTok = jwtUtil.generateAccessToken(
      { sub: IDS.admin1, role: 'admin', email: 'admin1@example.test' },
      { expiresIn: 1 }
    );
    const connectedSock = {
      id: 'sock-exp-1',
      connected: true,
      handshake: { auth: { token: shortTok } },
      rooms: new Set(['sock-exp-1', 'role:admin']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; this.connected = false; },
    };

    const hsResult = await new Promise((resolve) => socketAuthMiddleware(connectedSock, resolve));
    check(hsResult === undefined && Number.isFinite(connectedSock.authContext?.tokenExpiresAtMs), 'A11.2 Handshake stores tokenExpiresAtMs on socket.authContext');

    scheduleSocketExpiryTimer(connectedSock);
    await new Promise((resolve) => setTimeout(resolve, 1150));
    check(
      connectedSock.disconnected === true &&
      connectedSock.emitted.some((e) => e.p?.error === 'TOKEN_EXPIRED') &&
      connectedSock.left.includes('role:admin'),
      'A11.3 Expiry timer automatically leaves rooms and disconnects idle socket upon JWT expiration'
    );
    clearSocketExpiryTimer(connectedSock);

    // Event revalidation also rejects expired socket immediately even without timer
    const manualExpiredSock = {
      id: 'sock-exp-2',
      user: { id: IDS.admin1, role: 'admin', departmentId: null },
      authContext: { tokenExpiresAtMs: Date.now() - 1000 },
      rooms: new Set(['sock-exp-2', 'role:admin']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };
    const revalExp = await revalidateSocketSession(manualExpiredSock);
    check(revalExp === null && manualExpiredSock.disconnected === true && manualExpiredSock.emitted[0]?.p?.error === 'TOKEN_EXPIRED', 'A11.4 revalidateSocketSession rejects expired socket and disconnects cleanly');
  }

  // ── TASK A12: Batched Fail-Closed Protected Passive Broadcasts ──────────────
  {
    const http = require('http');
    const emitter = require('../../src/realtime/emitter');
    const { realtimeNamespace } = realtime.initRealtime(http.createServer());

    const activeAdminSock = {
      id: 's-admin-ok',
      user: { id: IDS.admin1, role: 'admin', departmentId: null },
      authContext: { tokenExpiresAtMs: Date.now() + 60000 },
      rooms: new Set(['s-admin-ok', 'role:admin']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };

    const expiredAdminSock = {
      id: 's-admin-exp',
      user: { id: IDS.admin2, role: 'admin', departmentId: null },
      authContext: { tokenExpiresAtMs: Date.now() - 500 },
      rooms: new Set(['s-admin-exp', 'role:admin']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };

    const deactivatedInRoomSock = {
      id: 's-off-deact',
      user: { id: IDS.officerA1, role: 'officer', departmentId: IDS.deptA }, // deactivated in store
      authContext: { tokenExpiresAtMs: Date.now() + 60000 },
      rooms: new Set(['s-off-deact', `department:${IDS.deptA}`]),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };

    const activeDeptHeadSock = {
      id: 's-head-ok',
      user: { id: IDS.headA, role: 'department_head', departmentId: IDS.deptA },
      authContext: { tokenExpiresAtMs: Date.now() + 60000 },
      rooms: new Set(['s-head-ok', `department:${IDS.deptA}`, 'complaint:77777777-7777-4777-8777-777777777777']),
      emitted: [],
      left: [],
      disconnected: false,
      emit(evt, p) { this.emitted.push({ evt, p }); },
      leave(r) { this.left.push(r); },
      disconnect() { this.disconnected = true; },
    };

    realtimeNamespace.sockets.set(activeAdminSock.id, activeAdminSock);
    realtimeNamespace.sockets.set(expiredAdminSock.id, expiredAdminSock);
    realtimeNamespace.sockets.set(deactivatedInRoomSock.id, deactivatedInRoomSock);
    realtimeNamespace.sockets.set(activeDeptHeadSock.id, activeDeptHeadSock);
    realtimeNamespace.adapter.rooms.set('role:admin', new Set([activeAdminSock.id, expiredAdminSock.id]));
    realtimeNamespace.adapter.rooms.set(`department:${IDS.deptA}`, new Set([deactivatedInRoomSock.id, activeDeptHeadSock.id]));
    realtimeNamespace.adapter.rooms.set('complaint:77777777-7777-4777-8777-777777777777', new Set([activeDeptHeadSock.id]));

    const adminDelivered = await emitter.emitToAdmin('complaint:escalated', { complaintId: '77777777-7777-4777-8777-777777777777' });
    check(
      adminDelivered === 1 &&
      activeAdminSock.emitted.some((e) => e.evt === 'complaint:escalated') &&
      expiredAdminSock.disconnected === true &&
      !expiredAdminSock.emitted.some((e) => e.evt === 'complaint:escalated'),
      'A12.1 Protected admin broadcast delivers only to active non-expired admin socket and disconnects expired socket'
    );

    const deptDelivered = await emitter.emitToDepartment(IDS.deptA, 'complaint:status_changed', { complaintId: '77777777-7777-4777-8777-777777777777' });
    check(
      deptDelivered === 1 &&
      activeDeptHeadSock.emitted.some((e) => e.evt === 'complaint:status_changed') &&
      deactivatedInRoomSock.disconnected === true &&
      !deactivatedInRoomSock.emitted.some((e) => e.evt === 'complaint:status_changed'),
      'A12.2 Protected department broadcast disconnects deactivated user without delivering event'
    );

    // Move complaint from deptA -> deptB; headA remains in complaint room -> must be removed & skipped
    store.complaints[0].department_id = IDS.deptB;
    const compDelivered = await emitter.emitToComplaintRoom('77777777-7777-4777-8777-777777777777', 'chat:message_received', { messageId: 'm1' });
    check(
      compDelivered === 0 &&
      activeDeptHeadSock.left.includes('complaint:77777777-7777-4777-8777-777777777777') &&
      !activeDeptHeadSock.emitted.some((e) => e.evt === 'chat:message_received'),
      'A12.3 Complaint room broadcast removes and skips staff socket after complaint transferred out of department'
    );

    // Fail-closed behavior on DB authorization query failure
    store.failNextBatchAuth = true;
    const failClosedDelivered = await emitter.emitToAdmin('complaint:escalated', { complaintId: 'x' });
    check(failClosedDelivered === 0, 'A12.4 Protected broadcast fails closed (0 delivered) when authorization query fails');
  }

  console.log(`\nStage A Isolated Security Verification: ${passed}/${passed} checks passed.\n`);
}

runTests().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
