"""
SahyogCity AI Service — CLIP Image Embeddings & Visual Similarity Tests (Phase 9C)
"""

import io
import math
import pytest
from PIL import Image, ImageDraw


def _create_synthetic_image(color=(120, 180, 220), draw_shapes: bool = True, format: str = "JPEG", size=(320, 240)) -> bytes:
    """Creates an in-memory test image with customizable color and shapes."""
    img = Image.new("RGB", size, color=color)
    if draw_shapes:
        draw = ImageDraw.Draw(img)
        draw.rectangle([50, 50, 150, 150], fill=(200, 50, 50), outline=(0, 0, 0))
        draw.ellipse([180, 80, 260, 160], fill=(50, 200, 50), outline=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


def _l2_norm(vec: list[float]) -> float:
    """Computes Euclidean (L2) norm of a vector."""
    return math.sqrt(sum(x * x for x in vec))


def test_clip_embed_valid_jpeg(client):
    """Verifies that POST /api/v1/ai/clip/embed returns 200 OK with a 512-dim L2-normalized vector."""
    img_bytes = _create_synthetic_image(format="JPEG")
    files = {"file": ("pothole_evidence.jpg", img_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/clip/embed", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["model"]["name"] == "clip"
    assert "CLIP ViT-B/32" in payload["model"]["architecture"]
    assert payload["image"]["filename"] == "pothole_evidence.jpg"
    assert payload["image"]["content_type"] == "image/jpeg"
    assert payload["image"]["width"] == 320
    assert payload["image"]["height"] == 240
    assert payload["data"]["dimension"] == 512
    assert payload["data"]["is_normalized"] is True

    vector = payload["data"]["embedding"]
    assert isinstance(vector, list)
    assert len(vector) == 512

    # L2 norm must be approximately 1.0 (unit vector)
    norm = _l2_norm(vector)
    assert pytest.approx(norm, abs=1e-3) == 1.0

    assert "timing_ms" in payload
    assert payload["timing_ms"]["total_ms"] > 0


def test_clip_embed_valid_png(client):
    """Verifies that POST /api/v1/ai/clip/embed works for PNG files."""
    img_bytes = _create_synthetic_image(format="PNG")
    files = {"file": ("garbage_dump.png", img_bytes, "image/png")}

    response = client.post("/api/v1/ai/clip/embed", files=files)
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "success"
    assert len(payload["data"]["embedding"]) == 512


def test_clip_embed_alias_endpoint(client):
    """Verifies that the alias route POST /api/v1/clip/embed works identically."""
    img_bytes = _create_synthetic_image(format="JPEG")
    files = {"file": ("street_light.jpg", img_bytes, "image/jpeg")}

    response = client.post("/api/v1/clip/embed", files=files)
    assert response.status_code == 200
    assert response.json()["status"] == "success"
    assert len(response.json()["data"]["embedding"]) == 512


def test_clip_similarity_identical_images(client):
    """Verifies that pairwise similarity of identical images is close to 1.0 (>= 0.99)."""
    img_bytes = _create_synthetic_image(color=(100, 150, 200), format="JPEG")
    files = {
        "image1": ("original.jpg", img_bytes, "image/jpeg"),
        "image2": ("duplicate.jpg", img_bytes, "image/jpeg"),
    }

    response = client.post("/api/v1/ai/clip/similarity", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["model"]["name"] == "clip"
    assert payload["data"]["similarity_score"] >= 0.99
    assert payload["data"]["similarity_score"] <= 1.0001
    assert payload["data"]["similarity_percent"] >= 99.0
    assert payload["data"]["is_probable_duplicate"] is True
    assert payload["data"]["image1"]["filename"] == "original.jpg"
    assert payload["data"]["image2"]["filename"] == "duplicate.jpg"
    assert "timing_ms" in payload


def test_clip_similarity_different_images(client):
    """
    Verifies that distinct images produce a valid similarity score in [-1.0, 1.0]
    that is strictly lower than identical images.
    """
    img1_bytes = _create_synthetic_image(color=(255, 0, 0), draw_shapes=False, format="JPEG")
    img2_bytes = _create_synthetic_image(color=(0, 255, 0), draw_shapes=False, format="JPEG")

    files = {
        "image1": ("red.jpg", img1_bytes, "image/jpeg"),
        "image2": ("green.jpg", img2_bytes, "image/jpeg"),
    }

    response = client.post("/api/v1/ai/clip/similarity", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    sim = payload["data"]["similarity_score"]
    assert -1.0 <= sim <= 1.0
    # Must be strictly lower than identical similarity
    assert sim < 0.99


def test_clip_similarity_alias_endpoint(client):
    """Verifies that the alias route POST /api/v1/clip/similarity works identically."""
    img_bytes = _create_synthetic_image(format="JPEG")
    files = {
        "image1": ("img1.jpg", img_bytes, "image/jpeg"),
        "image2": ("img2.jpg", img_bytes, "image/jpeg"),
    }

    response = client.post("/api/v1/clip/similarity", files=files)
    assert response.status_code == 200
    assert response.json()["status"] == "success"
    assert response.json()["data"]["similarity_score"] >= 0.99


def test_clip_embed_invalid_mime_type(client):
    """Verifies that uploading a non-image file returns HTTP 400 with INVALID_INPUT."""
    fake_doc = b"%PDF-1.4 Fake PDF content not an image"
    files = {"file": ("report.pdf", fake_doc, "application/pdf")}

    response = client.post("/api/v1/ai/clip/embed", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_clip_embed_corrupted_image(client):
    """Verifies that corrupted image bytes return HTTP 400 with INVALID_INPUT."""
    corrupted_bytes = b"\xff\xd8\xff\xe0" + b"garbage random corrupted binary data" * 10
    files = {"file": ("corrupted.jpg", corrupted_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/clip/embed", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_clip_embed_empty_file(client):
    """Verifies that an empty file payload returns HTTP 400 with INVALID_INPUT."""
    files = {"file": ("empty.jpg", b"", "image/jpeg")}

    response = client.post("/api/v1/ai/clip/embed", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_clip_similarity_corrupted_second_image(client):
    """Verifies that corrupted second image in similarity request returns HTTP 400 with INVALID_INPUT."""
    valid_bytes = _create_synthetic_image(format="JPEG")
    corrupted_bytes = b"not a valid image content"
    files = {
        "image1": ("valid.jpg", valid_bytes, "image/jpeg"),
        "image2": ("corrupt.jpg", corrupted_bytes, "image/jpeg"),
    }

    response = client.post("/api/v1/ai/clip/similarity", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
