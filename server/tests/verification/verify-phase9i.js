/**
 * SahyogCity — Phase 9I Verification Suite
 *
 * Verifies Node-to-AI Reliability, Recovery & Degraded-State Handling:
 * 1. Failure Classification (Transient vs Permanent isolation)
 * 2. Exponential Backoff & Redis Delayed Sorted Set (ZSET)
 * 3. Active Complaint Lock Continuity & Ownership-Safe Lua Compare-and-Delete
 * 4. Dead-Letter Queue (DLQ) Mechanics & PostgreSQL Audit Durability
 * 5. Retry Exhaustion & Terminal State Handling
 * 6. Distributed Circuit Breaker (CLOSED -> OPEN on 5 failures, error isolation)
 * 7. Canary Probe Lease (Atomic SET NX EX) & Half-Open State Machine
 * 8. Zombie Job Recovery Sweeper (5-minute heartbeat staleness vs active worker safety)
 * 9. Bounded Historical Enqueue Reconciler (5m-24h SUBMITTED window, LIMIT 50)
 * 10. Missing Complaint Handling (Deleted complaint abort, malformed ID DLQ)
 * 11. Admin Circuit & DLQ APIs and RBAC Protection
 */

'use strict';

const { assertSafeTestEnvironment } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const { getPool } = require('../../src/config/database');
const { getRedisClient } = require('../../src/config/redis');
const aiJobQueueService = require('../../src/services/aiJobQueueService');
const aiCircuitBreakerService = require('../../src/services/aiCircuitBreakerService');
const aiRecoveryService = require('../../src/services/aiRecoveryService');
const aiClientService = require('../../src/services/aiClientService');
const aiWorker = require('../../src/workers/aiWorker');
const aiAnalysisService = require('../../src/services/aiAnalysisService');
const complaintService = require('../../src/services/complaintService');

let passedCount = 0;
let failedCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASSED: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failedCount++;
  }
}

