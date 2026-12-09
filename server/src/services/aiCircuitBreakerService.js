/**
 * SahyogCity Backend — AI Circuit Breaker Service
 *
 * Distributed Redis-backed Circuit Breaker for the unified `/api/v1/ai/recommend` service.
 * Protects backend workers from thread starvation and cascading failures during AI outages.
 *
 * State Machine:
 * - CLOSED    : Normal operation. Transient failures increment failure counter.
 * - OPEN      : Tripped after 5 consecutive transient failures. Fast degraded fallback.
 * - HALF_OPEN : Cool-down (30s) elapsed. Exactly ONE worker acquires canary lease via atomic SET NX EX.
 *
 * State Transitions:
 * - CLOSED → OPEN     : 5 consecutive transient failures (Atomic Lua script).
 * - OPEN → HALF_OPEN  : 30-second cool-down window elapsed.
 * - HALF_OPEN → CLOSED: Canary probe succeeded (Atomic Lua script clears counter & state).
 * - HALF_OPEN → OPEN  : Canary probe failed (Atomic Lua resets cool-down).
 *
 * Invariants:
 * - ONLY transient AI-service errors (502/503/504/timeouts) increment failure counter.
 * - Permanent errors (400/413/422/validation/MinIO 404) are isolated and never affect circuit state.
 */

'use strict';

const { getRedisClient } = require('../config/redis');

// Keys
const KEY_STATE = 'sahyogcity:ai:circuit:state';
const KEY_FAILURES = 'sahyogcity:ai:circuit:failures';
const KEY_LAST_FAILURE = 'sahyogcity:ai:circuit:last_failure';
const KEY_OPEN_UNTIL = 'sahyogcity:ai:circuit:open_until';
const KEY_CANARY_PROBE = 'sahyogcity:ai:circuit:canary_probe';

// Thresholds & Timings
const FAILURE_THRESHOLD = 5;
const COOL_DOWN_MS = 30000; // 30 seconds
const CANARY_LEASE_TTL_SEC = 15; // 15 seconds

// ── Lua Scripts ─────────────────────────────────────────────────────────────

/**
 * Lua Script: Atomically increments transient failure counter and trips circuit to OPEN if threshold reached.
 * KEYS[1]: sahyogcity:ai:circuit:failures
 * KEYS[2]: sahyogcity:ai:circuit:state
 * KEYS[3]: sahyogcity:ai:circuit:open_until
 * KEYS[4]: sahyogcity:ai:circuit:last_failure
 * ARGV[1]: threshold (5)
 * ARGV[2]: coolDownMs (30000)
 * ARGV[3]: nowMs
 */
const LUA_RECORD_FAILURE = `
local failures = redis.call('INCR', KEYS[1])
redis.call('SET', KEYS[4], ARGV[3])
if failures >= tonumber(ARGV[1]) then
    redis.call('SET', KEYS[2], 'OPEN')
    local openUntil = tonumber(ARGV[3]) + tonumber(ARGV[2])
    redis.call('SET', KEYS[3], tostring(openUntil))
    return {1, failures, openUntil}
end
return {0, failures, 0}
`;

/**
 * Lua Script: Atomically resets circuit to CLOSED on canary success or manual admin reset.
 * KEYS[1]: sahyogcity:ai:circuit:state
 * KEYS[2]: sahyogcity:ai:circuit:failures
 * KEYS[3]: sahyogcity:ai:circuit:open_until
 * KEYS[4]: sahyogcity:ai:circuit:canary_probe
 */
const LUA_RESET_CLOSED = `
redis.call('SET', KEYS[1], 'CLOSED')
redis.call('DEL', KEYS[2])
redis.call('DEL', KEYS[3])
redis.call('DEL', KEYS[4])
return 1
`;

/**
 * Lua Script: Atomically trips circuit back to OPEN on canary failure.
 * KEYS[1]: sahyogcity:ai:circuit:state
 * KEYS[2]: sahyogcity:ai:circuit:open_until
 * KEYS[3]: sahyogcity:ai:circuit:canary_probe
 * KEYS[4]: sahyogcity:ai:circuit:last_failure
 * ARGV[1]: coolDownMs (30000)
 * ARGV[2]: nowMs
 */
const LUA_CANARY_FAILURE = `
redis.call('SET', KEYS[1], 'OPEN')
local openUntil = tonumber(ARGV[2]) + tonumber(ARGV[1])
redis.call('SET', KEYS[2], tostring(openUntil))
redis.call('SET', KEYS[4], ARGV[2])
redis.call('DEL', KEYS[3])
return openUntil
`;

/**
 * Retrieves the current circuit breaker state and metrics.
 *
 * @returns {Promise<{
 *   state: 'CLOSED'|'OPEN'|'HALF_OPEN',
 *   rawState: string,
 *   failures: number,
 *   lastFailureAt: string|null,
 *   openUntil: number|null,
 *   coolDownRemainingMs: number,
 *   hasActiveCanary: boolean
 * }>}
 */
