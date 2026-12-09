# SahyogCity — Configuration Guide

**Project:** SahyogCity — AI-Powered Smart Civic Issue Management & Urban Governance Platform  
**Purpose:** Permanent configuration and setup reference for development, testing, and local demonstration.

> **IMPORTANT:** This file is maintained throughout development. AI coding agents must update this file whenever they create, modify, or remove a configuration, environment variable, port, service, bucket, model setting, command, dependency, or manual setup requirement.

---

## 1. Document Status

| Item | Status |
|---|---|
| Initial configuration guide | ✅ Phase 1 Complete |
| Docker Desktop | ✅ Required — user installs/starts |
| Docker Compose | ✅ Phase 1 Complete |
| PostgreSQL + PostGIS | ✅ Phase 1 Complete |
| Redis | ✅ Phase 1 Complete |
| MinIO | ✅ Phase 1 Complete |
| Node.js / Express | ✅ Phase 1 Skeleton Complete |
| React / Vite | ✅ Phase 1 Skeleton Complete |
| Python / FastAPI AI service | ✅ Phase 1 Skeleton Complete |
| Socket.IO | ✅ Phase 1 Foundation (namespace created) |
| Local AI models | Not Started (Phase 9) |
| Optional Gemini analytics assistant | Not Started (Phase 11) |
| Database migrations | ✅ Phase 2A Complete (Infrastructure ready) |
| Testing configuration | Not Started (Phase 12) |
| Local demo configuration | Not Started (Phase 11) |

---

# 2. Configuration Rules

1. PostgreSQL must run through Docker Compose. **Do not require a native Windows PostgreSQL installation.**
2. MongoDB is **not part of SahyogCity** and must not be introduced.
3. Never commit real passwords, API keys, tokens, or other secrets to Git.
4. Use `.env` for local secrets/configuration and `.env.example` for documented placeholders.
5. Every new environment variable must be documented in this file.
6. Every new port must be documented in this file.
7. Every Docker service must have its purpose, ports, volumes, healthcheck, and startup dependency documented.
8. Database schema changes must use the project's migration mechanism; do not manually modify production/demo databases without documenting the change.
9. PostgreSQL stores application data and PostGIS geographic data.
10. Redis is for cache, queues, temporary state, and related non-primary data.
11. MinIO stores media binaries. PostgreSQL stores media metadata.
12. AI services must use local/open-source models unless an explicitly approved optional service is configured.
13. The core application must remain functional if the optional Gemini analytics assistant is unavailable.
14. No future civic-problem prediction is permitted.
15. Never place real municipal/government credentials or private production data in demo configuration.
16. Synthetic authority/officer/contractor/demo data must be clearly treated as demo data.
17. AI agents must preserve existing working configuration and update this file rather than silently replacing configuration.
18. If a configuration decision would change the approved architecture, stop and request clarification instead of inventing a new architecture.

---

# 3. Approved Technology Stack

| Layer | Technology | Configuration Status |
|---|---|---|
| Frontend | React.js + Vite | ✅ Phase 1 |
| Backend | Node.js + Express.js | ✅ Phase 1 |
| Primary Database | PostgreSQL 16 | ✅ Phase 1 |
| GIS | PostGIS 3.4 | ✅ Phase 1 |
| Cache / Queue | Redis 7 | ✅ Phase 1 |
| Object Storage | MinIO (latest) | ✅ Phase 1 |
| AI Service | Python 3.11 + FastAPI | ✅ Phase 1 |
| Realtime | Socket.IO 4.x | ✅ Phase 1 (namespace) |
| Image Detection | YOLO | Not Started (Phase 9) |
| Image Similarity / Embeddings | CLIP where required | Not Started (Phase 9/10) |
| OCR | EasyOCR | Not Started (Phase 10) |
| Speech-to-Text | Whisper | Not Started (Phase 10) |
| Text Embeddings | Sentence Transformers | Not Started (Phase 10) |
| Maps | TBD (Phase 5) | Not Started |
| Authentication | JWT-based | ✅ Phase 3 Complete |
| Containerization | Docker + Docker Compose | ✅ Phase 1 |

---

# 4. Prerequisites

## 4.1 Required on Developer Machine

The following are expected for local development:

- Windows 10/11 or compatible development OS
- **Docker Desktop** — required, must be running
- Git
- **Node.js 22 LTS** (pinned in `.nvmrc` = `22`; `package.json` `engines >=20.0.0`) & **npm** — for reproducible local `npm ci`, ESLint (`npm run lint`), and Vite builds (`npm run build`)
- **Python 3.11** (optional for local AI virtualenv; Docker uses `python:3.11-slim`) — install CPU-only `torch`/`torchvision` via `https://download.pytorch.org/whl/cpu` before `ai-service/requirements.txt`
- VS Code or another compatible editor
- Internet access for initial Docker image and npm/pip dependency downloads

> PostgreSQL itself should **not** be installed natively on Windows. The PostgreSQL + PostGIS service must run in Docker.

## 4.2 Optional

- NVIDIA GPU + compatible Docker/driver setup for faster local AI inference
- Gemini API key only if the optional analytics assistant is enabled (Phase 11)

The project must not require paid services for its core functionality.

---

# 5. Docker Configuration

## 5.1 Docker Desktop

**Required:** Yes

**Responsible party:** User installs Docker Desktop; AI agent configures project files.

### User manual action

1. Install Docker Desktop if it is not already installed: https://www.docker.com/products/docker-desktop/
2. Start Docker Desktop.
3. Ensure Docker Engine is running (the Docker Desktop system tray icon should show green).
4. Ensure Linux containers are being used if Docker Desktop presents that option.

### Verification

```powershell
docker --version
docker compose version
docker info
```

---

# 6. Docker Compose Services

## Phase 1 Service Configuration

