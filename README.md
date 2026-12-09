# SahyogCity

**AI-Powered Smart Civic Issue Management & Urban Governance Platform**

SahyogCity is a full-stack municipal civic issue management platform connecting citizens, field officers, department heads, and administrators. It combines geospatial ward routing, structured multi-role workflows, real-time messaging, object storage for civic evidence, and advisory multi-modal AI analysis while keeping final civic decisions under human authority.

---

## Problem Statement & Objectives

Urban civic complaints (roads, sanitation, water, electricity, drainage, public safety) often suffer from manual routing delays, duplicate submissions, lack of spatial context, unclear accountability, and opaque resolution tracking.

SahyogCity addresses these challenges with the following objectives:

- **Structured Civic Reporting:** Capture geolocated complaints, supporting media (images, audio, documents), and citizen priority context through a guided reporting flow.
- **Role-Based Accountability:** Enforce backend RBAC and transition guards across citizens, field officers, department heads, and administrators.
- **Geospatial Routing & Spatial Search:** Leverage PostgreSQL + PostGIS ward polygons and point geometries for automated ward/department assignment and nearby complaint discovery.
- **Advisory Multi-Modal AI Triage:** Assist authorities with object detection, visual/semantic duplicate detection, OCR, speech transcription, and explainable priority/department recommendations — with graceful fallback when AI services are unavailable.
- **Real-Time Collaboration & Auditability:** Provide authenticated Socket.IO updates, complaint chat rooms, notifications, status history, SLA tracking, and audit logs.

---

## Key Implemented Features

- **JWT Authentication & Session Management:** Access tokens, hashed refresh-token rotation/revocation in PostgreSQL, bcrypt password hashing, and role-based middleware.
- **Guided Issue Reporting & Media Pipeline:** Complaint creation with PostGIS location coordinates, backend-proxied uploads (`multer` -> MinIO buckets `complaint-media`, `resolution-media`, `ai-temp`), and authorized media streaming.
- **Lifecycle & Verification Workflow:** Citizen submission, automated/AI-assisted triage, department head verification and officer dispatch, field resolution submission with evidence, citizen review/acceptance or reopen, and escalation handling.
- **SLA Monitoring & Notifications:** Configurable SLA rules by category/priority plus persisted in-app notifications and real-time alerts.
- **Realtime Workspace (`/realtime` Socket.IO namespace):** JWT-authenticated socket connections, complaint room authorization, and per-complaint messaging.
- **Staff Analytics & AI Assistant:** Department-scoped KPI reporting (`overview`, `consolidated`) plus natural-language analytics querying (`POST /api/v1/analytics/assistant`) using optional backend Gemini synthesis with deterministic SQL synthesis fallback.
- **Administrative Governance Views:** Management APIs and UI for users, officers, departments, categories, PostGIS wards, SLA rules, platform configuration, and audit activity streams.

---

## User Roles

| Role | Responsibilities |
|---|---|
| `citizen` | Submit complaints with media/location, view personal complaints, review/accept or dispute resolutions, participate in complaint chat. |
| `officer` | View assigned work queue, update field progress, submit resolution evidence, inspect department analytics, communicate in assigned complaint rooms. |
| `department_head` | Verify incoming department complaints, dispatch/reassign officers, handle escalations, monitor SLAs, use analytics and assistant tools. |
| `admin` | Manage users, roles, officers, departments, categories, wards, SLA rules, platform configuration, audit logs, and system diagnostics. |

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite 5, Leaflet & React-Leaflet, Socket.IO Client |
| **Backend API** | Node.js 22 LTS (`.nvmrc`; `engines >= 20.0.0`), Express 4, Socket.IO 4, `jsonwebtoken`, `bcryptjs`, `multer` |
| **Primary Database & GIS** | PostgreSQL 16 + PostGIS 3.4 (`pg` native driver with versioned SQL migrations) |
| **Cache & Async Queue** | Redis 7 (`redis` v4) |
| **Object Storage** | MinIO (`quay.io/minio/minio`, S3-compatible media storage) |
| **AI Microservice** | Python 3.11, FastAPI, Uvicorn, CPU PyTorch, Ultralytics YOLOv8 Nano, OpenCLIP / Transformers, EasyOCR, OpenAI Whisper, Sentence Transformers |
| **Tooling** | Docker & Docker Compose, ESLint 9 flat configs, PowerShell operational scripts |

---

## High-Level Architecture

```text
React 18 + Vite (Browser, :5173)
       │
       │ REST (/api/v1/*) + Socket.IO (/realtime)
       ▼
Node.js + Express API & Worker (Backend, :3000)
       ├──▶ PostgreSQL 16 + PostGIS 3.4   (Primary relational + spatial store)
       ├──▶ Redis 7                        (AI job queue, locks, circuit-breaker/cache)
       ├──▶ MinIO                          (S3-compatible complaint & resolution media)
       ├──▶ Python + FastAPI AI Service    (Internal/loopback :8000 — advisory inference)
       └──▶ Gemini API (Optional)          (Backend-only analytics NL synthesis; falls back to SQL)
```

