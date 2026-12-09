"""
SahyogCity AI Service — System Information Endpoint

Provides runtime diagnostics and capability introspection.
"""

import sys
from datetime import datetime, timezone
from fastapi import APIRouter
from app.config import settings
from app.models.schemas import ModelTypeEnum, SystemInfoResponse

router = APIRouter(prefix="/info", tags=["System"])


@router.get(
    "",
    response_model=SystemInfoResponse,
    summary="Get AI service system runtime information",
    description="Returns runtime system metadata, Python version, device configuration, and supported model types.",
)
async def get_system_info() -> SystemInfoResponse:
    """Returns runtime system information."""
    return SystemInfoResponse(
        service="sahyogcity-ai-service",
        version="1.0.0-phase9a",
        environment=settings.environment,
        device=settings.ai_device,
        model_dir=settings.model_dir,
        python_version=sys.version.split(" ")[0],
        supported_model_types=[t.value for t in ModelTypeEnum],
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
