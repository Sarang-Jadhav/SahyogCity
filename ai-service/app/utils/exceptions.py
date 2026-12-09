"""
SahyogCity AI Service — Custom Exceptions & Global Exception Handlers

Provides structured application exception classes and FastAPI exception handlers
to return standardized JSON error envelopes without leaking sensitive internal details
or stack traces to callers.
"""

from typing import Any, Optional, Dict
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from app.utils.logging import get_logger

logger = get_logger("exceptions")


class AIServiceException(Exception):
    """Base exception for all domain-specific AI service errors."""

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        error_code: str = "AI_SERVICE_ERROR",
        details: Optional[Any] = None,
    ):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class ModelNotFoundException(AIServiceException):
    """Raised when a requested model is not found in the registry."""

    def __init__(self, model_name: str):
        super().__init__(
            message=f"Model '{model_name}' is not registered in the AI service.",
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="MODEL_NOT_FOUND",
            details={"model_name": model_name},
        )


class ModelNotLoadedException(AIServiceException):
    """Raised when inference is requested on a model that is registered but not loaded."""

    def __init__(self, model_name: str):
        super().__init__(
            message=f"Model '{model_name}' is registered but currently not loaded.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_code="MODEL_NOT_LOADED",
            details={"model_name": model_name},
        )


class ModelRegistrationException(AIServiceException):
    """Raised when an error occurs during model registration."""

    def __init__(self, message: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(
            message=message,
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="MODEL_REGISTRATION_ERROR",
            details=details,
        )


class InvalidInputException(AIServiceException):
    """Raised when an inference input payload fails domain-level validation."""

    def __init__(self, message: str, details: Optional[Any] = None):
        super().__init__(
            message=message,
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="INVALID_INPUT",
            details=details,
        )


def register_exception_handlers(app: FastAPI) -> None:
    """
    Registers global exception handlers on the FastAPI application instance.
    """

    @app.exception_handler(AIServiceException)
    async def ai_service_exception_handler(request: Request, exc: AIServiceException):
        logger.warning(f"Domain exception on {request.method} {request.url.path}: [{exc.error_code}] {exc.message}")
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "status": "error",
                "error": exc.error_code,
                "message": exc.message,
                "details": exc.details,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        # Format Pydantic validation errors cleanly
        clean_errors = []
        for error in exc.errors():
            loc = " -> ".join(str(l) for l in error.get("loc", []))
            clean_errors.append({
                "field": loc,
                "message": error.get("msg", "Validation error"),
                "type": error.get("type", "value_error"),
            })

        logger.info(f"Validation error on {request.method} {request.url.path}: {clean_errors}")
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "status": "error",
                "error": "VALIDATION_ERROR",
                "message": "The request payload failed validation.",
                "details": clean_errors,
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        logger.info(f"HTTP {exc.status_code} on {request.method} {request.url.path}: {exc.detail}")
        error_code = "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR"
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "status": "error",
                "error": error_code,
                "message": str(exc.detail),
                "details": None,
            },
        )

    @app.exception_handler(Exception)
    async def generic_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled server error on {request.method} {request.url.path}: {str(exc)}", exc_info=True)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "status": "error",
                "error": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected error occurred while processing the request.",
                "details": None,
            },
        )