- **Security Boundary:** The browser communicates exclusively with the Express backend. PostgreSQL, Redis, MinIO, and the Python AI service are not called directly from client code, and internal infrastructure ports in `docker-compose.yml` are bound to `127.0.0.1` for local host development.

---

## AI Capabilities

All AI outputs are **advisory only**; authorities verify, assign, and resolve complaints.

- **Computer Vision (`YOLOv8 Nano`):** Civic object/hazard detection on complaint images.
- **Visual Embeddings & Similarity (`CLIP ViT-B/32`):** 512-dimensional L2-normalized image embeddings for visual duplicate comparison.
- **OCR (`EasyOCR`):** Text extraction from uploaded civic evidence (such as street signs or notices).
- **Audio Transcription (`OpenAI Whisper` on CPU):** Speech-to-text transcription of voice complaint attachments with temporary file cleanup.
- **Semantic Text Embeddings (`Sentence Transformers`):** 384-dimensional text embeddings and similarity heuristics for duplicate complaint detection.
- **Explainable Recommendation Scoring:** Combines visual, textual, and metadata signals into priority, severity, category, and department suggestions with confidence values and explanations.
- **Resilience:** Node.js dispatches jobs through a Redis-backed worker (`server/src/workers/aiWorker.js`) guarded by a circuit breaker and degraded heuristic fallback if the AI service is offline.

---

## Project Directory Structure

```text
SahyogCity/
├── ai-service/               # Python 3.11 + FastAPI AI microservice & pytest suite
│   ├── app/                  # Config, routers, services, ML model wrappers
│   ├── tests/                # Pytest API and model unit/integration suites
│   ├── Dockerfile            # python:3.11-slim + CPU PyTorch + requirements.txt
│   ├── main.py               # ASGI entrypoint
│   └── requirements.txt
├── client/                   # React 18 + Vite 5 frontend
│   ├── src/                  # Context, Socket.IO client, role dashboards & modals
│   ├── Dockerfile            # node:22-alpine + npm ci
│   ├── eslint.config.js
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── database/
│   ├── init/                 # Initial PostGIS container SQL bootstrap
│   └── migrations/           # Versioned 001–010 up/down SQL schema migrations
├── docker/                   # Docker architecture notes
├── scripts/                  # Portable PowerShell helpers (migrate, health, backup, restore)
├── server/                   # Node.js + Express backend, worker, and realtime server
│   ├── src/                  # Config, controllers, routes, services, validators, workers
│   ├── tests/verification/   # Isolated safety guard (verifyGuard.js) & phase scripts
│   ├── Dockerfile            # node:22-alpine + npm ci --omit=dev
│   ├── eslint.config.js
│   ├── package.json
│   └── package-lock.json
├── .env.example              # Safe root environment template (no real secrets)
├── .gitignore
├── .nvmrc                    # Node.js 22 LTS pin
├── ARCHITECTURE.md
├── CONFIGURATION_GUIDE.md
├── docker-compose.yml
├── PROJECT_SPECIFICATION.md
└── README.md
```

---

## Prerequisites

- **Docker Desktop** (with Linux containers enabled) & **Docker Compose** — runs PostgreSQL/PostGIS, Redis, MinIO, backend, frontend, and AI services without requiring a native PostgreSQL installation.
- **Git** — for cloning and version control.
- **Node.js 22 LTS** (pinned in `.nvmrc`; `engines >= 20.0.0`) & **npm** — for local lockfile installation (`npm ci`), linting, and Vite production builds.
- **Python 3.11** *(optional)* — only needed if running `ai-service` or its `pytest` suite directly on the host instead of inside Docker.

---

## Environment Configuration (`.env.example`)

Never commit `.env` or real credentials. Create local `.env` from `.env.example` (and optionally copy service templates if running services standalone outside Compose):

```powershell
copy .env.example .env
```

1. **Required JWT Secrets:** Generate two distinct 64-byte random hex secrets and assign them to `JWT_SECRET` and `JWT_REFRESH_SECRET` in `.env`. Both `docker-compose.yml` and `server/src/config/index.js` reject missing or placeholder JWT secrets.

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

2. **Database & Storage Credentials:** Default `POSTGRES_*` and `MINIO_*` values in `.env.example` are strictly for local development and must be changed before shared or deployed use.
3. **Optional Gemini Analytics Key:** `GEMINI_API_KEY` is backend-only and optional; leaving it empty keeps the analytics assistant working via deterministic SQL synthesis.
4. **Frontend Public Variables Rule:** Only non-secret browser endpoints (`VITE_API_BASE_URL`, `VITE_SOCKET_URL`) belong in `client/.env*` variables.

---

## Docker-Based Setup (Local Development)

> **Local Development vs. Production:** `docker-compose.yml` is configured for local development (Vite dev server, mounted source volumes, local MinIO, localhost-bound ports). Production deployment would require separate production images (e.g., static Nginx bundle for frontend, TLS termination/reverse proxy, pinned immutable service image digests, and managed secrets).