| Service | Purpose | Host Port | Container Port | Volume | Healthcheck |
|---|---|---|---|---|---|
| `postgres` | PostgreSQL 16 + PostGIS 3.4 | 5432 | 5432 | `sahyogcity-postgres-data` | `pg_isready` |
| `redis` | Redis 7 cache/queue | 6379 | 6379 | `sahyogcity-redis-data` | `redis-cli ping` |
| `minio` | MinIO object storage API | 9000 | 9000 | `sahyogcity-minio-data` | HTTP health |
| `minio` | MinIO console | 9001 | 9001 | (same) | — |
| `minio-setup` | One-shot bucket creation | — | — | — | — |
| `backend` | Node.js + Express API | 3000 | 3000 | source (dev) | `curl /health` |
| `frontend` | React + Vite dev server | 5173 | 5173 | source (dev) | — |
| `ai-service` | Python + FastAPI | 8000 | 8000 | — | `curl /health` |

## Docker network

- **Name:** `sahyogcity-network`
- **Driver:** `bridge`

Services communicate using Docker service names:
- Backend → PostgreSQL: `postgres:5432`
- Backend → Redis: `redis:6379`
- Backend → MinIO: `minio:9000`
- Backend → AI service: `ai-service:8000`
- Frontend → Backend (browser): `localhost:3000`

## Docker Volumes

| Volume | Purpose |
|---|---|
| `sahyogcity-postgres-data` | PostgreSQL persistent data |
| `sahyogcity-redis-data` | Redis persistent data |
| `sahyogcity-minio-data` | MinIO object storage |

---

# 7. PostgreSQL + PostGIS Configuration

## 7.1 Status

**Status:** ✅ Phase 1 Complete

## 7.2 Deployment

PostgreSQL + PostGIS must run entirely inside Docker.

No native PostgreSQL installation should be required for the normal project workflow.

## 7.3 Configuration Values

| Setting | Value |
|---|---|
| Docker service name | `postgres` |
| PostgreSQL image | `postgis/postgis:16-3.4` |
| PostgreSQL version | `16` |
| PostGIS version | `3.4` |
| Database name | `sahyogcity` (env: `POSTGRES_DB`) |
| Database user | `sahyog` (env: `POSTGRES_USER`) |
| Database password | Stored only in `.env` (`POSTGRES_PASSWORD`) |
| Container port | `5432` |
| Host port | `5432` (env: `POSTGRES_HOST_PORT`) |
| Volume name | `sahyogcity-postgres-data` |
| Connection string (inside Docker) | `postgresql://sahyog:<password>@postgres:5432/sahyogcity` |
| Connection string (host machine) | `postgresql://sahyog:<password>@localhost:5432/sahyogcity` |
| Timezone | `UTC` |

## 7.4 Required Extensions (Phase 1 & Phase 2B)

Installed and active in PostgreSQL:

- **Phase 1 Init (`database/init/01-enable-postgis.sql`):**
  - `postgis` (v3.4.3)
  - `postgis_topology` (v3.4.3)
  - `plpgsql` (v1.0)
- **Phase 2B Migration (`001_create_extensions.up.sql`):**
  - `uuid-ossp` (v1.1) — Universal Unique Identifier support (`uuid_generate_v4()`)
  - `pgcrypto` (v1.3) — Cryptographic helpers (`gen_random_uuid()`)
  - `postgis` (idempotent ensure)
  - `postgis_topology` (idempotent ensure)

## 7.5 Connection Rule

Inside Docker Compose, applications must connect using the Docker service name `postgres`.

Do not configure containers to use `localhost:5432`.

## 7.6 Verification

```powershell
# Check container is running and healthy
docker compose ps postgres

# Check PostgreSQL is ready
docker compose exec postgres pg_isready -U sahyog -d sahyogcity

# Check PostGIS version
docker compose exec postgres psql -U sahyog -d sahyogcity -c "SELECT PostGIS_Version();"

# List installed extensions
docker compose exec postgres psql -U sahyog -d sahyogcity -c "\dx"

# Interactive psql session
docker compose exec -it postgres psql -U sahyog -d sahyogcity
```

---

# 8. Redis Configuration

## 8.1 Purpose

Redis may be used for:

- caching
- AI job queues (Phase 9+)
- temporary processing state
- rate limiting where required
- realtime-related transient state where appropriate

Redis must not become the primary persistent application database.

## 8.2 Configuration

| Setting | Value |
|---|---|
| Service name | `redis` |
| Image | `redis:7-alpine` |
| Container port | `6379` |
| Host port | `6379` (env: `REDIS_HOST_PORT`) |
| Password | None (development) — add auth in production |
| Persistent volume | `sahyogcity-redis-data` |
| Connection URL (inside Docker) | `redis://redis:6379` |
| Connection URL (host machine) | `redis://localhost:6379` |
| Persistence | AOF enabled (`appendonly yes`) |
| Max memory | `256mb` |
| Eviction policy | `allkeys-lru` |

## 8.3 Verification

```powershell
# PING check
docker compose exec redis redis-cli ping
# Expected response: PONG

# Check container status
docker compose ps redis
```

---

# 9. MinIO Configuration

## 9.1 Purpose

MinIO is the local S3-compatible object store for:

- complaint images
- complaint videos
- complaint audio
- resolution evidence
- AI temporary media where necessary

PostgreSQL must store metadata and object references, not the large binary files themselves.

## 9.2 Configuration

| Setting | Value |
|---|---|
| Service name | `minio` |
| Image | `quay.io/minio/minio:latest` |
| Setup image | `quay.io/minio/mc:latest` |
| API port | `9000` (env: `MINIO_API_PORT`) |
| Console port | `9001` (env: `MINIO_CONSOLE_PORT`) |
| API endpoint (inside Docker) | `http://minio:9000` |
| API endpoint (host machine) | `http://localhost:9000` |
| Console URL | `http://localhost:9001` |
| Root user | env: `MINIO_ROOT_USER` (development default: `minioadmin`) |
| Root password | env: `MINIO_ROOT_PASSWORD` (CHANGE IN PRODUCTION) |
| Persistent volume | `sahyogcity-minio-data` |

## 9.3 Required Buckets

| Bucket | Purpose | Access |
|---|---|---|
| `complaint-media` | Citizen complaint uploads | Private |
| `resolution-media` | Officer resolution evidence | Private |
| `ai-temp` | Temporary AI processing files | Private |

