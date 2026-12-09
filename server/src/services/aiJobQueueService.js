/**
 * SahyogCity Backend — AI Job Queue Service
 *
 * Redis-backed background job queue for asynchronous AI complaint analysis.
 *
 * Key Schema:
 * - `sahyogcity:ai:jobs:pending` (List) : FIFO list of pending job IDs
 * - `sahyogcity:ai:jobs:processing` (List) : Active jobs claimed by workers
 * - `sahyogcity:ai:jobs:delayed` (Sorted Set) : Scheduled retries scored by nextRetryAt epoch ms
 * - `sahyogcity:ai:jobs:dead_letter` (List) : Terminal failure job IDs (operational DLQ)
 * - `sahyogcity:ai:job:{jobId}` (Hash) : Full job metadata, lifecycle state, heartbeats, and attempts
 * - `sahyogcity:ai:active_job:{complaintId}` (String) : Idempotency lock holding jobId with safety TTL
 *
 * Guarantees:
 * - Atomic job claiming via RPOPLPUSH (prevents concurrent duplicate claims)
 * - Deterministic idempotency lock per complaint with ownership-safe Lua compare-and-delete
 * - Safe exponential backoff retry scheduling in Redis ZSET
 * - Crash-resilient operational Dead-Letter Queue
 */

'use strict';

const crypto = require('crypto');
const { getRedisClient } = require('../config/redis');

const QUEUE_PENDING = 'sahyogcity:ai:jobs:pending';
const QUEUE_PROCESSING = 'sahyogcity:ai:jobs:processing';
const QUEUE_DELAYED = 'sahyogcity:ai:jobs:delayed';
const QUEUE_DEAD_LETTER = 'sahyogcity:ai:jobs:dead_letter';

const KEY_JOB_PREFIX = 'sahyogcity:ai:job:';
const KEY_ACTIVE_PREFIX = 'sahyogcity:ai:active_job:';
const LOCK_FALLBACK_TTL_SECONDS = 900; // 15 minutes safety TTL for orphaned keys

/**
 * Lua Script: Ownership-safe atomic compare-and-delete lock release.
 * Releases the lock ONLY if the value stored matches the given jobId.
 *
 * KEYS[1]: sahyogcity:ai:active_job:{complaintId}
 * ARGV[1]: jobId
 */
const LUA_RELEASE_LOCK_SAFE = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
    return redis.call('DEL', KEYS[1])
else
    return 0
end
`;

/**
 * Lua Script: Ownership-safe TTL extension for active lock during delayed retries.
 * Extends the TTL ONLY if the lock is currently held by the given jobId.
 *
 * KEYS[1]: sahyogcity:ai:active_job:{complaintId}
 * ARGV[1]: jobId
 * ARGV[2]: ttlSeconds
 */
const LUA_RENEW_LOCK_TTL = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
    return redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
else
    return 0
end
`;

/**
 * Enqueues a complaint for asynchronous AI analysis.
 * Checks active complaint lock to prevent concurrent duplicate enqueues.
 *
 * @param {string} complaintId - UUID of the complaint.
 * @param {string} [citizenId] - UUID of the citizen.
 * @param {object} [metadata={}] - Optional additional context.
 * @returns {Promise<object>} Enqueue result { jobId, isDuplicate, status }.
 */
