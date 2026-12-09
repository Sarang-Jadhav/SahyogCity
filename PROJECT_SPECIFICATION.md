# SAHYOGCITY — PROJECT SPECIFICATION

## 1. Purpose

SahyogCity is an AI-Powered Smart Civic Issue Management & Urban Governance Platform.

The platform connects citizens with municipal-style authorities through a structured workflow for reporting, verifying, assigning, resolving, and analyzing civic issues.

Core flow:

**Citizen Reporting → GIS + Media → AI Assistance → Human Verification → Department Assignment → Officer Workflow → Resolution → Citizen Review → Closure → Analytics**

AI is advisory. Human authorities retain final control.

---

## 2. Fixed Technology Architecture

### Frontend
- React.js
- Vite
- JavaScript/JSX
- Responsive web UI

### Backend
- Node.js
- Express.js
- REST API under `/api/v1`

### Primary Database
- PostgreSQL 16+
- PostGIS 3.x
- PostgreSQL runs through Docker; it is NOT assumed to be installed natively on Windows.
- MongoDB must NOT be used anywhere.

### Cache / Queue
- Redis
- Cache, queues, temporary processing state, AI jobs

### Media
- MinIO
- Image, video, audio and resolution media binaries
- PostgreSQL stores media metadata/references

### AI Service
- Python
- FastAPI
- Local/open-source models

### Realtime
- Socket.IO

### Infrastructure
- Docker
- Docker Compose

---

## 3. Cost Requirement

Development target: **₹0**.

Core functionality must not require paid AI APIs, paid cloud infrastructure, paid databases, or paid SaaS services.

Optional external AI functionality must never be mandatory for core operation.

---

## 4. Users and Roles

### Citizen
- Register/login
- Profile
- Create complaints
- Upload media
- Select location
- Track complaints
- View history
- Receive notifications
- Review resolutions
- Accept/reject resolutions
- Reopen where permitted

### Officer
- Login
- View authorized/assigned complaints
- Review evidence
- Update status
- Work on complaints
- View AI recommendations
- Upload resolution evidence
- Resolve assigned complaints

### Department Head
- View department complaints
- Verify complaints
- Confirm/override AI recommendations
- Assign/reassign officers
- Monitor workload
- Monitor SLA and escalations
- View department analytics

### Admin
- Manage users
- Departments
- Officers
- Categories
- Wards
- SLA rules
- Platform configuration
- Analytics
- Audit information

---

## 5. Departments

1. Roads
2. Sanitation
3. Water Supply
4. Electricity / Street Lights
5. Traffic
6. Public Safety
7. Environment
8. Parks & Gardens

Architecture should allow additional departments to be configured.

---

## 6. Civic Categories

1. Pothole
2. Garbage Overflow
3. Water Leakage
4. Street Light
5. Illegal Parking
6. Traffic Signal
7. Sewage
8. Pollution
9. Broken Footpath
10. Tree Hazard
11. Animal Issue
12. Road Damage
13. Drainage Problem
14. Other

Categories must be database/configuration entities rather than duplicated hardcoded values.

---

## 7. Complaint Lifecycle

Primary lifecycle:

`DRAFT → SUBMITTED → AI_PROCESSING → VERIFICATION_REQUIRED / VERIFIED → ASSIGNED → IN_PROGRESS → RESOLVED → CITIZEN_REVIEW → CLOSED`

Additional states:
- ESCALATED
- REOPENED

Status transitions are controlled by backend business rules. Frontend cannot submit arbitrary status values.

Typical transitions:
- Citizen: DRAFT → SUBMITTED
- System: SUBMITTED → AI_PROCESSING
- Authority: VERIFICATION_REQUIRED → VERIFIED
- Authority: VERIFIED → ASSIGNED
- Officer: ASSIGNED → IN_PROGRESS
- Officer: IN_PROGRESS → RESOLVED
- Workflow: RESOLVED → CITIZEN_REVIEW
- Citizen: CITIZEN_REVIEW → CLOSED or REOPENED
- Reopened: REOPENED → appropriate authority/officer workflow

Every important transition must be recorded.

---

## 8. Complaint Data

A complaint can contain:
- Unique ID
- Citizen reference
- Category
- Description
- Location
- Ward
- Submission timestamp
- Current status
- Priority
- Severity
- AI results
- Assigned department
- Assigned officer
- SLA information
- Media
- Status history
- Resolution
- Citizen review
- Notifications
- Audit information

