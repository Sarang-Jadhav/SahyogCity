# SahyogCity — Scripts Directory

## Purpose

This directory contains utility, verification, migration, and backup/restore scripts for the SahyogCity civic platform.

## Available Scripts

| Script | Purpose | Usage |
|---|---|---|
| `verify-health.ps1` | Checks health of all core Docker services | `powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1` |
| `migrate.ps1` | Database migration runner helper (status, up, down, create) | `powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status` |
| `backup-db.ps1` | Safe Docker-native PostgreSQL compressed database backup (`-Fc`) | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` |
| `restore-db.ps1` | Safe isolated restore verification in a temporary database | `powershell -ExecutionPolicy Bypass -File scripts/restore-db.ps1` |

---

## 1. verify-health.ps1

Checks all Docker services and reports their operational status.

**Prerequisites:** Docker Desktop running, `docker compose up -d` already executed.

**Usage:**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1
```

**What it checks:**
1. Docker container status (`docker compose ps`)
2. Backend health: `http://localhost:3000/health` & `http://localhost:3000/api/v1/health`
3. AI service health: `http://localhost:8000/health`
4. MinIO health: `http://localhost:9000/minio/health/live`
5. PostgreSQL readiness & PostGIS version (via Docker exec)
6. Redis PING (via Docker exec)
7. MinIO buckets provisioning (`complaint-media`, `resolution-media`, `ai-temp`)
8. Frontend: `http://localhost:5173`

---

## 2. migrate.ps1

Convenience wrapper around the Node.js database migration CLI.

**Usage:**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 create <migration_name>
```

---

## 3. backup-db.ps1

Executes a containerized, binary-safe PostgreSQL backup using `pg_dump -Fc` inside the `postgres` container and transfers the resulting dump file to the host `backups/` directory. Does not require PostgreSQL or `psql` to be installed on Windows.

**Usage:**
```powershell
# Default: creates timestamped dump in backups/ for database 'sahyogcity'
powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1

# Custom destination or database:
powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1 -BackupDir "backups" -Database "sahyogcity"
```

**Features:**
- Staged export inside the container prevents stdout encoding corruption.
- Validates archive integrity using `pg_restore -l` prior to transfer.
- Outputs human-readable size, timestamp, and verification summary.
- Backup files match `sahyogcity_backup_yyyyMMdd_HHmmss.dump`.

---

## 4. restore-db.ps1

Executes safe, non-destructive restore verification. By default, it creates an isolated temporary database (`sahyogcity_restore_verify_temp`), restores the dump archive, verifies table counts, PostGIS version, schema migrations, and core entities, and safely drops only the temporary database.

**The active production database (`sahyogcity`) is never modified or dropped by default.**

**Usage:**
```powershell
# Default: finds latest dump in backups/ and runs non-destructive test restore in temporary DB
powershell -ExecutionPolicy Bypass -File scripts/restore-db.ps1

# Test specific dump file:
powershell -ExecutionPolicy Bypass -File scripts/restore-db.ps1 -BackupFile "backups/sahyogcity_backup_20260926_234548.dump"

# Keep temporary database after verification for manual inspection:
powershell -ExecutionPolicy Bypass -File scripts/restore-db.ps1 -KeepTempDb
```

**Safety Protections:**
- Restores directly into an isolated temporary database.
- Drops only the temporary database after verification is complete.
- Blocks accidental overwrites of the active `sahyogcity` database.

---

## Notes & Portability Prerequisites

- **Platform:** Designed for Windows PowerShell (`powershell -ExecutionPolicy Bypass -File ...`) with Docker Desktop and Docker Compose v2 (`docker compose`).
- **Working Directory Independence:** All scripts (`verify-health.ps1`, `migrate.ps1`, `backup-db.ps1`, `restore-db.ps1`) automatically resolve the repository root via `$PSScriptRoot` and execute relative to it, so they can be invoked from any directory.
- **Default Service Assumptions:** `verify-health.ps1`, `backup-db.ps1`, and `restore-db.ps1` default to Docker Compose service names (`postgres`, `redis`, `backend`), database `sahyogcity`, user `sahyog`, and standard host ports (`3000`, `5173`, `8000`, `9000`, `9001`). `backup-db.ps1` and `restore-db.ps1` accept parameters (`-Database`, `-User`, `-BackupDir`, `-BackupFile`) when customized.
- Backups and dumps are excluded from Git via `.gitignore`.
- Database migrations remain strictly managed via `server/src/db/migrate.js` (Migrations 001–010).
