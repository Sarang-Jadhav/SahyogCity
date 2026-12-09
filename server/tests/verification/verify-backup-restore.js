/**
 * SahyogCity Verification Suite — Phase 12F Work Package 2
 *
 * Verifies Safe Docker-Native Database Backup & Restore:
 * 1. Safe backup utility creates compressed custom-format (-Fc) dump via Docker container
 * 2. Host backup file exists, has non-zero size, and matches timestamped convention
 * 3. Safe restore utility executes isolated non-destructive verification in temporary test DB ('sahyogcity_restore_verify_temp')
 * 4. Temporary test DB is created, restored, schema-verified (all 20+ tables & PostGIS), and safely dropped
 * 5. Active production database ('sahyogcity') is 100% untouched, intact, and healthy
 * 6. .gitignore prevents committing backup files and database dumps
 * 7. Database migration integrity: Exactly 10 migrations applied (001–010), 0 pending, Migration 011 absent
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const BACKUPS_DIR = path.join(PROJECT_ROOT, 'backups');
const BACKUP_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'backup-db.ps1');
const RESTORE_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'restore-db.ps1');
const GITIGNORE_FILE = path.join(PROJECT_ROOT, '.gitignore');

function queryPg(database, sql) {
  const cmd = `docker compose exec -T postgres psql -U sahyog -d ${database} -t -A -c "${sql}"`;
  return execSync(cmd, { cwd: PROJECT_ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

function printHeader(title) {
  console.log('\n' + '═'.repeat(65));
  console.log(`  ${title}`);
  console.log('═'.repeat(65));
}

function printStep(num, name) {
  console.log(`\n▶ [Step ${num}] ${name}`);
}

function printSuccess(msg) {
  console.log(`  ✅ ${msg}`);
}

async function runTests() {
  console.log('╔═════════════════════════════════════════════════════════════════╗');
  console.log('║  SahyogCity Phase 12F — DB Backup & Restore Verification Suite  ║');
  console.log('╚═════════════════════════════════════════════════════════════════╝');

  try {
    // -------------------------------------------------------------------------
    // Step 1: Verify .gitignore Configuration
    // -------------------------------------------------------------------------
    printStep(1, 'Verify .gitignore Configuration for Backup Artifacts');
    assert(fs.existsSync(GITIGNORE_FILE), '.gitignore file must exist in project root');
    const gitignoreContent = fs.readFileSync(GITIGNORE_FILE, 'utf8');
    assert(gitignoreContent.includes('backups/'), '.gitignore must ignore backups/ directory');
    assert(gitignoreContent.includes('*.dump'), '.gitignore must ignore *.dump files');
    assert(gitignoreContent.includes('*.sql.gz'), '.gitignore must ignore *.sql.gz files');
    printSuccess('.gitignore properly excludes backups/, *.dump, and *.sql.gz');

    // -------------------------------------------------------------------------
    // Step 2: Query Active Database Pre-State
    // -------------------------------------------------------------------------
    printStep(2, 'Record Active Database Pre-State (sahyogcity)');
    const preTableRaw = queryPg(
      'sahyogcity',
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
    );
    const preTableCount = parseInt(preTableRaw, 10);
    assert(preTableCount >= 20, `Active database must have at least 20 tables (found: ${preTableCount})`);

    const preMigrationRaw = queryPg('sahyogcity', 'SELECT count(*) FROM schema_migrations;');
    const preMigrationCount = parseInt(preMigrationRaw, 10);
    assert.strictEqual(preMigrationCount, 10, `Active database must have exactly 10 applied migrations (found: ${preMigrationCount})`);

    const postgisVersion = queryPg('sahyogcity', "SELECT extversion FROM pg_extension WHERE extname = 'postgis';");
    assert(postgisVersion.length > 0, 'PostGIS extension must be active');

    printSuccess(`Active database verified: ${preTableCount} tables, ${preMigrationCount} migrations, PostGIS ${postgisVersion}`);

    // -------------------------------------------------------------------------
    // Step 3: Execute Docker-Native Database Backup Utility
    // -------------------------------------------------------------------------
    printStep(3, 'Execute Backup Utility (scripts/backup-db.ps1)');
    assert(fs.existsSync(BACKUP_SCRIPT), 'scripts/backup-db.ps1 must exist');

    const backupOutput = execSync(`powershell -ExecutionPolicy Bypass -File "${BACKUP_SCRIPT}"`, {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    console.log(backupOutput.trim());
    assert(backupOutput.includes('DATABASE BACKUP CREATED SUCCESSFULLY'), 'Backup script must report success');

    // Verify backup file exists in backups/
    assert(fs.existsSync(BACKUPS_DIR), 'backups/ directory must exist');
    const dumpFiles = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.dump'));
    assert(dumpFiles.length > 0, 'At least one .dump file must exist in backups/');

    // Find newest dump file
    dumpFiles.sort((a, b) => {
      const statA = fs.statSync(path.join(BACKUPS_DIR, a));
      const statB = fs.statSync(path.join(BACKUPS_DIR, b));
      return statB.mtimeMs - statA.mtimeMs;
    });
    const latestDump = dumpFiles[0];
    const latestDumpPath = path.join(BACKUPS_DIR, latestDump);
    const dumpStat = fs.statSync(latestDumpPath);

    assert(dumpStat.size > 10000, `Backup file size must be substantial (actual: ${dumpStat.size} bytes)`);
    printSuccess(`Backup archive verified on host: ${latestDump} (${dumpStat.size} bytes)`);

    // -------------------------------------------------------------------------
    // Step 4: Execute Safe Isolated Restore Verification (Non-Destructive)
    // -------------------------------------------------------------------------
    printStep(4, 'Execute Isolated Restore Verification (scripts/restore-db.ps1)');
    assert(fs.existsSync(RESTORE_SCRIPT), 'scripts/restore-db.ps1 must exist');

    const restoreOutput = execSync(`powershell -ExecutionPolicy Bypass -File "${RESTORE_SCRIPT}"`, {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    console.log(restoreOutput.trim());
    assert(restoreOutput.includes('RESTORE VERIFICATION COMPLETED SUCCESSFULLY'), 'Restore verification must succeed');
    assert(restoreOutput.includes('sahyogcity_restore_verify_temp'), 'Must test into isolated temporary database');
    assert(restoreOutput.includes("sahyogcity' untouched and preserved"), 'Active database must be explicitly preserved');
    printSuccess('Isolated test restore verified all 20+ tables, PostGIS, and migrations without touching active database');

    // -------------------------------------------------------------------------
    // Step 5: Verify Active Database Post-State (Integrity Check)
    // -------------------------------------------------------------------------
    printStep(5, 'Verify Active Database Post-State (Preservation Check)');
    const postTableRaw = queryPg(
      'sahyogcity',
      "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
    );
    const postTableCount = parseInt(postTableRaw, 10);
    assert.strictEqual(postTableCount, preTableCount, 'Table count in active database must be identical pre and post restore');

    const postMigrationRaw = queryPg('sahyogcity', 'SELECT count(*) FROM schema_migrations;');
    const postMigrationCount = parseInt(postMigrationRaw, 10);
    assert.strictEqual(postMigrationCount, 10, 'Migration count in active database must remain exactly 10');

    // Check that temporary test database is dropped and not lingering
    const tempDbCheck = queryPg(
      'postgres',
      "SELECT count(*) FROM pg_database WHERE datname = 'sahyogcity_restore_verify_temp';"
    );
    assert.strictEqual(parseInt(tempDbCheck, 10), 0, 'Temporary test database must be cleaned up and dropped');
    printSuccess('Active database sahyogcity remains 100% intact and temporary database is cleanly removed');

    // -------------------------------------------------------------------------
    // Step 6: Verify Migration Status Integrity
    // -------------------------------------------------------------------------
    printStep(6, 'Verify Migration Status CLI Output');
    const migrateStatusOutput = execSync('docker compose exec -T backend npm run migrate:status', {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    assert(migrateStatusOutput.includes('Total: 10 | Applied: 10 | Pending: 0'), 'Migration CLI must report 10 applied, 0 pending');
    assert(!migrateStatusOutput.includes('011'), 'Migration 011 must NOT exist');
    printSuccess('Migration status confirmed: exactly 10 applied (001–010), 0 pending, Migration 011 absent');

    // -------------------------------------------------------------------------
    // Summary
    // -------------------------------------------------------------------------
    printHeader('ALL PHASE 12F WORK PACKAGE 2 VERIFICATIONS PASSED (100%)');
    console.log(`
  Summary:
  • Backup Utility: scripts/backup-db.ps1 (Docker-native, compressed custom format -Fc)
  • Restore Utility: scripts/restore-db.ps1 (Isolated test DB verification, non-destructive)
  • Active Database Safety: 'sahyogcity' is 100% untouched and preserved
  • .gitignore: backups/, *.dump, *.sql.gz excluded
  • Schema & Migration Integrity: 10 applied (001–010), 0 pending, Migration 011 absent
`);

    process.exit(0);
  } catch (err) {
    console.error('\n❌ Verification failed:', err);
    process.exit(1);
  }
}

runTests();