Buckets are created automatically by the `minio-setup` service on first startup.

## 9.4 Access Rules

- All buckets are private by default.
- The backend controls all access.
- MinIO credentials must NEVER be exposed to the React frontend.
- Temporary/signed access URLs should be used where appropriate (Phase 5).

## 9.5 Verification

```powershell
# MinIO health
curl http://localhost:9000/minio/health/live

# Open MinIO Console in browser
# URL: http://localhost:9001
# Username: your MINIO_ROOT_USER from .env
# Password: your MINIO_ROOT_PASSWORD from .env
# Verify that three buckets exist:
#   complaint-media, resolution-media, ai-temp
```

---

# 10. Backend Configuration

## 10.1 Technology

- Node.js 22 LTS (`.nvmrc` = `22`; `engines >=20.0.0`; `node:22-alpine` in `server/Dockerfile`)
- Express.js 4.x (`package-lock.json` + `npm ci --omit=dev` in Docker)
- ESLint 9 (`server/eslint.config.js` via `npm run lint` and `npm run lint:tests`)
- Socket.IO 4.x
- pg (PostgreSQL client)
- redis (Redis client v4)
- minio (MinIO client)

## 10.2 Phase 1 Environment Variables

| Variable | Purpose | Required | Secret? | Development Value |
|---|---|---:|---:|---|
| `NODE_ENV` | Runtime environment | Yes | No | `development` |
| `PORT` | API port | Yes | No | `3000` |
| `DATABASE_URL` | PostgreSQL connection | Yes | Yes | `.env only` |
| `REDIS_URL` | Redis connection | Yes | No | `redis://redis:6379` |
| `MINIO_ENDPOINT` | MinIO host (Docker service name) | Yes | No | `minio` |
| `MINIO_PORT` | MinIO API port | Yes | No | `9000` |
| `MINIO_USE_SSL` | MinIO SSL | Yes | No | `false` |
| `MINIO_ACCESS_KEY` | MinIO credential | Yes | Yes | `.env only` |
| `MINIO_SECRET_KEY` | MinIO credential | Yes | Yes | `.env only` |
| `MINIO_BUCKET_COMPLAINT_MEDIA` | Bucket name | Yes | No | `complaint-media` |
| `MINIO_BUCKET_RESOLUTION_MEDIA` | Bucket name | Yes | No | `resolution-media` |
| `MINIO_BUCKET_AI_TEMP` | Bucket name | Yes | No | `ai-temp` |
| `AI_SERVICE_URL` | FastAPI AI service URL | Yes | No | `http://ai-service:8000` |
| `CORS_ORIGIN` | Allowed frontend origin | Yes | No | `http://localhost:5173` |
| `JWT_SECRET` | JWT signing secret | Yes | Yes | `.env only` (Phase 3) |
| `JWT_REFRESH_SECRET` | Refresh token secret | Yes | Yes | `.env only` (Phase 3) |

## 10.3 Health Endpoint

`GET /health` or `GET /api/v1/health`

Checks: database (PostgreSQL/PostGIS), Redis, MinIO, AI service.

---

# 11. Frontend Configuration

## 11.1 Technology

- React.js 18
- Vite 5 (`npm run build`; `node:22-alpine` + `npm ci` in `client/Dockerfile`)
- ESLint 9 (`client/eslint.config.js` via `npm run lint`)

## 11.2 Phase 1 Environment Variables

| Variable | Purpose | Required | Secret? | Development Value |
|---|---|---:|---:|---|
| `VITE_API_BASE_URL` | Backend API base URL (browser-accessible) | Yes | No | `http://localhost:3000/api/v1` |
| `VITE_SOCKET_URL` | Canonical Socket.IO server origin (`VITE_WS_BASE_URL` legacy fallback supported) | Yes | No | `http://localhost:3000` |

### Frontend secret rule

Never place:

- database passwords
- JWT signing secrets
- MinIO secret keys
- private API keys

inside Vite client-side environment variables.

Anything exposed through `VITE_*` should be treated as public.

---

# 12. Python / FastAPI AI Service Configuration

## 12.1 Purpose

The AI service is separate from the Node.js backend.

Expected responsibilities include:

- image analysis
- object detection
- category assistance
- severity assistance
- department recommendation
- duplicate/similarity analysis
- OCR
- speech-to-text
- semantic similarity

AI output is advisory. Human authority remains the final decision-maker.

**Security:** The browser must never directly call the AI service.

## 12.2 Phase 9G AI Service Environment Variables & Priority Scoring Configuration

