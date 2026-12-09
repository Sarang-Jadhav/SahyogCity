"""
SahyogCity AI Service — FastAPI Application Factory

Initializes the FastAPI application instance, lifespan lifecycle handlers,
structured logging, API routers, and global exception handlers.

Phase 9B: Local YOLOv8 Object Detection.
"""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.config import settings
from app.utils.logging import setup_logging, get_logger
from app.utils.exceptions import register_exception_handlers
from app.services.model_manager import model_manager
from app.api.v1 import health as health_v1
from app.api.router import api_v1_router

# Initialize structured logging
logger = setup_logging(settings.log_level)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan context manager.
    - Startup: log service configuration, load YOLO model if auto_load is enabled.
    - Shutdown: gracefully release model resources.
    """
    # Startup logging
    logger.info("=" * 60)
    logger.info("SahyogCity AI Service — Phase 9G Explainable Priority Scoring & Recommendation Engine")
    logger.info("=" * 60)
    logger.info(f"Environment : {settings.environment}")
    logger.info(f"Compute Dev : {settings.ai_device}")
    logger.info(f"Model Dir   : {settings.model_dir}")
    logger.info(f"Log Level   : {settings.log_level}")

    # Auto-load YOLO model if configured (Phase 9B)
    if settings.yolo_auto_load:
        logger.info("Auto-loading YOLOv8 Nano model weights...")
        try:
            model_manager.load_model("yolo")
            logger.info("YOLOv8 Nano model loaded and ready for inference.")
        except Exception as err:
            logger.error(f"Failed to auto-load YOLO model during startup: {str(err)}. Service will start in degraded mode.")

    # Auto-load CLIP model if configured (Phase 9C)
    if settings.clip_auto_load:
        logger.info("Auto-loading CLIP ViT-B/32 model weights...")
        try:
            model_manager.load_model("clip")
            logger.info("CLIP ViT-B/32 model loaded and ready for inference.")
        except Exception as err:
            logger.error(f"Failed to auto-load CLIP model during startup: {str(err)}. Service will start in degraded mode.")

    # Auto-load EasyOCR model if configured (Phase 9D)
    if settings.easyocr_auto_load:
        logger.info("Auto-loading EasyOCR model weights...")
        try:
            model_manager.load_model("easyocr")
            logger.info("EasyOCR model loaded and ready for inference.")
        except Exception as err:
            logger.error(f"Failed to auto-load EasyOCR model during startup: {str(err)}. Service will start in degraded mode.")

    # Auto-load Whisper model if configured (Phase 9E)
    if settings.whisper_auto_load:
        logger.info("Auto-loading Whisper model weights...")
        try:
            model_manager.load_model("whisper")
            logger.info("Whisper model loaded and ready for inference.")
        except Exception as err:
            logger.error(f"Failed to auto-load Whisper model during startup: {str(err)}. Service will start in degraded mode.")

    # Auto-load Sentence Transformers model if configured (Phase 9F)
    if settings.sentence_transformers_auto_load:
        logger.info("Auto-loading Sentence Transformers model weights...")
        try:
            model_manager.load_model("sentence_transformers")
            logger.info("Sentence Transformers model loaded and ready for inference.")
        except Exception as err:
            logger.error(f"Failed to auto-load Sentence Transformers model during startup: {str(err)}. Service will start in degraded mode.")

    registered_models = model_manager.list_models()
    logger.info(f"Registry    : {len(registered_models)} model(s) registered")
    for m in registered_models:
        status_tag = "READY" if m.is_loaded else "NOT_LOADED"
        logger.info(f"  • {m.name:22} [{m.model_type.value:20}] [{status_tag:10}] -> {m.target_phase}")

    logger.info("Health Check: http://0.0.0.0:8000/health")
    logger.info("API Docs    : http://0.0.0.0:8000/docs")
    logger.info("=" * 60)

    yield

    # Shutdown logic
    logger.info("SahyogCity AI Service shutting down. Releasing model resources...")
    model_manager.unload_all()
    logger.info("AI service shutdown complete.")


def create_app() -> FastAPI:
    """
    Factory function to create and configure a FastAPI application instance.
    """
    app = FastAPI(
        title="SahyogCity AI Service",
        description=(
            "Advisory AI processing service for the SahyogCity civic issue management platform.\n\n"
            "**Phase 9B:** Local YOLOv8 Nano object detection on CPU.\n"
            "**Phase 9C:** Local CLIP ViT-B/32 visual embeddings and cosine similarity on CPU.\n"
            "**Phase 9D:** Local EasyOCR text extraction and optical character recognition on CPU.\n"
            "**Phase 9E:** Local Whisper speech-to-text audio transcription on CPU.\n"
            "**Phase 9F:** Local Sentence Transformers text embeddings and semantic similarity on CPU.\n"
            "**Phase 9G:** Explainable Priority Scoring & Recommendation Engine on CPU.\n\n"
            "**Security:** The browser must never call this service directly. "
            "Only the Node.js backend is an authorized caller."
        ),
        version="1.0.0-phase9g",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )

    # 1. Register global exception handlers
    register_exception_handlers(app)

    # 2. Mount root-level health & readiness endpoints
    app.include_router(health_v1.router, tags=["Health"])

    # 3. Mount versioned API routes under /api/v1
    app.include_router(api_v1_router)

    return app


app = create_app()
