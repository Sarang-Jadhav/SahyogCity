#!/usr/bin/env node
/**
 * SahyogCity — Idempotent Local Development Account Provisioning Script
 *
 * Provisions dedicated synthetic demonstration accounts for local development:
 *   - Demo Administrator        (admin@sahyogcity.test)
 *   - Sanitation Department Head (head.sanitation@sahyogcity.test -> SANITATION)
 *   - Sanitation Officer         (officer.sanitation@sahyogcity.test -> SANITATION)
 *   - Roads Department Head      (head.roads@sahyogcity.test -> ROADS)
 *   - Roads Officer              (officer.roads@sahyogcity.test -> ROADS)
 *   - Demo Citizen               (citizen@sahyogcity.test)
 *
 * Security & Safety Guarantees:
 *   - Strictly development-only: unconditionally rejects NODE_ENV=production and non-local DB hosts.
 *   - Requires explicit write opt-in (--confirm or ALLOW_DEV_SEED=true).
 *   - Never executes automatically at backend startup and exposes no HTTP route.
 *   - Reads passwords strictly from environment variables (zero hardcoded/fallback passwords).
 *   - Never logs plaintext passwords or password hashes.
 *   - Idempotent: preserves existing matching accounts, passwords, and historical data;
 *     aborts cleanly if an email or badge conflicts with unexpected data.
 *
 * Usage:
 *   node src/db/seed-dev.js --dry-run
 *   node src/db/seed-dev.js --confirm
 *   ALLOW_DEV_SEED=true npm run seed:dev
 */

'use strict';

require('../config/env');

const { Pool } = require('pg');
const { hashPassword, isBcryptHash } = require('../utils/password');

const ALLOWED_LOCAL_DB_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'postgres',
  'sahyogcity-postgres',
  'host.docker.internal',
]);

const PLACEHOLDER_PREFIXES = [
  'changeme',
  'change_this',
  'replace_with',
  'your_',
  'placeholder',
  '<',
  'dev_password',
];

const DEV_ACCOUNTS = [
  {
    key: 'admin',
    roleId: 'admin',
    name: 'Demo Administrator',
    email: 'admin@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_ADMIN_PASSWORD',
    departmentCode: null,
    designation: null,
    badgeNumber: null,
  },
  {
    key: 'head_sanitation',
    roleId: 'department_head',
    name: 'Sanitation Department Head',
    email: 'head.sanitation@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_HEAD_SANITATION_PASSWORD',
    departmentCode: 'SANITATION',
    designation: 'Department Head — Sanitation',
    badgeNumber: 'DEV-SAN-HEAD-01',
  },
  {
    key: 'officer_sanitation',
    roleId: 'officer',
    name: 'Sanitation Officer',
    email: 'officer.sanitation@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_OFFICER_SANITATION_PASSWORD',
    departmentCode: 'SANITATION',
    designation: 'Field Sanitation Officer',
    badgeNumber: 'DEV-SAN-OFF-01',
  },
  {
    key: 'head_roads',
    roleId: 'department_head',
    name: 'Roads Department Head',
    email: 'head.roads@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_HEAD_ROADS_PASSWORD',
    departmentCode: 'ROADS',
    designation: 'Department Head — Roads',
    badgeNumber: 'DEV-ROADS-HEAD-01',
  },
  {
    key: 'officer_roads',
    roleId: 'officer',
    name: 'Roads Officer',
    email: 'officer.roads@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_OFFICER_ROADS_PASSWORD',
    departmentCode: 'ROADS',
    designation: 'Field Roads Officer',
    badgeNumber: 'DEV-ROADS-OFF-01',
  },
  {
    key: 'citizen',
    roleId: 'citizen',
    name: 'Demo Citizen',
    email: 'citizen@sahyogcity.test',
    passwordEnvVar: 'DEV_SEED_CITIZEN_PASSWORD',
    departmentCode: null,
    designation: null,
    badgeNumber: null,
  },
];

/**
 * Validates development execution environment and database target host.
 *
 * @param {object} [options]
 * @param {boolean} [options.dryRun=false]
 * @param {boolean} [options.confirmed=false]
 * @param {object} [options.env=process.env]
 * @returns {{ nodeEnv: string, databaseUrl: string, parsedDbUrl: URL }}
 */