| Variable | Purpose | Required | Default / Value |
|---|---|---:|---|
| `AI_SERVICE_PORT` | FastAPI server port | Yes | `8000` |
| `AI_SERVICE_HOST` | FastAPI bind address | Yes | `0.0.0.0` |
| `MODEL_DIR` | Local model storage directory | Yes | `/app/models` |
| `AI_DEVICE` | Compute device selection (`cpu`, `cuda`, `mps`) | Yes | `cpu` |
| `ENVIRONMENT` | Runtime environment (`development`, `production`, `test`) | Yes | `development` |
| `LOG_LEVEL` | Logging level (`DEBUG`, `INFO`, `WARNING`, `ERROR`) | Yes | `INFO` |
| `MAX_UPLOAD_SIZE_MB` | Maximum media upload size for inference | Yes | `25` |
| `YOLO_MODEL_PATH` | Local YOLO model weights path (Phase 9B) | Yes | `/app/models/yolov8n.pt` |
| `YOLO_DEFAULT_CONF` | Default confidence threshold for YOLO | No | `0.25` |
| `YOLO_DEFAULT_IOU` | Default IoU threshold for NMS | No | `0.45` |
| `YOLO_AUTO_LOAD` | Automatically load YOLO weights on startup | No | `true` |
| `CLIP_MODEL_NAME` | CLIP model architecture identifier (Phase 9C) | Yes | `openai/clip-vit-base-patch32` |
| `CLIP_MODEL_PATH` | Local directory for cached CLIP weights (Phase 9C) | Yes | `/app/models/clip` |
| `CLIP_AUTO_LOAD` | Automatically load CLIP model on startup | No | `true` |
| `CLIP_EMBEDDING_DIM` | CLIP image embedding vector length | No | `512` |
| `EASYOCR_MODEL_PATH` | Local directory for cached EasyOCR weights (Phase 9D) | Yes | `/app/models/easyocr` |
| `EASYOCR_LANGUAGES` | Language codes for OCR (Phase 9D) | No | `en` |
| `EASYOCR_AUTO_LOAD` | Automatically load EasyOCR model on startup | No | `true` |
| `EASYOCR_DEFAULT_MIN_CONF` | Default minimum confidence threshold for text extraction | No | `0.20` |
| `WHISPER_MODEL_NAME` | Whisper model architecture identifier (Phase 9E) | Yes | `base` |
| `WHISPER_MODEL_PATH` | Local directory for cached Whisper weights (Phase 9E) | Yes | `/app/models/whisper` |
| `WHISPER_AUTO_LOAD` | Automatically load Whisper model on startup | No | `true` |
| `WHISPER_DEFAULT_LANGUAGE` | Default transcription language (Phase 9E) | No | `None` (auto-detect) |
| `WHISPER_DEFAULT_TEMPERATURE` | Default temperature for decoding (Phase 9E) | No | `0.0` |
| `SENTENCE_TRANSFORMERS_MODEL_NAME` | Sentence Transformer text embedding model (Phase 9F) | Yes | `sentence-transformers/all-MiniLM-L6-v2` |
| `SENTENCE_TRANSFORMERS_MODEL_PATH` | Local directory for cached Sentence Transformer weights (Phase 9F) | Yes | `/app/models/sentence_transformers` |
| `SENTENCE_TRANSFORMERS_AUTO_LOAD` | Automatically load Sentence Transformers on startup | No | `true` |
| `SENTENCE_TRANSFORMERS_EMBEDDING_DIM` | Text embedding vector dimension (Phase 9F) | No | `384` |
| `SENTENCE_TRANSFORMERS_DEFAULT_THRESHOLD` | Configurable duplicate detection heuristic threshold (Phase 9F) | No | `0.80` |
| `SENTENCE_TRANSFORMERS_MAX_SEQ_LENGTH` | Maximum token sequence length before truncation (Phase 9F) | No | `256` |
| `SENTENCE_TRANSFORMERS_MAX_CHAR_LENGTH` | Maximum text character length per input (Phase 9F) | No | `4096` |
| `SENTENCE_TRANSFORMERS_MAX_BATCH_SIZE` | Maximum number of texts per batch request (Phase 9F) | No | `32` |
| `PRIORITY_SEVERITY_BASE_LOW` | Base severity score for LOW (Phase 9G) | No | `20.0` |
| `PRIORITY_SEVERITY_BASE_MEDIUM` | Base severity score for MEDIUM (Phase 9G) | No | `40.0` |
| `PRIORITY_SEVERITY_BASE_HIGH` | Base severity score for HIGH (Phase 9G) | No | `70.0` |
| `PRIORITY_SEVERITY_BASE_CRITICAL` | Base severity score for CRITICAL (Phase 9G) | No | `90.0` |
| `PRIORITY_CATEGORY_MAX_BONUS` | Maximum bonus for safety-critical categories (Phase 9G) | No | `10.0` |
| `PRIORITY_EVIDENCE_MAX_BONUS` | Maximum bonus for multimodal hazard evidence (Phase 9G) | No | `5.0` |
| `PRIORITY_CONTEXT_MAX_BONUS` | Maximum bonus for sensitive zone context (Phase 9G) | No | `5.0` |
| `PRIORITY_CLUSTER_MAX_BONUS` | Maximum bonus for duplicate/cluster volume (Phase 9G) | No | `5.0` |
| `PRIORITY_THRESHOLD_LOW_MAX` | Maximum score for LOW priority tier (Scale 1: 0–29, 72h SLA) | No | `29` |
| `PRIORITY_THRESHOLD_MEDIUM_MAX` | Maximum score for MEDIUM priority tier (Scale 1: 30–59, 48h SLA) | No | `59` |
| `PRIORITY_THRESHOLD_HIGH_MAX` | Maximum score for HIGH priority tier (Scale 1: 60–79, 24h SLA) | No | `79` |
| `PRIORITY_THRESHOLD_CRITICAL_MAX` | Maximum score for CRITICAL priority tier (Scale 1: 80–100, 12h SLA) | No | `100` |

---

# 13. Local AI Model Rules

1. Prefer free/open-source local models.
2. Do not require a paid AI API for core complaint processing.
3. Models should be downloaded/configured once and reused.
4. Model files should not be committed to Git unless explicitly approved.
5. Large model files should use a documented local model directory or Docker volume.
6. AI inference must have graceful failure behavior.
7. If an AI model is unavailable, the application should remain usable and clearly indicate that AI assistance is unavailable.
8. AI must not invent confidence values.
9. AI outputs must be traceable where practical.
10. AI must not perform future civic-problem prediction.

---

# 14. Optional Gemini Analytics Assistant

The analytics assistant is optional.

## Core requirement

SahyogCity must work without Gemini.

Gemini is used only as an optional backend natural-language formatting layer over already-computed PostgreSQL analytics metrics (`server/src/services/analyticsAssistantService.js`). When `GEMINI_API_KEY` is absent or fails, the backend falls back to deterministic SQL synthesis.

## Configuration

| Setting | Value |
|---|---|
| Required | No (optional enhancement) |
| API key variable | `GEMINI_API_KEY` |
| Passed via Docker Compose | Yes (`backend` service `environment`) |
| Secret storage | `.env` only (backend-only; NEVER in `VITE_*`) |
| Fallback when unavailable | Deterministic SQL answer synthesis (built-in) |

Never commit the API key.

---

# 15. Authentication Configuration

Authentication uses JWT (`server/src/utils/jwt.js`, `server/src/config/index.js`).

