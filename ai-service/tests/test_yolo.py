"""
SahyogCity AI Service — YOLO Image Analysis Tests
"""

import io
import pytest
from PIL import Image, ImageDraw


def _create_synthetic_test_image(format: str = "JPEG", size=(320, 240)) -> bytes:
    """Creates an in-memory test image with basic colored shapes."""
    img = Image.new("RGB", size, color=(120, 180, 220))
    draw = ImageDraw.Draw(img)
    # Draw simple shapes
    draw.rectangle([50, 50, 150, 150], fill=(200, 50, 50), outline=(0, 0, 0))
    draw.ellipse([180, 80, 260, 160], fill=(50, 200, 50), outline=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


def test_yolo_analyze_valid_jpeg(client):
    """Verifies that POST /api/v1/ai/yolo/analyze returns 200 OK for a valid JPEG."""
    img_bytes = _create_synthetic_test_image("JPEG")
    files = {"file": ("test_pothole.jpg", img_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/yolo/analyze", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["model"]["name"] == "yolo"
    assert payload["model"]["architecture"] == "YOLOv8 Nano"
    assert payload["image"]["filename"] == "test_pothole.jpg"
    assert payload["image"]["content_type"] == "image/jpeg"
    assert payload["image"]["width"] == 320
    assert payload["image"]["height"] == 240
    assert isinstance(payload["detections"], list)
    assert "timing_ms" in payload
    assert payload["timing_ms"]["total_ms"] > 0


def test_yolo_analyze_alias_endpoint(client):
    """Verifies that the alias route POST /api/v1/yolo/analyze works identically."""
    img_bytes = _create_synthetic_test_image("PNG")
    files = {"file": ("test_street.png", img_bytes, "image/png")}

    response = client.post("/api/v1/yolo/analyze", files=files)
    assert response.status_code == 200
    assert response.json()["status"] == "success"


def test_yolo_analyze_with_custom_confidence(client):
    """Verifies that custom confidence and iou parameters are accepted."""
    img_bytes = _create_synthetic_test_image("JPEG")
    files = {"file": ("test_sign.jpg", img_bytes, "image/jpeg")}
    params = {"confidence_threshold": 0.5, "iou_threshold": 0.6}

    response = client.post("/api/v1/ai/yolo/analyze", files=files, params=params)
    assert response.status_code == 200
    payload = response.json()
    assert payload["parameters"]["confidence_threshold"] == 0.5
    assert payload["parameters"]["iou_threshold"] == 0.6


def test_yolo_analyze_invalid_mime_type(client):
    """Verifies that uploading a text or PDF file returns HTTP 400 with INVALID_INPUT."""
    fake_pdf = b"%PDF-1.4 Fake PDF content not an image"
    files = {"file": ("document.pdf", fake_pdf, "application/pdf")}

    response = client.post("/api/v1/ai/yolo/analyze", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_yolo_analyze_corrupted_image(client):
    """Verifies that corrupted image bytes return HTTP 400 with INVALID_INPUT."""
    corrupted_bytes = b"\xff\xd8\xff\xe0" + b"garbage random corrupted binary data" * 10
    files = {"file": ("corrupted.jpg", corrupted_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/yolo/analyze", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_yolo_analyze_empty_file(client):
    """Verifies that an empty file payload returns HTTP 400 with INVALID_INPUT."""
    files = {"file": ("empty.jpg", b"", "image/jpeg")}

    response = client.post("/api/v1/ai/yolo/analyze", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
