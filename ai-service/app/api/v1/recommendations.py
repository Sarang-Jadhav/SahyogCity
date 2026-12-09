"""
SahyogCity AI Service — Recommendation & Priority Scoring API Router

Endpoints:
- POST /api/v1/ai/recommend
- POST /api/v1/recommend
- POST /api/v1/ai/priority/score
- POST /api/v1/priority/score
- POST /api/v1/ai/scoring/priority
"""

import time
from datetime import datetime, timezone
from fastapi import APIRouter, File, Form, Request, UploadFile, status
import json
from typing import Optional, List
from app.models.schemas import (
    RecommendationRequest,
    RecommendationResponse,
    PriorityScoreRequest,
    PriorityScoreResponse,
)
from app.services.recommendation_engine import recommendation_engine
from app.utils.exceptions import InvalidInputException
from app.utils.logging import get_logger

logger = get_logger("api.recommendations")
router = APIRouter()


@router.post(
    "/recommend",
    response_model=RecommendationResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate multimodal complaint recommendations",
    description=(
        "Generates advisory municipal department routing, explainable priority scoring, "
        "and severity/category recommendations from multimodal complaint inputs. "
        "Outputs are strictly advisory (is_recommendation=True)."
    ),
)
async def generate_recommendation_endpoint(
    request: Request,
):
    """
    Generates comprehensive advisory recommendation for a civic complaint.
    Supports application/json and multipart/form-data (metadata part + optional media streams).
    """
    content_type = request.headers.get("content-type", "")
    
    if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
        try:
            form = await request.form()
            meta_field = form.get("metadata")
            if meta_field:
                if hasattr(meta_field, "read"):
                    raw_b = await meta_field.read()
                    meta_str = raw_b.decode("utf-8") if isinstance(raw_b, bytes) else str(raw_b)
                else:
                    meta_str = str(meta_field)
            else:
                meta_str = "{}"
            
            meta_dict = json.loads(meta_str) if isinstance(meta_str, str) else (meta_str or {})
            payload = RecommendationRequest(**meta_dict)
        except InvalidInputException:
            raise
        except Exception as p_err:
            raise InvalidInputException(f"Invalid metadata in multipart request: {str(p_err)}")
    else:
        try:
            body = await request.json()
            payload = RecommendationRequest(**body)
        except InvalidInputException:
            raise
        except Exception as p_err:
            raise InvalidInputException(f"Invalid JSON request body: {str(p_err)}")


    # 1. Validation
    if payload.title and len(payload.title) > 200:
        raise InvalidInputException("title exceeds maximum character limit of 200.")

    if payload.description and len(payload.description) > 4096:
        raise InvalidInputException("description exceeds maximum character limit of 4096.")

    if payload.extracted_ocr_text and len(payload.extracted_ocr_text) > 4096:
        raise InvalidInputException("extracted_ocr_text exceeds maximum character limit of 4096.")

    if payload.transcribed_audio_text and len(payload.transcribed_audio_text) > 4096:
        raise InvalidInputException("transcribed_audio_text exceeds maximum character limit of 4096.")

    if payload.citizen_severity:
        sev_clean = payload.citizen_severity.strip().upper()
        if sev_clean not in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]:
            raise InvalidInputException(
                f"Invalid citizen_severity '{payload.citizen_severity}'. Must be one of: LOW, MEDIUM, HIGH, CRITICAL."
            )

    if payload.cluster_count < 0:
        raise InvalidInputException("cluster_count must be a non-negative integer.")

    # 2. Execution
    try:
        data, timing = recommendation_engine.generate_recommendation(payload)
    except Exception as err:
        logger.error(f"Error generating recommendation: {str(err)}", exc_info=True)
        raise InvalidInputException(f"Failed to process recommendation request: {str(err)}")

    return RecommendationResponse(
        status="success",
        is_recommendation=True,
        requires_authority_confirmation=True,
        data=data,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.post(
    "/priority/score",
    response_model=PriorityScoreResponse,
    status_code=status.HTTP_200_OK,
    summary="Compute explainable priority score",
    description=(
        "Computes a deterministic 0-100 priority score with itemized factor breakdown and "
        "human-readable explanations using authoritative Option A formula. "
        "Outputs are strictly advisory (is_recommendation=True)."
    ),
)
@router.post(
    "/scoring/priority",
    response_model=PriorityScoreResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
)
async def compute_priority_score_endpoint(
    payload: PriorityScoreRequest,
) -> PriorityScoreResponse:
    """
    Computes explainable priority score from severity, category, context, and evidence.
    """
    t_start = time.perf_counter()

    # 1. Validation
    if not payload.severity or not payload.severity.strip():
        raise InvalidInputException("severity is required (LOW, MEDIUM, HIGH, CRITICAL).")

    sev_clean = payload.severity.strip().upper()
    if sev_clean not in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]:
        raise InvalidInputException(
            f"Invalid severity '{payload.severity}'. Must be one of: LOW, MEDIUM, HIGH, CRITICAL."
        )

    if payload.cluster_count < 0:
        raise InvalidInputException("cluster_count must be a non-negative integer.")

    if payload.text and len(payload.text) > 4096:
        raise InvalidInputException("text exceeds maximum character limit of 4096.")

    # 2. Execution
    priority_data = recommendation_engine.score_priority(
        severity=sev_clean,
        category_name=payload.category_name,
        text=payload.text,
        cluster_count=payload.cluster_count,
        is_sensitive_zone=payload.is_sensitive_zone,
        has_strong_evidence=payload.has_strong_evidence,
    )

    t_total = time.perf_counter() - t_start
    timing = {
        "scoring_ms": round(t_total * 1000, 2),
        "total_ms": round(t_total * 1000, 2),
    }

    return PriorityScoreResponse(
        status="success",
        is_recommendation=True,
        requires_authority_confirmation=True,
        data=priority_data,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