function assertSafeDevSeedEnvironment({ dryRun = false, confirmed = false, env = process.env } = {}) {
  const nodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();

  if (nodeEnv === 'production') {
    throw new Error('[SeedDev] Refusing to execute in production (NODE_ENV=production).');
  }

  if (nodeEnv !== 'development') {
    throw new Error(
      `[SeedDev] Explicit local development environment required (NODE_ENV=development; received "${nodeEnv || '(unset)'}").`
    );
  }

  if (!dryRun && !confirmed && String(env.ALLOW_DEV_SEED || '').trim().toLowerCase() !== 'true') {
    throw new Error(
      '[SeedDev] Explicit opt-in required to write to PostgreSQL. Run with --dry-run to preview, or pass --confirm (or ALLOW_DEV_SEED=true) to provision.'
    );
  }

  const rawDbUrl = env.DATABASE_URL;
  if (typeof rawDbUrl !== 'string' || rawDbUrl.trim().length === 0) {
    throw new Error('[SeedDev] DATABASE_URL is required and cannot be empty.');
  }

  let parsedDbUrl;
  try {
    parsedDbUrl = new URL(rawDbUrl.trim());
  } catch (_) {
    throw new Error('[SeedDev] DATABASE_URL is not a valid URL.');
  }

  if (parsedDbUrl.protocol !== 'postgresql:' && parsedDbUrl.protocol !== 'postgres:') {
    throw new Error('[SeedDev] DATABASE_URL must use postgresql:// or postgres:// scheme.');
  }

  const host = (parsedDbUrl.hostname || '').toLowerCase();
  if (!ALLOWED_LOCAL_DB_HOSTS.has(host)) {
    throw new Error(
      `[SeedDev] Refusing to target non-local database host "${host}". Local development provisioning is restricted to local/Docker PostgreSQL instances.`
    );
  }

  return { nodeEnv, databaseUrl: rawDbUrl.trim(), parsedDbUrl };
}

/**
 * Validates that a supplied password satisfies auth strength rules without echoing it.
 *
 * @param {string} envVarName
 * @param {string|undefined} password
 * @returns {{ valid: boolean, reason: string|null }}
 */
function validatePasswordStrength(envVarName, password) {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, reason: `${envVarName} is not set or empty.` };
  }

  if (password.trim().length !== password.length) {
    return { valid: false, reason: `${envVarName} must not have leading or trailing whitespace.` };
  }

  const lower = password.toLowerCase();
  if (PLACEHOLDER_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return { valid: false, reason: `${envVarName} uses a placeholder value.` };
  }

  if (password.length < 8) {
    return { valid: false, reason: `${envVarName} must be at least 8 characters long.` };
  }

  if (password.length > 128) {
    return { valid: false, reason: `${envVarName} cannot exceed 128 characters.` };
  }

  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: `${envVarName} must contain at least one lowercase letter.` };
  }

  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: `${envVarName} must contain at least one uppercase letter.` };
  }

  if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    return { valid: false, reason: `${envVarName} must contain at least one number or special character.` };
  }

  return { valid: true, reason: null };
}

/**
 * Connects to PostgreSQL, falling back from Docker hostname 'postgres' to 'localhost' when run on host.
 */
async function connectPool(databaseUrl) {
  let pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  try {
    const client = await pool.connect();
    return { pool, client };
  } catch (err) {
    if (databaseUrl.includes('@postgres:') && (err.code === 'ENOTFOUND' || err.message.includes('getaddrinfo'))) {
      const fallbackUrl = databaseUrl.replace('@postgres:', '@localhost:');
      console.warn('[SeedDev] Docker hostname "postgres" did not resolve on host; using localhost:5432.');
      await pool.end().catch(() => {});
      pool = new Pool({ connectionString: fallbackUrl, connectionTimeoutMillis: 5000 });
      const client = await pool.connect();
      return { pool, client };
    }
    await pool.end().catch(() => {});
    throw err;
  }
}

/**
 * Plans and optionally executes idempotent development account provisioning.
 */
