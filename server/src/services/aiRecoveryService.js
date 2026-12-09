/**
 * SahyogCity Backend — AI Recovery & Reconciliation Service
 *
 * Implements reliability, recovery, and reconciliation subsystems:
 * 1. Delayed Queue Processor: Moves due retry jobs from Redis ZSET to pending FIFO queue.
 * 2. Zombie Job Sweeper: Reclaims stranded jobs from crashed workers using 5-minute heartbeat staleness.
 * 3. Bounded Enqueue Reconciler: Discovers un-enqueued SUBMITTED complaints (5m–24h window, LIMIT 50).
 * 4. Dead-Letter Queue (DLQ) Manager & Replay: Handles admin inspection and fresh job replay.
 *
 * Guarantees:
 * - Safe ownership semantics (does not reclaim active workers whose heartbeat is alive).
 * - Bounded SQL queries (never performs unbounded table scans).
 * - Zero silent job loss (PostgreSQL complaint_ai_analyses is the immutable source of truth).
 */

'use strict';

const { getPool } = require('../config/database');
const { getRedisClient } = require('../config/redis');
const aiJobQueueService = require('./aiJobQueueService');
const aiCircuitBreakerService = require('./aiCircuitBreakerService');
const aiAnalysisService = require('./aiAnalysisService');

const ZOMBIE_HEARTBEAT_THRESHOLD_MS = 300000; // 5 minutes staleness threshold
const DELAYED_CHECK_INTERVAL_MS = 2000; // Check delayed queue every 2s
const ZOMBIE_SWEEP_INTERVAL_MS = 60000; // Sweep zombie jobs every 60s
const RECONCILIATION_INTERVAL_MS = 300000; // Reconcile un-enqueued complaints every 5m

let delayedQueueInterval = null;
let zombieSweepInterval = null;
let reconciliationInterval = null;

/**
 * Inspects Redis Delayed Sorted Set (`sahyogcity:ai:jobs:delayed`) and moves due jobs to `sahyogcity:ai:jobs:pending`.
 *
 * @returns {Promise<number>} Number of jobs moved to pending.
 */
async function processDelayedQueue() {
  try {
    const redis = await getRedisClient();
    const nowMs = Date.now();

    // 1. Check if circuit breaker is currently OPEN
    const circuit = await aiCircuitBreakerService.getCircuitState();
    if (circuit.state === 'OPEN') {
      // Hold delayed jobs in ZSET until circuit cool-down elapses to prevent immediate degraded fast-fallback
      return 0;
    }

    // 2. Query due jobs (score <= nowMs)
    const dueJobs = await redis.zRangeByScore(
      aiJobQueueService.QUEUE_DELAYED,
      '-inf',
      nowMs,
      { LIMIT: { offset: 0, count: 50 } }
    );

    if (!dueJobs || dueJobs.length === 0) {
      return 0;
    }

    let movedCount = 0;
    for (const jobId of dueJobs) {
      // Atomically remove from delayed ZSET
      const removed = await redis.zRem(aiJobQueueService.QUEUE_DELAYED, jobId);
      if (removed > 0) {
        // Push to pending queue
        await redis.lPush(aiJobQueueService.QUEUE_PENDING, jobId);

        // Update Job Hash status
        const jobKey = `${aiJobQueueService.KEY_JOB_PREFIX}${jobId}`;
        await redis.hSet(jobKey, {
          status: 'QUEUED',
        });

        movedCount++;
        console.log(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'info',
            event: 'AI_JOB_RETRY_ENQUEUED',
            jobId,
          })
        );
      }
    }

    return movedCount;
  } catch (err) {
    console.error('[aiRecoveryService] Error processing delayed queue:', err.message);
    return 0;
  }
}

/**
 * Scans `sahyogcity:ai:jobs:processing` and reclaims stranded/zombie jobs where worker heartbeat is stale (>5m).
 *
 * @returns {Promise<{ scanned: number, reclaimed: number, finalized: number }>}
 */
