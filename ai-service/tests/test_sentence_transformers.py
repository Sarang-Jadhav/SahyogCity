"""
SahyogCity AI Service — Sentence Transformers Pytest Suite

Comprehensive unit and integration test suite verifying:
- Model discovery, registration, and CPU readiness
- 384-dimensional text embedding generation (single and batch)
- L2-normalization and vector magnitude checks
- Semantic cosine similarity calculation (identical, related, dissimilar)
- Configurable duplicate detection heuristic
- Route aliases (/ai/sentence_transformers, /sentence_transformers, /ai/text, /text)
- Input validation and error handling (empty, whitespace, oversized, missing fields)
"""

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.model_manager import model_manager

client = TestClient(app)


def test_sentence_transformers_model_registration_and_readiness():
    """Verifies that sentence_transformers is registered and loaded in ModelManager."""
    assert model_manager.is_registered("sentence_transformers")
    model = model_manager.get_model("sentence_transformers")
    assert model is not None
    assert model.name == "sentence_transformers"
    assert model.target_phase == "Phase 9F"
    assert model.device == "cpu"
    assert model.is_ready()
    assert model.status.value == "ready"


def test_text_embed_single_valid_text():
    """Verifies single text embedding generation returns 384-dimensional normalized vector."""
    payload = {"text": "Deep pothole on Main Street near the Metro station causing severe traffic slowdown."}
    response = client.post("/api/v1/ai/sentence_transformers/embed", json=payload)
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "success"
    assert body["model"]["name"] == "sentence_transformers"
    assert body["model"]["embedding_dimension"] == 384
    assert body["model"]["device"] == "cpu"
    assert body["model"]["target_phase"] == "Phase 9F"

    data = body["data"]
    assert data["dimension"] == 384
    assert isinstance(data["embedding"], list)
    assert len(data["embedding"]) == 384
    assert data["embeddings"] is None
    assert data["is_normalized"] is True
    assert data["total_texts"] == 1
    assert data["character_count"] == len(payload["text"])
    assert data["word_count"] == len(payload["text"].split())

    # L2 norm check (must be ~1.0)
    norm = sum(x * x for x in data["embedding"]) ** 0.5
    assert abs(norm - 1.0) < 0.01

    # Timing metrics
    timing = body["timing_ms"]
    assert timing["total_ms"] > 0
    assert timing["inference_ms"] > 0


def test_text_embed_batch_texts():
    """Verifies batch text embedding generation returns array of 384-dimensional vectors."""
    texts = [
        "Garbage pile overflowing on the corner of 5th Avenue.",
        "Streetlight is not working and area is dark at night.",
        "Water pipe leakage flooding the sidewalk near public park.",
    ]
    payload = {"texts": texts}
    response = client.post("/api/v1/ai/sentence_transformers/embed", json=payload)
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "success"
    data = body["data"]
    assert data["dimension"] == 384
    assert data["embedding"] is None
    assert isinstance(data["embeddings"], list)
    assert len(data["embeddings"]) == 3
    assert data["total_texts"] == 3

    for vec in data["embeddings"]:
        assert len(vec) == 384
        norm = sum(x * x for x in vec) ** 0.5
        assert abs(norm - 1.0) < 0.01


def test_text_embed_alias_endpoints():
    """Verifies that all alias routes for text embeddings function identically."""
    payload = {"text": "Broken footpath pavement tiles in market area."}
    aliases = [
        "/api/v1/sentence_transformers/embed",
        "/api/v1/ai/text/embed",
        "/api/v1/text/embed",
    ]
    for route in aliases:
        response = client.post(route, json=payload)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "success"
        assert body["data"]["dimension"] == 384
        assert len(body["data"]["embedding"]) == 384


def test_text_similarity_identical_texts():
    """Verifies that identical strings produce cosine similarity of ~1.0."""
    text = "Large pothole in front of community center."
    payload = {"text1": text, "text2": text}
    response = client.post("/api/v1/ai/sentence_transformers/similarity", json=payload)
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "success"
    data = body["data"]
    assert data["similarity_score"] >= 0.999
    assert data["similarity_percent"] >= 99.9
    assert data["is_probable_duplicate"] is True
    assert data["metric"] == "cosine"
    assert data["text1_metrics"]["character_count"] == len(text)
    assert data["text2_metrics"]["character_count"] == len(text)


