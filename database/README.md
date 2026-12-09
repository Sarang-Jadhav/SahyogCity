# SahyogCity — Database Directory

## Purpose

This directory contains:

- **`init/`** — SQL scripts that run automatically when the PostgreSQL Docker container first starts.
- **`migrations/`** — Versioned database migrations (`.up.sql` and `.down.sql`).

## Phase 1 Status (Complete)

Phase 1 established:
- PostgreSQL 16 + PostGIS 3.x Docker service (`postgis/postgis:16-3.4`)
- PostGIS and PostGIS topology extensions enabled via `init/01-enable-postgis.sql`

## Phase 2A Status (Complete)

Phase 2A established the database migration infrastructure:
- Lightweight Node.js migration engine (`server/src/db/migrator.js` and `server/src/db/migrate.js`) built on the project's native `pg` driver
- Tracking table: `schema_migrations`
- Migration operations: `status`, `up`, `down`, `create`
- Concurrency protection using PostgreSQL advisory locks (`pg_advisory_lock`)
- Dedicated migration folder: `database/migrations/`
- npm scripts in `server/package.json`: `migrate:status`, `migrate:up`, `migrate:down`, `migrate:create`
- PowerShell helper script: `scripts/migrate.ps1`
- Docker Compose volume mount: `./database:/app/database:ro` in backend service

## Phase 2B Status (Complete)

Phase 2B established the core PostgreSQL extensions and UUID infrastructure:
- **Migration 001:** `001_create_extensions.up.sql` and `001_create_extensions.down.sql`
- **Extensions Enabled:**
  - `uuid-ossp` (version 1.1) — Universal Unique Identifier generator (`uuid_generate_v4()`)
  - `pgcrypto` (version 1.3) — Cryptographic helpers (`gen_random_uuid()`)
  - `postgis` (version 3.4.3) — Spatial geometry and geography support
  - `postgis_topology` (version 3.4.3) — Spatial topology data structures
  - `plpgsql` (version 1.0) — Procedural language
- **UUID Functions Verified:** `uuid_generate_v4()` and `gen_random_uuid()` operational
- **Zero Application Tables:** Exactly 0 application tables created (schema deferred to Phase 2C)

## Phase 2C Status (Complete)

Phase 2C established the Core Identity & Authority tables:
- **Migration 002:** `002_create_identity_and_authority_tables.up.sql` and `002_create_identity_and_authority_tables.down.sql`
- **Application Tables Created:**
  - `roles` — System roles (`citizen`, `officer`, `department_head`, `admin`)
  - `departments` — Municipal departments with unique codes, contact info, and automatic `updated_at` triggers
  - `users` — Registered accounts linked to roles with unique emails, password hashes, and indexes
  - `officers` — Field/department officers linked 1:1 with users and N:1 with departments, tracking workload and availability
- **Triggers Configured:** `update_updated_at_column()` attached to `departments`, `users`, and `officers`
- **Indexes Configured:** B-tree indexes on lookup columns (`email`, `role_id`, `department_id`, `user_id`, `code`, `is_active`, `is_available`)

## Phase 2D Status (Complete)

Phase 2D established the Geographic Wards & Civic Categories tables:
- **Migration 003:** `003_create_wards_and_categories_tables.up.sql` and `003_create_wards_and_categories_tables.down.sql`
- **Application Tables Created:**
  - `wards` — Geographic wards with PostGIS `boundary GEOMETRY(MULTIPOLYGON, 4326)`, unique `ward_number`, and `idx_wards_boundary` GiST index
  - `categories` — Civic categories with unique `name` and `code`, optional foreign key `department_id` -> `departments(id)`, self-referencing hierarchy `parent_id` -> `categories(id)`, and B-Tree indexes
- **Triggers Configured:** `update_updated_at_column()` attached to `wards` and `categories`
- **Spatial Index:** GiST spatial index `idx_wards_boundary` on `wards(boundary)`

## Phase 2E Status (Complete)

Phase 2E established the SLA Rules, Assignment Rules, and Notifications tables:
- **Migration 004:** `004_create_sla_assignment_and_notification_tables.up.sql` and `004_create_sla_assignment_and_notification_tables.down.sql`
- **Application Tables Created:**
  - `sla_rules` — Configurable SLA resolution time targets, warning thresholds, and escalation times per category and priority
  - `assignment_rules` — Automated/default routing rules linking category + ward to managing department
  - `notifications` — User notification event logs with JSONB metadata and read tracking
- **Triggers Configured:** `update_updated_at_column()` attached to `sla_rules`, `assignment_rules`, and `notifications`
- **Indexes Configured:** B-tree indexes on lookup columns (`category_id`, `priority`, `ward_id`, `department_id`, `user_id`, `is_read`, `type`, `created_at`)

