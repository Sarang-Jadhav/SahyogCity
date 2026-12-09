#!/usr/bin/env node
/**
 * SahyogCity — Migration CLI Runner
 *
 * Usage:
 *   node src/db/migrate.js status
 *   node src/db/migrate.js up
 *   node src/db/migrate.js down
 *   node src/db/migrate.js create <migration_name>
 */

'use strict';

const { getStatus, runUp, runDown, createMigration } = require('./migrator');

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'status';

  console.log('╔════════════════════════════════════════════════════╗');
  console.log('║        SahyogCity — Database Migration CLI         ║');
  console.log('╚════════════════════════════════════════════════════╝');

  try {
    switch (command.toLowerCase()) {
      case 'status': {
        console.log('[Command] Checking migration status...\n');
        const res = await getStatus();
        console.log(`Migrations Directory: ${res.migrationsDir}`);
        console.log(`Total: ${res.total} | Applied: ${res.applied} | Pending: ${res.pending}\n`);

        if (res.migrations.length === 0) {
          console.log('  No migration files found. Database has 0 migrations.');
        } else {
          console.log('  Status     | Migration Version & Name               | Applied At / Duration');
          console.log('  -----------+----------------------------------------+----------------------');
          for (const m of res.migrations) {
            const statusTag = m.status === 'APPLIED' ? '✅ APPLIED' : '⏳ PENDING';
            const extra = m.appliedAt
              ? `${new Date(m.appliedAt).toISOString()} (${m.executionTimeMs}ms)`
              : 'Not yet applied';
            console.log(`  ${statusTag.padEnd(10)} | ${m.version.padEnd(38)} | ${extra}`);
          }
        }
        console.log('');
        process.exit(0);
        break;
      }

      case 'up': {
        console.log('[Command] Applying pending migrations (UP)...\n');
        const res = await runUp();
        if (res.appliedCount === 0) {
          console.log(`✅ ${res.message}\n`);
        } else {
          console.log(`✅ Successfully applied ${res.appliedCount} migration(s):`);
          for (const item of res.appliedList) {
            console.log(`   - ${item.version} (${item.duration}ms)`);
          }
          console.log('');
        }
        process.exit(0);
        break;
      }

      case 'down': {
        console.log('[Command] Rolling back last applied migration (DOWN)...\n');
        const res = await runDown();
        if (!res.rolledBack) {
          console.log(`ℹ️  ${res.message}\n`);
        } else {
          console.log(`✅ ${res.message}\n`);
        }
        process.exit(0);
        break;
      }

      case 'create': {
        const name = args[1];
        if (!name) {
          console.error('❌ Error: Migration name is required.');
          console.error('   Usage: npm run migrate:create <name>');
          console.error('   Example: npm run migrate:create create_users_table');
          process.exit(1);
        }

        console.log(`[Command] Creating migration template: ${name}...\n`);
        const res = createMigration(name);
        console.log(`✅ Migration pair created:`);
        console.log(`   Forward:  ${res.upPath}`);
        console.log(`   Rollback: ${res.downPath}\n`);
        process.exit(0);
        break;
      }

      default: {
        console.error(`❌ Unknown command: "${command}"`);
        console.log('\nSupported commands:');
        console.log('  status   - View current migration status');
        console.log('  up       - Apply all pending migrations');
        console.log('  down     - Roll back the last applied migration');
        console.log('  create   - Generate a new migration template pair');
        process.exit(1);
      }
    }
  } catch (err) {
    console.error('\n❌ Migration operation failed:');
    console.error(`   ${err.message}\n`);
    process.exit(1);
  }
}

main();
