"""
SahyogCity AI Service — Whisper Model Wrapper

Implements BaseAIModel for local Whisper speech-to-text audio transcription on CPU.
Uses OpenAI Whisper 'base' (~145MB) for ₹0 open-source civic complaint audio transcription.
"""

import gc
import os
import tempfile
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

import whisper

from app.config import settings
from app.models.schemas import (
    AudioMetadata,
    InferenceTiming,
    ModelMetadata,
    ModelStatusEnum,
    ModelTypeEnum,
    WhisperSegment,
    WhisperTranscribeData,
)
from app.services.base_model import BaseAIModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("models.whisper")


class WhisperModel(BaseAIModel):
    """
    Local Whisper 'base' model wrapper for transcribing civic complaint audio recordings
    on CPU with factual metric reporting and ephemeral /tmp audio processing.
    """

    def __init__(
        self,
        model_name: Optional[str] = None,
        weights_path: Optional[str] = None,
        device: str = "cpu",
    ):
        super().__init__(
            name="whisper",
            model_type=ModelTypeEnum.AUDIO_TRANSCRIPTION,
            description="Local speech-to-text audio complaint transcription using OpenAI Whisper on CPU.",
            target_phase="Phase 9E",
            device=device,
            version=model_name or settings.whisper_model_name,
            metadata={
                "architecture": "Whisper",
                "model_name": model_name or settings.whisper_model_name,
                "weights_path": weights_path or settings.whisper_model_path,
                "sample_rate_hz": 16000,
                "device": device,
            },
        )
        self.model_name = model_name or settings.whisper_model_name
        self.weights_path = weights_path or settings.whisper_model_path

    def load(self) -> None:
        """
        Loads Whisper model weights into CPU memory from the persistent model volume.
        Verifies persistent storage directory and downloads base.pt if not cached.
        """
        self.status = ModelStatusEnum.LOADING
        t_start = time.perf_counter()
        logger.info(
            f"Loading Whisper model '{self.model_name}' into {self.weights_path} [device={self.device}]..."
        )

        try:
            os.makedirs(self.weights_path, exist_ok=True)

            # Load Whisper model onto CPU (fp16=False for CPU inference)
            self._model_instance = whisper.load_model(
                name=self.model_name,
                device=self.device,
                download_root=self.weights_path,
            )

            self.status = ModelStatusEnum.READY
            load_duration_ms = (time.perf_counter() - t_start) * 1000
            logger.info(
                f"Whisper model '{self.model_name}' loaded successfully in {load_duration_ms:.2f} ms!"
            )

        except Exception as err:
            self.status = ModelStatusEnum.FAILED
            logger.error(f"Failed to load Whisper model: {str(err)}", exc_info=True)
            raise

    def unload(self) -> None:
        """
        Unloads Whisper model weights from memory and invokes garbage collection.
        """
        logger.info("Unloading Whisper model from memory...")
        self._model_instance = None
        self.status = ModelStatusEnum.NOT_LOADED
        gc.collect()
        logger.info("Whisper model unloaded.")

    def predict(self, input_data: Any, **kwargs) -> Any:
        """
        Standard predict interface fulfilling BaseAIModel abstract contract.
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)
        return self.transcribe(input_data, **kwargs)

    def transcribe(
        self,
        audio_bytes: bytes,
        filename: str = "audio.wav",
        content_type: str = "audio/wav",
        language: Optional[str] = None,
        task: str = "transcribe",
        temperature: float = 0.0,
    ) -> Tuple[WhisperTranscribeData, AudioMetadata, InferenceTiming]:
        """
        Transcribes uploaded audio bytes on CPU using ephemeral /tmp storage with guaranteed cleanup.

        :param audio_bytes: Raw audio byte stream.
        :param filename: Original uploaded filename.
        :param content_type: Detected MIME content type.
        :param language: Optional ISO 639-1 language code (e.g. 'en', 'hi'); None enables auto-detection.
        :param task: 'transcribe' or 'translate'.
        :param temperature: Decoding temperature (0.0 for deterministic greedy decoding).
        :return: Tuple of (WhisperTranscribeData, AudioMetadata, InferenceTiming).
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        if not audio_bytes or len(audio_bytes) == 0:
            raise InvalidInputException("Uploaded audio file is empty (0 bytes).")

        t_total_start = time.perf_counter()

        # Determine safe file extension for temporary file
        ext = os.path.splitext(filename)[1].lower()
        if not ext or ext not in [".wav", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".webm", ".flac"]:
            if "wav" in content_type:
                ext = ".wav"
            elif "mpeg" in content_type or "mp3" in content_type:
                ext = ".mp3"
            elif "ogg" in content_type or "opus" in content_type:
                ext = ".ogg"
            elif "webm" in content_type:
                ext = ".webm"
            elif "m4a" in content_type or "mp4" in content_type or "aac" in content_type:
                ext = ".m4a"
            else:
                ext = ".wav"

        # Write to ephemeral /tmp path
        temp_filename = f"sahyogcity_whisper_{uuid.uuid4().hex}{ext}"
        temp_file_path = os.path.join(tempfile.gettempdir(), temp_filename)

        t_prep_start = time.perf_counter()
        with open(temp_file_path, "wb") as f:
            f.write(audio_bytes)
        prep_ms = (time.perf_counter() - t_prep_start) * 1000

        try:
            t_inf_start = time.perf_counter()

            # Execute transcription with fp16=False on CPU
            transcribe_kwargs: Dict[str, Any] = {
                "audio": temp_file_path,
                "task": task or "transcribe",
                "temperature": temperature if temperature is not None else 0.0,
                "fp16": False,
            }

            if language:
                transcribe_kwargs["language"] = language.strip().lower()

            try:
                result = self._model_instance.transcribe(**transcribe_kwargs)
            except Exception as err:
                logger.error(f"FFmpeg / Whisper audio transcription failed: {str(err)}")
                raise InvalidInputException(
                    f"Audio decoding failed. The uploaded file is corrupted or not a valid audio format: {str(err)}"
                )

            inf_ms = (time.perf_counter() - t_inf_start) * 1000

            t_post_start = time.perf_counter()

            raw_text = (result.get("text") or "").strip()
            detected_lang = result.get("language") or (language if language else "en")

            # Extract raw segments and factual metrics
            raw_segments = result.get("segments") or []
            segments: List[WhisperSegment] = []
            duration_sec = 0.0

            for idx, seg in enumerate(raw_segments):
                seg_id = seg.get("id", idx)
                start_t = float(seg.get("start", 0.0))
                end_t = float(seg.get("end", 0.0))
                seg_text = (seg.get("text") or "").strip()
                avg_logprob = float(seg.get("avg_logprob", 0.0))
                no_speech_prob = float(seg.get("no_speech_prob", 0.0))

                if end_t > duration_sec:
                    duration_sec = end_t

                segments.append(
                    WhisperSegment(
                        id=seg_id,
                        start=round(start_t, 2),
                        end=round(end_t, 2),
                        text=seg_text,
                        avg_logprob=round(avg_logprob, 4),
                        no_speech_prob=round(no_speech_prob, 4),
                    )
                )

            words = raw_text.split()
            word_count = len(words)

            # Extract language probability if available from detection
            lang_prob = None
            if "language_probability" in result:
                lang_prob = round(float(result["language_probability"]), 4)

            transcribe_data = WhisperTranscribeData(
                text=raw_text,
                language=detected_lang,
                language_probability=lang_prob,
                segments=segments,
                word_count=word_count,
            )

            audio_meta = AudioMetadata(
                filename=filename,
                content_type=content_type,
                size_bytes=len(audio_bytes),
                duration_seconds=round(duration_sec, 2) if duration_sec > 0 else None,
            )

            t_post_end = time.perf_counter()
            post_ms = (t_post_end - t_post_start) * 1000
            total_ms = (t_post_end - t_total_start) * 1000

            timing = InferenceTiming(
                preprocess_ms=round(prep_ms, 2),
                inference_ms=round(inf_ms, 2),
                postprocess_ms=round(post_ms, 2),
                total_ms=round(total_ms, 2),
            )

            return transcribe_data, audio_meta, timing

        finally:
            # Guaranteed cleanup of ephemeral audio in /tmp
            if os.path.exists(temp_file_path):
                try:
                    os.unlink(temp_file_path)
                except Exception as cleanup_err:
                    logger.warning(f"Failed to delete ephemeral audio file {temp_file_path}: {str(cleanup_err)}")