async function getCircuitState() {
  const redis = await getRedisClient();

  const [rawState, failuresStr, lastFailureStr, openUntilStr, canaryWorker] = await Promise.all([
    redis.get(KEY_STATE),
    redis.get(KEY_FAILURES),
    redis.get(KEY_LAST_FAILURE),
    redis.get(KEY_OPEN_UNTIL),
    redis.get(KEY_CANARY_PROBE),
  ]);

  const failures = parseInt(failuresStr || '0', 10);
  const now = Date.now();
  const openUntil = openUntilStr ? parseInt(openUntilStr, 10) : null;
  const coolDownRemainingMs = openUntil && openUntil > now ? openUntil - now : 0;

  let effectiveState = rawState || 'CLOSED';

  // If stored state is OPEN but cool-down period has elapsed, circuit is HALF_OPEN
  if (effectiveState === 'OPEN') {
    if (openUntil && now >= openUntil) {
      effectiveState = 'HALF_OPEN';
    }
  }

  return {
    state: effectiveState,
    rawState: rawState || 'CLOSED',
    failures,
    lastFailureAt: lastFailureStr ? new Date(parseInt(lastFailureStr, 10)).toISOString() : null,
    openUntil,
    coolDownRemainingMs,
    hasActiveCanary: Boolean(canaryWorker),
  };
}

/**
 * Records a transient failure and checks if the circuit should trip to OPEN.
 *
 * @returns {Promise<{ tripped: boolean, failures: number, openUntil: number }>}
 */
async function recordTransientFailure() {
  const redis = await getRedisClient();
  const now = Date.now();

  const res = await redis.eval(LUA_RECORD_FAILURE, {
    keys: [KEY_FAILURES, KEY_STATE, KEY_OPEN_UNTIL, KEY_LAST_FAILURE],
    arguments: [FAILURE_THRESHOLD.toString(), COOL_DOWN_MS.toString(), now.toString()],
  });

  const tripped = res[0] === 1;
  const failures = res[1];
  const openUntil = res[2];

  if (tripped) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'AI_CIRCUIT_TRIPPED_OPEN',
        failures,
        threshold: FAILURE_THRESHOLD,
        coolDownMs: COOL_DOWN_MS,
        openUntil: new Date(openUntil).toISOString(),
      })
    );
  }

  return { tripped, failures, openUntil };
}

/**
 * Attempts to acquire the exclusive canary probe lease for HALF_OPEN state.
 * Uses atomic Redis `SET NX EX`.
 *
 * @param {string} workerId - Unique ID of the requesting worker.
 * @returns {Promise<boolean>} True if acquired, false if another worker holds the lease.
 */
async function acquireCanaryLease(workerId) {
  if (!workerId) return false;
  const redis = await getRedisClient();

  const acquired = await redis.set(KEY_CANARY_PROBE, workerId, {
    NX: true,
    EX: CANARY_LEASE_TTL_SEC,
  });

  const isAcquired = acquired === 'OK';
  if (isAcquired) {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        event: 'AI_CIRCUIT_CANARY_LEASE_ACQUIRED',
        workerId,
        ttlSeconds: CANARY_LEASE_TTL_SEC,
      })
    );
  }

  return isAcquired;
}

/**
 * Records the outcome of a canary probe request.
 *
 * @param {string} workerId - Identifier of the canary worker.
 * @param {boolean} isSuccess - True if probe succeeded, false if probe failed.
 * @returns {Promise<void>}
 */
async function recordCanaryResult(workerId, isSuccess) {
  const redis = await getRedisClient();
  const now = Date.now();

  if (isSuccess) {
    await redis.eval(LUA_RESET_CLOSED, {
      keys: [KEY_STATE, KEY_FAILURES, KEY_OPEN_UNTIL, KEY_CANARY_PROBE],
      arguments: [],
    });

    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        event: 'AI_CIRCUIT_CLOSED_RECOVERED',
        workerId,
        message: 'Canary probe succeeded. Circuit breaker state reset to CLOSED.',
      })
    );
  } else {
    const newOpenUntil = await redis.eval(LUA_CANARY_FAILURE, {
      keys: [KEY_STATE, KEY_OPEN_UNTIL, KEY_CANARY_PROBE, KEY_LAST_FAILURE],
      arguments: [COOL_DOWN_MS.toString(), now.toString()],
    });

    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        event: 'AI_CIRCUIT_CANARY_FAILED_REOPENED',
        workerId,
        newOpenUntil: new Date(newOpenUntil).toISOString(),
        message: 'Canary probe failed. Circuit breaker state returned to OPEN for new cool-down.',
      })
    );
  }
}

/**
 * Manually resets the circuit breaker to CLOSED (Admin operation).
 *
 * @returns {Promise<{ state: string, message: string }>}
 */
async function resetCircuit() {
  const redis = await getRedisClient();

  await redis.eval(LUA_RESET_CLOSED, {
    keys: [KEY_STATE, KEY_FAILURES, KEY_OPEN_UNTIL, KEY_CANARY_PROBE],
    arguments: [],
  });

  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'AI_CIRCUIT_ADMIN_RESET',
      message: 'Circuit breaker manually reset to CLOSED by administrator.',
    })
  );

  return {
    state: 'CLOSED',
    message: 'Circuit breaker successfully reset to CLOSED.',
  };
}

module.exports = {
  KEY_STATE,
  KEY_FAILURES,
  KEY_LAST_FAILURE,
  KEY_OPEN_UNTIL,
  KEY_CANARY_PROBE,
  FAILURE_THRESHOLD,
  COOL_DOWN_MS,
  CANARY_LEASE_TTL_SEC,
  getCircuitState,
  recordTransientFailure,
  acquireCanaryLease,
  recordCanaryResult,
  resetCircuit,
};
