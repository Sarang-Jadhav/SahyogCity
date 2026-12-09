/**
 * SahyogCity Backend — Health Route
 *
 * GET /health
 *
 * Reports the status of the backend and its dependencies:
 * - Database (PostgreSQL + PostGIS)
 * - Redis
 * - MinIO
 * - AI Service
 *
 * Phase 1: health check only. No application data is returned.
 *
 * Response shape:
 * {
 *   status: 'ok' | 'degraded',
 *   timestamp: ISO string,
 *   version: string,
 *   services: {
 *     database: { connected, postgisVersion, error },
 *     redis: { connected, ping, error },
 *     minio: { connected, buckets, error },
 *     aiService: { reachable, error }
 *   }
 * }
 */

'use strict';

const express = require('express');
const router = express.Router();
const { checkDatabaseHealth } = require('../config/database');
const { checkRedisHealth } = require('../config/redis');
const { checkMinioHealth } = require('../config/minio');
const config = require('../config/index');

/**
 * Check if the AI service is reachable.
 */
async function checkAiServiceHealth() {
  const result = { reachable: false, error: null };
  try {
    const url = `${config.AI_SERVICE_URL}/health`;
    // Use Node.js built-in fetch (available in Node 18+)
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    result.reachable = res.ok;
    if (!res.ok) {
      result.error = `HTTP ${res.status}`;
    }
  } catch (err) {
    result.error = err.message;
  }
  return result;
}

router.get('/', async (req, res) => {
  const [dbHealth, redisHealth, minioHealth, aiHealth] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
    checkMinioHealth(),
    checkAiServiceHealth(),
  ]);

  const allHealthy =
    dbHealth.connected &&
    redisHealth.connected &&
    minioHealth.connected &&
    aiHealth.reachable;

  const responseStatus = allHealthy ? 'ok' : 'degraded';

  // HTTP 200 even if degraded — the backend itself is running.
  // Callers can inspect services.* for individual dependency status.
  res.status(200).json({
    status: responseStatus,
    timestamp: new Date().toISOString(),
    version: '1.0.0-phase1',
    environment: config.NODE_ENV,
    services: {
      database: dbHealth,
      redis: redisHealth,
      minio: minioHealth,
      aiService: aiHealth,
    },
  });
});

module.exports = router;
