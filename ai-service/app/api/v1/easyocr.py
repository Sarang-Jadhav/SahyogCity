"""
SahyogCity AI Service — EasyOCR Text Extraction API Route

Provides local optical character recognition (OCR) on CPU:
POST /api/v1/ai/easyocr/extract
POST /api/v1/easyocr/extract (alias)

Security & Invariants:
- Strictly in-memory image decoding (zero persistent disk writes).
- MIME format validation (JPEG, PNG, WebP) and size limits (25MB).
- Returns structured text regions with bounding boxes, confidences, and summary metrics.
- Sanitized JSON responses without leaking stack traces or internal paths.
- Advisory only: Does not mutate PostgreSQL complaint records or workflow states.
"""

import io
from datetime import datetime, timezone
from typing import Optional, Tuple
from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status
from PIL import Image

from app.config import settings
from app.models.schemas import (
    ImageMetadata,
    OcrExtractData,
    OcrExtractResponse,
    OcrSummary,
    TextRegion,
)
from app.services.model_manager import model_manager
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("api.easyocr")

router = APIRouter(tags=["EasyOCR Text Extraction"])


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
    "/extract",
    response_model=OcrExtractResponse,
    summary="Extract text, bounding boxes, and confidences from an uploaded image",
    description=(
        "Performs local optical character recognition (OCR) on an uploaded civic evidence image using EasyOCR on CPU.\n\n"
        "- Processes images strictly in memory (zero permanent disk storage).\n"
        "- Extracts text, polygonal/rectangular bounding boxes, confidence scores, and summary telemetry."
    ),
)
async def extract_text(
    file: UploadFile = File(..., description="Image file (JPEG, PNG, or WEBP)"),
    min_confidence: float = Query(
        0.20,
        ge=0.0,
        le=1.0,
        description="Minimum confidence threshold (0.0 to 1.0) to include a detected text region",
    ),
    paragraph: bool = Query(
        False,
        description="Whether to combine detected lines into paragraph blocks",
    ),
) -> OcrExtractResponse:
    """
    Inference endpoint for single-image OCR text extraction.
    """
    # 1. Retrieve EasyOCR Model Instance from ModelManager
    easyocr_model = model_manager.get_model("easyocr")
    if not easyocr_model:
        raise ModelNotLoadedException("easyocr")

    if not easyocr_model.is_ready():
        logger.info("EasyOCR model not in memory. Triggering on-demand load...")
        try:
            easyocr_model.load()
        except Exception as err:
            logger.error(f"On-demand EasyOCR load failed: {str(err)}")
            raise ModelNotLoadedException("easyocr")

    # 2. Read image content into memory
    file_bytes = await file.read()
    filename = file.filename or "upload.jpg"

    # 3. Validate image integrity and dimensions
    detected_mime, width, height = _validate_image_content(file_bytes, file.content_type)

    # 4. Execute OCR Text Extraction
    full_text, regions, summary, image_meta, timing = easyocr_model.extract_text(
        image_input=file_bytes,
        filename=filename,
        min_confidence=min_confidence,
        paragraph=paragraph,
    )

    # 5. Build and return structured response
    return OcrExtractResponse(
        status="success",
        model={
            "name": easyocr_model.name,
            "architecture": "EasyOCR (CRAFT + ResNet/BiLSTM/CTC)",
            "version": easyocr_model.version,
            "device": easyocr_model.device,
            "target_phase": easyocr_model.target_phase,
        },
        image=image_meta,
        data=OcrExtractData(
            full_text=full_text,
            summary=summary,
            regions=regions,
        ),
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