Use UUIDs where specified and UTC timestamps.

---

## 9. GIS / PostGIS

Use PostGIS for:
- Latitude/longitude
- Point geometry
- Ward polygons
- Ward determination
- Nearby complaint searches
- Distance calculations
- Geographic filtering
- Map visualization

Relevant spatial operations include:
- `ST_Covers`
- `ST_DWithin`

Use GiST spatial indexes.

---

## 10. Media Architecture

Flow:

**React → Node/Express → MinIO**

Supported:
- Images
- Videos
- Audio

Backend validates:
- Authorization
- File size
- MIME type
- Extension
- Content where appropriate

PostgreSQL stores metadata:
- Media ID
- Complaint ID
- Object reference
- MIME type
- File size
- Media type
- Upload time
- Uploader
- Processing state
- Relevant metadata

Do not store media binaries in PostgreSQL.

Do not expose permanent MinIO credentials to browsers.

Original media must not be overwritten by AI processing.

Temporary AI working files must be cleaned.

---

## 11. AI Architecture

AI service:

**Python + FastAPI**

Node.js:
- Requests AI processing
- Authorizes requests
- Validates AI responses
- Persists results

AI service:
- Performs processing
- Does not directly write application records into PostgreSQL

Browser:
- Must never directly call AI service.

Models/methods:
- YOLO — visual/object detection
- CLIP — semantic image understanding/similarity
- EasyOCR — OCR
- Whisper — audio transcription
- Sentence Transformers — text embeddings/semantic similarity
- Rule-based scoring — transparent priority

---

## 12. AI Capabilities

AI may assist with:
- Image analysis
- Category recommendation
- Severity assessment
- OCR
- Audio transcription
- Semantic similarity
- Duplicate/near-duplicate detection
- Department recommendation
- Transparent priority scoring

Distinguish:
- Citizen-selected information
- AI recommendation
- Authority-confirmed decision

AI never replaces human authority.

---

## 13. Duplicate Detection

Use appropriate combinations of:
- Geographic proximity
- Category similarity
- Text semantic similarity
- Image similarity
- Temporal relevance

A possible duplicate is a recommendation, not automatic deletion/rejection.

---

## 14. Severity and Priority

Severity levels may include:
- LOW
- MEDIUM
- HIGH
- CRITICAL

Priority must be transparent and explainable.

Possible factors:
- Severity
- Category
- Safety relevance
- Geographic/context relevance
- Duplicate/cluster evidence
- SLA urgency

Do NOT implement future civic-problem prediction, predictive policing, or citizen risk scoring.

---

## 15. Department Recommendation

AI can recommend the appropriate department using complaint information.

Examples:
- Pothole → Roads
- Water Leakage → Water Supply
- Broken Street Light → Electricity / Street Lights
- Garbage Overflow → Sanitation

Authorized authorities can override recommendations.

---

## 16. AI Failure Handling

If AI fails:
- Complaint remains available
- Core workflow continues
- AI error/state is recorded
- Human/manual processing remains possible
- User receives safe non-technical messaging

AI must not be a single point of failure.

---

## 17. Authentication

Implement:
- Registration
- Login
- Secure password hashing
- JWT authentication
- Refresh tokens
- Logout/token invalidation where appropriate
- Profile
- RBAC
- Protected routes

Never store plaintext passwords.

---

## 18. Authorization

Backend authorization is mandatory.

Citizen:
- Own authorized complaints

Officer:
- Authorized/assigned complaints

Department Head:
- Department-scoped complaints and operations

Admin:
- Administrative permissions

Do not rely only on frontend guards.

---

## 19. API Architecture

Base:

`/api/v1`

Major modules:
- health
- auth
- users
- complaints
- categories
- wards
- media
- departments
- officers
- assignments
- resolutions
- citizen reviews
- escalations
- notifications
- chat
- AI
- analytics
- admin

Use consistent success/error response structures.

Validate all inputs.

Do not expose stack traces or secrets.

---

## 20. SLA and Escalation

Support configurable SLA rules.

Track:
- SLA target
- Elapsed time
- Remaining time where applicable
- SLA breach
- Escalation state

Escalation is based on actual time/workflow conditions, not future prediction.

---

## 21. Authority Workflow

Typical flow:

