"""
SahyogCity AI Service — Health Router

GET /health

Returns the health status of the AI service.

Phase 1: reports service availability and configuration only.
Phase 9 will add model availability checks.

Response shape:
{
  "status": "ok",
  "timestamp": "ISO string",
  "version": "1.0.0-phase1",
  "environment": "development",
  "models": {
    "yolo": "not_configured",
    "clip": "not_configured",
    "whisper": "not_configured",
    "sentence_transformers": "not_configured"
  },
  "device": "cpu"
}
"""

from fastapi import APIRouter
from datetime import datetime, timezone
from app.config import settings

router = APIRouter()


@router.get("/health", summary="AI service health check")
async def health_check() -> dict:
    """
    Health endpoint for the SahyogCity AI service.

    Phase 1: reports service is running and documents model placeholders.
    Models will be loaded in Phase 9 (Core AI).

    The browser must NEVER call this endpoint directly.
    The Node.js backend is the only authorized caller.
    """
    return {
        "status": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": "1.0.0-phase1",
        "environment": settings.environment,
        "phase": "Phase 1 — Foundation (AI skeleton only)",
        "device": settings.ai_device,
        "model_dir": settings.model_dir,
        "models": {
            # Phase 9 will populate these with actual model status
            "yolo": "not_configured" if not settings.yolo_model_path else "configured",
            "clip": "not_configured" if not settings.clip_model_name else "configured",
            "whisper": "not_configured" if not settings.whisper_model else "configured",
            "sentence_transformers": (
                "not_configured"
                if not settings.text_embedding_model
                else "configured"
            ),
        },
        "note": (
            "AI inference is not implemented in Phase 1. "
            "Models will be integrated in Phases 9 and 10."
        ),
    }