1. Start Docker Desktop and ensure `.env` is configured.
2. Start all services:

```powershell
docker compose up -d
```

3. Check container health and status:

```powershell
docker compose ps
```

4. Apply PostgreSQL/PostGIS schema migrations (`001`–`010`):

```powershell
docker compose exec backend npm run migrate:status
docker compose exec backend npm run migrate:up
```

5. Optional PowerShell helper scripts (working-directory independent):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1
powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status
```

6. Stop services cleanly (add `-v` only if you intentionally want to destroy local Docker volumes):

```powershell
docker compose down
```

---

## Local Dependency Installation (`npm ci`)

Both `client/` and `server/` commit `package-lock.json` for deterministic installations via `npm ci`:

- **Frontend (`client/`):**

```powershell
cd client
npm ci
```

- **Backend (`server/`):**

```powershell
cd server
npm ci
```

- **AI Service (`ai-service/`, local Python 3.11 virtualenv):** Install CPU-only PyTorch wheels first to avoid multi-gigabyte CUDA downloads, then install `requirements.txt`:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision
pip install -r ai-service/requirements.txt
```

---

## Local Service URLs

| Service | Local URL / Address | Notes |
|---|---|---|
| Frontend (`client`) | `http://localhost:5173` | React + Vite UI |
| Backend API (`server`) | `http://localhost:3000` | REST endpoints under `/api/v1/*` and `/health` |
| AI Service (`ai-service`) | `http://127.0.0.1:8000` | Loopback-bound for local inspection; backend-only |
| MinIO S3 API / Console | `http://127.0.0.1:9000` / `http://127.0.0.1:9001` | Local object storage & web console |
| PostgreSQL + PostGIS | `127.0.0.1:5432` | Docker service (`sahyogcity`) |
| Redis | `127.0.0.1:6379` | Docker cache/queue service |

---

## Build, Lint & Testing Commands

- **Frontend lint & production build (`client/`):**

```powershell
cd client
npm run lint
npm run build
```

- **Backend syntax, lint & verification scripts (`server/`):**

```powershell
cd server
npm run lint
npm run lint:tests
```

> **Verification Script Safety Guard:** Scripts in `server/tests/verification/` import `verifyGuard.js`, which refuses to run DB-mutating checks against primary `sahyogcity` databases or port `3000` without explicit opt-in (`NODE_ENV=test`, `ALLOW_TEST_DB_MUTATIONS=true`, dedicated `TEST_DATABASE_URL`, and an isolated test backend on a separate port).

- **AI Service tests (`ai-service/`, inside Python 3.11 env or container):**

```powershell
pytest ai-service/tests/
```

*(Several API tests trigger model lifespan loading via `TestClient` unless individual `*_AUTO_LOAD=false` environment flags are set.)*

---

## Known Limitations & Validation Status

- **Validation Performed Prior to Publication:**
  - `client`: `npm run lint` passed (`0` errors, `109` pre-existing warnings) and `npm run build` succeeded (`143` modules bundled to `client/dist/` with no embedded secrets found).
  - `server`: `node --check` passed on `99` source files and `42` test files; `npm run lint` (`0` errors, `13` warnings) and `npm run lint:tests` (`0` errors, `60` warnings) passed; `verifyGuard.js` safety rules passed `8/8` isolated unit checks.
- **Not Executed on This Host / Pending Operational Checks:**
  - Python `3.11` and local ML wheels were not installed on the Windows host (host has Python `3.14.2` / `3.12.5`), so `ai-service` `pytest` and `pip-audit` were not run locally.
  - Live Docker Compose builds/containers and end-to-end DB integration tests were not executed during pre-publication hardening.
- **Upstream Dependency Advisories:** `npm audit` flagged upstream advisories in `vite`, `socket.io-client` (`ws`), `minio` (`decode-uri-component`, `stream-json`), `nodemon` (`minimatch`), and a `multer@1.x` deprecation notice; upgrades are deferred to post-publication dependency maintenance so behavior remains unchanged.
- **Development-Only Defaults:** `docker-compose.yml` uses `:latest` tags for MinIO images and ships local development Compose defaults rather than production Reverse Proxy/TLS/Nginx manifests.

---

## Additional Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design and service responsibilities
- [PROJECT_SPECIFICATION.md](./PROJECT_SPECIFICATION.md) — Product and workflow specification
- [CONFIGURATION_GUIDE.md](./CONFIGURATION_GUIDE.md) — Environment variables, ports, and configuration reference
- [database/README.md](./database/README.md) & [database/migrations/README.md](./database/migrations/README.md) — PostgreSQL + PostGIS schema and migrations
- [scripts/README.md](./scripts/README.md) & [docker/README.md](./docker/README.md) — Helper scripts and Docker structure

---

*SahyogCity is an academic major-project platform. Synthetic or local demo data must never be represented as real government or municipal data.*
