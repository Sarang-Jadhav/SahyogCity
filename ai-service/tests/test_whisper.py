"""
SahyogCity AI Service — Unit Tests for Phase 9E Whisper Audio Transcription

Tests local Whisper speech-to-text audio transcription on CPU:
- Whisper model lifecycle and readiness hooks
- Speech-to-text inference on synthesized audio
- Primary route and alias route consistency
- Factual metric preservation (language_probability, avg_logprob, no_speech_prob)
- Ephemeral /tmp file deletion and cleanup verification
- Input validation (empty file, corrupted bytes, invalid MIME)
"""

import glob
import io
import math
import os
import struct
import tempfile
import wave
import pytest
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def create_synthetic_wav_bytes(duration_sec: float = 1.0, sample_rate: int = 16000, freq_hz: float = 440.0) -> bytes:
    """
    Generates deterministic in-memory WAV audio bytes (16-bit mono PCM, 16kHz).
    Zero external files or network calls required.
    """
    buffer = io.BytesIO()
    num_samples = int(duration_sec * sample_rate)
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)  # Mono
        wav_file.setsampwidth(2)  # 16-bit
        wav_file.setframerate(sample_rate)
        
        # Generate simple sine wave tone
        samples = []
        for i in range(num_samples):
            t = float(i) / sample_rate
            value = int(16000.0 * math.sin(2.0 * math.pi * freq_hz * t))
            samples.append(struct.pack("<h", value))
        
        wav_file.writeframes(b"".join(samples))
    
    return buffer.getvalue()


def test_whisper_model_registration_and_readiness():
    """Verifies that Whisper is registered in ModelManager with AUDIO_TRANSCRIPTION type."""
    response = client.get("/api/v1/models/whisper")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "success"
    assert payload["data"]["name"] == "whisper"
    assert payload["data"]["model_type"] == "audio_transcription"
    assert payload["data"]["target_phase"] == "Phase 9E"
    assert payload["data"]["device"] == "cpu"
    assert payload["data"]["version"] == "base"
    assert payload["data"]["is_loaded"] is True


def test_whisper_transcribe_valid_wav():
    """Tests speech-to-text endpoint with a valid synthetic WAV audio file."""
    wav_bytes = create_synthetic_wav_bytes(duration_sec=1.5, freq_hz=440.0)
    files = {"file": ("test_voice.wav", io.BytesIO(wav_bytes), "audio/wav")}

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 200
    payload = response.json()

    assert payload["status"] == "success"
    assert payload["model"]["name"] == "whisper"
    assert payload["model"]["device"] == "cpu"
    assert payload["model"]["version"] == "base"
    assert payload["audio"]["filename"] == "test_voice.wav"
    assert payload["audio"]["content_type"] == "audio/wav"
    assert payload["audio"]["size_bytes"] == len(wav_bytes)

    # Validate data payload
    assert "text" in payload["data"]
    assert "language" in payload["data"]
    assert "segments" in payload["data"]
    assert isinstance(payload["data"]["segments"], list)
    assert "word_count" in payload["data"]

    # Validate timing
    assert "timing_ms" in payload
    assert payload["timing_ms"]["total_ms"] > 0
    assert payload["timing_ms"]["inference_ms"] > 0


def test_whisper_transcribe_alias_endpoint():
    """Verifies that alias route POST /api/v1/whisper/transcribe functions identically."""
    wav_bytes = create_synthetic_wav_bytes(duration_sec=1.0)
    files = {"file": ("alias_test.wav", io.BytesIO(wav_bytes), "audio/wav")}

    response = client.post("/api/v1/whisper/transcribe", files=files)
    assert response.status_code == 200
    payload = response.json()

    assert payload["status"] == "success"
    assert payload["model"]["name"] == "whisper"
    assert "data" in payload
    assert "text" in payload["data"]


def test_whisper_transcribe_with_language_parameter():
    """Verifies transcription with explicit language parameter 'en'."""
    wav_bytes = create_synthetic_wav_bytes(duration_sec=1.0)
    files = {"file": ("english_audio.wav", io.BytesIO(wav_bytes), "audio/wav")}

    response = client.post("/api/v1/ai/whisper/transcribe?language=en", files=files)
    assert response.status_code == 200
    payload = response.json()

    assert payload["status"] == "success"
    assert payload["parameters"]["language"] == "en"
    assert payload["data"]["language"] == "en"


def test_whisper_transcribe_factual_metrics_preservation():
    """Verifies that factual Whisper metrics (avg_logprob, no_speech_prob) are preserved."""
    wav_bytes = create_synthetic_wav_bytes(duration_sec=2.0)
    files = {"file": ("metrics_audio.wav", io.BytesIO(wav_bytes), "audio/wav")}

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 200
    payload = response.json()

    segments = payload["data"]["segments"]
    if len(segments) > 0:
        first_seg = segments[0]
        assert "id" in first_seg
        assert "start" in first_seg
        assert "end" in first_seg
        assert "text" in first_seg
        assert "avg_logprob" in first_seg
        assert isinstance(first_seg["avg_logprob"], float)
        assert "no_speech_prob" in first_seg
        assert 0.0 <= first_seg["no_speech_prob"] <= 1.0


def test_whisper_ephemeral_file_cleanup():
    """Verifies that temporary audio files in /tmp are deleted after transcription."""
    wav_bytes = create_synthetic_wav_bytes(duration_sec=1.0)
    files = {"file": ("cleanup_audio.wav", io.BytesIO(wav_bytes), "audio/wav")}

    # Capture initial temp file count
    temp_pattern = os.path.join(tempfile.gettempdir(), "sahyogcity_whisper_*")
    before_count = len(glob.glob(temp_pattern))

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 200

    after_count = len(glob.glob(temp_pattern))
    assert after_count == before_count, "Ephemeral /tmp audio file was not cleaned up!"


def test_whisper_transcribe_invalid_mime_type():
    """Verifies that non-audio content types are rejected with HTTP 400."""
    fake_text = b"This is plain text and not an audio recording."
    files = {"file": ("document.txt", io.BytesIO(fake_text), "text/plain")}

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
    assert "Unsupported audio" in payload["message"]


def test_whisper_transcribe_empty_file():
    """Verifies that empty 0-byte files are rejected with HTTP 400."""
    files = {"file": ("empty.wav", io.BytesIO(b""), "audio/wav")}

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
    assert "empty" in payload["message"].lower()


def test_whisper_transcribe_corrupted_audio():
    """Verifies that corrupted audio bytes return HTTP 400 gracefully."""
    corrupted_bytes = b"RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00CORRUPTED_GARBAGE_BYTES_12345"
    files = {"file": ("corrupted.wav", io.BytesIO(corrupted_bytes), "audio/wav")}

    response = client.post("/api/v1/ai/whisper/transcribe", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
    assert "failed" in payload["message"].lower() or "corrupted" in payload["message"].lower()