async function enqueueComplaintAIJob(complaintId, citizenId = null, metadata = {}) {
  if (!complaintId) {
    throw new Error('complaintId is required to enqueue an AI job.');
  }

  const redis = await getRedisClient();
  const activeLockKey = `${KEY_ACTIVE_PREFIX}${complaintId}`;

  // 1. Check if there is an active job currently processing or scheduled for this complaint
  const existingJobId = await redis.get(activeLockKey);
  if (existingJobId) {
    console.log(`[aiJobQueueService] Deduplication: Complaint ${complaintId} already has active job ${existingJobId}`);
    return {
      jobId: existingJobId,
      isDuplicate: true,
      status: 'ALREADY_ACTIVE',
    };
  }

  // 2. Generate unique job ID
  const jobId = `ai_job_${crypto.randomUUID()}`;

  // 3. Acquire active lock with 15-minute fallback safety TTL
  const acquired = await redis.set(activeLockKey, jobId, {
    NX: true,
    EX: LOCK_FALLBACK_TTL_SECONDS,
  });

  if (!acquired) {
    const activeId = await redis.get(activeLockKey);
    return {
      jobId: activeId || jobId,
      isDuplicate: true,
      status: 'ALREADY_ACTIVE',
    };
  }

  // 4. Create Job Hash
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const now = new Date().toISOString();
  await redis.hSet(jobKey, {
    id: jobId,
    complaintId,
    citizenId: citizenId || '',
    status: 'QUEUED',
    attempts: '0',
    maxAttempts: '3',
    workerId: '',
    claimedAt: '',
    lastHeartbeatAt: '',
    metadata: JSON.stringify(metadata),
    createdAt: now,
    completedAt: '',
    error: '',
  });

  // 5. Atomic Push to Pending Queue (LPUSH adds to head; worker pops from tail)
  await redis.lPush(QUEUE_PENDING, jobId);

  console.log(`[aiJobQueueService] Enqueued AI analysis job ${jobId} for complaint ${complaintId}`);

  return {
    jobId,
    isDuplicate: false,
    status: 'QUEUED',
  };
}

/**
 * Atomically claims the next pending job from the queue.
 * Moves job ID from `sahyogcity:ai:jobs:pending` to `sahyogcity:ai:jobs:processing`.
 *
 * @param {string} [workerId='worker_1'] - Identifier for the claiming worker.
 * @returns {Promise<object|null>} Claimed job object or null if queue is empty.
 */
async function claimNextJob(workerId = 'worker_1') {
  const redis = await getRedisClient();

  // Atomic move from pending list to processing list
  let jobId = null;
  try {
    if (typeof redis.rPopLPush === 'function') {
      jobId = await redis.rPopLPush(QUEUE_PENDING, QUEUE_PROCESSING);
    } else if (typeof redis.lMove === 'function') {
      jobId = await redis.lMove(QUEUE_PENDING, QUEUE_PROCESSING, 'RIGHT', 'LEFT');
    }
  } catch (claimErr) {
    console.error('[aiJobQueueService] Error during atomic claim:', claimErr.message);
    return null;
  }

  if (!jobId) {
    return null;
  }

  // Fetch job hash and update state to PROCESSING
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const jobData = await redis.hGetAll(jobKey);

  if (!jobData || !jobData.id) {
    // If hash was missing (orphan entry), remove from processing list
    await redis.lRem(QUEUE_PROCESSING, 1, jobId);
    return null;
  }

  const currentAttempts = parseInt(jobData.attempts || '0', 10) + 1;
  const now = new Date().toISOString();
  const nowMs = Date.now().toString();

  await redis.hSet(jobKey, {
    status: 'PROCESSING',
    workerId,
    attempts: currentAttempts.toString(),
    claimedAt: now,
    lastHeartbeatAt: nowMs,
  });

  return {
    ...jobData,
    id: jobId,
    complaintId: jobData.complaintId,
    citizenId: jobData.citizenId || null,
    attempts: currentAttempts,
    maxAttempts: parseInt(jobData.maxAttempts || '3', 10),
    workerId,
    status: 'PROCESSING',
    claimedAt: now,
    lastHeartbeatAt: nowMs,
  };
}

/**
 * Updates the heartbeat timestamp for an active job.
 * Used by workers before long operations (MinIO streaming, AI inference).
 *
 * @param {string} jobId - Job ID.
 * @returns {Promise<void>}
 */
async function updateHeartbeat(jobId) {
  if (!jobId) return;
  try {
    const redis = await getRedisClient();
    const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
    await redis.hSet(jobKey, 'lastHeartbeatAt', Date.now().toString());
  } catch (err) {
    console.warn(`[aiJobQueueService] Failed to update heartbeat for job ${jobId}:`, err.message);
  }
}

/**
 * Schedules a transient failure job for delayed retry using Redis Sorted Set (ZSET).
 *
 * @param {string} jobId - Unique job ID.
 * @param {number} delayMs - Delay duration in milliseconds.
 * @param {string} errorMessage - Error reason.
 * @returns {Promise<number>} Next retry epoch timestamp in ms.
 */