Complaint submitted
→ AI processing
→ Authority verification
→ Department selection
→ Officer assignment
→ Officer starts work
→ Progress updates
→ Resolution
→ Citizen review
→ Closed or reopened

Department Heads manage assignments and monitor workload.

---

## 22. Resolution

Officer resolution can contain:
- Description
- Timestamp
- Resolution evidence/media
- Officer reference
- Relevant workflow information

Resolution leads to citizen review.

---

## 23. Citizen Review

Accept:
`CITIZEN_REVIEW → CLOSED`

Reject:
`CITIZEN_REVIEW → REOPENED`

Capture an appropriate rejection reason/comment where required.

---

## 24. Notifications

Support:
- Complaint submission
- AI completion
- Verification
- Assignment
- Status changes
- Resolution
- Review request
- Reopen
- SLA warning
- Escalation
- Relevant chat activity

Persist notifications. Socket.IO may deliver realtime events.

---

## 25. Realtime

Use Socket.IO namespace:

`/realtime`

Events may cover:
- Complaint status
- Assignment
- AI processing
- Notifications
- Resolution
- Escalation
- Chat

REST remains the source of truth.

Socket rooms are server-controlled and authorization-aware.

After reconnect, frontend can refresh authoritative state through REST.

---

## 26. Chat

Support controlled complaint-related communication:
- Conversations
- Participants
- Messages
- Timestamps
- Read/unread state where required
- Realtime delivery
- Persistence

Only authorized users may access conversations.

---

## 27. Citizen UI

Major screens:
- Login
- Registration
- Dashboard
- Create Complaint
- Complaint List
- Complaint Detail
- Notifications
- Profile
- Resolution Review

Dashboard should show:
- Total complaints
- Active complaints
- Resolved complaints
- Closed complaints
- Recent complaints
- Status information
- Notifications
- Complaint creation shortcut

---

## 28. Officer UI

Screens:
- Dashboard
- Assigned Complaints
- Complaint Detail
- Resolution
- Notifications

Dashboard:
- Assigned workload
- Pending work
- In-progress work
- Resolved work
- SLA
- Priority
- Severity
- Escalations

---

## 29. Department Head UI

Provide:
- Department dashboard
- Department complaint queue
- Complaint details
- Assignment management
- Officer workload
- SLA
- Escalations
- Analytics

---

## 30. Admin UI

Provide:
- Admin dashboard
- Users
- Departments
- Officers
- Categories
- Wards
- SLA rules
- Configuration
- Audit information
- Analytics

---

## 31. Frontend UX

Every major screen should support:
- Loading state
- Empty state
- Error state
- Success state
- Form validation
- Responsive design
- Accessibility
- Appropriate confirmations
- Safe API failure handling
- Refresh/deep-link support where relevant

No unauthorized data or secrets.

---

## 32. Analytics

PostgreSQL is the sole analytics source.

Use server-side aggregation.

Filters:
- Date range
- Ward
- Department
- Category
- Status
- Priority
- Severity

KPIs:
- Total complaints
- Active complaints
- Resolved complaints
- Closed complaints
- Reopened complaints
- Average resolution time
- SLA compliance
- SLA breaches
- Department workload
- Officer workload
- Category distribution
- Ward distribution
- Priority distribution
- Severity distribution
- Resolution rate

Never hardcode KPI values.

No future-problem prediction analytics.

---

## 33. Optional Analytics Assistant

An optional natural-language assistant may answer questions using actual analytics data.

It must:
- Be optional
- Never be required for core dashboards
- Not invent values
- Not expose unauthorized data
- Not make paid API access mandatory

---

## 34. Database Requirements

PostgreSQL + PostGIS is the only primary database.

Entity areas include:
- Users
- Roles
- Departments
- Officers
- Wards
- Civic categories
- SLA rules
- Complaints
- Complaint status history
- Assignments
- AI results
- Media metadata
- Resolutions
- Citizen reviews
- Escalations
- Notifications
- Chat conversations/messages
- Audit information
- Required configuration

Use:
- UUIDs
- UTC timestamps
- Foreign keys
- Unique constraints
- Check constraints
- Appropriate indexes
- Soft deletion where specified
- Spatial fields/indexes

Use versioned migrations. Migrations must work from an empty database.

---

## 35. Data Separation

Distinguish:
- Citizen-submitted data
- AI-generated results
- Authority decisions
- System/audit data