Current configuration:

| Setting | Value |
|---|---|
| Access token expiry | `JWT_ACCESS_EXPIRY` (default `15m`) |
| Refresh token expiry | `JWT_REFRESH_EXPIRY` (default `7d`) |
| JWT secret | `JWT_SECRET` — **Required** in `.env` (`>= 32` chars, no fallback/placeholder) |
| Refresh secret | `JWT_REFRESH_SECRET` — **Required** in `.env` (must be distinct from `JWT_SECRET`) |
| Password hashing algorithm | `bcryptjs` (`BCRYPT_SALT_ROUNDS`, default `12`) |
| Cookie/token strategy | Bearer JWT access token + hashed refresh token rotation in PostgreSQL (`refresh_tokens`) |

---

# 16. Socket.IO / Realtime Configuration

## Phase 1 Foundation

| Setting | Value |
|---|---|
| Namespace | `/realtime` |
| Backend host | `http://localhost:3000` |
| Allowed origins | Configured via `CORS_ORIGIN` |
| Authentication mechanism | TBD (Phase 8) |
| Redis adapter | TBD (Phase 8, if required for scaling) |

REST remains the source of truth. Realtime events must not be the only mechanism for retrieving important state.

---

# 17. Maps / GIS Configuration

SahyogCity uses real geographic information where appropriate.

Map provider and configuration will be selected in Phase 5.

## Configuration

| Setting | Value |
|---|---|
| Map provider | TBD (Phase 5) |
| Tile source | TBD (Phase 5) |
| API key | TBD (Phase 5) |
| Default map center | TBD (Phase 5) |
| Default zoom | TBD (Phase 5) |
| Coordinate system | WGS 84 (EPSG:4326) |

---

# 18. Environment Files

Files in project:

```text
.env.example        (root — committed, safe placeholders)
.env                (root — NOT committed, local secrets)
server/.env.example (backend env reference)
client/.env.example (frontend env reference)
ai-service/.env.example (AI service env reference)
.gitignore          (excludes .env)
```

## Environment Precedence & Loading (`server/src/config/env.js`)

For the Node.js backend, environment variables are loaded idempotently before config modules evaluate `process.env` with the following precedence (highest to lowest):

1. Existing `process.env` variables (Docker Compose, shell, or CI/CD) — never overridden.
2. `server/.env` (for standalone host execution outside Docker).
3. Root `.env` (shared stack configuration).

## `.env`

Contains local/private configuration. Must not be committed. Both `JWT_SECRET` and `JWT_REFRESH_SECRET` must be populated with distinct, cryptographically random secrets (`>= 32` chars) before starting the backend or Docker Compose.

## `.env.example`

Contains variable names, safe example values/placeholders, and comments.  
Must not contain real credentials.

## `.gitignore`

Excludes `.env`, `node_modules/`, `__pycache__/`, model files, build artifacts, and logs.

---

# 19. Database Migration Configuration

**Status:** ✅ Phase 2A Complete (Migration Infrastructure Ready)

Database changes are strictly version-controlled using the project's native Node.js PostgreSQL migration engine (`server/src/db/migrator.js`), built on top of the existing `pg` driver.

## 19.1 Migration Engine Architecture

- **Engine:** `server/src/db/migrator.js` (core engine) and `server/src/db/migrate.js` (CLI runner)
- **Directory:** `database/migrations/` (mounted at `/app/database/migrations` in the backend container)
- **Format:** Versioned SQL pairs:
  - `<number>_<name>.up.sql` (forward schema definition)
  - `<number>_<name>.down.sql` (rollback definition)
- **Transactional Integrity:** Each migration runs inside an isolated database transaction (`BEGIN` / `COMMIT`). Failures trigger automatic `ROLLBACK`.
- **Concurrency Protection:** Uses PostgreSQL advisory locks (`pg_advisory_lock`) to prevent race conditions during concurrent runs.
- **Tracking Table:** `schema_migrations` records executed versions with timestamps and durations.

## 19.2 Tracking Table Schema

The tracking table is created automatically on first run:

```sql
CREATE TABLE schema_migrations (
  id SERIAL PRIMARY KEY,
  version VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  execution_time_ms INTEGER NOT NULL
);
```

> **Note:** `schema_migrations` is migration infrastructure metadata only. It is NOT an application table. Application tables will be established in Phase 2B.

## 19.3 Migration Commands

| Operation | Via Docker (Recommended) | Via PowerShell Script | Standalone (server/) |
|---|---|---|---|
| Check status | `docker compose exec backend npm run migrate:status` | `powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status` | `npm run migrate:status` |
| Apply migrations | `docker compose exec backend npm run migrate:up` | `powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up` | `npm run migrate:up` |
| Roll back migration | `docker compose exec backend npm run migrate:down` | `powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down` | `npm run migrate:down` |
| Create migration template | — | `powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 create <name>` | `npm run migrate:create <name>` |

## 19.4 Expected Migration Sequence (Phase 2B)

Application migrations will be added sequentially in Phase 2B across range `001` through `028+`.

---

# 20. Seed / Demo Data Configuration

**Status:** Not created (Phase 11)

Demo data is synthetic and must never be presented as real municipal data.

---

# 21. Development Commands

## Start all services

```powershell
cd <repo-root>
docker compose up -d
```

## Stop all services (preserve data)

```powershell
docker compose down
```

## Stop and destroy all data

```powershell
docker compose down -v
```

## Restart a specific service

```powershell
docker compose restart backend
docker compose restart ai-service
```

## Rebuild a service (after code changes)

```powershell
docker compose up -d --build backend
docker compose up -d --build frontend
docker compose up -d --build ai-service
```

## View logs

```powershell
# All services
docker compose logs -f

# Specific service
docker compose logs -f backend
docker compose logs -f ai-service
docker compose logs -f postgres
docker compose logs -f redis
docker compose logs -f minio
```

## Check service status

```powershell
docker compose ps
```

