# SahyogCity — Database Migrations

## Overview

This directory contains version-controlled database migrations for the SahyogCity PostgreSQL + PostGIS database.

## Migration Principles

1. **Deterministic Order:** Migrations are executed in ascending order based on their numerical prefix (`001` through `010`).
2. **Atomic Execution:** Each migration runs inside a dedicated database transaction (`BEGIN` / `COMMIT`). If any statement fails, the entire migration is rolled back (`ROLLBACK`).
3. **Tracking:** Applied migrations are recorded in the `schema_migrations` tracking table.
4. **Idempotency & Safety:** Re-running migrations will only apply pending migrations.
5. **Rollback Support:** Each migration can provide a corresponding `.down.sql` to reverse its changes.

## File Naming Convention

Each migration consists of a pair of files:

```
<number>_<description>.up.sql
<number>_<description>.down.sql
```

Example:
- `001_create_extensions.up.sql`
- `001_create_extensions.down.sql`

## Running Migrations

### Via Docker (Recommended)

From the project root:

```powershell
# Check migration status
docker compose exec backend npm run migrate:status

# Apply pending migrations
docker compose exec backend npm run migrate:up

# Rollback the last applied migration
docker compose exec backend npm run migrate:down
```

### Via PowerShell Helper Script

From the project root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down
```

### Via Node.js (Standalone)

From `server/` directory:

```bash
npm run migrate:status
npm run migrate:up
npm run migrate:down
npm run migrate:create <migration_name>
```

## Migration Tracking Table

The migration infrastructure maintains a metadata table in PostgreSQL:

```sql
CREATE TABLE schema_migrations (
  id SERIAL PRIMARY KEY,
  version VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  execution_time_ms INTEGER NOT NULL
);
```

> **Note:** `schema_migrations` is internal infrastructure metadata. Application schema tables are managed across versioned migrations `001` through `010`.
