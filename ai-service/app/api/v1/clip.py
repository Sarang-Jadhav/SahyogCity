"""
SahyogCity AI Service — CLIP Visual Embedding & Similarity API Route

Provides local CLIP ViT-B/32 image embedding and visual cosine similarity:
POST /api/v1/ai/clip/embed
POST /api/v1/ai/clip/similarity
POST /api/v1/clip/embed (alias)
POST /api/v1/clip/similarity (alias)

Security & Invariants:
- Strictly in-memory image decoding (zero persistent disk writes).
- MIME format validation (JPEG, PNG, WebP) and size limits (25MB).
- Normalized 512-dimensional vector output.
- Cosine visual similarity computation in range [-1.0, 1.0].
- Sanitized JSON responses without leaking stack traces or internal paths.
"""

import io
from datetime import datetime, timezone
from typing import Optional, Tuple
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from PIL import Image

from app.config import settings
from app.models.schemas import (
    ClipEmbedData,
    ClipEmbedResponse,
    ClipSimilarityData,
    ClipSimilarityResponse,
    ImageMetadata,
)
from app.services.model_manager import model_manager
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("api.clip")

router = APIRouter(tags=["CLIP Visual Similarity"])


def _validate_image_content(file_bytes: bytes, declared_mime: Optional[str]) -> Tuple[str, int, int]:
    """
    Validates image binary content in memory, ensures it is decodable,
    and returns (detected_mime, width, height).
    """
    if not file_bytes or len(file_bytes) == 0:
        raise InvalidInputException("Image payload is empty.")

    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(file_bytes) > max_bytes:
        raise InvalidInputException(
            f"Image payload size ({len(file_bytes)} bytes) exceeds maximum permitted limit of {settings.max_upload_size_mb} MB.",
            details={"max_size_bytes": max_bytes, "provided_bytes": len(file_bytes)},
        )

    try:
        # Open in-memory without writing to disk
        with Image.open(io.BytesIO(file_bytes)) as img:
            img_format = img.format.lower() if img.format else "unknown"
            width, height = img.size

            if img_format not in ["jpeg", "jpg", "png", "webp"]:
                raise InvalidInputException(
                    f"Unsupported image format: '{img_format}'. Supported formats: JPEG, PNG, WEBP."
                )

            detected_mime = f"image/{'jpeg' if img_format in ['jpeg', 'jpg'] else img_format}"
            return detected_mime, width, height
    except InvalidInputException:
        raise
    except Exception as err:
        raise InvalidInputException(f"Invalid or corrupted image content: {str(err)}")


