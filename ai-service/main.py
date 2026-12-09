"""
SahyogCity AI Service — Application Entrypoint

Exposes the configured FastAPI application instance for Uvicorn ASGI server.
Supports: uvicorn main:app --host 0.0.0.0 --port 8000
"""

from app.main import app, create_app

__all__ = ["app", "create_app"]

if __name__ == "__main__":
    import uvicorn
    from app.config import settings

    uvicorn.run(
        "main:app",
        host=settings.ai_service_host,
        port=settings.ai_service_port,
        log_level=settings.log_level.lower(),
        reload=(settings.environment == "development"),
    )
