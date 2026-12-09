/**
 * SahyogCity Backend — Verification Script Safety Guard & Ephemeral Test Credentials
 *
 * Enforces strict isolation so verification scripts can NEVER mutate a primary
 * application database or production environment.
 *
 * IMPORTANT: Call assertSafeTestEnvironment() at the very top of a verification
 * script BEFORE requiring ../../src/app, ../../src/config, or ../../src/config/database
 * so process.env.DATABASE_URL is bound to TEST_DATABASE_URL prior to module caching.
 */

'use strict';

const crypto = require('crypto');

try {
  require('../../src/config/env');
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') {
    throw err;
  }
}

const ALLOWED_LOCAL_DB_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'postgres',
  'sahyogcity-postgres',
  'host.docker.internal',
]);

const LOCAL_HOST_ALIASES = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  'postgres',
  'sahyogcity-postgres',
  'host.docker.internal',
]);

const RESERVED_PRIMARY_DB_NAMES = new Set(['sahyogcity', 'postgres', 'template0', 'template1']);

/**
 * Normalizes a PostgreSQL connection URL to compare host alias, port, and DB name.
 *
 * @param {string} rawUrl
 * @param {string} label
 * @returns {{ parsed: URL, hostKey: string, port: string, dbName: string, rawHost: string }}
 */
function normalizePostgresUrl(rawUrl, label) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new Error(`[VerifyGuard] ${label} is missing or empty.`);
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (_) {
    throw new Error(`[VerifyGuard] ${label} is not a valid URL.`);
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`[VerifyGuard] ${label} must use postgresql:// or postgres:// scheme.`);
  }

  const rawHost = (parsed.hostname || '').toLowerCase();
  if (!rawHost) {
    throw new Error(`[VerifyGuard] ${label} must include a hostname.`);
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').toLowerCase();
  if (!dbName) {
    throw new Error(`[VerifyGuard] ${label} must include a database name.`);
  }

  const port = parsed.port || '5432';
  const hostKey = LOCAL_HOST_ALIASES.has(rawHost) ? '__local_pg_host__' : rawHost;

  return { parsed, hostKey, port, dbName, rawHost };
}

/**
 * Ensures a verification script cannot target production or an application database.
 * When allowDbMutation=true, requires:
 *   1. NODE_ENV === 'test' AND ALLOW_TEST_DB_MUTATIONS === 'true'
 *   2. Dedicated TEST_DATABASE_URL (no fallback to DATABASE_URL)
 *   3. TEST_DATABASE_URL distinct from DATABASE_URL and not named 'sahyogcity'
 *   4. Local/Docker host unless ALLOW_REMOTE_TEST_DB === 'true'
 *   5. Sets process.env.DATABASE_URL = TEST_DATABASE_URL before config/pool caching
 *
 * @param {object} [options]
 * @param {boolean} [options.allowDbMutation=true]
 * @param {boolean} [options.usesDatabase=true]
 */
function assertSafeTestEnvironment({ allowDbMutation = true, usesDatabase = true } = {}) {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error(
      '[VerifyGuard] Refusing to execute verification script when NODE_ENV=production.'
    );
  }

  if (!usesDatabase) {
    return;
  }

  if (allowDbMutation) {
    if (nodeEnv !== 'test') {
      throw new Error(
        '[VerifyGuard] DB-mutating verification scripts require NODE_ENV=test AND ALLOW_TEST_DB_MUTATIONS=true.'
      );
    }

    if (process.env.ALLOW_TEST_DB_MUTATIONS !== 'true') {
      throw new Error(
        '[VerifyGuard] Explicit opt-in required: set ALLOW_TEST_DB_MUTATIONS=true alongside NODE_ENV=test.'
      );
    }

    const testDbRaw = process.env.TEST_DATABASE_URL;
    if (typeof testDbRaw !== 'string' || testDbRaw.trim().length === 0) {
      throw new Error(
        '[VerifyGuard] TEST_DATABASE_URL must be explicitly set to a dedicated isolated test database. ' +
        'Falling back to DATABASE_URL is prohibited.'
      );
    }

    const testTarget = normalizePostgresUrl(testDbRaw, 'TEST_DATABASE_URL');

    if (RESERVED_PRIMARY_DB_NAMES.has(testTarget.dbName)) {
      throw new Error(
        `[VerifyGuard] Refusing to mutate reserved/primary database name "${testTarget.dbName}". ` +
        'Use a dedicated test database name (e.g., sahyogcity_test).'
      );
    }

    if (
      !ALLOWED_LOCAL_DB_HOSTS.has(testTarget.rawHost) &&
      process.env.ALLOW_REMOTE_TEST_DB !== 'true'
    ) {
      throw new Error(
        `[VerifyGuard] Refusing to target non-local test database host "${testTarget.rawHost}". ` +
        'Set ALLOW_REMOTE_TEST_DB=true only for an explicitly isolated remote test database.'
      );
    }

    if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
      const appTarget = normalizePostgresUrl(process.env.DATABASE_URL, 'DATABASE_URL');
      const sameEndpoint =
        appTarget.hostKey === testTarget.hostKey &&
        appTarget.port === testTarget.port &&
        appTarget.dbName === testTarget.dbName;

      if (sameEndpoint) {
        throw new Error(
          '[VerifyGuard] TEST_DATABASE_URL resolves to the same database target as DATABASE_URL. ' +
          'Configure a separate dedicated test database.'
        );
      }
    }

    // Check CommonJS cache in case src/config/index.js was already loaded with a different URL
    try {
      const configPath = require.resolve('../../src/config/index.js');
      if (require.cache[configPath]) {
        const cachedCfg = require.cache[configPath].exports;
        if (cachedCfg && cachedCfg.DATABASE_URL && cachedCfg.DATABASE_URL.trim() !== testDbRaw.trim()) {
          throw new Error(
            '[VerifyGuard] src/config/index.js was imported before assertSafeTestEnvironment() bound TEST_DATABASE_URL.'
          );
        }
      }
    } catch (err) {
      if (err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }

    // Bind effective DATABASE_URL for in-process pool & app execution strictly to TEST_DATABASE_URL
    process.env.DATABASE_URL = testDbRaw.trim();
    return;
  }

  // Read-only DB scripts still validate host safety if DATABASE_URL or TEST_DATABASE_URL is set
  const activeUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (activeUrl && activeUrl.trim().length > 0) {
    const target = normalizePostgresUrl(activeUrl, 'DATABASE_URL');
    if (!ALLOWED_LOCAL_DB_HOSTS.has(target.rawHost) && process.env.ALLOW_REMOTE_TEST_DB !== 'true') {
      throw new Error(
        `[VerifyGuard] Refusing to target non-local database host "${target.rawHost}" without ALLOW_REMOTE_TEST_DB=true.`
      );
    }
  }
}

