"""
SahyogCity AI Service — Model API Endpoint Tests
"""

import pytest


def test_get_models_list_endpoint(client):
    """Verifies that GET /api/v1/models returns the registered candidate models list."""
    response = client.get("/api/v1/models")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["total"] >= 5
    assert isinstance(payload["data"], list)

    names = [m["name"] for m in payload["data"]]
    assert "yolo" in names
    assert "clip" in names
    assert "easyocr" in names
    assert "whisper" in names
    assert "sentence_transformers" in names


def test_get_single_model_endpoint(client):
    """Verifies that GET /api/v1/models/{name} returns metadata for a registered model."""
    response = client.get("/api/v1/models/yolo")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    data = payload["data"]
    assert data["name"] == "yolo"
    assert data["model_type"] == "object_detection"
    assert data["target_phase"] == "Phase 9B"
    assert data["is_loaded"] is True
    assert data["status"] == "ready"


def test_get_clip_model_endpoint(client):
    """Verifies that GET /api/v1/models/clip returns CLIP metadata in Phase 9C."""
    response = client.get("/api/v1/models/clip")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    data = payload["data"]
    assert data["name"] == "clip"
    assert data["model_type"] == "image_embedding"
    assert data["target_phase"] == "Phase 9C"
    assert data["is_loaded"] is True
    assert data["status"] == "ready"


def test_get_easyocr_model_endpoint(client):
    """Verifies that GET /api/v1/models/easyocr returns EasyOCR metadata in Phase 9D."""
    response = client.get("/api/v1/models/easyocr")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    data = payload["data"]
    assert data["name"] == "easyocr"
    assert data["model_type"] == "ocr"
    assert data["target_phase"] == "Phase 9D"
    assert data["is_loaded"] is True
    assert data["status"] == "ready"


def test_get_whisper_model_endpoint(client):
    """Verifies that GET /api/v1/models/whisper returns Whisper metadata in Phase 9E."""
    response = client.get("/api/v1/models/whisper")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    data = payload["data"]
    assert data["name"] == "whisper"
    assert data["model_type"] == "audio_transcription"
    assert data["target_phase"] == "Phase 9E"
    assert data["is_loaded"] is True
    assert data["status"] == "ready"


def test_get_sentence_transformers_model_endpoint(client):
    """Verifies that GET /api/v1/models/sentence_transformers returns Sentence Transformers metadata in Phase 9F."""
    response = client.get("/api/v1/models/sentence_transformers")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    data = payload["data"]
    assert data["name"] == "sentence_transformers"
    assert data["model_type"] == "text_embedding"
    assert data["target_phase"] == "Phase 9F"
    assert data["is_loaded"] is True
    assert data["status"] == "ready"


def test_get_unknown_model_returns_404(client):
    """Verifies that querying an unknown model returns HTTP 404 MODEL_NOT_FOUND."""
    response = client.get("/api/v1/models/unregistered_model_xyz")
    assert response.status_code == 404

    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "MODEL_NOT_FOUND"
    assert "not registered" in payload["message"]


def test_system_info_endpoint(client):
    """Verifies that GET /api/v1/info returns runtime information and capabilities."""
    response = client.get("/api/v1/info")
    assert response.status_code == 200

    data = response.json()
    assert data["service"] == "sahyogcity-ai-service"
    assert "1.0.0" in data["version"]
    assert "environment" in data
    assert "device" in data
    assert "model_dir" in data
    assert "python_version" in data
    assert isinstance(data["supported_model_types"], list)
    assert "object_detection" in data["supported_model_types"]
    assert "image_embedding" in data["supported_model_types"]
    assert "ocr" in data["supported_model_types"]
    assert "audio_transcription" in data["supported_model_types"]
    assert "text_embedding" in data["supported_model_types"]