Never overwrite original citizen evidence with AI output.

Preserve AI recommendations when overridden.

---

## 36. Synthetic Demo Data

The coding agent should not invent large amounts of fake municipal data unless explicitly instructed.

The schema must support realistic synthetic/demo data.

Synthetic data must never be represented as real government/municipal data.

Detailed demo/seed data will be created separately.

---

## 37. Security

Implement:
- Password hashing
- JWT security
- RBAC
- Ownership checks
- Input/output validation
- SQL injection protection
- Secure file handling
- MIME and size validation
- Media authorization
- Socket authorization
- Rate limiting where appropriate
- Environment secrets
- Safe errors
- Audit logging

---

## 38. Docker

Docker Compose must support:
- PostgreSQL + PostGIS
- Redis
- MinIO
- Node/Express
- React/Vite
- Python/FastAPI

PostgreSQL must use a persistent Docker volume.

Services communicate through the Docker network.

No native PostgreSQL installation on Windows is required.

---

## 39. Project Structure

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

Internal organization should be modular and feature-oriented.

---

## 40. Implementation Phases

### Phase 1 — Foundation
Repository, Docker, PostgreSQL/PostGIS, Redis, MinIO, Node, React, FastAPI, environment, health checks.

### Phase 2 — Database
Extensions, schema, migrations, relationships, constraints, indexes, PostGIS.

### Phase 3 — Authentication & RBAC
Registration, login, JWT, refresh tokens, roles, protected routes, profile.

### Phase 4 — Complaint Core
Categories, complaint creation/list/detail, ownership, lifecycle, status history, citizen dashboard.

### Phase 5 — GIS + Media
Maps, location, PostGIS, ward detection, nearby complaints, MinIO, media upload/security.

### Phase 6 — Authority Workflow
Officer/Department Head dashboards, verification, assignment, reassignment, SLA, escalation.

### Phase 7 — Resolution + Citizen Review
Resolution, evidence, review, accept, reject, reopen.

### Phase 8 — Realtime + Chat
Socket.IO, notifications, live status, assignment/resolution events, chat, reconnection.

### Phase 9 — Core AI
Image analysis, category, severity, department recommendation, priority.

### Phase 10 — Advanced AI
OCR, Whisper, CLIP similarity, Sentence Transformers, duplicate detection, semantic similarity.

### Phase 11 — Analytics + Admin
KPIs, charts, filters, department/ward/SLA/workload analytics, admin, optional analytics assistant.

### Phase 12 — Testing + Security + Deployment
Unit/integration/API/AI/GIS/media/realtime/frontend/E2E/security/deployment/backup/restore/final regression.

---

## 41. Development Philosophy

Do not build the entire application in one generation.

For every task:
1. Inspect the existing repository.
2. Inspect relevant implementation.
3. Understand dependencies.
4. Implement only the requested task.
5. Preserve working functionality.
6. Run relevant tests.
7. Fix failures.
8. Update implementation status.

---

## 42. Definition of Done

A feature is complete only when appropriate:
- Database support exists
- API exists
- Validation exists
- Authorization exists
- Frontend integration exists
- Loading/empty/error/success states exist
- Tests exist
- Existing functionality remains working
- Security requirements are satisfied
- No avoidable errors remain

---

## 43. Final Acceptance Scenario

Citizen:
Login → Create complaint → Category → Location → Media → Submit

System:
Store complaint → PostGIS location → MinIO media → AI processing → AI recommendations → Persist results

Authority:
Review → Verify → Confirm/override → Department → Officer assignment

Officer:
Receive notification → Start work → Update status → Submit resolution evidence

Citizen:
Receive notification → Review → Accept

System:
Close complaint → Update analytics → Preserve history/audit trail

Rejection path:

`RESOLVED → CITIZEN_REVIEW → REOPENED → Authority/Officer workflow`

---

## 44. Non-Negotiable Exclusions

Do NOT introduce:
- MongoDB
- Hardware/IoT
- Drones
- Aadhaar
- Blockchain
- Payment gateways
- Facial recognition
- Surveillance
- Predictive policing
- Future civic-problem prediction
- Mandatory paid AI APIs
- Mandatory paid cloud infrastructure

Focus on:

**Citizen reporting + AI-assisted analysis + GIS + media + authority workflow + realtime collaboration + analytics.**
