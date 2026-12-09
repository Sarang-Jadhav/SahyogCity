# SahyogCity — Docker Directory

## Purpose

This directory is reserved for Docker-related project files that do not belong in the repository root.

## Phase 1 Configuration

The primary Docker configuration is:

**`docker-compose.yml`** — located in the repository root (as required by Docker Compose conventions).

## Future Structure (Phase 12+)

When production deployment configuration is needed, this directory may contain:

```
docker/
├── nginx/              # Nginx reverse proxy configuration
│   └── nginx.conf
├── postgres/           # Additional PostgreSQL configuration
└── README.md
```

## Services (Phase 1)

| Service | Image | Purpose |
|---|---|---|
| `postgres` | `postgis/postgis:16-3.4` | PostgreSQL 16 + PostGIS 3.4 |
| `redis` | `redis:7-alpine` | Redis 7 cache/queue |
| `minio` | `quay.io/minio/minio:latest` | Object storage |
| `minio-setup` | `quay.io/minio/mc:latest` | One-shot bucket creation |
| `backend` | Built from `./server/Dockerfile` | Node.js + Express API |
| `frontend` | Built from `./client/Dockerfile` | React + Vite |
| `ai-service` | Built from `./ai-service/Dockerfile` | Python + FastAPI |

## Network

- **Name:** `sahyogcity-network`
- **Driver:** `bridge`
- Services communicate using Docker service names (e.g., `postgres`, `redis`, `minio`)

## Volumes

| Volume | Purpose |
|---|---|
| `sahyogcity-postgres-data` | PostgreSQL persistent data |
| `sahyogcity-redis-data` | Redis persistent data |
| `sahyogcity-minio-data` | MinIO object storage |