async function scheduleJobRetry(jobId, delayMs, errorMessage = '') {
  if (!jobId) return 0;
  const redis = await getRedisClient();
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const nextRetryAt = Date.now() + Math.max(0, delayMs);
  const nowIso = new Date().toISOString();

  // 1. Update Job Hash
  await redis.hSet(jobKey, {
    status: 'DELAYED',
    lastError: (errorMessage || '').substring(0, 1024),
    lastAttemptedAt: nowIso,
    nextRetryAt: nextRetryAt.toString(),
  });

  // 2. Remove from processing queue
  await redis.lRem(QUEUE_PROCESSING, 1, jobId);

  // 3. Add to delayed sorted set with score = nextRetryAt
  await redis.zAdd(QUEUE_DELAYED, [{ score: nextRetryAt, value: jobId }]);

  return nextRetryAt;
}

/**
 * Moves a permanently failed or retry-exhausted job to the Dead-Letter Queue (DLQ).
 *
 * @param {string} jobId - Unique job ID.
 * @param {string} errorMessage - Terminal error reason.
 * @returns {Promise<void>}
 */
async function moveToDeadLetter(jobId, errorMessage = '') {
  if (!jobId) return;
  const redis = await getRedisClient();
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const nowIso = new Date().toISOString();

  // 1. Update Job Hash
  await redis.hSet(jobKey, {
    status: 'FAILED',
    isDeadLetter: 'true',
    completedAt: nowIso,
    error: (errorMessage || '').substring(0, 1024),
  });

  // 2. Remove from processing and delayed queues
  await Promise.all([
    redis.lRem(QUEUE_PROCESSING, 1, jobId),
    redis.zRem(QUEUE_DELAYED, jobId),
  ]);

  // 3. Push to operational Dead-Letter Queue list
  await redis.lPush(QUEUE_DEAD_LETTER, jobId);

  console.warn(
    JSON.stringify({
      timestamp: nowIso,
      level: 'warn',
      event: 'AI_JOB_MOVED_TO_DEAD_LETTER',
      jobId,
      error: errorMessage.substring(0, 200),
    })
  );
}

/**
 * Marks a job as completed and removes it from the processing queue.
 *
 * @param {string} jobId - Unique job ID.
 * @returns {Promise<void>}
 */
async function markJobCompleted(jobId) {
  if (!jobId) return;
  const redis = await getRedisClient();
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const now = new Date().toISOString();

  await redis.hSet(jobKey, {
    status: 'COMPLETED',
    completedAt: now,
    error: '',
  });

  await redis.lRem(QUEUE_PROCESSING, 1, jobId);
}

/**
 * Marks a job as failed and removes it from the processing queue.
 *
 * @param {string} jobId - Unique job ID.
 * @param {string|Error} error - Error description.
 * @returns {Promise<void>}
 */
async function markJobFailed(jobId, error) {
  if (!jobId) return;
  const redis = await getRedisClient();
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const now = new Date().toISOString();
  const errorStr = typeof error === 'string' ? error : (error?.message || 'Unknown error');

  await redis.hSet(jobKey, {
    status: 'FAILED',
    completedAt: now,
    error: errorStr.substring(0, 1024),
  });

  await redis.lRem(QUEUE_PROCESSING, 1, jobId);
}

/**
 * Releases the complaint active lock safely using atomic compare-and-delete.
 * Guarantees that a worker cannot accidentally delete a newer job's lock.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {string} jobId - Job ID that owns the lock.
 * @returns {Promise<boolean>} True if lock was owned and deleted, false otherwise.
 */
async function releaseActiveLockSafe(complaintId, jobId) {
  if (!complaintId || !jobId) return false;
  try {
    const redis = await getRedisClient();
    const activeLockKey = `${KEY_ACTIVE_PREFIX}${complaintId}`;
    const deleted = await redis.eval(LUA_RELEASE_LOCK_SAFE, {
      keys: [activeLockKey],
      arguments: [jobId],
    });
    return deleted === 1;
  } catch (err) {
    console.error(`[aiJobQueueService] Failed to safely release lock for complaint ${complaintId}:`, err.message);
    return false;
  }
}