async function sweepZombieJobs() {
  const result = { scanned: 0, reclaimed: 0, finalized: 0 };
  const pool = getPool();

  try {
    const redis = await getRedisClient();
    const processingJobIds = await redis.lRange(aiJobQueueService.QUEUE_PROCESSING, 0, -1);

    if (!processingJobIds || processingJobIds.length === 0) {
      return result;
    }

    result.scanned = processingJobIds.length;
    const nowMs = Date.now();

    for (const jobId of processingJobIds) {
      const jobData = await aiJobQueueService.getJob(jobId);

      // If job hash is completely missing, remove orphan from processing list
      if (!jobData || !jobData.id || !jobData.complaintId) {
        await redis.lRem(aiJobQueueService.QUEUE_PROCESSING, 1, jobId);
        continue;
      }

      const lastHeartbeat = parseInt(jobData.lastHeartbeatAt || '0', 10);
      const claimedAtMs = jobData.claimedAt ? new Date(jobData.claimedAt).getTime() : 0;
      const lastActiveMs = lastHeartbeat > 0 ? lastHeartbeat : claimedAtMs;
      const stalenessMs = nowMs - lastActiveMs;

      // Only evaluate jobs whose heartbeat is older than threshold
      if (lastActiveMs > 0 && stalenessMs > ZOMBIE_HEARTBEAT_THRESHOLD_MS) {
        const { complaintId } = jobData;

        // Cross-check PostgreSQL state for this complaint
        const compRes = await pool.query(
          `SELECT c.id, c.status AS complaint_status, a.id AS analysis_id, a.status AS analysis_status
           FROM complaints c
           LEFT JOIN complaint_ai_analyses a ON a.job_id = $1
           WHERE c.id = $2
           LIMIT 1;`,
          [jobId, complaintId]
        );

        if (compRes.rows.length === 0) {
          // Complaint was deleted from PostgreSQL
          console.warn(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'warn',
              event: 'AI_ZOMBIE_JOB_ABORTED_COMPLAINT_DELETED',
              jobId,
              complaintId,
            })
          );
          await redis.lRem(aiJobQueueService.QUEUE_PROCESSING, 1, jobId);
          await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);
          result.finalized++;
          continue;
        }

        const comp = compRes.rows[0];

        // Case A: Complaint already completed / verification required
        if (
          comp.analysis_status === 'COMPLETED' ||
          comp.complaint_status === 'VERIFICATION_REQUIRED' ||
          comp.complaint_status === 'RESOLVED' ||
          comp.complaint_status === 'CLOSED'
        ) {
          console.log(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'info',
              event: 'AI_ZOMBIE_JOB_ALREADY_COMPLETED',
              jobId,
              complaintId,
              complaintStatus: comp.complaint_status,
            })
          );
          await aiJobQueueService.markJobCompleted(jobId);
          await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);
          result.finalized++;
          continue;
        }

        // Case B: Complaint still in AI_PROCESSING or SUBMITTED
        if (jobData.attempts < jobData.maxAttempts) {
          // Reclaim job safely: increment attempts and move to pending
          console.warn(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'warn',
              event: 'AI_ZOMBIE_JOB_RECLAIMED',
              jobId,
              complaintId,
              stalenessMs,
              attempt: jobData.attempts,
              maxAttempts: jobData.maxAttempts,
            })
          );

          await redis.lRem(aiJobQueueService.QUEUE_PROCESSING, 1, jobId);
          await redis.lPush(aiJobQueueService.QUEUE_PENDING, jobId);
          const jobKey = `${aiJobQueueService.KEY_JOB_PREFIX}${jobId}`;
          await redis.hSet(jobKey, {
            status: 'QUEUED',
            lastHeartbeatAt: nowMs.toString(),
          });
          result.reclaimed++;
        } else {
          // Retry limit reached on zombie job: route to DLQ and unblock complaint in PostgreSQL
          console.error(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'error',
              event: 'AI_ZOMBIE_JOB_EXHAUSTED_TO_DLQ',
              jobId,
              complaintId,
              attempts: jobData.attempts,
            })
          );

          await aiJobQueueService.moveToDeadLetter(jobId, 'Zombie job recovery attempt threshold exhausted');

          let client;
          try {
            client = await pool.connect();
            await client.query('BEGIN');

            await aiAnalysisService.saveAnalysisResult(client, {
              complaint_id: complaintId,
              job_id: jobId,
              analysis_type: 'RECOMMENDATION',
              status: 'FAILED',
              error_message: 'AI worker process terminated unexpectedly; routed to manual verification',
              is_recommendation: true,
              requires_authority_confirmation: true,
            });

            await client.query(
              `UPDATE complaints 
               SET status = 'VERIFICATION_REQUIRED', updated_at = NOW() 
               WHERE id = $1 AND status IN ('SUBMITTED', 'AI_PROCESSING');`,
              [complaintId]
            );

            await client.query(
              `INSERT INTO complaint_status_history (
                complaint_id, changed_by, from_status, to_status, remarks, metadata
              ) VALUES ($1, NULL, 'AI_PROCESSING', 'VERIFICATION_REQUIRED', 'AI worker recovery timeout; routed to manual verification', $2);`,
              [complaintId, JSON.stringify({ job_id: jobId, reason: 'zombie_recovery_exhausted' })]
            );

            await client.query('COMMIT');
          } catch (dbErr) {
            if (client) await client.query('ROLLBACK').catch(() => {});
            console.error('[aiRecoveryService] Failed to persist zombie failure row:', dbErr.message);
          } finally {
            if (client) client.release();
          }

          await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);
          result.finalized++;
        }
      }
    }

    return result;
  } catch (err) {
    console.error('[aiRecoveryService] Error during zombie job sweep:', err.message);
    return result;
  }
}