## Run health verification script

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1
```

## PostgreSQL interactive shell

```powershell
docker compose exec -it postgres psql -U sahyog -d sahyogcity
```

## Database migrations

```powershell
# Check migration status
docker compose exec backend npm run migrate:status
# or via script:
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status

# Apply pending migrations (UP)
docker compose exec backend npm run migrate:up
# or via script:
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up

# Rollback last migration (DOWN)
docker compose exec backend npm run migrate:down
# or via script:
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down
```

## Redis CLI

```powershell
docker compose exec -it redis redis-cli
```

---

# 22. Service Health Verification

| Service | Health Verification | URL / Command |
|---|---|---|
| Backend | HTTP health endpoint | `curl http://localhost:3000/health` |
| AI Service | HTTP health endpoint | `curl http://localhost:8000/health` |
| MinIO | HTTP health endpoint | `curl http://localhost:9000/minio/health/live` |
| PostgreSQL | Docker exec | `docker compose exec postgres pg_isready -U sahyog -d sahyogcity` |
| Redis | Docker exec | `docker compose exec redis redis-cli ping` |
| PostGIS | Docker exec psql | `docker compose exec postgres psql -U sahyog -d sahyogcity -c "SELECT PostGIS_Version();"` |
| Frontend | Browser | Open `http://localhost:5173` |
| MinIO Console | Browser | Open `http://localhost:9001` |

---

# 23. Configuration Ownership

| Configuration | AI Agent Creates/Configures | User Manual Action |
|---|---|---|
| Project folders | Yes | None |
| Docker Compose | Yes | Install/start Docker Desktop |
| PostgreSQL container | Yes | Start Docker if needed |
| PostGIS | Yes | None beyond Docker |
| Redis container | Yes | Start Docker if needed |
| MinIO container | Yes | Start Docker if needed |
| MinIO buckets | Yes (auto-created) | None |
| Backend `.env.example` | Yes | Copy to `.env`, change secrets |
| Local `.env` | Agent creates example; user supplies secrets | Yes — change passwords |
| React environment config | Yes | Usually none |
| Python environment | Yes | None (Docker handles it) |
| AI model downloads | Agent documents; user approves/runs in Phase 9 | Phase 9 |
| Map provider account/key | Phase 5 | Phase 5 |
| Gemini API key | Optional | Phase 11, only if using assistant |
| Demo accounts | Phase 11 | None |
| Database migrations | Phase 2 | Run documented command |

---

# 24. Manual User Actions — Phase 1

| # | Action | Required? | Phase | Completed? |
|---:|---|---|---|---|
| 1 | Install Docker Desktop | Yes | Phase 1 | ✅ Completed (v29.8.0) |
| 2 | Start Docker Desktop (ensure Engine is running) | Yes | Phase 1 | ✅ Completed (Engine active) |
| 3 | Copy `.env.example` to `.env` in project root | Yes | Phase 1 | ✅ Completed (.env created) |
| 4 | Review `.env` and change passwords if desired | Recommended | Phase 1 | Optional / User can customize |
| 5 | Run `docker compose up -d` from project root | Yes | Phase 1 | ✅ Completed (Containers healthy) |
| 6 | Run health verification script to confirm services | Recommended | Phase 1 | ✅ Completed (All services passed) |

**Exact commands:**

```powershell
# Step 3 — Copy environment file and set required JWT secrets
cd <repo-root>
copy .env.example .env
# Generate two distinct 64-byte hex secrets for JWT_SECRET and JWT_REFRESH_SECRET in .env:
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Step 5 — Start all services
docker compose up -d

# Step 6 — Verify health
powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1
```

---

# 25. Configuration Change Log

