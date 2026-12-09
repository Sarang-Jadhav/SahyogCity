"""
SahyogCity AI Service — Model Inspection Endpoints

Provides read-only queries to inspect registered local AI models, their status,
capabilities, and target implementation phases.
"""

from fastapi import APIRouter, Path
from app.models.schemas import ModelInfoResponse, ModelListResponse
from app.services.model_manager import model_manager

router = APIRouter(prefix="/models", tags=["Models"])


@router.get(
    "",
    response_model=ModelListResponse,
    summary="List all registered AI models",
    description="Returns metadata and current status for all registered local AI models in SahyogCity.",
)
async def list_models() -> ModelListResponse:
    """Lists all registered models."""
    models = model_manager.list_models()
    return ModelListResponse(
        status="success",
        total=len(models),
        data=models,
    )


@router.get(
    "/{model_name}",
    response_model=ModelInfoResponse,
    summary="Get metadata for a specific AI model",
    description="Returns metadata, lifecycle status, and configuration for a specified registered model.",
)
async def get_model_info(
    model_name: str = Path(..., description="Unique name identifier of the model (e.g. yolo, clip, whisper)", min_length=1, max_length=50)
) -> ModelInfoResponse:
    """Retrieves metadata and status for a single model."""
    meta = model_manager.get_model_metadata(model_name)
    return ModelInfoResponse(
        status="success",
        data=meta,
    )
