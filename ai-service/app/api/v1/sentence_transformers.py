"""
SahyogCity AI Service — Sentence Transformers Text Embedding API Router

Endpoints:
- POST /api/v1/ai/sentence_transformers/embed
- POST /api/v1/sentence_transformers/embed
- POST /api/v1/ai/text/embed
- POST /api/v1/text/embed
- POST /api/v1/ai/sentence_transformers/similarity
- POST /api/v1/sentence_transformers/similarity
- POST /api/v1/ai/text/similarity
- POST /api/v1/text/similarity
"""

from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, status
from app.config import settings
from app.models.schemas import (
    TextEmbedRequest,
    TextEmbedResponse,
    TextSimilarityRequest,
    TextSimilarityResponse,
)
from app.services.model_manager import model_manager
from app.services.sentence_transformers_model import SentenceTransformersModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("api.sentence_transformers")
router = APIRouter()


@router.post(
    "/embed",
    response_model=TextEmbedResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate dense text embeddings",
    description="Generates L2-normalized 384-dimensional text embeddings for single or batch string inputs on CPU.",
)
async def generate_text_embeddings(
    payload: TextEmbedRequest,
) -> TextEmbedResponse:
    """
    Generates 384-dimensional vector embeddings for civic issue complaint text.
    """
    if payload.text is None and payload.texts is None:
        raise InvalidInputException("Either 'text' or 'texts' must be provided in request body.")

    if payload.text is not None and payload.texts is not None:
        raise InvalidInputException("Provide either 'text' (single) or 'texts' (batch), not both.")

    # Retrieve model instance
    try:
        model: SentenceTransformersModel = model_manager.get_model("sentence_transformers")
    except Exception:
        raise ModelNotLoadedException("sentence_transformers")

    if not model.is_ready():
        raise ModelNotLoadedException("sentence_transformers")

    # Generate embeddings
    embed_data, timing = model.embed_text(
        text=payload.text,
        texts=payload.texts,
        normalize=payload.normalize,
        truncate=payload.truncate,
    )

    model_meta = {
        "name": model.name,
        "architecture": model.metadata.get("architecture", "all-MiniLM-L6-v2"),
        "version": model.version or "all-MiniLM-L6-v2",
        "device": model.device,
        "target_phase": model.target_phase,
        "embedding_dimension": settings.sentence_transformers_embedding_dim,
        "max_seq_length": settings.sentence_transformers_max_seq_length,
    }

    return TextEmbedResponse(
        status="success",
        model=model_meta,
        data=embed_data,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.post(
    "/similarity",
    response_model=TextSimilarityResponse,
    status_code=status.HTTP_200_OK,
    summary="Compute semantic cosine similarity between two texts",
    description="Computes cosine similarity between two input texts and evaluates initial duplicate heuristic on CPU.",
)
async def compute_text_similarity(
    payload: TextSimilarityRequest,
) -> TextSimilarityResponse:
    """
    Computes semantic cosine similarity between text1 and text2.
    """
    if not payload.text1 or not payload.text1.strip():
        raise InvalidInputException("Field 'text1' cannot be empty or whitespace only.")

    if not payload.text2 or not payload.text2.strip():
        raise InvalidInputException("Field 'text2' cannot be empty or whitespace only.")

    threshold = payload.threshold if payload.threshold is not None else settings.sentence_transformers_default_threshold

    # Retrieve model instance
    try:
        model: SentenceTransformersModel = model_manager.get_model("sentence_transformers")
    except Exception:
        raise ModelNotLoadedException("sentence_transformers")

    if not model.is_ready():
        raise ModelNotLoadedException("sentence_transformers")

    # Compute similarity
    similarity_data, timing = model.compute_similarity(
        text1=payload.text1,
        text2=payload.text2,
        threshold=threshold,
    )

    model_meta = {
        "name": model.name,
        "architecture": model.metadata.get("architecture", "all-MiniLM-L6-v2"),
        "version": model.version or "all-MiniLM-L6-v2",
        "device": model.device,
        "target_phase": model.target_phase,
    }

    return TextSimilarityResponse(
        status="success",
        model=model_meta,
        data=similarity_data,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