/**
 * Reconciles un-enqueued complaints in SUBMITTED state (bounded 5m–24h window, LIMIT 50).
 *
 * @returns {Promise<number>} Number of complaints newly enqueued.
 */
async function reconcileUnenqueuedComplaints() {
  const pool = getPool();
  try {
    const redis = await getRedisClient();

    // Bounded historical query with existing index on complaints(status, created_at)
    const query = `
      SELECT c.id, c.citizen_id, c.created_at
      FROM complaints c
      LEFT JOIN complaint_ai_analyses a ON a.complaint_id = c.id
      WHERE c.status = 'SUBMITTED'
        AND c.created_at >= NOW() - INTERVAL '24 hours'
        AND c.created_at <= NOW() - INTERVAL '5 minutes'
        AND a.id IS NULL
      ORDER BY c.created_at ASC
      LIMIT 50;
    `;

    const res = await pool.query(query);
    if (!res.rows || res.rows.length === 0) {
      return 0;
    }

    let enqueuedCount = 0;
    for (const comp of res.rows) {
      // Check if an active lock already exists in Redis
      const lockKey = `${aiJobQueueService.KEY_ACTIVE_PREFIX}${comp.id}`;
      const activeLock = await redis.get(lockKey);

      if (!activeLock) {
        const enqueueRes = await aiJobQueueService.enqueueComplaintAIJob(
          comp.id,
          comp.citizen_id,
          { trigger: 'reconciliation_sweeper' }
        );

        if (!enqueueRes.isDuplicate) {
          enqueuedCount++;
          console.log(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              level: 'info',
              event: 'AI_RECONCILIATION_ENQUEUED',
              complaintId: comp.id,
              jobId: enqueueRes.jobId,
            })
          );
        }
      }
    }

    return enqueuedCount;
  } catch (err) {
    console.error('[aiRecoveryService] Error during complaint enqueue reconciliation:', err.message);
    return 0;
  }
}

/**
 * Lists dead-letter items from Redis list with fallback to PostgreSQL `complaint_ai_analyses` (WHERE status = 'FAILED').
 *
 * @param {number} [limit=20]
 * @param {number} [offset=0]
 * @returns {Promise<{ total: number, data: Array<object>, source: string }>}
 */