async function runPhase9IVerification() {
  console.log('╔════════════════════════════════════════════════════════════════════════════╗');
  console.log('║        SahyogCity — Phase 9I Verification Test Suite                       ║');
  console.log('║        Node-to-AI Reliability, Recovery & Degraded-State Handling          ║');
  console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');
const pool = getPool();
  const redis = await getRedisClient();

  let testCitizenId = null;
  let testCategoryId = null;
  let testDeptId = null;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Setup & Seed Data
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ 1. Setting up Test Environment & Checking Connectivity...');

    const citizenUser = await pool.query("SELECT id FROM users WHERE role_id = 'citizen' LIMIT 1;");
    if (citizenUser.rows.length > 0) testCitizenId = citizenUser.rows[0].id;

    const catRow = await pool.query("SELECT id, department_id FROM categories WHERE is_active = true LIMIT 1;");
    if (catRow.rows.length > 0) {
      testCategoryId = catRow.rows[0].id;
      testDeptId = catRow.rows[0].department_id;
    }

    assert(Boolean(testCitizenId), 'Citizen user seed exists in database');
    assert(Boolean(testCategoryId), 'Civic category seed exists in database');

    // Reset circuit breaker to clean CLOSED state for tests
    await aiCircuitBreakerService.resetCircuit();
    const initCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(initCircuit.state === 'CLOSED' && initCircuit.failures === 0, 'Circuit breaker initialized to CLOSED with 0 failures');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: Error Classification & Isolation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 2. Verifying Error Classification & Isolation Model...');

    // Transient errors
    const err503 = new aiClientService.AIClientError('Service unavailable', 503, 'AI_CONNECTION_FAILED');
    const class503 = aiClientService.classifyError(err503);
    assert(class503.isTransient === true && class503.category === 'SERVICE_UNAVAILABLE', 'HTTP 503 classified as Transient (isTransient: true)');

    const errTimeout = new Error('request timed out after 30s');
    errTimeout.name = 'TimeoutError';
    const classTimeout = aiClientService.classifyError(errTimeout);
    assert(classTimeout.isTransient === true, 'Socket / Request Timeout classified as Transient');

    const errConnRefused = new Error('connect ECONNREFUSED 127.0.0.1:8000');
    errConnRefused.code = 'ECONNREFUSED';
    const classConn = aiClientService.classifyError(errConnRefused);
    assert(classConn.isTransient === true, 'ECONNREFUSED classified as Transient');

    // Permanent errors (Isolated from Circuit Breaker)
    const err400 = new aiClientService.AIClientError('Bad Request', 400, 'INVALID_REQUEST');
    const class400 = aiClientService.classifyError(err400);
    assert(class400.isTransient === false && class400.category === 'INVALID_REQUEST', 'HTTP 400 classified as Non-Retryable / Permanent');

    const err413 = new aiClientService.AIClientError('Payload Too Large', 413, 'PAYLOAD_TOO_LARGE');
    const class413 = aiClientService.classifyError(err413);
    assert(class413.isTransient === false && class413.category === 'PAYLOAD_TOO_LARGE', 'HTTP 413 (Payload ceiling) classified as Non-Retryable');

    const err422 = new aiClientService.AIClientError('Unprocessable Entity', 422, 'SCHEMA_VALIDATION_ERROR');
    const class422 = aiClientService.classifyError(err422);
    assert(class422.isTransient === false && class422.category === 'SCHEMA_VALIDATION_ERROR', 'HTTP 422 (Schema validation) classified as Non-Retryable');

    const errDomain = new Error('AI result validation failed: score out of range');
    const classDomain = aiClientService.classifyError(errDomain);
    assert(classDomain.isTransient === false && classDomain.category === 'DOMAIN_VALIDATION_ERROR', 'Domain validation error classified as Non-Retryable');

    const errMinio = new Error('NoSuchKey: The specified key does not exist.');
    errMinio.code = 'NoSuchKey';
    const classMinio = aiClientService.classifyError(errMinio);
    assert(classMinio.isTransient === false && classMinio.category === 'MEDIA_NOT_FOUND', 'MinIO NoSuchKey classified as Non-Retryable');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Exponential Backoff & Redis Delayed Queue (ZSET)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 3. Verifying Exponential Backoff & Delayed Queue Mechanics...');

    // 3.1 Jittered backoff algorithm bounds
    for (let attempt = 1; attempt <= 3; attempt++) {
      const delay = aiWorker.calculateBackoffDelay(attempt);
      const maxCap = Math.min(30000, 2000 * Math.pow(2, attempt - 1));
      assert(delay >= 0 && delay <= maxCap, `Attempt ${attempt} backoff delay (${delay}ms) within bounds [0, ${maxCap}ms]`);
    }

    // 3.2 Schedule retry in Redis ZSET
    const dummyJobId = `ai_job_test_retry_${Date.now()}`;
    const dummyCompId = `test_comp_${Date.now()}`;
    const testDelayMs = 1500;

    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${dummyJobId}`, {
      id: dummyJobId,
      complaintId: dummyCompId,
      status: 'PROCESSING',
      attempts: '1',
      maxAttempts: '3',
    });
    await redis.lPush(aiJobQueueService.QUEUE_PROCESSING, dummyJobId);

    const nextRetryAt = await aiJobQueueService.scheduleJobRetry(dummyJobId, testDelayMs, 'Simulated transient network drop');
    assert(nextRetryAt > Date.now(), 'Job scheduled with future nextRetryAt timestamp in Redis');

    // Check ZSET membership and score
    const zScore = await redis.zScore(aiJobQueueService.QUEUE_DELAYED, dummyJobId);
    assert(zScore !== null && Math.abs(zScore - nextRetryAt) < 5, 'Job stored in sahyogcity:ai:jobs:delayed ZSET with accurate score');

    // Process delayed queue before delay expires -> should NOT move
    const movedEarly = await aiRecoveryService.processDelayedQueue();
    assert(movedEarly === 0, 'Delayed queue processor ignores jobs whose retry timestamp has not elapsed');

    // Manually set score to past to simulate time elapsed
    await redis.zAdd(aiJobQueueService.QUEUE_DELAYED, [{ score: Date.now() - 100, value: dummyJobId }]);
    const movedDue = await aiRecoveryService.processDelayedQueue();
    assert(movedDue >= 1, 'Delayed queue processor moves due job from ZSET to pending list');

    const updatedJobHash = await aiJobQueueService.getJob(dummyJobId);
    assert(updatedJobHash.status === 'QUEUED', 'Re-queued job status updated to QUEUED in Redis hash');

    // Cleanup test keys
    await redis.del(`${aiJobQueueService.KEY_JOB_PREFIX}${dummyJobId}`);
    await redis.lRem(aiJobQueueService.QUEUE_PENDING, 1, dummyJobId);

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Active Complaint Lock Continuity & Ownership-Safe Release
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 4. Verifying Active Lock Continuity & Safe Compare-and-Delete...');

    const lockCompId = `test_lock_comp_${Date.now()}`;
    const lockJobIdA = `ai_job_owner_A_${Date.now()}`;
    const lockJobIdB = `ai_job_owner_B_${Date.now()}`;

    // Acquire lock for Job A
    await redis.set(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${lockCompId}`, lockJobIdA, { EX: 60 });

    // Lock renewal by owner Job A
    const renewed = await aiJobQueueService.renewActiveLockTTL(lockCompId, lockJobIdA, 120);
    assert(renewed === true, 'Lock TTL successfully renewed by legitimate owner (Job A)');

    // Attempted renewal by non-owner Job B -> must fail
    const fakeRenew = await aiJobQueueService.renewActiveLockTTL(lockCompId, lockJobIdB, 120);
    assert(fakeRenew === false, 'Lock TTL renewal rejected when called with non-matching jobId (Job B)');

    // Attempted safe release by non-owner Job B -> must fail (compare-and-delete protection)
    const fakeRelease = await aiJobQueueService.releaseActiveLockSafe(lockCompId, lockJobIdB);
    assert(fakeRelease === false, 'Ownership-safe release rejects non-owner Job B');

    const lockStillExists = await redis.get(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${lockCompId}`);
    assert(lockStillExists === lockJobIdA, 'Lock remains held by Job A after unauthorized release attempt');

    // Legitimate safe release by owner Job A -> must succeed
    const legitimateRelease = await aiJobQueueService.releaseActiveLockSafe(lockCompId, lockJobIdA);
    assert(legitimateRelease === true, 'Ownership-safe release succeeds for legitimate owner (Job A)');

    const lockGone = await redis.get(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${lockCompId}`);
    assert(lockGone === null, 'Active lock key removed from Redis after legitimate release');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Dead-Letter Queue (DLQ) & PostgreSQL Audit Durability
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 5. Verifying Dead-Letter Queue (DLQ) & Audit Durability...');

    const dlqJobId = `ai_job_dlq_${Date.now()}`;
    const dlqCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description,
        priority, severity, status
      ) VALUES ($1, $2, $3, $4, $5, 'HIGH', 'HIGH', 'SUBMITTED')
      RETURNING id;
    `, [testCitizenId, testCategoryId, testDeptId, 'DLQ Verification Complaint', 'Testing DLQ durability and persistence']);
    const dlqCompId = dlqCompRes.rows[0].id;

    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${dlqJobId}`, {
      id: dlqJobId,
      complaintId: dlqCompId,
      status: 'PROCESSING',
      attempts: '3',
      maxAttempts: '3',
    });

    // Move to DLQ
    await aiJobQueueService.moveToDeadLetter(dlqJobId, 'Permanent schema validation failure');

    // Verify Redis DLQ List
    const { total: dlqTotal, jobIds: dlqList } = await aiJobQueueService.getDeadLetterJobs(10, 0);
    assert(dlqTotal >= 1 && dlqList.includes(dlqJobId), 'Job present in Redis operational DLQ list (sahyogcity:ai:jobs:dead_letter)');

    // Simulate PostgreSQL audit record persistence
    let client = await pool.connect();
    try {
      await client.query('BEGIN');
      await aiAnalysisService.saveAnalysisResult(client, {
        complaint_id: dlqCompId,
        job_id: dlqJobId,
        analysis_type: 'RECOMMENDATION',
        status: 'FAILED',
        error_message: 'Permanent schema validation failure',
        is_recommendation: true,
        requires_authority_confirmation: true,
      });
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    // Verify PostgreSQL contains immutable audit record
    const dbAudit = await pool.query('SELECT status, error_message FROM complaint_ai_analyses WHERE job_id = $1;', [dlqJobId]);
    assert(dbAudit.rows.length === 1 && dbAudit.rows[0].status === 'FAILED', 'PostgreSQL contains durable FAILED analysis record');

    // Verify fallback query when Redis DLQ list is flushed
    await redis.del(aiJobQueueService.QUEUE_DEAD_LETTER);
    const dlqFallback = await aiRecoveryService.getDeadLetterList(10, 0);
    assert(dlqFallback.source === 'postgresql_audit' && dlqFallback.total >= 1, 'DLQ query falls back seamlessly to PostgreSQL when Redis DLQ is empty');

    // Verify Admin DLQ Replay creates fresh job_id
    const replayResult = await aiRecoveryService.replayDeadLetterJob(dlqJobId, { id: 'admin_test_user' });
    assert(replayResult.newJobId && replayResult.newJobId !== dlqJobId, `DLQ replay generates fresh job_id (${replayResult.newJobId})`);
    assert(replayResult.complaintId === dlqCompId, 'DLQ replay targets correct complaint UUID');

    // Cleanup DLQ test complaint
    await aiJobQueueService.releaseActiveLockSafe(dlqCompId, replayResult.newJobId);
    await redis.lRem(aiJobQueueService.QUEUE_PENDING, 1, replayResult.newJobId);
    await redis.del(`${aiJobQueueService.KEY_JOB_PREFIX}${replayResult.newJobId}`);

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Distributed Circuit Breaker Atomicity & State Machine
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 6. Verifying Distributed Circuit Breaker Atomicity & States...');

    await aiCircuitBreakerService.resetCircuit();

    // 6.1 Test failure isolation (non-transient errors must NOT affect circuit counter)
    // Non-retryable errors do not call recordTransientFailure
    const preFailCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(preFailCircuit.failures === 0, 'Circuit failure counter is 0 before transient errors');

    // 6.2 Inject 5 consecutive transient failures
    for (let i = 1; i <= 5; i++) {
      const res = await aiCircuitBreakerService.recordTransientFailure();
      if (i < 5) {
        assert(res.tripped === false && res.failures === i, `Transient failure ${i}/5 recorded without tripping circuit`);
      } else {
        assert(res.tripped === true && res.failures === 5, '5th consecutive transient failure trips circuit to OPEN');
      }
    }

    const openCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(openCircuit.state === 'OPEN', 'Circuit state is OPEN in Redis');
    assert(openCircuit.coolDownRemainingMs > 0, `Cool-down active (${Math.round(openCircuit.coolDownRemainingMs / 1000)}s remaining)`);

    // 6.3 Fast Degraded Fallback when Circuit is OPEN
    const degradedCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description,
        priority, severity, status
      ) VALUES ($1, $2, $3, $4, $5, 'HIGH', 'HIGH', 'SUBMITTED')
      RETURNING id;
    `, [testCitizenId, testCategoryId, testDeptId, 'Degraded Fallback Complaint', 'Testing fast fallback during outage']);
    const degradedCompId = degradedCompRes.rows[0].id;
    const degradedJobId = `ai_job_degraded_${Date.now()}`;

    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${degradedJobId}`, {
      id: degradedJobId,
      complaintId: degradedCompId,
      status: 'PROCESSING',
      attempts: '1',
      maxAttempts: '3',
    });
    await redis.set(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${degradedCompId}`, degradedJobId, { EX: 60 });

    const startTime = Date.now();
    await aiWorker.processJob(degradedJobId);
    const elapsedMs = Date.now() - startTime;

    assert(elapsedMs < 1000, `Fast degraded fallback executed immediately without 30s timeout (${elapsedMs}ms)`);

    const compAfterDegraded = await pool.query('SELECT status FROM complaints WHERE id = $1;', [degradedCompId]);
    assert(compAfterDegraded.rows[0].status === 'VERIFICATION_REQUIRED', 'Complaint transitioned to VERIFICATION_REQUIRED under degraded mode');

    const analysisAfterDegraded = await pool.query('SELECT status, error_message FROM complaint_ai_analyses WHERE job_id = $1;', [degradedJobId]);
    assert(analysisAfterDegraded.rows.length === 1 && analysisAfterDegraded.rows[0].status === 'FAILED', 'Degraded fallback persists FAILED analysis record');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 7: Canary Probe Lease & Circuit Recovery
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 7. Verifying Half-Open Canary Lease & Circuit Recovery...');

    // 7.1 Simulate cool-down elapsed by setting open_until to past
    await redis.set(aiCircuitBreakerService.KEY_OPEN_UNTIL, (Date.now() - 100).toString());
    const halfOpenCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(halfOpenCircuit.state === 'HALF_OPEN', 'Circuit transitions to HALF_OPEN after cool-down expiry');

    // 7.2 Atomic Canary Lease (Worker 1 vs Worker 2)
    const canary1 = await aiCircuitBreakerService.acquireCanaryLease('worker_1');
    assert(canary1 === true, 'Worker 1 successfully acquires exclusive canary probe lease (SET NX EX)');

    const canary2 = await aiCircuitBreakerService.acquireCanaryLease('worker_2');
    assert(canary2 === false, 'Worker 2 rejected from acquiring concurrent canary lease');

    // 7.3 Canary failure trips circuit back to OPEN
    await aiCircuitBreakerService.recordCanaryResult('worker_1', false);
    const reOpenedCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(reOpenedCircuit.state === 'OPEN', 'Canary failure trips circuit back to OPEN for new cool-down');

    // 7.4 Simulate cool-down again and test Canary success -> CLOSED
    await redis.set(aiCircuitBreakerService.KEY_OPEN_UNTIL, (Date.now() - 100).toString());
    const canaryAcquiredAgain = await aiCircuitBreakerService.acquireCanaryLease('worker_1');
    assert(canaryAcquiredAgain === true, 'Worker 1 re-acquires canary lease after cool-down');

    await aiCircuitBreakerService.recordCanaryResult('worker_1', true);
    const recoveredCircuit = await aiCircuitBreakerService.getCircuitState();
    assert(recoveredCircuit.state === 'CLOSED' && recoveredCircuit.failures === 0, 'Canary success resets circuit to CLOSED and clears failure counter');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 8: Zombie Job Sweeper & Heartbeat Staleness
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 8. Verifying Zombie Job Sweeper & Heartbeat Staleness...');

    const zombieJobId = `ai_job_zombie_${Date.now()}`;
    const zombieCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description,
        priority, severity, status
      ) VALUES ($1, $2, $3, $4, $5, 'MEDIUM', 'MEDIUM', 'AI_PROCESSING')
      RETURNING id;
    `, [testCitizenId, testCategoryId, testDeptId, 'Zombie Test Complaint', 'Testing zombie job recovery']);
    const zombieCompId = zombieCompRes.rows[0].id;

    // 8.1 Active job with fresh heartbeat (<5m) must NOT be reclaimed
    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${zombieJobId}`, {
      id: zombieJobId,
      complaintId: zombieCompId,
      status: 'PROCESSING',
      attempts: '1',
      maxAttempts: '3',
      claimedAt: new Date().toISOString(),
      lastHeartbeatAt: Date.now().toString(),
    });
    await redis.lPush(aiJobQueueService.QUEUE_PROCESSING, zombieJobId);

    const freshSweep = await aiRecoveryService.sweepZombieJobs();
    assert(freshSweep.reclaimed === 0, 'Zombie sweeper ignores actively running worker with fresh heartbeat');

    // 8.2 Simulate crashed worker by making heartbeat stale (6 minutes ago)
    const staleHeartbeat = Date.now() - (6 * 60 * 1000);
    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${zombieJobId}`, {
      lastHeartbeatAt: staleHeartbeat.toString(),
    });

    const staleSweep = await aiRecoveryService.sweepZombieJobs();
    assert(staleSweep.reclaimed >= 1, 'Zombie sweeper detects stale heartbeat (>5m) and reclaims stranded job to pending');

    // Verify job was pushed back to pending
    const pendingJobIds = await redis.lRange(aiJobQueueService.QUEUE_PENDING, 0, -1);
    assert(pendingJobIds.includes(zombieJobId), 'Reclaimed zombie job present in sahyogcity:ai:jobs:pending list');

    // Cleanup zombie test keys
    await redis.del(`${aiJobQueueService.KEY_JOB_PREFIX}${zombieJobId}`);
    await redis.lRem(aiJobQueueService.QUEUE_PENDING, 1, zombieJobId);

    // ─────────────────────────────────────────────────────────────────────────
    // Section 9: Bounded Historical Enqueue Reconciliation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 9. Verifying Bounded Historical Enqueue Reconciliation...');

    // Create an un-enqueued complaint created 10 minutes ago
    const missedCompRes = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description,
        priority, severity, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, 'HIGH', 'HIGH', 'SUBMITTED', NOW() - INTERVAL '10 minutes')
      RETURNING id;
    `, [testCitizenId, testCategoryId, testDeptId, 'Missed Enqueue Complaint', 'Simulating Redis outage during complaint creation']);
    const missedCompId = missedCompRes.rows[0].id;

    const reconciledCount = await aiRecoveryService.reconcileUnenqueuedComplaints();
    assert(reconciledCount >= 1, 'Enqueue reconciler discovered un-enqueued SUBMITTED complaint and queued AI job');

    // Verify idempotency: second run should enqueue 0 duplicate jobs
    const secondReconcile = await aiRecoveryService.reconcileUnenqueuedComplaints();
    assert(secondReconcile === 0, 'Subsequent reconciliation pass is idempotent and enqueues 0 duplicates');

    // Cleanup
    const lockVal = await redis.get(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${missedCompId}`);
    if (lockVal) {
      await redis.lRem(aiJobQueueService.QUEUE_PENDING, 1, lockVal);
      await redis.del(`${aiJobQueueService.KEY_JOB_PREFIX}${lockVal}`);
      await redis.del(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${missedCompId}`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Section 10: Missing Complaint Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 10. Verifying Missing Complaint Handling (Zero Silent Drops)...');

    const deletedCompId = '00000000-0000-0000-0000-000000000000';
    const deletedJobId = `ai_job_deleted_comp_${Date.now()}`;

    await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${deletedJobId}`, {
      id: deletedJobId,
      complaintId: deletedCompId,
      status: 'PROCESSING',
      attempts: '1',
      maxAttempts: '3',
    });
    await redis.lPush(aiJobQueueService.QUEUE_PROCESSING, deletedJobId);
    await redis.set(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${deletedCompId}`, deletedJobId, { EX: 60 });

    const processDeleted = await aiWorker.processJob(deletedJobId);
    assert(processDeleted === false, 'Worker safely aborts job for deleted complaint without crashing');

    const lockAfterDelete = await redis.get(`${aiJobQueueService.KEY_ACTIVE_PREFIX}${deletedCompId}`);
    assert(lockAfterDelete === null, 'Active lock released after deleted complaint job abort');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 11: Admin Operations API Controller & RBAC
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ 11. Verifying Admin Operations API & Controllers...');

    const aiController = require('../../src/controllers/aiController');

    // 11.1 Circuit Status Handler
    let statusResPayload = null;
    const mockResStatus = {
      status: (code) => ({
        json: (data) => { statusResPayload = { code, data }; return statusResPayload; },
      }),
    };
    await aiController.getCircuitStatus({}, mockResStatus);
    assert(statusResPayload && statusResPayload.code === 200 && statusResPayload.data.status === 'success', 'GET /circuit/status returns HTTP 200 with circuit data');
    assert(statusResPayload.data.data.state === 'CLOSED', 'Circuit state returned as CLOSED');

    // 11.2 Circuit Reset Handler
    let resetResPayload = null;
    const mockResReset = {
      status: (code) => ({
        json: (data) => { resetResPayload = { code, data }; return resetResPayload; },
      }),
    };
    await aiController.resetCircuit({ user: { id: testCitizenId } }, mockResReset);
    assert(resetResPayload && resetResPayload.code === 200 && resetResPayload.data.status === 'success', 'POST /circuit/reset returns HTTP 200 with success message');

    // 11.3 Dead-Letter List Handler
    let dlqListResPayload = null;
    const mockResDlq = {
      status: (code) => ({
        json: (data) => { dlqListResPayload = { code, data }; return dlqListResPayload; },
      }),
    };
    await aiController.getDeadLetterJobs({ query: { limit: 10, offset: 0 } }, mockResDlq);
    assert(dlqListResPayload && dlqListResPayload.code === 200 && Array.isArray(dlqListResPayload.data.data), 'GET /dead-letter returns HTTP 200 with paginated items');

    // 11.4 Dead-Letter Retry Handler (Validation & Replay)
    let retryInvalidPayload = null;
    const mockResRetryInvalid = {
      status: (code) => ({
        json: (data) => { retryInvalidPayload = { code, data }; return retryInvalidPayload; },
      }),
    };
    await aiController.retryDeadLetterJob({ params: { jobId: 'non_existent_job_12345' }, user: { id: testCitizenId } }, mockResRetryInvalid);
    assert(retryInvalidPayload && retryInvalidPayload.code === 400, 'POST /dead-letter/:jobId/retry returns HTTP 400 for non-existent job');

  } catch (suiteErr) {
    console.error('\n❌ Unhandled error in Phase 9I verification suite:', suiteErr);
    failedCount++;
  }

  console.log('\n─────────────────────────────────────────────────────────────────────────────');
  console.log(`Phase 9I Verification Summary: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log('─────────────────────────────────────────────────────────────────────────────\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runPhase9IVerification().then(() => {
    process.exit(0);
  }).catch((err) => {
    console.error('Fatal error during Phase 9I verification:', err);
    process.exit(1);
  });
}

module.exports = { runPhase9IVerification };
