"""
SahyogCity AI Service — Health & Readiness Endpoint Tests
"""

import pytest
from datetime import datetime


def test_root_health_endpoint(client):
    """Verifies that GET /health returns 200 OK and expected liveness data."""
    response = client.get("/health")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "sahyogcity-ai-service"
    assert "1.0.0" in data["version"]
    assert "environment" in data
    assert "device" in data
    assert "uptime_seconds" in data
    assert data["uptime_seconds"] >= 0

    # Validate ISO timestamp
    parsed_dt = datetime.fromisoformat(data["timestamp"])
    assert parsed_dt is not None


def test_v1_health_endpoint(client):
    """Verifies that GET /api/v1/health is mounted and mirrors root /health."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_readiness_endpoint_in_phase9f(client):
    """
    Verifies that GET /ready reports service_ready=True,
    and all 5 models (YOLO, CLIP, EasyOCR, Whisper, Sentence Transformers) are loaded and ready in Phase 9F.
    """
    response = client.get("/ready")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "ready"
    assert data["service_ready"] is True
    assert data["total_registered_models"] >= 5

    models = data["models"]
    assert "yolo" in models
    assert models["yolo"]["is_loaded"] is True
    assert models["yolo"]["status"] == "ready"

    assert "clip" in models
    assert models["clip"]["is_loaded"] is True
    assert models["clip"]["status"] == "ready"

    assert "easyocr" in models
    assert models["easyocr"]["is_loaded"] is True
    assert models["easyocr"]["status"] == "ready"

    assert "whisper" in models
    assert models["whisper"]["is_loaded"] is True
    assert models["whisper"]["status"] == "ready"

    # Sentence Transformers is loaded and ready in Phase 9F
    assert "sentence_transformers" in models
    assert models["sentence_transformers"]["is_loaded"] is True
    assert models["sentence_transformers"]["status"] == "ready"



def test_v1_ready_endpoint(client):
    """Verifies that GET /api/v1/ready is mounted and returns the same readiness contract."""
    response = client.get("/api/v1/ready")
    assert response.status_code == 200
    assert response.json()["service_ready"] is True
