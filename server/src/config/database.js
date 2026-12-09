/**
 * SahyogCity Backend — PostgreSQL Connection Pool
 *
 * Creates a pg Pool using DATABASE_URL from environment.
 * The pool is lazy — it connects on first query.
 *
 * Phase 1: establishes the connection foundation only.
 * Phase 2 will add schema migrations.
 * Phase 3+ will use this pool for application queries.
 */

'use strict';

const { Pool } = require('pg');
const config = require('./index');

let pool = null;

/**
 * Get the shared pg Pool instance.
 * Creates one on first call.
 */
function getPool() {
  if (!pool) {
    if (!config.DATABASE_URL) {
      throw new Error('DATABASE_URL environment variable is not set.');
    }
    pool = new Pool({
      connectionString: config.DATABASE_URL,
      // Connection pool sizing — sensible defaults for development
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      console.error('[Database] Unexpected pool error:', err.message);
    });
  }
  return pool;
}

/**
 * Test the database connection and verify PostGIS is installed.
 * Returns an object describing the connection state.
 */
async function checkDatabaseHealth() {
  const db = getPool();
  const result = {
    connected: false,
    postgisVersion: null,
    error: null,
  };

  try {
    const client = await db.connect();
    try {
      // Basic connectivity
      await client.query('SELECT 1');
      result.connected = true;

      // PostGIS availability
      const postgisResult = await client.query('SELECT PostGIS_Version() AS version');
      result.postgisVersion = postgisResult.rows[0]?.version || 'unknown';
    } finally {
      client.release();
    }
  } catch (err) {
    result.error = err.message;
  }

  return result;
}

module.exports = { getPool, checkDatabaseHealth };
