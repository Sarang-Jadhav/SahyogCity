"""
SahyogCity AI Service — Whisper Audio Transcription API Route

Provides local speech-to-text audio transcription on CPU:
POST /api/v1/ai/whisper/transcribe
POST /api/v1/whisper/transcribe (alias)

Security & Invariants:
- Uploaded audio processed strictly via ephemeral /tmp files with guaranteed deletion in finally blocks.
- Never permanently persists complaint audio files or stores them under /app/models.
- Validates audio MIME format and payload size limits (25MB).
- Returns factual Whisper metrics (language_probability, avg_logprob, no_speech_prob) without fabricated confidence scores.
- Sanitized JSON responses without leaking internal server stack traces.
- Advisory only: Does not mutate PostgreSQL complaint records, categories, priorities, or assignments.
"""

import os
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status

from app.config import settings
from app.models.schemas import (
    AudioMetadata,
    WhisperSegment,
    WhisperTranscribeData,
    WhisperTranscribeResponse,
)
from app.services.model_manager import model_manager
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("api.whisper")

router = APIRouter(tags=["Whisper Audio Transcription"])

ALLOWED_AUDIO_EXTENSIONS = {
    ".wav",
    ".mp3",
    ".m4a",
    ".aac",
    ".ogg",
    ".opus",
    ".webm",
    ".flac",
}

ALLOWED_AUDIO_MIMES = {
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/mp4",
    "audio/ogg",
    "audio/opus",
    "audio/vorbis",
    "audio/webm",
    "audio/flac",
    "audio/x-flac",
    "video/webm",
    "video/ogg",
    "application/octet-stream",  # often sent by generic http clients for raw audio
}


def _validate_audio_payload(file_bytes: bytes, filename: str, declared_mime: Optional[str]) -> str:
    """
    Validates audio binary payload size and MIME / file extension.
    Returns normalized content type.
    """
    if not file_bytes or len(file_bytes) == 0:
        raise InvalidInputException("Uploaded audio file is empty (0 bytes).")

    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(file_bytes) > max_bytes:
        raise InvalidInputException(
            f"Audio payload size ({len(file_bytes)} bytes) exceeds maximum permitted limit of {settings.max_upload_size_mb} MB.",
            details={"max_size_bytes": max_bytes, "provided_bytes": len(file_bytes)},
        )

    # Check extension and MIME
    ext = os.path.splitext(filename)[1].lower() if filename else ""
    mime = (declared_mime or "").lower().split(";")[0].strip()

    is_valid_ext = ext in ALLOWED_AUDIO_EXTENSIONS
    is_valid_mime = mime in ALLOWED_AUDIO_MIMES

    if not is_valid_ext and not is_valid_mime:
        raise InvalidInputException(
            f"Unsupported audio format: '{ext or mime}'. Supported formats: WAV, MP3, M4A, AAC, OGG, OPUS, WEBM, FLAC."
        )

    return mime if is_valid_mime and mime != "application/octet-stream" else (f"audio/{ext.lstrip('.')}" if ext else "audio/wav")


@router.post(
    "/transcribe",
    response_model=WhisperTranscribeResponse,
    summary="Transcribe speech from an uploaded audio file using local Whisper on CPU",
    description=(
        "Transcribes speech from citizen voice notes or recorded complaint audio using OpenAI Whisper on CPU.\n\n"
        "- Processes audio using ephemeral isolated temporary files with guaranteed deletion.\n"
        "- Exposes factual Whisper metrics (language_probability, avg_logprob, no_speech_prob).\n"
        "- Supports WAV, MP3, M4A, OGG, WebM, and FLAC audio formats up to 25 MB."
    ),
)
async def transcribe_audio(
    file: UploadFile = File(..., description="Audio file (WAV, MP3, M4A, OGG, WebM, FLAC)"),
    language: Optional[str] = Query(
        None,
        description="Optional ISO 639-1 language code (e.g. 'en', 'hi'); None enables automatic language detection",
    ),
    task: str = Query(
        "transcribe",
        pattern="^(transcribe|translate)$",
        description="Whisper task: 'transcribe' (speech-to-text) or 'translate' (transcribe and translate into English)",
    ),
    temperature: float = Query(
        0.0,
        ge=0.0,
        le=1.0,
        description="Decoding temperature (0.0 for deterministic greedy search)",
    ),
) -> WhisperTranscribeResponse:
    """
    Inference endpoint for speech-to-text audio transcription.
    """
    # 1. Retrieve Whisper Model Instance from ModelManager
    whisper_model = model_manager.get_model("whisper")
    if not whisper_model:
        raise ModelNotLoadedException("whisper")

    if not whisper_model.is_ready():
        logger.info("Whisper model not in memory. Triggering on-demand load...")
        try:
            whisper_model.load()
        except Exception as err:
            logger.error(f"On-demand Whisper load failed: {str(err)}")
            raise ModelNotLoadedException("whisper")

    # 2. Read audio content into memory
    file_bytes = await file.read()
    filename = file.filename or "audio.wav"

    # 3. Validate audio payload
    content_type = _validate_audio_payload(file_bytes, filename, file.content_type)

    # 4. Execute Transcription
    transcribe_data, audio_meta, timing = whisper_model.transcribe(
        audio_bytes=file_bytes,
        filename=filename,
        content_type=content_type,
        language=language,
        task=task,
        temperature=temperature,
    )

    # 5. Build and return structured response
    return WhisperTranscribeResponse(
        status="success",
        model={
            "name": whisper_model.name,
            "architecture": "OpenAI Whisper",
            "version": whisper_model.version,
            "device": whisper_model.device,
            "target_phase": whisper_model.target_phase,
        },
        audio=audio_meta,
        parameters={
            "language": language,
            "task": task,
            "temperature": temperature,
            "device": whisper_model.device,
        },
        data=transcribe_data,
        timing_ms=timing,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