## Phase 3A Status (Complete)

Phase 3A established the Authentication Infrastructure and Refresh Tokens database schema:
- **Migration 005:** `005_create_refresh_tokens_table.up.sql` and `005_create_refresh_tokens_table.down.sql`
- **Application Tables Created:**
  - `refresh_tokens` — Stores hashed refresh tokens for rotation, session management, and revocation (`id UUID PK`, `user_id UUID FK -> users(id) ON DELETE CASCADE`, `token_hash VARCHAR(255) UNIQUE`, `expires_at TIMESTAMPTZ`, `is_revoked BOOLEAN`, `replaced_by_hash VARCHAR(255)`, `created_at`, `updated_at`)
- **Triggers Configured:** `update_updated_at_column()` attached to `refresh_tokens` (`trg_refresh_tokens_updated_at`)
- **Indexes Configured:** B-tree indexes on lookup columns (`idx_refresh_tokens_user_id`, `idx_refresh_tokens_token_hash`, `idx_refresh_tokens_is_revoked`, `idx_refresh_tokens_expires_at`)
- **Total Application Tables:** Exactly 10 application tables exist in PostgreSQL (`roles`, `departments`, `users`, `officers`, `wards`, `categories`, `sla_rules`, `assignment_rules`, `notifications`, `refresh_tokens`).

## Phase 4A Status (Complete)

Phase 4A established the Complaint Core database schema:
- **Migration 006:** `006_create_complaint_tables.up.sql` and `006_create_complaint_tables.down.sql`
- **Application Tables Created:**
  - `complaints` — Core civic issue records with UUID primary key, `citizen_id` foreign key, `category_id`, `ward_id`, `department_id`, `assigned_officer_id`, PostGIS `location GEOMETRY(POINT, 4326)`, status check constraint, priority/severity checks, reopen counter, and timestamps
  - `complaint_status_history` — Audit trail for lifecycle transitions (`complaint_id FK ON DELETE CASCADE`, `changed_by FK`, `from_status`, `to_status`, `remarks`, `metadata JSONB`, `created_at`)
- **Triggers Configured:** `update_updated_at_column()` attached to `complaints` (`trg_complaints_updated_at`)
- **Spatial Index:** GiST index `idx_complaints_location` on `complaints(location)`
- **Indexes Configured:** B-tree indexes on lookup columns (`citizen_id`, `category_id`, `ward_id`, `department_id`, `assigned_officer_id`, `status`, `priority`, `severity`, `created_at DESC`, `complaint_id`, `changed_by`, `to_status`)
- **Total Application Tables:** Exactly 12 application tables exist in PostgreSQL (`roles`, `departments`, `users`, `officers`, `wards`, `categories`, `sla_rules`, `assignment_rules`, `notifications`, `refresh_tokens`, `complaints`, `complaint_status_history`).

## Next Phase Responsibility (Phase 4B — Complaint APIs & Lifecycle)

Phase 4B will implement complaint creation, validation, ownership, listing, details, status lifecycle transition endpoints, and citizen dashboard queries.

**Do NOT create application tables in the `init/` directory.**  
Application tables belong in versioned migrations so they can be tracked, rolled back, and applied to a clean database.

Current implemented migration range: `001` through `010`

## Migration Operations

### Via Docker (Recommended)

```powershell
# Check migration status
docker compose exec backend npm run migrate:status

# Apply pending migrations
docker compose exec backend npm run migrate:up

# Rollback the last applied migration
docker compose exec backend npm run migrate:down
```

### Via PowerShell Script

```powershell
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down
```

### Via Node.js (from server/ directory)

```bash
npm run migrate:status
npm run migrate:up
npm run migrate:down
npm run migrate:create <migration_name>
```

## Migration Tracking Table

The migration runner records migration state in PostgreSQL:

```sql
CREATE TABLE schema_migrations (
  id SERIAL PRIMARY KEY,
  version VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  execution_time_ms INTEGER NOT NULL
);
```

> **Note:** `schema_migrations` is internal infrastructure metadata. Application tables are defined in migrations `002` through `010`.

## Connection Information

| Setting | Development Value |
|---|---|
| Host (from host machine) | `localhost` |
| Host (from within Docker) | `postgres` (service name) |
| Port | `5432` |
| Database | `sahyogcity` (from `POSTGRES_DB`) |
| User | `sahyog` (from `POSTGRES_USER`) |
| Password | Set in `.env` (`POSTGRES_PASSWORD`) |

> **Note:** Application containers must connect using the Docker service name `postgres`, not `localhost`.