@router.post(
    "/embed",
    response_model=ClipEmbedResponse,
    summary="Generate normalized 512-dimensional CLIP image embedding",
    description=(
        "Extracts dense visual feature embeddings from an uploaded civic evidence image using local CLIP ViT-B/32 on CPU.\n\n"
        "- Processes images strictly in memory (zero permanent disk storage).\n"
        "- Returns an L2-normalized 512-dimensional embedding vector."
    ),
)
async def generate_embedding(
    file: UploadFile = File(..., description="Image file (JPEG, PNG, or WEBP)"),
) -> ClipEmbedResponse:
    """
    Inference endpoint for single-image CLIP embedding generation.
    """
    # 1. Retrieve CLIP Model Instance from ModelManager
    clip_model = model_manager.get_model("clip")
    if not clip_model:
        raise ModelNotLoadedException("clip")

    if not clip_model.is_ready():
        logger.info("CLIP model not in memory. Triggering on-demand load...")
        try:
            clip_model.load()
        except Exception as err:
            logger.error(f"On-demand CLIP load failed: {str(err)}")
            raise ModelNotLoadedException("clip")

    # 2. Read image content into memory
    file_bytes = await file.read()
    filename = file.filename or "upload.jpg"

    # 3. Validate image integrity and dimensions
    detected_mime, width, height = _validate_image_content(file_bytes, file.content_type)

    # 4. Generate Embedding Vector
    embedding_vector, image_meta, timing = clip_model.get_image_embedding(
        image_input=file_bytes,
        filename=filename,
    )

    # 5. Build and return structured response
    return ClipEmbedResponse(
        status="success",
        model={
            "name": clip_model.name,
            "architecture": "CLIP ViT-B/32",
            "version": clip_model.version,
            "device": clip_model.device,
            "target_phase": clip_model.target_phase,
        },
        image=image_meta,
        data=ClipEmbedData(
            dimension=len(embedding_vector),
            embedding=embedding_vector,
            is_normalized=True,
            norm=1.0,
        ),
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.post(
    "/similarity",
    response_model=ClipSimilarityResponse,
    summary="Compute visual cosine similarity between two uploaded images",
    description=(
        "Computes visual cosine similarity between two uploaded civic evidence images using local CLIP ViT-B/32 on CPU.\n\n"
        "- Processes both images strictly in memory (zero permanent disk storage).\n"
        "- Supports 'file1'/'file2' or 'image1'/'image2' multipart field names.\n"
        "- Returns a cosine similarity score in the range [-1.0, 1.0]."
    ),
)
async def compute_similarity(
    file1: Optional[UploadFile] = File(None, description="First image file (JPEG, PNG, or WEBP)"),
    file2: Optional[UploadFile] = File(None, description="Second image file (JPEG, PNG, or WEBP)"),
    image1: Optional[UploadFile] = File(None, description="First image file alias"),
    image2: Optional[UploadFile] = File(None, description="Second image file alias"),
) -> ClipSimilarityResponse:
    """
    Inference endpoint for pairwise visual cosine similarity comparison.
    """
    primary_file1 = file1 or image1
    primary_file2 = file2 or image2

    if not primary_file1 or not primary_file2:
        raise InvalidInputException("Both first and second image files are required ('file1'/'file2' or 'image1'/'image2').")

    # 1. Retrieve CLIP Model Instance from ModelManager
    clip_model = model_manager.get_model("clip")
    if not clip_model:
        raise ModelNotLoadedException("clip")

    if not clip_model.is_ready():
        logger.info("CLIP model not in memory. Triggering on-demand load...")
        try:
            clip_model.load()
        except Exception as err:
            logger.error(f"On-demand CLIP load failed: {str(err)}")
            raise ModelNotLoadedException("clip")

    # 2. Read image contents into memory
    bytes1 = await primary_file1.read()
    bytes2 = await primary_file2.read()
    filename1 = primary_file1.filename or "image1.jpg"
    filename2 = primary_file2.filename or "image2.jpg"

    # 3. Validate image integrity
    _validate_image_content(bytes1, primary_file1.content_type)
    _validate_image_content(bytes2, primary_file2.content_type)

    # 4. Compute Pairwise Cosine Similarity
    similarity_score, meta1, meta2, timing = clip_model.compute_similarity(
        image1_input=bytes1,
        image2_input=bytes2,
        filename1=filename1,
        filename2=filename2,
    )

    # Normalize similarity score to percentage [0.0, 100.0]%
    # For positive cosine range [0, 1], percentage = score * 100
    similarity_percent = round(max(0.0, min(100.0, ((similarity_score + 1.0) / 2.0) * 100.0 if similarity_score < 0 else similarity_score * 100.0)), 2)
    is_probable_duplicate = similarity_score >= 0.90

    # 5. Build and return structured response
    return ClipSimilarityResponse(
        status="success",
        model={
            "name": clip_model.name,
            "architecture": "CLIP ViT-B/32",
            "version": clip_model.version,
            "device": clip_model.device,
            "target_phase": clip_model.target_phase,
        },
        data=ClipSimilarityData(
            similarity_score=similarity_score,
            similarity_percent=similarity_percent,
            is_probable_duplicate=is_probable_duplicate,
            metric="cosine",
            image1=meta1,
            image2=meta2,
        ),
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