/**
 * Resolves and validates an external test backend HTTP target for HTTP-based verification scripts.
 * Never falls back to http://localhost:3000 for mutating tests so a running primary app cannot be mutated.
 *
 * @param {object} [options]
 * @param {boolean} [options.mutating=true]
 * @returns {string} Normalized base URL without trailing slash.
 */
function getTestBackendUrl({ mutating = true } = {}) {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error('[VerifyGuard] Refusing to run HTTP verification against production.');
  }

  const rawUrl = process.env.TEST_BACKEND_URL;
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new Error(
      '[VerifyGuard] TEST_BACKEND_URL must be explicitly set to a dedicated test backend instance ' +
      '(e.g., http://127.0.0.1:3001). Defaulting to http://localhost:3000 is prohibited.'
    );
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (_) {
    throw new Error('[VerifyGuard] TEST_BACKEND_URL is not a valid URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('[VerifyGuard] TEST_BACKEND_URL must use http:// or https://.');
  }

  const host = parsed.hostname.toLowerCase();
  const effectivePort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');

  if (!ALLOWED_LOCAL_DB_HOSTS.has(host) && host !== 'backend' && process.env.ALLOW_REMOTE_TEST_BACKEND !== 'true') {
    throw new Error(
      `[VerifyGuard] Refusing to send test requests to non-local host "${host}" without ALLOW_REMOTE_TEST_BACKEND=true.`
    );
  }

  if (mutating) {
    if (effectivePort === '3000' && (LOCAL_HOST_ALIASES.has(host) || host === 'backend')) {
      throw new Error(
        '[VerifyGuard] Refusing mutating HTTP verification against default primary port 3000. ' +
        'Start a separate isolated test backend bound to TEST_DATABASE_URL on a dedicated port (e.g., 3001).'
      );
    }

    if (process.env.TEST_BACKEND_ISOLATED !== 'true') {
      throw new Error(
        '[VerifyGuard] External HTTP verification cannot inspect the remote process database identity. ' +
        'Set TEST_BACKEND_ISOLATED=true only when TEST_BACKEND_URL is connected exclusively to TEST_DATABASE_URL.'
      );
    }
  }

  return parsed.toString().replace(/\/$/, '');
}

/**
 * Returns a test password from the specified environment variable, or generates
 * an ephemeral cryptographically random password for self-contained test runs.
 *
 * @param {string} [envVarName='SAHYOG_TEST_USER_PASSWORD']
 * @returns {string} Password meeting complexity rules (upper, lower, digit, symbol).
 */
function getTestPassword(envVarName = 'SAHYOG_TEST_USER_PASSWORD') {
  const fromEnv = process.env[envVarName] || process.env.SAHYOG_TEST_USER_PASSWORD;
  if (typeof fromEnv === 'string' && fromEnv.trim().length >= 8) {
    return fromEnv.trim();
  }
  return `${crypto.randomBytes(12).toString('hex')}Aa1!`;
}

/**
 * Reads an existing test account's email and password from environment variables.
 * Returns null if not configured so callers can skip external-account checks cleanly.
 *
 * @param {string} emailEnvVar
 * @param {string} passwordEnvVar
 * @returns {{ email: string, password: string } | null}
 */
function getConfiguredTestAccount(emailEnvVar, passwordEnvVar) {
  const email = process.env[emailEnvVar];
  const password = process.env[passwordEnvVar];
  if (
    typeof email === 'string' &&
    email.trim().length > 0 &&
    typeof password === 'string' &&
    password.length > 0
  ) {
    return { email: email.trim(), password };
  }
  return null;
}

module.exports = {
  assertSafeTestEnvironment,
  getTestBackendUrl,
  getTestPassword,
  getConfiguredTestAccount,
  normalizePostgresUrl,
};