async function getDeadLetterList(limit = 20, offset = 0) {
  const pool = getPool();
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 100);
  const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

  try {
    // 1. Check Redis DLQ list
    const { total: redisTotal, jobIds } = await aiJobQueueService.getDeadLetterJobs(safeLimit, safeOffset);

    if (redisTotal > 0 && jobIds.length > 0) {
      const items = [];
      for (const jId of jobIds) {
        const job = await aiJobQueueService.getJob(jId);
        if (job) {
          items.push({
            jobId: job.id,
            complaintId: job.complaintId,
            citizenId: job.citizenId || null,
            status: job.status,
            attempts: job.attempts,
            error: job.error,
            completedAt: job.completedAt,
            createdAt: job.createdAt,
            source: 'redis_dlq',
          });
        }
      }

      if (items.length > 0) {
        return {
          total: redisTotal,
          data: items,
          source: 'redis_dlq',
        };
      }
    }

    // 2. Fallback to PostgreSQL durable store
    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM complaint_ai_analyses WHERE status = 'FAILED';`
    );
    const dbTotal = countRes.rows[0]?.total || 0;

    const dataRes = await pool.query(
      `SELECT 
         a.id, a.complaint_id, a.job_id, a.status, a.error_message, a.created_at,
         c.title AS complaint_title, c.status AS complaint_status, c.citizen_id
       FROM complaint_ai_analyses a
       LEFT JOIN complaints c ON c.id = a.complaint_id
       WHERE a.status = 'FAILED'
       ORDER BY a.created_at DESC
       LIMIT $1 OFFSET $2;`,
      [safeLimit, safeOffset]
    );

    return {
      total: dbTotal,
      data: dataRes.rows.map((r) => ({
        analysisId: r.id,
        jobId: r.job_id,
        complaintId: r.complaint_id,
        citizenId: r.citizen_id,
        complaintTitle: r.complaint_title,
        complaintStatus: r.complaint_status,
        status: r.status,
        error: r.error_message,
        createdAt: r.created_at,
        source: 'postgresql_audit',
      })),
      source: 'postgresql_audit',
    };
  } catch (err) {
    console.error('[aiRecoveryService] Error fetching dead-letter list:', err.message);
    return { total: 0, data: [], source: 'error' };
  }
}

/**
 * Replays a dead-letter job under a fresh `job_id` (Admin operation).
 *
 * @param {string} jobId - Previous failed job ID.
 * @param {object} [adminUser] - Requesting administrator user object.
 * @returns {Promise<{ oldJobId: string, newJobId: string, complaintId: string }>}
 */
async function replayDeadLetterJob(jobId, adminUser = null) {
  if (!jobId) {
    throw new Error('jobId is required to replay a dead-letter job.');
  }

  const pool = getPool();
  let complaintId = null;
  let citizenId = null;

  // 1. Try to find complaintId in Redis job hash
  const job = await aiJobQueueService.getJob(jobId);
  if (job && job.complaintId) {
    complaintId = job.complaintId;
    citizenId = job.citizenId || null;
  } else {
    // 2. Fallback to PostgreSQL
    const dbRes = await pool.query(
      `SELECT complaint_id FROM complaint_ai_analyses WHERE job_id = $1 LIMIT 1;`,
      [jobId]
    );
    if (dbRes.rows.length > 0) {
      complaintId = dbRes.rows[0].complaint_id;
    }
  }

  if (!complaintId) {
    throw new Error(`Dead-letter job ${jobId} not found in Redis or database.`);
  }

  // 3. Verify complaint exists in PostgreSQL
  const compRes = await pool.query(
    `SELECT id, citizen_id, status FROM complaints WHERE id = $1 LIMIT 1;`,
    [complaintId]
  );
  if (compRes.rows.length === 0) {
    throw new Error(`Complaint ${complaintId} associated with job ${jobId} no longer exists.`);
  }

  citizenId = citizenId || compRes.rows[0].citizen_id;

  // 4. Enqueue fresh job with new job ID
  const enqueueResult = await aiJobQueueService.enqueueComplaintAIJob(
    complaintId,
    citizenId,
    {
      trigger: 'admin_dlq_replay',
      replayedFrom: jobId,
      requestedBy: adminUser?.id || 'admin',
    }
  );

  // 5. Remove original jobId from Redis Dead-Letter list
  const redis = await getRedisClient();
  await redis.lRem(aiJobQueueService.QUEUE_DEAD_LETTER, 1, jobId).catch(() => {});

  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'AI_DLQ_JOB_REPLAYED',
      oldJobId: jobId,
      newJobId: enqueueResult.jobId,
      complaintId,
      requestedBy: adminUser?.id || 'admin',
    })
  );

  return {
    oldJobId: jobId,
    newJobId: enqueueResult.jobId,
    complaintId,
  };
}

/**
 * Starts the periodic recovery and reconciliation sweeper loops.
 */
function startRecoverySweeper() {
  if (delayedQueueInterval || zombieSweepInterval || reconciliationInterval) return;

  console.log('[aiRecoveryService] Starting AI reliability & recovery background sweepers.');

  // Check delayed queue every 2 seconds
  delayedQueueInterval = setInterval(processDelayedQueue, DELAYED_CHECK_INTERVAL_MS);

  // Sweep zombie jobs every 60 seconds
  zombieSweepInterval = setInterval(sweepZombieJobs, ZOMBIE_SWEEP_INTERVAL_MS);

  // Reconcile un-enqueued complaints every 5 minutes
  reconciliationInterval = setInterval(reconcileUnenqueuedComplaints, RECONCILIATION_INTERVAL_MS);
}

/**
 * Stops all recovery sweeper loops gracefully.
 */
function stopRecoverySweeper() {
  if (delayedQueueInterval) {
    clearInterval(delayedQueueInterval);
    delayedQueueInterval = null;
  }
  if (zombieSweepInterval) {
    clearInterval(zombieSweepInterval);
    zombieSweepInterval = null;
  }
  if (reconciliationInterval) {
    clearInterval(reconciliationInterval);
    reconciliationInterval = null;
  }
  console.log('[aiRecoveryService] AI recovery background sweepers stopped.');
}

module.exports = {
  ZOMBIE_HEARTBEAT_THRESHOLD_MS,
  processDelayedQueue,
  sweepZombieJobs,
  reconcileUnenqueuedComplaints,
  getDeadLetterList,
  replayDeadLetterJob,
  startRecoverySweeper,
  stopRecoverySweeper,
};
