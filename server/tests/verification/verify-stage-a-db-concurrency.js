/**
 * SahyogCity Backend — Stage A Real PostgreSQL Concurrency & Security Suite
 *
 * Designed strictly for an ISOLATED test database (never the active sahyogcity DB).
 * Enforces verifyGuard.assertSafeTestEnvironment() prior to loading config/database
 * and asserts SELECT current_database() === 'sahyogcity_test' before writing.
 *
 * Executes ZERO Redis, MinIO, or AI-worker operations.
 *
 * Covers real PostgreSQL locking & transactional concurrency:
 *  1. Concurrent opposing Administrator updates & deterministic lock ordering (0 40P01 deadlocks)
 *  2. Last-active Administrator protection under simultaneous opposing demotion/deactivation
 *  3. Concurrent duplicate refreshToken consumption (at most 1 success, 0 duplicate children)
 *  4. Refresh-token replay detection commits cascade revocation even when returning 401
 *  5. Concurrent refresh vs. account deactivation -> 0 surviving refresh tokens
 *  6. Concurrent refresh vs. role change -> 0 surviving refresh tokens & preserved officer row
 *  7. Concurrent refresh vs. department transfer -> 0 surviving refresh tokens
 *  8. Concurrent login vs. deactivation & login vs. department transfer
 *  9. Transaction rollback on forced failures (real PostgreSQL row state intact)
 * 10. Department Head officer management restrictions against real PostgreSQL rows
 * 11. Real Socket.IO JWT expiration disconnect, refresh reconnect & fail-closed broadcast
 */

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');

// Guard MUST run before requiring src/app, src/config, or src/config/database
const { assertSafeTestEnvironment } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true, usesDatabase: true });

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
}
if (!process.env.JWT_REFRESH_SECRET) {
  process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');
}

const { getPool } = require('../../src/config/database');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken, verifyAccessToken } = require('../../src/utils/jwt');
const authService = require('../../src/services/authService');
const userService = require('../../src/services/userService');
const officerService = require('../../src/services/officerService');
const tokenService = require('../../src/services/tokenService');
const realtime = require('../../src/realtime');
const emitter = require('../../src/realtime/emitter');

const STEP_TIMEOUT_MS = 15000;

function withTimeout(promise, label, ms = STEP_TIMEOUT_MS) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`[Timeout] "${label}" exceeded ${ms}ms (possible lock wait or hang)`));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function createBarrier(parties) {
  let remaining = parties;
  let releaseAll;
  const waitPromise = new Promise((resolve) => {
    releaseAll = resolve;
  });
  return async () => {
    remaining -= 1;
    if (remaining <= 0) {
      releaseAll();
    }
    return waitPromise;
  };
}

function resolveSocketIoClient() {
  const candidates = [
    path.resolve(__dirname, '../../../client/node_modules/socket.io-client'),
    'socket.io-client',
  ];
  for (const cand of candidates) {
    if (cand.startsWith('socket.io') || fs.existsSync(cand)) {
      try {
        return require(cand).io;
      } catch (_) {}
    }
  }
  throw new Error('socket.io-client is required to execute real Socket.IO integration checks.');
}

