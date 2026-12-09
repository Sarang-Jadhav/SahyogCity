/**
 * SahyogCity — Database Migrator Engine
 *
 * Lightweight, zero-dependency PostgreSQL migration runner built on the existing
 * 'pg' driver and configuration. Executes versioned .up.sql and .down.sql files
 * atomically within database transactions, tracking state in 'schema_migrations'.
 *
 * Phase 2A: Migration infrastructure foundation.
 * Application schema tables are created in Phase 2B+.
 */

'use strict';

require('../config/env');

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// Advisory lock ID to prevent concurrent migration executions
const MIGRATION_LOCK_ID = 19842026;

// Tracking table for migration history
const MIGRATIONS_TABLE = 'schema_migrations';

/**
 * Resolve the migrations directory across different environments:
 * 1. MIGRATIONS_DIR env variable (if provided)
 * 2. Host development layout: <project_root>/database/migrations
 * 3. Docker container layout: /app/database/migrations
 */
function resolveMigrationsDir() {
  if (process.env.MIGRATIONS_DIR) {
    return path.resolve(process.env.MIGRATIONS_DIR);
  }

  // Host layout: server/src/db/ -> ../../../database/migrations
  const hostPath = path.resolve(__dirname, '../../../database/migrations');
  if (fs.existsSync(hostPath)) {
    return hostPath;
  }

  // Container layout: /app/src/db/ -> /app/database/migrations
  const containerPath = path.resolve(__dirname, '../../database/migrations');
  if (fs.existsSync(containerPath)) {
    return containerPath;
  }

  // Fallback to host layout (will create if needed)
  return hostPath;
}

/**
 * Resolve connection string with host fallback.
 * Inside Docker, 'postgres' hostname resolves to the database container.
 * Outside Docker on host, if 'postgres' cannot be reached, falls back to 'localhost'.
 */
async function createClient(customUrl) {
  let connectionString = customUrl || process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is not set in environment or .env file.');
  }

  // Attempt connection
  let pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    const client = await pool.connect();
    return { client, pool };
  } catch (err) {
    // If hostname 'postgres' failed on host machine, try fallback to 'localhost'
    if (connectionString.includes('@postgres:') && (err.code === 'ENOTFOUND' || err.message.includes('getaddrinfo'))) {
      const fallbackUrl = connectionString.replace('@postgres:', '@localhost:');
      console.warn('[Migrator] Cannot resolve "postgres" hostname (running on host). Trying fallback to localhost:5432...');
      await pool.end().catch(() => {});
      pool = new Pool({ connectionString: fallbackUrl, connectionTimeoutMillis: 5000 });
      const client = await pool.connect();
      return { client, pool };
    }
    await pool.end().catch(() => {});
    throw err;
  }
}

/**
 * Initialize the schema_migrations tracking table if it does not exist.
 */