| Date | Phase | Change | Reason | Files Changed |
|---|---|---|---|---|
| 2026-09-14 | Phase 1 | Created configuration guide | Establish permanent configuration control | `CONFIGURATION_GUIDE.md` |
| 2026-09-14 | Phase 1 | Implemented full Phase 1 configuration | Foundation infrastructure | All Phase 1 files |
| 2026-09-17 | Phase 2A | Established database migration infrastructure | Version-controlled schema migrations | `server/src/db/migrator.js`, `server/src/db/migrate.js`, `server/package.json`, `database/migrations/README.md`, `scripts/migrate.ps1`, `docker-compose.yml` |
| 2026-09-17 | Phase 2B | Enabled PostgreSQL extensions & UUID infrastructure | Migration 001 applied: `uuid-ossp`, `pgcrypto`, `postgis`, `postgis_topology` | `database/migrations/001_create_extensions.up.sql`, `database/migrations/001_create_extensions.down.sql` |
| 2026-09-17 | Phase 2C | Established Core Identity & Authority tables | Migration 002 applied: `roles`, `departments`, `users`, `officers` with indexes, triggers, and seed roles | `database/migrations/002_create_identity_and_authority_tables.up.sql`, `database/migrations/002_create_identity_and_authority_tables.down.sql` |
| 2026-09-17 | Phase 2D | Established Geographic Wards & Civic Categories tables | Migration 003 applied: `wards` (PostGIS MULTIPOLYGON boundary + GiST index) and `categories` (departments FK + self-referencing hierarchy) | `database/migrations/003_create_wards_and_categories_tables.up.sql`, `database/migrations/003_create_wards_and_categories_tables.down.sql` |
| 2026-09-17 | Phase 2E | Established SLA, Assignment & Notification tables | Migration 004 applied: `sla_rules`, `assignment_rules`, and `notifications` with constraints, triggers, and indexes | `database/migrations/004_create_sla_assignment_and_notification_tables.up.sql`, `database/migrations/004_create_sla_assignment_and_notification_tables.down.sql` |
| 2026-09-17 | Phase 3A | Established Authentication Infrastructure & Refresh Tokens | Migration 005 applied: `refresh_tokens` table; created `password.js`, `jwt.js`, `tokenService.js`; updated configuration & env templates | `database/migrations/005_create_refresh_tokens_table.up.sql`, `database/migrations/005_create_refresh_tokens_table.down.sql`, `server/src/utils/password.js`, `server/src/utils/jwt.js`, `server/src/services/tokenService.js`, `server/src/config/index.js`, `.env.example`, `server/.env.example`, `.env`, `docker-compose.yml` |
| 2026-09-17 | Phase 3B | Implemented Registration & Login API Endpoints | Registered `/api/v1/auth` endpoints (`/register`, `/login`, `/refresh`, `/logout`, `/me`), validation middleware, and auth middleware | `server/src/routes/auth.js`, `server/src/controllers/authController.js`, `server/src/services/authService.js`, `server/src/validators/authValidator.js`, `server/src/middleware/auth.js`, `server/src/app.js`, `server/src/utils/jwt.js` |
| 2026-09-17 | Phase 3C | Implemented RBAC & Authorization Middleware | Created `requireRole`, `requireDepartment`, and `requireSelfOrRole` middleware with PostgreSQL officer/department lookup | `server/src/middleware/rbac.js`, `server/tests/verification/verify-phase3c.js` |
| 2026-09-19 | Phase 9A | Established AI Service Foundation | FastAPI application factory, ModelManager registry, standardized health/readiness/model introspection APIs | `ai-service/app/main.py`, `ai-service/app/services/model_manager.py`, `ai-service/app/models/schemas.py`, `server/tests/verification/verify-phase9a.js` |
| 2026-09-19 | Phase 9B | Implemented YOLO Image Analysis | YOLOv8 Nano CPU inference, in-memory image decode, bounding boxes, inference timing, API routes (`/api/v1/ai/yolo/analyze`) | `ai-service/app/services/yolo_model.py`, `ai-service/app/api/v1/yolo.py`, `ai-service/tests/test_yolo.py`, `server/tests/verification/verify-phase9b.js` |
| 2026-09-19 | Phase 9C | Implemented CLIP Image Embeddings | CLIP ViT-B/32 CPU inference, 512-d normalized vectors, visual similarity, persistent volume cache (`/app/models/clip`) | `ai-service/app/services/clip_model.py`, `ai-service/app/api/v1/clip.py`, `ai-service/tests/test_clip.py`, `server/tests/verification/verify-phase9c.js` |
| 2026-09-19 | Phase 9D | Implemented EasyOCR Text Extraction | Local CPU EasyOCR wrapper, bounding boxes, text extraction, persistent storage (`/app/models/easyocr`) | `ai-service/app/services/easyocr_model.py`, `ai-service/app/api/v1/easyocr.py`, `ai-service/tests/test_easyocr.py`, `server/tests/verification/verify-phase9d.js` |
| 2026-09-19 | Phase 9E | Implemented Whisper Audio Transcription | Local CPU Whisper base model, ephemeral audio decode with FFmpeg, factual metrics preservation (`/app/models/whisper`) | `ai-service/app/services/whisper_model.py`, `ai-service/app/api/v1/whisper.py`, `ai-service/tests/test_whisper.py`, `server/tests/verification/verify-phase9e.js` |
| 2026-09-20 | Phase 9F | Implemented Sentence Transformers Text Embeddings | Local CPU all-MiniLM-L6-v2 model, 384-d L2 normalized embeddings, duplicate detection heuristic (`/app/models/sentence_transformers`) | `ai-service/app/services/sentence_transformers_model.py`, `ai-service/app/api/v1/sentence_transformers.py`, `ai-service/tests/test_sentence_transformers.py`, `server/tests/verification/verify-phase9f.js` |
| 2026-09-21 | Phase 9G | Implemented Explainable Priority Scoring & Recommendation Engine | Rule-based Option A additive priority scoring (0–100), Scale 1 priority mapping, 8 municipal departments routing, advisory multimodal recommendation | `ai-service/app/services/recommendation_engine.py`, `ai-service/app/api/v1/recommendations.py`, `ai-service/tests/test_recommendations.py`, `server/tests/verification/verify-phase9g.js` |

---

# 26. Troubleshooting

## Docker is not running

1. Start Docker Desktop.
2. Wait for Docker Engine to become ready (system tray icon turns green).
3. Run: `docker info`
4. Retry the documented project command.

## PostgreSQL connection fails

Check:

- PostgreSQL container is running: `docker compose ps postgres`
- Container healthcheck is healthy.
- Database credentials in `.env` match Docker Compose.
- Backend is using the Docker PostgreSQL service name (`postgres`) when running inside Docker.
- Host port 5432 is not conflicting with another application.

Do not install native PostgreSQL merely to bypass a project configuration problem.

## Redis connection fails

Check:

- Redis container is running: `docker compose ps redis`
- Redis healthcheck passes: `docker compose exec redis redis-cli ping`
- `REDIS_URL` is correct.
- Backend uses the Docker service name `redis` when containerized.

## MinIO connection fails

Check:

