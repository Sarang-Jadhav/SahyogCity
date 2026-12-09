"""
SahyogCity AI Service — YOLO Image Analysis API Route

Provides local YOLOv8 object detection on uploaded municipal evidence images:
POST /api/v1/ai/yolo/analyze
POST /api/v1/yolo/analyze

Security & Constraints:
- In-memory processing via io.BytesIO and PIL.Image.
- Zero permanent filesystem storage of uploaded images.
- Strict MIME type and payload size validation.
- Sanitized JSON response without leaking internal paths or stack traces.
"""

import io
from datetime import datetime, timezone
from typing import Optional, Tuple
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from PIL import Image

from app.config import settings
from app.models.schemas import (
    ImageMetadata,
    YoloAnalysisResponse,
)
from app.services.model_manager import model_manager
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("api.yolo")

router = APIRouter(tags=["YOLO Analysis"])

# Supported MIME formats for image detection
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"],
}


def _validate_image_content(file_bytes: bytes, declared_mime: Optional[str]) -> Tuple[str, int, int]:
    """
    Validates image binary content, ensures it is a valid decodable image,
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
    "/analyze",
    response_model=YoloAnalysisResponse,
    summary="Run YOLO object detection on an uploaded image",
    description=(
        "Performs local YOLOv8 Nano object detection on uploaded image evidence.\n\n"
        "- Processes images strictly in memory (zero permanent disk storage).\n"
        "- Returns structured bounding boxes, confidence scores, and detection counts."
    ),
)
async def analyze_image(
    file: UploadFile = File(..., description="Image file (JPEG, PNG, or WEBP)"),
    confidence_threshold: Optional[float] = Query(
        default=None,
        ge=0.01,
        le=1.0,
        description="Confidence threshold for bounding boxes (default: 0.25)",
    ),
    iou_threshold: Optional[float] = Query(
        default=None,
        ge=0.01,
        le=1.0,
        description="Intersection-Over-Union (IoU) threshold for NMS (default: 0.45)",
    ),
    max_detections: int = Query(
        default=100,
        ge=1,
        le=500,
        description="Maximum number of detected objects to return",
    ),
) -> YoloAnalysisResponse:
    """
    Inference endpoint for local YOLO object detection.
    """
    # 1. Retrieve YOLO Model Instance from ModelManager
    yolo_model = model_manager.get_model("yolo")
    if not yolo_model:
        raise ModelNotLoadedException("yolo")

    if not yolo_model.is_ready():
        # Lazy load on first request if auto_load didn't run
        logger.info("YOLO model not in memory. Triggering on-demand load...")
        try:
            yolo_model.load()
        except Exception as err:
            logger.error(f"On-demand YOLO load failed: {str(err)}")
            raise ModelNotLoadedException("yolo")

    # 2. Read image content into memory
    file_bytes = await file.read()
    filename = file.filename or "upload.jpg"

    # 3. Validate image integrity and dimensions
    detected_mime, width, height = _validate_image_content(file_bytes, file.content_type)

    # 4. Execute Inference
    conf = confidence_threshold if confidence_threshold is not None else settings.yolo_default_conf
    iou = iou_threshold if iou_threshold is not None else settings.yolo_default_iou

    detections, summary, timing = yolo_model.predict(
        image_input=file_bytes,
        conf_threshold=conf,
        iou_threshold=iou,
        max_detections=max_detections,
    )

    # 5. Build and return structured response
    image_meta = ImageMetadata(
        filename=filename,
        content_type=detected_mime,
        width=width,
        height=height,
        size_bytes=len(file_bytes),
    )

    return YoloAnalysisResponse(
        status="success",
        model={
            "name": yolo_model.name,
            "architecture": "YOLOv8 Nano",
            "version": yolo_model.version,
            "device": yolo_model.device,
            "target_phase": yolo_model.target_phase,
        },
        image=image_meta,
        parameters={
            "confidence_threshold": conf,
            "iou_threshold": iou,
            "max_detections": max_detections,
        },
        summary=summary,
        detections=detections,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