async function ensureMigrationsTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      id SERIAL PRIMARY KEY,
      version VARCHAR(100) NOT NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      execution_time_ms INTEGER NOT NULL
    );
  `;
  await client.query(sql);
}

/**
 * Fetch all applied migrations from schema_migrations, sorted by version.
 */
async function getAppliedMigrations(client) {
  await ensureMigrationsTable(client);
  const res = await client.query(
    `SELECT version, name, applied_at, execution_time_ms FROM ${MIGRATIONS_TABLE} ORDER BY version ASC`
  );
  return res.rows;
}

/**
 * Scan migrations directory for .up.sql and .down.sql files.
 * Format: <number>_<name>.up.sql and <number>_<name>.down.sql
 * Returns sorted list of migration definitions.
 */
function getMigrationFiles(migrationsDir) {
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
    return [];
  }

  const files = fs.readdirSync(migrationsDir);
  const upFileRegex = /^([0-9]{3,}_[a-zA-Z0-9_-]+)\.up\.sql$/;

  const migrations = [];

  for (const file of files) {
    const match = file.match(upFileRegex);
    if (match) {
      const version = match[1];
      const name = version.replace(/^[0-9]+_/, '');
      const upFile = path.join(migrationsDir, file);
      const downFileName = `${version}.down.sql`;
      const downFile = path.join(migrationsDir, downFileName);

      migrations.push({
        version,
        name,
        upFile,
        downFile: fs.existsSync(downFile) ? downFile : null,
      });
    }
  }

  // Sort ascending by version (e.g. 001_..., 002_...)
  migrations.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));

  return migrations;
}

/**
 * Check migration status.
 */
async function getStatus(customUrl) {
  const migrationsDir = resolveMigrationsDir();
  const { client, pool } = await createClient(customUrl);

  try {
    const applied = await getAppliedMigrations(client);
    const available = getMigrationFiles(migrationsDir);

    const appliedMap = new Map();
    for (const row of applied) {
      appliedMap.set(row.version, row);
    }

    const migrationList = [];

    for (const m of available) {
      const isApplied = appliedMap.has(m.version);
      const record = appliedMap.get(m.version);
      migrationList.push({
        version: m.version,
        name: m.name,
        status: isApplied ? 'APPLIED' : 'PENDING',
        appliedAt: isApplied ? record.applied_at : null,
        executionTimeMs: isApplied ? record.execution_time_ms : null,
        hasDown: !!m.downFile,
      });
    }

    // Check for any applied migrations missing from disk
    const availableVersions = new Set(available.map((m) => m.version));
    for (const row of applied) {
      if (!availableVersions.has(row.version)) {
        migrationList.push({
          version: row.version,
          name: row.name,
          status: 'APPLIED_BUT_MISSING_ON_DISK',
          appliedAt: row.applied_at,
          executionTimeMs: row.execution_time_ms,
          hasDown: false,
        });
      }
    }

    const total = available.length;
    const appliedCount = applied.length;
    const pendingCount = total - appliedCount;

    return {
      migrationsDir,
      total,
      applied: appliedCount,
      pending: pendingCount > 0 ? pendingCount : 0,
      migrations: migrationList,
    };
  } finally {
    client.release();
    await pool.end();
  }
}

/**
 * Run pending migrations (UP).
 */
async function runUp(customUrl) {
  const migrationsDir = resolveMigrationsDir();
  const { client, pool } = await createClient(customUrl);

  try {
    // Acquire exclusive advisory lock
    await client.query(`SELECT pg_advisory_lock(${MIGRATION_LOCK_ID});`);

    await ensureMigrationsTable(client);
    const applied = await getAppliedMigrations(client);
    const available = getMigrationFiles(migrationsDir);

    const appliedVersions = new Set(applied.map((r) => r.version));
    const pending = available.filter((m) => !appliedVersions.has(m.version));

    if (pending.length === 0) {
      return { appliedCount: 0, appliedList: [], message: 'Database is up to date. No pending migrations.' };
    }

    const appliedList = [];

    for (const m of pending) {
      const sqlContent = fs.readFileSync(m.upFile, 'utf8');
      const startTime = Date.now();

      try {
        await client.query('BEGIN');
        await client.query(sqlContent);
        const duration = Date.now() - startTime;

        await client.query(
          `INSERT INTO ${MIGRATIONS_TABLE} (version, name, execution_time_ms) VALUES ($1, $2, $3)`,
          [m.version, m.name, duration]
        );

        await client.query('COMMIT');

        appliedList.push({ version: m.version, name: m.name, duration });
      } catch (err) {
        await client.query('ROLLBACK');
        err.message = `[Migration Failed] ${m.version}: ${err.message}`;
        throw err;
      }
    }

    return { appliedCount: appliedList.length, appliedList, message: `Successfully applied ${appliedList.length} migration(s).` };
  } finally {
    await client.query(`SELECT pg_advisory_unlock(${MIGRATION_LOCK_ID});`).catch(() => {});
    client.release();
    await pool.end();
  }
}

/**
 * Roll back the last applied migration (DOWN).
 */
async function runDown(customUrl) {
  const migrationsDir = resolveMigrationsDir();
  const { client, pool } = await createClient(customUrl);

  try {
    // Acquire exclusive advisory lock
    await client.query(`SELECT pg_advisory_lock(${MIGRATION_LOCK_ID});`);

    await ensureMigrationsTable(client);
    const applied = await getAppliedMigrations(client);

    if (applied.length === 0) {
      return { rolledBack: null, message: 'No applied migrations to roll back.' };
    }

    // Last applied migration
    const lastApplied = applied[applied.length - 1];
    const available = getMigrationFiles(migrationsDir);
    const match = available.find((m) => m.version === lastApplied.version);

    if (!match || !match.downFile) {
      throw new Error(`Cannot rollback migration ${lastApplied.version}: no corresponding .down.sql file found.`);
    }

    const sqlContent = fs.readFileSync(match.downFile, 'utf8');
    const startTime = Date.now();

    try {
      await client.query('BEGIN');
      await client.query(sqlContent);
      await client.query(`DELETE FROM ${MIGRATIONS_TABLE} WHERE version = $1`, [lastApplied.version]);
      await client.query('COMMIT');

      const duration = Date.now() - startTime;
      return {
        rolledBack: { version: lastApplied.version, name: lastApplied.name, duration },
        message: `Successfully rolled back migration: ${lastApplied.version} (${duration}ms)`,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      err.message = `[Rollback Failed] ${lastApplied.version}: ${err.message}`;
      throw err;
    }
  } finally {
    await client.query(`SELECT pg_advisory_unlock(${MIGRATION_LOCK_ID});`).catch(() => {});
    client.release();
    await pool.end();
  }
}

/**
 * Helper to generate a new migration pair with the next sequential number.
 */
function createMigration(name) {
  if (!name || !/^[a-zA-Z0-9_-]+$/.test(name)) {
    throw new Error('Migration name must only contain alphanumeric characters, underscores, and dashes.');
  }

  const migrationsDir = resolveMigrationsDir();
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  const files = getMigrationFiles(migrationsDir);
  let nextNum = 1;

  if (files.length > 0) {
    const lastVersion = files[files.length - 1].version;
    const match = lastVersion.match(/^([0-9]+)/);
    if (match) {
      nextNum = parseInt(match[1], 10) + 1;
    }
  }

  const prefix = String(nextNum).padStart(3, '0');
  const baseName = `${prefix}_${name}`;

  const upPath = path.join(migrationsDir, `${baseName}.up.sql`);
  const downPath = path.join(migrationsDir, `${baseName}.down.sql`);

  const upTemplate = `-- Migration: ${baseName}\n-- Direction: UP\n-- Created: ${new Date().toISOString()}\n\n-- Write your forward schema statements here:\n`;
  const downTemplate = `-- Migration: ${baseName}\n-- Direction: DOWN\n-- Created: ${new Date().toISOString()}\n\n-- Write your rollback schema statements here:\n`;

  fs.writeFileSync(upPath, upTemplate, 'utf8');
  fs.writeFileSync(downPath, downTemplate, 'utf8');

  return { upPath, downPath, baseName };
}

module.exports = {
  getStatus,
  runUp,
  runDown,
  createMigration,
  resolveMigrationsDir,
  MIGRATIONS_TABLE,
};
