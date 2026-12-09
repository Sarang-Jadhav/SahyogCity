"""
SahyogCity AI Service — Health & Readiness Endpoints

Provides liveness and readiness probes:
- GET /health: Reports process health and runtime status.
- GET /ready: Reports service readiness and distinguishes it clearly from model readiness.

Security:
Browser must never call this service directly; only sahyogcity-backend or Docker healthcheckers are authorized callers.
"""

import time
from datetime import datetime, timezone
from fastapi import APIRouter
from app.config import settings
from app.models.schemas import HealthResponse, ReadinessResponse
from app.services.model_manager import model_manager

router = APIRouter()

# Process startup epoch for calculating uptime
_PROCESS_START_TIME = time.time()


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="AI service liveness health check",
    description="Returns 200 OK if the AI service process is healthy and accepting HTTP requests.",
)
async def get_health() -> HealthResponse:
    """Liveness probe reporting process health, device configuration, and uptime."""
    uptime = round(time.time() - _PROCESS_START_TIME, 2)
    return HealthResponse(
        status="ok",
        service="sahyogcity-ai-service",
        version="1.0.0-phase9a",
        environment=settings.environment,
        timestamp=datetime.now(timezone.utc).isoformat(),
        device=settings.ai_device,
        uptime_seconds=uptime,
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    summary="AI service readiness probe",
    description="Reports service readiness. Explicitly separates web server readiness from model weight readiness.",
)
async def get_readiness() -> ReadinessResponse:
    """Readiness probe reporting model registry status without claiming models are loaded when they are not."""
    readiness = model_manager.get_readiness_summary()
    return ReadinessResponse(
        status="ready",
        service_ready=readiness["service_ready"],
        models_loaded=readiness["models_loaded"],
        total_registered_models=readiness["total_registered_models"],
        total_loaded_models=readiness["total_loaded_models"],
        models=readiness["models"],
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