def test_text_similarity_semantically_related_and_dissimilar():
    """Verifies that semantically related texts have higher similarity than unrelated texts."""
    # Related pair (both about pothole road damage)
    related_payload = {
        "text1": "Pothole on Main Street road causing vehicle traffic slowdown.",
        "text2": "Road broken with large potholes near the main central road.",
        "threshold": 0.70,
    }
    rel_res = client.post("/api/v1/ai/sentence_transformers/similarity", json=related_payload)
    assert rel_res.status_code == 200
    rel_data = rel_res.json()["data"]

    # Dissimilar pair (pothole vs park garden tree issue)
    dissimilar_payload = {
        "text1": "Pothole on Main Street road causing vehicle traffic slowdown.",
        "text2": "Overgrown tree branches need trimming inside the children's park garden.",
        "threshold": 0.70,
    }
    dissim_res = client.post("/api/v1/ai/sentence_transformers/similarity", json=dissimilar_payload)
    assert dissim_res.status_code == 200
    dissim_data = dissim_res.json()["data"]

    assert rel_data["similarity_score"] > dissim_data["similarity_score"]
    assert rel_data["similarity_score"] >= 0.65


def test_text_similarity_alias_endpoints():
    """Verifies that all alias routes for text similarity function identically."""
    payload = {
        "text1": "Water leakage from pipe on 2nd cross road.",
        "text2": "Water leaking continuously from pipeline near road.",
    }
    aliases = [
        "/api/v1/sentence_transformers/similarity",
        "/api/v1/ai/text/similarity",
        "/api/v1/text/similarity",
    ]
    for route in aliases:
        response = client.post(route, json=payload)
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "success"
        assert -1.0 <= body["data"]["similarity_score"] <= 1.0


def test_text_embed_empty_and_whitespace_input():
    """Verifies that empty string or whitespace-only inputs return HTTP 400 INVALID_INPUT."""
    # Empty string
    res1 = client.post("/api/v1/ai/sentence_transformers/embed", json={"text": ""})
    assert res1.status_code == 400
    body1 = res1.json()
    assert body1["status"] == "error"
    assert body1["error"] == "INVALID_INPUT"

    # Whitespace only
    res2 = client.post("/api/v1/ai/sentence_transformers/embed", json={"text": "   \n\t  "})
    assert res2.status_code == 400
    assert res2.json()["error"] == "INVALID_INPUT"

    # Neither text nor texts
    res3 = client.post("/api/v1/ai/sentence_transformers/embed", json={})
    assert res3.status_code == 400
    assert res3.json()["error"] == "INVALID_INPUT"

    # Both text and texts
    res4 = client.post("/api/v1/ai/sentence_transformers/embed", json={"text": "abc", "texts": ["def"]})
    assert res4.status_code == 400
    assert res4.json()["error"] == "INVALID_INPUT"


def test_text_embed_oversized_inputs():
    """Verifies character limit and batch size limits are enforced with HTTP 400."""
    # Single text exceeding 4096 characters
    long_text = "pothole on road " * 300  # ~4800 characters
    res1 = client.post("/api/v1/ai/sentence_transformers/embed", json={"text": long_text})
    assert res1.status_code == 400
    assert res1.json()["error"] == "INVALID_INPUT"
    assert "exceeds maximum character limit" in res1.json()["message"]

    # Batch exceeding 32 items
    many_texts = [f"Complaint description number {i}" for i in range(35)]
    res2 = client.post("/api/v1/ai/sentence_transformers/embed", json={"texts": many_texts})
    assert res2.status_code == 400
    assert res2.json()["error"] == "INVALID_INPUT"
    assert "exceeds maximum limit" in res2.json()["message"]


def test_text_similarity_invalid_inputs():
    """Verifies that invalid similarity inputs return HTTP 400 INVALID_INPUT."""
    # Missing text2
    res1 = client.post("/api/v1/ai/sentence_transformers/similarity", json={"text1": "Valid text", "text2": ""})
    assert res1.status_code == 400
    assert res1.json()["error"] == "INVALID_INPUT"

    # Invalid threshold (> 1.0)
    res2 = client.post(
        "/api/v1/ai/sentence_transformers/similarity",
        json={"text1": "Valid 1", "text2": "Valid 2", "threshold": 2.5},
    )
    assert res2.status_code == 400
    assert res2.json()["error"] == "INVALID_INPUT"
