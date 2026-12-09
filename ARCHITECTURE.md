# SAHYOGCITY — ARCHITECTURE

## 1. High-Level Architecture

```text
                    ┌──────────────────────┐
                    │       USERS          │
                    │   React + Vite Web   │
                    └──────────┬───────────┘
                               │
                         REST / Socket.IO
                               │
                               ▼
                    ┌──────────────────────┐
                    │    NODE + EXPRESS    │
                    │ API + Business Logic │
                    │ Auth + Authorization │
                    │ AI Orchestration     │
                    └───────┬─────┬────────┘
                            │     │
              ┌─────────────┘     └──────────────┐
              ▼                                   ▼
    ┌─────────────────────┐             ┌──────────────────┐
    │ PostgreSQL + PostGIS │             │      Redis       │
    │ Primary Data Store   │             │ Cache / Queues   │
    └──────────┬──────────┘             └──────────────────┘
               │
               │ media metadata
               ▼
        ┌────────────────┐
        │     MinIO      │
        │ Media Storage  │
        └────────────────┘

                    NODE
                     │
                     │ AI jobs / requests
                     ▼
             ┌──────────────────┐
             │ Python + FastAPI │
             │    AI Service    │
             └────────┬─────────┘
                      │
          ┌───────────┼────────────┐
          ▼           ▼            ▼
        YOLO         CLIP       EasyOCR
          │
          ├──────── Whisper
          │
          └──────── Sentence Transformers
```

## 2. Component Responsibilities

### React + Vite
Responsible for:
- UI
- Role dashboards
- Complaint forms
- Maps
- Media selection/upload
- Complaint tracking
- Authority screens
- Analytics
- Realtime UI

Not responsible for:
- Database access
- Authorization decisions
- Permanent storage credentials
- Direct AI-service access

### Node + Express
Main business/security layer.

Responsible for:
- REST APIs
- Authentication
- Authorization
- Business rules
- Complaint workflow
- Database access
- MinIO orchestration
- AI orchestration
- Redis interaction
- Notifications
- Analytics APIs
- Socket.IO
- Audit operations

### PostgreSQL + PostGIS
Primary persistent data store.

Stores:
- Users
- Roles
- Departments
- Officers
- Wards
- Categories
- SLA rules
- Complaints
- Status history
- Assignments
- AI results/metadata
- Media metadata
- Resolutions
- Reviews
- Escalations
- Notifications
- Chat
- Audit/configuration data

PostGIS handles:
- Complaint points
- Ward polygons
- Spatial queries
- Nearby complaints
- Geographic filtering

PostgreSQL runs inside Docker. No native PostgreSQL installation is required.

### Redis
Used for:
- Cache
- AI queues
- Temporary processing state
- Background job coordination

Redis is not the source of truth.

### MinIO
Stores binary:
- Images
- Videos
- Audio
- Resolution evidence
- Temporary AI objects where necessary

PostgreSQL stores metadata/references.

### Python + FastAPI
AI processing only:
- Image analysis
- Category recommendation
- Severity assistance
- OCR
- Audio transcription
- Semantic similarity
- Duplicate detection
- Department recommendation
- Priority assistance

AI service does not directly persist application records.

### Socket.IO
Used for:
- Notifications
- Status events
- Assignment events
- AI processing events
- Resolution events
- Escalations
- Chat

REST remains authoritative.

---

## 3. Complaint Submission Data Flow

```text
Citizen
  ↓
React complaint form
  ↓
Node API
  ↓
Validate + authorize
  ↓
PostgreSQL complaint
  ↓
Media → MinIO
  ↓
AI job → Redis
  ↓
Python/FastAPI
  ↓
AI result
  ↓
Node validates result
  ↓
PostgreSQL AI result
  ↓
Authority workflow
```

---

## 4. Media Flow

```text
React
  ↓
Node/Express
  ↓
Validate
  ↓
Authorize
  ↓
MinIO
  ↓
Media metadata → PostgreSQL
```

Never use permanent MinIO credentials in the browser.

Never store media binaries in PostgreSQL.

---

## 5. AI Flow

```text
Complaint
    ↓
Node.js
    ↓
Redis job / AI request
    ↓
Python + FastAPI
    ↓
Local AI models
    ├── YOLO
    ├── CLIP
    ├── EasyOCR
    ├── Whisper
    └── Sentence Transformers
    ↓
Structured AI result
    ↓
Node.js
    ↓
PostgreSQL
    ↓
Authority UI
```

AI is advisory.

---

## 6. Authentication Flow

```text
React
  ↓
Login API
  ↓
Node/Express
  ↓
Credential validation
  ↓
Password hash verification
  ↓
JWT / refresh token
  ↓
Authenticated client
```

Protected operations are authorized server-side.

---

## 7. Complaint Lifecycle

```text
DRAFT
  ↓
SUBMITTED
  ↓
AI_PROCESSING
  ↓
VERIFICATION_REQUIRED
  ↓
VERIFIED
  ↓
ASSIGNED
  ↓
IN_PROGRESS
  ↓
RESOLVED
  ↓
CITIZEN_REVIEW
  ├───────────────┐
  ↓               ↓
CLOSED         REOPENED
                  ↓
            Authority workflow
```

Escalation occurs according to actual SLA/workflow conditions.

---

## 8. GIS Flow

```text
Complaint
  ↓
PostGIS Point
  ↓
Ward polygon lookup
  ↓
Ward association

Nearby search:
Complaint Point
  ↓
ST_DWithin
  ↓
Nearby complaints
```

Use GiST spatial indexes.

---

## 9. Analytics Flow

```text
PostgreSQL
    ↓
Server-side SQL aggregation
    ↓
Node/Express analytics API
    ↓
React dashboards
```

No separate analytics database is required.

No MongoDB.

No hardcoded KPI values.

---

## 10. Realtime Flow

```text
Business event
    ↓
Node.js
    ↓
Socket.IO
    ↓
Authorized client
    ↓
React UI
```

Socket.IO is delivery infrastructure, not the source of truth.

After reconnect:

```text
Reconnect
   ↓
REST refresh
   ↓
Authoritative state
```

---

## 11. Security Boundary

```text
Browser
   ↓
Node/Express
   ↓
Authentication + Authorization
   ↓
Business Logic
   ↓
PostgreSQL / Redis / MinIO / AI
```

Protected infrastructure must not be directly exposed to browsers.

---

## 12. Docker Architecture

```text
Docker Desktop
      │
      └── Docker Compose Network
            ├── PostgreSQL + PostGIS
            ├── Redis
            ├── MinIO
            ├── Node/Express
            ├── React/Vite
            └── Python/FastAPI
```

PostgreSQL uses a persistent Docker volume.

The project must not depend on PostgreSQL being installed on Windows.

---

## 13. Project Structure

```text
SahyogCity/
├── client/
├── server/
├── ai-service/
├── database/
├── docker/
├── scripts/
├── docs/
├── PROJECT_SPECIFICATION.md
├── AGENT_RULES.md
├── ARCHITECTURE.md
├── IMPLEMENTATION_STATUS.md
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

Internal source structure should remain modular and feature-oriented.

---

## 14. Core Principles

1. PostgreSQL/PostGIS is the primary source of truth.
2. Node/Express owns business logic and authorization.
3. React is a client, not a security boundary.
4. AI is advisory.
5. MinIO stores media binaries.
6. Redis supports queues/cache/temporary processing.
7. Socket.IO provides realtime delivery.
8. REST remains authoritative.
9. Core functionality works without paid AI APIs.
10. The complete environment runs locally through Docker.
11. MongoDB is prohibited.
12. Future civic-problem prediction is prohibited.