- MinIO container is running: `docker compose ps minio`
- API port 9000 is accessible: `curl http://localhost:9000/minio/health/live`
- Access/secret credentials match `.env`.
- Required buckets exist (open MinIO console: http://localhost:9001).
- Backend is not exposing credentials to the frontend.

## Buckets missing from MinIO

If `minio-setup` failed to run:

```powershell
# Re-run the bucket setup
docker compose run --rm minio-setup
```

Or create buckets manually via the MinIO Console (http://localhost:9001).

## AI service fails

Check:

- Python dependencies installed (Dockerfile handles this).
- FastAPI service is running: `docker compose ps ai-service`
- Health endpoint: `curl http://localhost:8000/health`
- Logs: `docker compose logs ai-service`

The application should fail gracefully if AI is temporarily unavailable.

## Port conflict

1. Identify the process/container using the port.
2. Check the project's configured ports in this file and `.env`.
3. Change the `*_HOST_PORT` variable in `.env` consistently.
4. Update this file if a project port is permanently changed.

## Frontend cannot reach backend

Check:

- Backend is running: `docker compose ps backend`
- `VITE_API_BASE_URL` in client's `.env` points to `http://localhost:3000/api/v1`
- CORS is configured correctly (backend `CORS_ORIGIN` matches frontend URL)

## Container build fails

```powershell
# Rebuild with no cache
docker compose build --no-cache backend
docker compose build --no-cache frontend
docker compose build --no-cache ai-service
```

---

# 27. Security Checklist

Before demonstration/release:

- [x] No real secrets committed (using .env.example with placeholders)
- [x] `.env` ignored by Git
- [x] `.env.example` contains placeholders only
- [x] JWT secrets are configurable via environment variables
- [x] MinIO credentials are not exposed to frontend
- [x] Database credentials are not exposed to frontend
- [ ] Upload MIME/type/size validation is enabled (Phase 5)
- [x] Private object storage is configured (Phase 1 buckets all private)
- [x] Authentication is enforced (Phase 3)
- [x] RBAC is enforced (Phase 3)
- [x] CORS is restricted to configured origin
- [ ] Rate limiting is configured (Phase 3+)
- [x] SQL injection protections are present (parameterized queries across all services)
- [x] Input validation is present (all auth, user, and officer routes validate payload & params)
- [ ] Demo data is clearly synthetic (Phase 11)
- [ ] No sensitive real citizen data is used

---

# 28. Final Local Architecture Verification

The following is true after Phase 1:

```text
React/Vite (localhost:5173)
    |
    v (browser fetch to localhost:3000)
Node/Express API (localhost:3000)
    |
    +------> PostgreSQL + PostGIS (postgres:5432)
    |
    +------> Redis (redis:6379)
    |
    +------> MinIO (minio:9000)
    |
    +------> Python/FastAPI AI Service (ai-service:8000)
    |
    +------> Socket.IO /realtime namespace
```

---

# 29. Phase Completion Configuration Checklist

## Phase 1 Checklist

- [x] Review configuration changes made in the phase.
- [x] Update this file.
- [x] Update `.env.example`.
- [x] Update `IMPLEMENTATION_STATUS.md`.
- [x] Document newly required manual actions.
- [x] Document new ports.
- [x] Document new services.
- [x] Document new environment variables.
- [x] Document new credentials/placeholders without exposing secrets.
- [x] Document new commands.
- [x] Document verification steps.
- [x] Document troubleshooting for new configuration.
- [x] Confirm previous working configuration was preserved (N/A — new project).

---

# 30. AI Agent Instruction

**This document is a permanent project control file.**

Before changing configuration, the AI coding agent must:

1. Read `PROJECT_SPECIFICATION.md`.
2. Read `AGENT_RULES.md`.
3. Read `ARCHITECTURE.md`.
4. Read `IMPLEMENTATION_STATUS.md`.
5. Read this `CONFIGURATION_GUIDE.md`.
6. Inspect the existing repository and configuration files.
7. Determine whether the requested change already exists.
8. Preserve working configuration.
9. Make the smallest required change.
10. Update this document.
11. Update the relevant `.env.example` and documentation.
12. Provide exact manual steps for the user.
13. Provide exact verification commands.
14. Report any unresolved configuration issue.
15. Do not silently introduce a new service, database, API provider, paid dependency, or architecture pattern.

**The user should only need to copy/paste the provided commands/prompts and perform explicitly documented manual actions. The AI agent must not assume that the user will infer missing configuration steps.**

---

# 31. Current Configuration State

**Overall status:** Phase 9I Complete (Foundation, Database, Auth, Complaints, GIS, MinIO, Authority Workflow, Realtime Chat, AI Service, Multimodal Pipelines, Recommendation Engine, Asynchronous Persistence, Circuit Breaker, Retries, Dead-Letter Queue & Recovery Verified)

## Port Summary

| Service | Host Port | Container Port |
|---|---|---|
| PostgreSQL | 5432 | 5432 |
| Redis | 6379 | 6379 |
| MinIO API | 9000 | 9000 |
| MinIO Console | 9001 | 9001 |
| Backend | 3000 | 3000 |
| Frontend | 5173 | 5173 |
| AI Service | 8000 | 8000 |

All ports may be overridden via `*_HOST_PORT` variables in `.env`.

## Phase 9I Redis Queue & Reliability Key Schema

| Redis Key | Type | Description |
|---|---|---|
| `sahyogcity:ai:jobs:pending` | List | FIFO queue of pending AI job IDs. |
| `sahyogcity:ai:jobs:processing` | List | Active AI job IDs claimed by workers. |
| `sahyogcity:ai:jobs:delayed` | Sorted Set (ZSET) | Scheduled retry job IDs scored by `nextRetryAt` epoch ms. |
| `sahyogcity:ai:jobs:dead_letter` | List | Terminal failure job IDs for operator inspection and replay. |
| `sahyogcity:ai:job:{jobId}` | Hash | Job metadata, lifecycle state, worker ID, claimedAt, and heartbeats. |
| `sahyogcity:ai:active_job:{complaintId}` | String | Idempotency lock holding jobId with safety fallback TTL. |
| `sahyogcity:ai:circuit:state` | String | Distributed circuit breaker state (`CLOSED`, `OPEN`, `HALF_OPEN`). |
| `sahyogcity:ai:circuit:failures` | String | Integer counter of consecutive transient failures. |
| `sahyogcity:ai:circuit:open_until` | String | Epoch timestamp (ms) when 30s cool-down expires. |
| `sahyogcity:ai:circuit:canary_probe` | String | Single canary lease (`workerId`) with 15s auto-expiration (`SET NX EX`). |

## Phase 9I Reliability Parameters

- **Max Retries:** 3 attempts (1 initial + 2 retries).
- **Base Backoff Delay:** 2,000 ms (2.0s).
- **Max Backoff Delay:** 30,000 ms (30.0s).
- **Backoff Algorithm:** Exponential backoff with Full Jitter: $\text{random}(0, \min(30000, 2000 \times 2^{a-1}))$.
- **Circuit Breaker Trip Threshold:** 5 consecutive transient failures.
- **Circuit Breaker Cool-Down:** 30 seconds (30,000 ms).
- **Zombie Job Heartbeat Threshold:** > 5 minutes (300,000 ms).
- **Bounded Enqueue Reconciliation Window:** `SUBMITTED` complaints created between 5 minutes and 24 hours ago, `LIMIT 50`.

