/**
 * SahyogCity Backend — Redis Client
 *
 * Creates a Redis client using REDIS_URL from environment.
 * Redis is used for cache, AI job queues, and temporary processing state.
 * Redis is NOT the primary persistent data store.
 *
 * Phase 1: establishes the connection foundation only.
 */

'use strict';

const { createClient } = require('redis');
const config = require('./index');

let redisClient = null;

/**
 * Get the shared Redis client instance.
 * Connects and creates one on first call.
 */
async function getRedisClient() {
  if (redisClient && redisClient.isOpen) {
    return redisClient;
  }

  const client = createClient({
    url: config.REDIS_URL,
    socket: {
      reconnectStrategy: (retries) => {
        if (retries > 10) {
          console.error('[Redis] Max reconnection attempts reached.');
          return new Error('Redis max retries exceeded');
        }
        return Math.min(retries * 100, 3000);
      },
    },
  });

  client.on('error', (err) => {
    console.error('[Redis] Client error:', err.message);
  });

  client.on('connect', () => {
    console.log('[Redis] Connected.');
  });

  client.on('reconnecting', () => {
    console.warn('[Redis] Reconnecting...');
  });

  await client.connect();
  redisClient = client;
  return redisClient;
}

/**
 * Test the Redis connection.
 * Returns an object describing the connection state.
 */
async function checkRedisHealth() {
  const result = {
    connected: false,
    ping: null,
    error: null,
  };

  try {
    const client = await getRedisClient();
    const ping = await client.ping();
    result.connected = true;
    result.ping = ping;
  } catch (err) {
    result.error = err.message;
  }

  return result;
}

module.exports = { getRedisClient, checkRedisHealth };