async function runProvisioning({ dryRun = false, confirmed = false, env = process.env } = {}) {
  const { parsedDbUrl, databaseUrl } = assertSafeDevSeedEnvironment({ dryRun, confirmed, env });
  const dbName = parsedDbUrl.pathname.replace(/^\/+/, '');
  console.log(`[SeedDev] Mode: ${dryRun ? 'DRY-RUN (preflight, zero writes)' : 'PROVISION (transactional write)'}`);
  console.log(`[SeedDev] Target DB: ${parsedDbUrl.hostname}:${parsedDbUrl.port || '5432'}/${dbName}`);

  const { pool, client } = await connectPool(databaseUrl);

  try {
    // Verify schema roles and active departments exist cleanly
    const rolesRes = await client.query('SELECT id FROM roles;');
    const existingRoles = new Set(rolesRes.rows.map((r) => r.id));
    for (const requiredRole of ['citizen', 'officer', 'department_head', 'admin']) {
      if (!existingRoles.has(requiredRole)) {
        throw new Error(`[SeedDev] Missing required role "${requiredRole}" in roles table. Run migrations first.`);
      }
    }

    const deptsRes = await client.query(
      "SELECT id, code, name, is_active FROM departments WHERE code IN ('SANITATION', 'ROADS');"
    );
    const deptByCode = new Map(deptsRes.rows.map((d) => [d.code, d]));
    for (const requiredDept of ['SANITATION', 'ROADS']) {
      const dept = deptByCode.get(requiredDept);
      if (!dept) {
        throw new Error(
          `[SeedDev] Required active department "${requiredDept}" was not found. Aborting without creating duplicate departments.`
        );
      }
      if (!dept.is_active) {
        throw new Error(`[SeedDev] Required department "${requiredDept}" (${dept.name}) is inactive.`);
      }
    }

    // Inspect current state & build deterministic plan
    const plan = [];
    const seenPasswords = new Set();
    let duplicatePasswordCount = 0;

    for (const acct of DEV_ACCOUNTS) {
      const dept = acct.departmentCode ? deptByCode.get(acct.departmentCode) : null;
      const userRes = await client.query(
        'SELECT id, role_id, name, email, password_hash, is_active FROM users WHERE email = $1 LIMIT 1;',
        [acct.email]
      );

      const rawPassword = env[acct.passwordEnvVar];
      const pwdCheck = validatePasswordStrength(acct.passwordEnvVar, rawPassword);
      if (pwdCheck.valid) {
        if (seenPasswords.has(rawPassword)) {
          duplicatePasswordCount++;
        } else {
          seenPasswords.add(rawPassword);
        }
      }

      if (userRes.rows.length > 0) {
        const existingUser = userRes.rows[0];
        if (existingUser.role_id !== acct.roleId) {
          throw new Error(
            `[SeedDev] Conflict for ${acct.email}: existing user has role "${existingUser.role_id}", expected "${acct.roleId}".`
          );
        }
        if (!existingUser.is_active) {
          throw new Error(`[SeedDev] Conflict for ${acct.email}: existing account is deactivated.`);
        }
        if (!isBcryptHash(existingUser.password_hash)) {
          throw new Error(
            `[SeedDev] Conflict for ${acct.email}: existing account has an invalid non-bcrypt password hash. Refusing silent overwrite.`
          );
        }

        if (acct.departmentCode) {
          const offRes = await client.query(
            'SELECT id, department_id, badge_number FROM officers WHERE user_id = $1 LIMIT 1;',
            [existingUser.id]
          );
          if (offRes.rows.length > 0) {
            const existingOff = offRes.rows[0];
            if (existingOff.department_id !== dept.id) {
              throw new Error(
                `[SeedDev] Conflict for ${acct.email}: existing officer profile belongs to a different department.`
              );
            }
            plan.push({
              account: acct,
              dept,
              action: 'PRESERVE_EXISTING',
              note: 'Account & authority linkage already exist (password preserved).',
              pwdCheck,
            });
          } else {
            // Check badge conflict before adding missing officer linkage
            const badgeRes = await client.query(
              'SELECT id, user_id FROM officers WHERE badge_number = $1 LIMIT 1;',
              [acct.badgeNumber]
            );
            if (badgeRes.rows.length > 0 && badgeRes.rows[0].user_id !== existingUser.id) {
              throw new Error(
                `[SeedDev] Conflict for badge "${acct.badgeNumber}": already assigned to another officer.`
              );
            }
            plan.push({
              account: acct,
              dept,
              existingUserId: existingUser.id,
              action: 'LINK_MISSING_OFFICER',
              note: `User exists; will attach missing ${acct.departmentCode} officer record (password preserved).`,
              pwdCheck,
            });
          }
        } else {
          plan.push({
            account: acct,
            dept: null,
            action: 'PRESERVE_EXISTING',
            note: 'Account already exists (password preserved).',
            pwdCheck,
          });
        }
      } else {
        if (acct.badgeNumber) {
          const badgeRes = await client.query(
            'SELECT id FROM officers WHERE badge_number = $1 LIMIT 1;',
            [acct.badgeNumber]
          );
          if (badgeRes.rows.length > 0) {
            throw new Error(
              `[SeedDev] Conflict for badge "${acct.badgeNumber}": badge already exists in officers table.`
            );
          }
        }

        plan.push({
          account: acct,
          dept,
          action: 'CREATE_USER',
          note: pwdCheck.valid
            ? `Will create user${dept ? ` + link to ${dept.code}` : ''}.`
            : `Missing/invalid password (${pwdCheck.reason})`,
          pwdCheck,
        });
      }
    }

    if (duplicatePasswordCount > 0) {
      console.warn('[SeedDev] Warning: Two or more DEV_SEED_*_PASSWORD variables share the same value. Separate passwords per role are recommended.');
    }

    console.log('\n[SeedDev] Provisioning Plan:');
    for (const item of plan) {
      const deptLabel = item.dept ? `${item.dept.code} (${item.dept.name})` : 'City-wide / None';
      console.log(`  - ${item.account.email.padEnd(32)} | role=${item.account.roleId.padEnd(15)} | dept=${deptLabel.padEnd(38)} | ${item.action} — ${item.note}`);
    }

    const passwordBlockers = plan.filter((p) => p.action === 'CREATE_USER' && !p.pwdCheck.valid);

    if (dryRun) {
      console.log('\n[SeedDev] Dry-run complete. Zero database changes were made.');
      if (passwordBlockers.length > 0) {
        console.log(`[SeedDev] Note: ${passwordBlockers.length} account(s) require valid DEV_SEED_*_PASSWORD values before executing --confirm.`);
      }
      return { dryRun: true, plan, createdCount: 0, linkedCount: 0, preservedCount: plan.filter((p) => p.action === 'PRESERVE_EXISTING').length };
    }

    if (passwordBlockers.length > 0) {
      const reasons = passwordBlockers.map((p) => p.pwdCheck.reason).join(' | ');
      throw new Error(`[SeedDev] Cannot provision new accounts due to password configuration error(s): ${reasons}`);
    }

    let createdCount = 0;
    let linkedCount = 0;
    let preservedCount = 0;

    await client.query('BEGIN');
    try {
      for (const item of plan) {
        const { account, dept, action } = item;

        if (action === 'PRESERVE_EXISTING') {
          preservedCount++;
          continue;
        }

        if (action === 'LINK_MISSING_OFFICER') {
          await client.query(
            `INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
             VALUES ($1, $2, $3, $4, TRUE, 0);`,
            [item.existingUserId, dept.id, account.designation, account.badgeNumber]
          );
          linkedCount++;
          continue;
        }

        if (action === 'CREATE_USER') {
          const passwordHash = await hashPassword(env[account.passwordEnvVar]);
          const insertedUser = await client.query(
            `INSERT INTO users (role_id, name, email, password_hash, is_active)
             VALUES ($1, $2, $3, $4, TRUE)
             RETURNING id;`,
            [account.roleId, account.name, account.email, passwordHash]
          );
          const userId = insertedUser.rows[0].id;

          if (dept) {
            await client.query(
              `INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
               VALUES ($1, $2, $3, $4, TRUE, 0);`,
              [userId, dept.id, account.designation, account.badgeNumber]
            );
          }
          createdCount++;
        }
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    }

    console.log(`\n[SeedDev] Provisioning committed: created=${createdCount}, linked=${linkedCount}, preserved=${preservedCount}.`);
    return { dryRun: false, plan, createdCount, linkedCount, preservedCount };
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const confirmed = args.has('--confirm');

  runProvisioning({ dryRun, confirmed })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`\n[SeedDev] ERROR: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  DEV_ACCOUNTS,
  assertSafeDevSeedEnvironment,
  validatePasswordStrength,
  runProvisioning,
};