/**
 * Legacy/Unsafe lock release helper (falls back to deleting key directly).
 *
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<void>}
 */
async function releaseActiveLock(complaintId) {
  if (!complaintId) return;
  try {
    const redis = await getRedisClient();
    const activeLockKey = `${KEY_ACTIVE_PREFIX}${complaintId}`;
    await redis.del(activeLockKey);
  } catch (err) {
    console.error(`[aiJobQueueService] Failed to release lock for complaint ${complaintId}:`, err.message);
  }
}

/**
 * Renews the active complaint lock TTL during delayed retries.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {string} jobId - Job ID that owns the lock.
 * @param {number} [ttlSeconds=900] - New TTL in seconds.
 * @returns {Promise<boolean>} True if renewed, false if lock ownership mismatch.
 */
async function renewActiveLockTTL(complaintId, jobId, ttlSeconds = LOCK_FALLBACK_TTL_SECONDS) {
  if (!complaintId || !jobId) return false;
  try {
    const redis = await getRedisClient();
    const activeLockKey = `${KEY_ACTIVE_PREFIX}${complaintId}`;
    const renewed = await redis.eval(LUA_RENEW_LOCK_TTL, {
      keys: [activeLockKey],
      arguments: [jobId, ttlSeconds.toString()],
    });
    return renewed === 1;
  } catch (err) {
    console.warn(`[aiJobQueueService] Failed to renew lock TTL for complaint ${complaintId}:`, err.message);
    return false;
  }
}

/**
 * Retrieves full job metadata by jobId.
 *
 * @param {string} jobId - Job ID.
 * @returns {Promise<object|null>} Job details or null.
 */
async function getJob(jobId) {
  if (!jobId) return null;
  const redis = await getRedisClient();
  const jobKey = `${KEY_JOB_PREFIX}${jobId}`;
  const data = await redis.hGetAll(jobKey);
  if (!data || !data.id) return null;
  return {
    ...data,
    attempts: parseInt(data.attempts || '0', 10),
    maxAttempts: parseInt(data.maxAttempts || '3', 10),
  };
}

/**
 * Retrieves queue operational statistics.
 *
 * @returns {Promise<object>} { pendingCount, processingCount, delayedCount, deadLetterCount }.
 */
async function getQueueStats() {
  const redis = await getRedisClient();
  const [pendingCount, processingCount, delayedCount, deadLetterCount] = await Promise.all([
    redis.lLen(QUEUE_PENDING),
    redis.lLen(QUEUE_PROCESSING),
    redis.zCard(QUEUE_DELAYED),
    redis.lLen(QUEUE_DEAD_LETTER),
  ]);
  return {
    pendingCount: pendingCount || 0,
    processingCount: processingCount || 0,
    delayedCount: delayedCount || 0,
    deadLetterCount: deadLetterCount || 0,
  };
}

/**
 * Retrieves paginated dead-letter job IDs from Redis list.
 *
 * @param {number} [limit=20]
 * @param {number} [offset=0]
 * @returns {Promise<{ total: number, jobIds: Array<string> }>}
 */
async function getDeadLetterJobs(limit = 20, offset = 0) {
  const redis = await getRedisClient();
  const total = await redis.lLen(QUEUE_DEAD_LETTER);
  if (!total) {
    return { total: 0, jobIds: [] };
  }
  const jobIds = await redis.lRange(QUEUE_DEAD_LETTER, offset, offset + limit - 1);
  return { total, jobIds };
}

module.exports = {
  QUEUE_PENDING,
  QUEUE_PROCESSING,
  QUEUE_DELAYED,
  QUEUE_DEAD_LETTER,
  KEY_JOB_PREFIX,
  KEY_ACTIVE_PREFIX,
  LOCK_FALLBACK_TTL_SECONDS,
  enqueueComplaintAIJob,
  claimNextJob,
  updateHeartbeat,
  scheduleJobRetry,
  moveToDeadLetter,
  markJobCompleted,
  markJobFailed,
  releaseActiveLockSafe,
  releaseActiveLock,
  renewActiveLockTTL,
  getJob,
  getQueueStats,
  getDeadLetterJobs,
};