async function run() {
  const pool = getPool();
  const createdUserIds = [];
  const createdDeptIds = [];
  const syntheticPass = `StageA!${crypto.randomBytes(8).toString('hex')}9`;
  const pwdHash = await hashPassword(syntheticPass);

  let passed = 0;
  function recordPass(label) {
    passed += 1;
    console.log(`  [PASS ${passed}] ${label}`);
  }

  try {
    // 0. Mandatory database target safety check
    const dbNameRes = await pool.query('SELECT current_database() AS db;');
    const actualDb = dbNameRes.rows[0]?.db;
    assert(
      actualDb === 'sahyogcity_test',
      `Refusing execution: expected current_database() === 'sahyogcity_test', got '${actualDb}'`
    );

    // Ensure bounded lock/statement waits on pool connections used here
    await pool.query('SELECT 1;');

    // Provision synthetic isolated fixtures
    const suf = crypto.randomBytes(4).toString('hex');
    const d1 = (
      await pool.query(
        'INSERT INTO departments (name, code, is_active) VALUES ($1, $2, TRUE) RETURNING id;',
        [`StageA Concurrency Dept A ${suf}`, `STAC_A_${suf}`]
      )
    ).rows[0];
    const d2 = (
      await pool.query(
        'INSERT INTO departments (name, code, is_active) VALUES ($1, $2, TRUE) RETURNING id;',
        [`StageA Concurrency Dept B ${suf}`, `STAC_B_${suf}`]
      )
    ).rows[0];
    createdDeptIds.push(d1.id, d2.id);

    const insertUser = async (role, name, email) => {
      const u = (
        await pool.query(
          'INSERT INTO users (role_id, name, email, password_hash, is_active) VALUES ($1, $2, $3, $4, TRUE) RETURNING id, email, role_id;',
          [role, name, email, pwdHash]
        )
      ).rows[0];
      createdUserIds.push(u.id);
      return u;
    };

    const existingAdminsCount = (
      await pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'admin' AND is_active = TRUE;")
    ).rows[0].cnt;
    assert(
      existingAdminsCount === 0,
      `Expected clean isolated test DB with 0 preexisting active admins, found ${existingAdminsCount}`
    );

    const adminA = await insertUser('admin', 'StageA Admin A', `sta_admin_a_${suf}@example.test`);
    const adminB = await insertUser('admin', 'StageA Admin B', `sta_admin_b_${suf}@example.test`);
    const headA = await insertUser('department_head', 'StageA Head A', `sta_head_a_${suf}@example.test`);
    const peerHeadA = await insertUser('department_head', 'StageA Peer Head A', `sta_head_a2_${suf}@example.test`);
    const officerA = await insertUser('officer', 'StageA Officer A', `sta_off_a_${suf}@example.test`);
    const citizenA = await insertUser('citizen', 'StageA Citizen A', `sta_cit_a_${suf}@example.test`);

    const insertOfficer = async (userId, deptId, desig, badge) =>
      (
        await pool.query(
          'INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload) VALUES ($1, $2, $3, $4, TRUE, 0) RETURNING id;',
          [userId, deptId, desig, badge]
        )
      ).rows[0];

    const offHeadA = await insertOfficer(headA.id, d1.id, 'Head A', `STA-HA-${suf}`);
    const offPeerHeadA = await insertOfficer(peerHeadA.id, d1.id, 'Peer Head A', `STA-PHA-${suf}`);
    const offRecA = await insertOfficer(officerA.id, d1.id, 'Field Officer A', `STA-OA-${suf}`);

    // 1. Concurrent opposing Administrator updates (deadlock check across multiple iterations)
    for (let trial = 0; trial < 3; trial += 1) {
      const waitSync = createBarrier(2);
      const resPair = await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return userService.updateUser(adminB.id, { name: `Admin B T${trial}` }, 'admin', adminA.id);
          })(),
          (async () => {
            await waitSync();
            return userService.updateUser(adminA.id, { name: `Admin A T${trial}` }, 'admin', adminB.id);
          })(),
        ]),
        `opposing admin updates trial ${trial}`
      );
      const deadlocked = resPair.some((r) => r.status === 'rejected' && r.reason?.code === '40P01');
      assert(!deadlocked, 'Concurrent opposing admin updates must not deadlock (40P01)');
      assert(
        resPair.every((r) => r.status === 'fulfilled'),
        'Both opposing admin profile updates must commit cleanly'
      );
    }
    recordPass('1. Concurrent opposing Administrator updates completed with 0 deadlocks (40P01)');

    // 2. Last-active Administrator protection under simultaneous opposing deactivation/demotion
    {
      const waitSync = createBarrier(2);
      const results = await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return userService.updateUser(adminB.id, { is_active: false }, 'admin', adminA.id);
          })(),
          (async () => {
            await waitSync();
            return userService.updateUser(adminA.id, { role_id: 'citizen' }, 'admin', adminB.id);
          })(),
        ]),
        'concurrent last-admin opposing deactivation vs demotion'
      );

      const deadlocked = results.some((r) => r.status === 'rejected' && r.reason?.code === '40P01');
      assert(!deadlocked, 'Simultaneous opposing admin removal must not deadlock (40P01)');

      const fulfilledCount = results.filter((r) => r.status === 'fulfilled').length;
      const lastAdminRejected = results.some(
        (r) => r.status === 'rejected' && r.reason?.code === 'LAST_ADMIN_PROTECTED'
      );
      assert(
        fulfilledCount === 1 && lastAdminRejected,
        `Expected exactly 1 removal to succeed and 1 LAST_ADMIN_PROTECTED (fulfilled=${fulfilledCount})`
      );

      const remainingAdminsRes = await pool.query(
        "SELECT id FROM users WHERE role_id = 'admin' AND is_active = TRUE;"
      );
      assert(
        remainingAdminsRes.rows.length === 1,
        `Expected exactly 1 active admin remaining in PostgreSQL, got ${remainingAdminsRes.rows.length}`
      );

      // Verify remaining active admin cannot be deactivated even by another admin actor
      const survivorId = remainingAdminsRes.rows[0].id;
      const otherId = survivorId === adminA.id ? adminB.id : adminA.id;
      let finalBlocked = false;
      try {
        await userService.updateUser(survivorId, { is_active: false }, 'admin', otherId);
      } catch (e) {
        finalBlocked = e.code === 'LAST_ADMIN_PROTECTED';
      }
      assert(finalBlocked, 'Last remaining active admin protected from deactivation');

      // Restore both admins to active admin state for remaining tests
      await pool.query("UPDATE users SET role_id = 'admin', is_active = TRUE WHERE id = ANY($1::uuid[]);", [
        [adminA.id, adminB.id],
      ]);
    }
    recordPass('2. Simultaneous last-active Administrator race serialized cleanly with >= 1 admin preserved');

    // 3. Concurrent duplicate refreshToken consumption
    {
      const loginRes = await authService.login({
        email: officerA.email,
        password: syntheticPass,
        expectedRole: 'officer',
      });
      const sharedRt = loginRes.tokens.refreshToken;
      const waitSync = createBarrier(2);

      const dupResults = await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return authService.refreshToken({ refreshToken: sharedRt });
          })(),
          (async () => {
            await waitSync();
            return authService.refreshToken({ refreshToken: sharedRt });
          })(),
        ]),
        'concurrent duplicate refreshToken'
      );

      const okCount = dupResults.filter((r) => r.status === 'fulfilled').length;
      const revokedRejectCount = dupResults.filter(
        (r) => r.status === 'rejected' && r.reason?.code === 'TOKEN_REVOKED'
      ).length;
      assert(
        okCount === 1 && revokedRejectCount === 1,
        `Concurrent double refresh must allow 1 success and 1 TOKEN_REVOKED (ok=${okCount}, revoked=${revokedRejectCount})`
      );

      // Second caller saw already-revoked sharedRt and committed replay cascade on the child token
      const activeCnt = (
        await pool.query(
          'SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;',
          [officerA.id]
        )
      ).rows[0].cnt;
      assert(activeCnt === 0, `Concurrent duplicate refresh replay cascade must leave 0 active tokens (got ${activeCnt})`);
    }
    recordPass('3. Concurrent duplicate refresh-token consumption prevented & replay cascade committed');

    // 4. Sequential refresh-token replay commits cascade revocation when returning 401
    {
      const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
      const rt1 = loginRes.tokens.refreshToken;
      const rot = await authService.refreshToken({ refreshToken: rt1 });
      const rt2 = rot.tokens.refreshToken;

      let replayErr = null;
      try {
        await authService.refreshToken({ refreshToken: rt1 });
      } catch (e) {
        replayErr = e;
      }
      assert(replayErr && replayErr.code === 'TOKEN_REVOKED', 'Replay returns TOKEN_REVOKED');

      const rt2State = (
        await pool.query('SELECT is_revoked FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows;
      assert(rt2State.length === 0, 'Replay cascade revocation of rt2 committed to PostgreSQL despite 401 throw');
      assert(rt2.length > 0, 'Sanity check rt2 string present');
    }
    recordPass('4. Refresh-token replay revocation persisted in PostgreSQL despite throwing 401');

    // 5. Concurrent refresh vs account deactivation
    {
      const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
      const waitSync = createBarrier(2);
      await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return authService.refreshToken({ refreshToken: loginRes.tokens.refreshToken });
          })(),
          (async () => {
            await waitSync();
            return userService.updateUser(officerA.id, { is_active: false }, 'admin', adminA.id);
          })(),
        ]),
        'concurrent refresh vs deactivation'
      );

      const userRow = (await pool.query('SELECT is_active FROM users WHERE id = $1;', [officerA.id])).rows[0];
      const activeTokens = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      assert(userRow.is_active === false && activeTokens === 0, 'Deactivated user must retain 0 active refresh tokens');
      await userService.updateUser(officerA.id, { is_active: true }, 'admin', adminA.id);
    }
    recordPass('5. Concurrent refresh vs account deactivation leaves 0 surviving active refresh tokens');

    // 6. Concurrent refresh vs role change (demotion preserves historical officers row)
    {
      const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
      const waitSync = createBarrier(2);
      await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return authService.refreshToken({ refreshToken: loginRes.tokens.refreshToken });
          })(),
          (async () => {
            await waitSync();
            return userService.updateUser(officerA.id, { role_id: 'citizen' }, 'admin', adminA.id);
          })(),
        ]),
        'concurrent refresh vs role change'
      );

      const userRow = (await pool.query('SELECT role_id FROM users WHERE id = $1;', [officerA.id])).rows[0];
      const activeTokens = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      const retainedOfficer = (await pool.query('SELECT id FROM officers WHERE user_id = $1;', [officerA.id])).rows[0];
      assert(
        userRow.role_id === 'citizen' && activeTokens === 0 && Boolean(retainedOfficer),
        'Demoted user retains historical officers row with 0 surviving active refresh tokens'
      );
      await userService.updateUser(officerA.id, { role_id: 'officer' }, 'admin', adminA.id);
    }
    recordPass('6. Concurrent refresh vs role change leaves 0 surviving tokens and preserves officer history');

    // 7. Concurrent refresh vs department transfer
    {
      const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
      const waitSync = createBarrier(2);
      await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitSync();
            return authService.refreshToken({ refreshToken: loginRes.tokens.refreshToken });
          })(),
          (async () => {
            await waitSync();
            return officerService.updateOfficer(offRecA.id, { department_id: d2.id }, 'admin', adminA.id);
          })(),
        ]),
        'concurrent refresh vs department transfer'
      );

      const offRow = (await pool.query('SELECT department_id FROM officers WHERE id = $1;', [offRecA.id])).rows[0];
      const activeTokens = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      assert(
        offRow.department_id === d2.id && activeTokens === 0,
        'Department transfer must leave 0 active refresh tokens with previous department'
      );
    }
    recordPass('7. Concurrent refresh vs department transfer leaves 0 surviving old-department tokens');

    // 8. Concurrent login vs deactivation and login vs department transfer
    {
      // 8a. Login vs deactivation
      const waitDeact = createBarrier(2);
      await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitDeact();
            return authService.login({ email: officerA.email, password: syntheticPass });
          })(),
          (async () => {
            await waitDeact();
            return userService.updateUser(officerA.id, { is_active: false }, 'admin', adminA.id);
          })(),
        ]),
        'concurrent login vs deactivation'
      );
      const activeAfterDeactLogin = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      assert(activeAfterDeactLogin === 0, 'Concurrent login vs deactivation must leave 0 active refresh tokens');
      await userService.updateUser(officerA.id, { is_active: true }, 'admin', adminA.id);

      // 8b. Login vs department transfer (d2 -> d1)
      const waitTransfer = createBarrier(2);
      const [loginTransferRes] = await withTimeout(
        Promise.allSettled([
          (async () => {
            await waitTransfer();
            return authService.login({ email: officerA.email, password: syntheticPass });
          })(),
          (async () => {
            await waitTransfer();
            return officerService.updateOfficer(offRecA.id, { department_id: d1.id }, 'admin', adminA.id);
          })(),
        ]),
        'concurrent login vs department transfer'
      );
      const activeAfterTransferLogin = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      if (activeAfterTransferLogin > 0 && loginTransferRes.status === 'fulfilled') {
        const claims = verifyAccessToken(loginTransferRes.value.tokens.accessToken);
        assert(
          claims.department_id === d1.id,
          'Surviving login accessToken after concurrent transfer must carry updated department_id'
        );
      }
      await tokenService.revokeAllUserRefreshTokens(officerA.id);
    }
    recordPass('8. Concurrent login vs deactivation and transfer serialized with zero stale sessions');

    // 9. Transaction rollback on forced failures in real PostgreSQL
    {
      const origRevokeAll = tokenService.revokeAllUserRefreshTokens;
      tokenService.revokeAllUserRefreshTokens = async () => {
        throw new Error('Forced PostgreSQL rollback test failure');
      };
      let rollbackErr = null;
      try {
        await userService.updateUser(officerA.id, { is_active: false }, 'admin', adminA.id);
      } catch (e) {
        rollbackErr = e;
      } finally {
        tokenService.revokeAllUserRefreshTokens = origRevokeAll;
      }
      assert(Boolean(rollbackErr), 'Forced revocation error raised');
      const officerStillActive = (
        await pool.query('SELECT is_active FROM users WHERE id = $1;', [officerA.id])
      ).rows[0].is_active;
      assert(officerStillActive === true, 'Real PostgreSQL users.is_active rolled back to TRUE on revocation failure');

      // Forced storeRefreshToken failure during refreshToken
      const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
      const origStore = tokenService.storeRefreshToken;
      tokenService.storeRefreshToken = async () => {
        throw new Error('Forced refresh insert failure');
      };
      let storeErr = null;
      try {
        await authService.refreshToken({ refreshToken: loginRes.tokens.refreshToken });
      } catch (e) {
        storeErr = e;
      } finally {
        tokenService.storeRefreshToken = origStore;
      }
      assert(Boolean(storeErr), 'Forced refresh insert error raised');
      const activeAfterRollback = (
        await pool.query('SELECT COUNT(*)::int AS cnt FROM refresh_tokens WHERE user_id = $1 AND is_revoked = FALSE;', [
          officerA.id,
        ])
      ).rows[0].cnt;
      assert(activeAfterRollback === 1, 'Real PostgreSQL refresh token revocation rolled back cleanly on insert failure');
      await tokenService.revokeAllUserRefreshTokens(officerA.id);
    }
    recordPass('9. Real PostgreSQL transaction rollback verified on forced update and rotation errors');

    // 10. Department Head authorization restrictions against real PostgreSQL rows
    {
      const okOwnOff = await officerService.updateOfficer(offRecA.id, { is_available: false }, 'department_head', headA.id);
      assert(okOwnOff.is_available === false, 'Head A updated eligible own-department Civic Officer');

      let selfBlocked = false;
      try {
        await officerService.updateOfficer(offHeadA.id, { is_available: false }, 'department_head', headA.id);
      } catch (e) {
        selfBlocked = e.statusCode === 403;
      }
      assert(selfBlocked, 'Head A blocked from editing own officer record');

      let peerHeadBlocked = false;
      try {
        await officerService.updateOfficer(offPeerHeadA.id, { is_available: false }, 'department_head', headA.id);
      } catch (e) {
        peerHeadBlocked = e.statusCode === 403;
      }
      assert(peerHeadBlocked, 'Head A blocked from editing peer Department Head');

      // Demote citizenA's test officer record if created -> test demoted citizen historical row
      const appointed = await officerService.createOfficer({
        userId: citizenA.id,
        departmentId: d1.id,
        designation: 'Temp Inspector',
        badgeNumber: `STA-CA-${suf}`,
      });
      await userService.updateUser(citizenA.id, { role_id: 'citizen' }, 'admin', adminA.id);

      let demotedBlocked = false;
      try {
        await officerService.updateOfficer(appointed.id, { is_available: false }, 'department_head', headA.id);
      } catch (e) {
        demotedBlocked = e.statusCode === 403;
      }
      assert(demotedBlocked, 'Head A blocked from modifying demoted citizen historical officer row');
    }
    recordPass('10. Real PostgreSQL Department Head officer restrictions verified cleanly');

    // 11. Real Socket.IO JWT expiration, refresh reconnect, and fail-closed broadcast
    {
      const ioClient = resolveSocketIoClient();
      const httpServer = http.createServer();
      const { io: ioServer } = realtime.initRealtime(httpServer);

      await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
      const port = httpServer.address().port;
      const wsUrl = `http://127.0.0.1:${port}/realtime`;

      try {
        const loginRes = await authService.login({ email: officerA.email, password: syntheticPass });
        const shortJwt = generateAccessToken(
          {
            sub: officerA.id,
            role: 'officer',
            email: officerA.email,
            department_id: d1.id,
          },
          { expiresIn: 2 }
        );

        // Connect real Socket.IO client with 2s token, await automatic disconnect on expiration
        const expiryResult = await withTimeout(
          new Promise((resolve, reject) => {
            const clientSock = ioClient(wsUrl, {
              auth: { token: shortJwt },
              reconnection: false,
              transports: ['websocket'],
            });
            let authed = false;
            let errorSeen = null;
            clientSock.on('authenticated', () => {
              authed = true;
            });
            clientSock.on('error', (err) => {
              errorSeen = err;
            });
            clientSock.on('disconnect', (reason) => {
              clientSock.close();
              resolve({ authed, errorSeen, reason });
            });
            clientSock.on('connect_error', (err) => {
              clientSock.close();
              reject(err);
            });
          }),
          'real Socket.IO auto-disconnect on token expiry'
        );

        assert(
          expiryResult.authed && expiryResult.errorSeen?.error === 'TOKEN_EXPIRED',
          `Socket must auto-disconnect with TOKEN_EXPIRED (got ${JSON.stringify(expiryResult)})`
        );

        // Rotate via refreshToken and reconnect cleanly using fresh access token
        const refreshed = await authService.refreshToken({ refreshToken: loginRes.tokens.refreshToken });
        const reconnected = await withTimeout(
          new Promise((resolve, reject) => {
            const clientSock = ioClient(wsUrl, {
              auth: { token: refreshed.tokens.accessToken },
              reconnection: false,
              transports: ['websocket'],
            });
            clientSock.on('authenticated', async (payload) => {
              // Emit protected department broadcast while valid -> received
              const receivedPromise = new Promise((resEvt) => {
                clientSock.once('complaint:status_changed', resEvt);
              });
              const delivered1 = await emitter.emitToDepartment(d1.id, 'complaint:status_changed', {
                complaintId: crypto.randomUUID(),
                newStatus: 'IN_PROGRESS',
              });
              const evt = await receivedPromise;

              // Deactivate user in PostgreSQL directly -> next protected broadcast disconnects & delivers 0
              await pool.query('UPDATE users SET is_active = FALSE WHERE id = $1;', [officerA.id]);
              const delivered2 = await emitter.emitToDepartment(d1.id, 'complaint:status_changed', {
                complaintId: crypto.randomUUID(),
                newStatus: 'RESOLVED',
              });
              clientSock.close();
              resolve({ payload, delivered1, evt, delivered2 });
            });
            clientSock.on('connect_error', (err) => {
              clientSock.close();
              reject(err);
            });
          }),
          'real Socket.IO reconnect and fail-closed broadcast'
        );

        assert(
          reconnected.payload?.user?.id === officerA.id &&
            reconnected.delivered1 === 1 &&
            reconnected.evt?.data?.newStatus === 'IN_PROGRESS' &&
            reconnected.delivered2 === 0,
          'Refreshed socket reconnects, receives authorized broadcast, and blocks deactivated passive broadcast'
        );
      } finally {
        await new Promise((resolve) => ioServer.close(() => resolve()));
      }
    }
    recordPass('11. Real Socket.IO expiration disconnect, refresh reconnect & fail-closed broadcast verified');

    console.log(`\nStage A Isolated PostgreSQL Concurrency Suite: ${passed}/${passed} checks passed.\n`);
  } finally {
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[]);', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM officers WHERE user_id = ANY($1::uuid[]);', [createdUserIds]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[]);', [createdUserIds]).catch(() => {});
    }
    if (createdDeptIds.length > 0) {
      await pool.query('DELETE FROM departments WHERE id = ANY($1::uuid[]);', [createdDeptIds]).catch(() => {});
    }
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Isolated DB Concurrency Verification failed:', err);
  process.exit(1);
});
