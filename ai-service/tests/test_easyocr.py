"""
SahyogCity AI Service — EasyOCR Text Extraction Tests (Phase 9D)
"""

import io
import pytest
from PIL import Image, ImageDraw, ImageFont


def _create_synthetic_text_image(text: str = "SAHYOG CITY NO PARKING", format: str = "JPEG", size=(500, 200)) -> bytes:
    """
    Creates an in-memory test image with sharp high-contrast text on a plain background.
    """
    img = Image.new("RGB", size, color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    # Draw clear dark rectangle border and bold text
    draw.rectangle([10, 10, size[0] - 10, size[1] - 10], outline=(0, 0, 0), width=3)
    draw.text((40, 80), text, fill=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


def _create_synthetic_blank_image(format: str = "JPEG", size=(300, 200)) -> bytes:
    """
    Creates an in-memory plain blank image without text.
    """
    img = Image.new("RGB", size, color=(240, 240, 240))
    buf = io.BytesIO()
    img.save(buf, format=format)
    return buf.getvalue()


def test_easyocr_extract_valid_jpeg(client):
    """Verifies that POST /api/v1/ai/easyocr/extract returns 200 OK with extracted text and structured regions."""
    img_bytes = _create_synthetic_text_image("SAHYOG CITY NO PARKING", format="JPEG")
    files = {"file": ("signboard.jpg", img_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/easyocr/extract", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["model"]["name"] == "easyocr"
    assert "EasyOCR" in payload["model"]["architecture"]
    assert payload["image"]["filename"] == "signboard.jpg"
    assert payload["image"]["content_type"] == "image/jpeg"
    assert payload["image"]["width"] == 500
    assert payload["image"]["height"] == 200

    data = payload["data"]
    assert "full_text" in data
    assert len(data["full_text"]) > 0
    assert data["summary"]["has_text"] is True
    assert data["summary"]["total_regions"] > 0
    assert data["summary"]["average_confidence"] > 0.0

    # Verify region structure
    assert isinstance(data["regions"], list)
    first_region = data["regions"][0]
    assert "text" in first_region
    assert "confidence" in first_region
    assert 0.0 <= first_region["confidence"] <= 1.0
    assert len(first_region["bbox"]) == 4
    assert len(first_region["bounding_box"]) == 4
    assert len(first_region["normalized_bounding_box"]) == 4

    assert "timing_ms" in payload
    assert payload["timing_ms"]["total_ms"] > 0


def test_easyocr_extract_valid_png(client):
    """Verifies that POST /api/v1/ai/easyocr/extract works for PNG files."""
    img_bytes = _create_synthetic_text_image("NOTICE ZONE", format="PNG")
    files = {"file": ("notice.png", img_bytes, "image/png")}

    response = client.post("/api/v1/ai/easyocr/extract", files=files)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["data"]["summary"]["has_text"] is True
    assert len(payload["data"]["regions"]) > 0


def test_easyocr_extract_alias_endpoint(client):
    """Verifies that the alias route POST /api/v1/easyocr/extract works identically."""
    img_bytes = _create_synthetic_text_image("WARD 14", format="JPEG")
    files = {"file": ("ward.jpg", img_bytes, "image/jpeg")}

    response = client.post("/api/v1/easyocr/extract", files=files)
    assert response.status_code == 200
    assert response.json()["status"] == "success"
    assert response.json()["data"]["summary"]["has_text"] is True


def test_easyocr_extract_blank_image(client):
    """
    Verifies that a plain blank image produces zero accepted text regions
    at a reasonable confidence threshold.
    """
    img_bytes = _create_synthetic_blank_image(format="JPEG")
    files = {"file": ("blank.jpg", img_bytes, "image/jpeg")}
    params = {"min_confidence": 0.40}

    response = client.post("/api/v1/ai/easyocr/extract", files=files, params=params)
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "success"
    assert payload["data"]["summary"]["has_text"] is False
    assert payload["data"]["summary"]["total_regions"] == 0
    assert payload["data"]["full_text"] == ""
    assert len(payload["data"]["regions"]) == 0


def test_easyocr_extract_with_high_min_confidence(client):
    """Verifies that high min_confidence parameter strictly filters low-confidence detections."""
    img_bytes = _create_synthetic_text_image("SAMPLE", format="JPEG")
    files = {"file": ("test.jpg", img_bytes, "image/jpeg")}
    params = {"min_confidence": 0.999}

    response = client.post("/api/v1/ai/easyocr/extract", files=files, params=params)
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "success"
    for r in payload["data"]["regions"]:
        assert r["confidence"] >= 0.999


def test_easyocr_extract_invalid_mime_type(client):
    """Verifies that uploading a non-image file returns HTTP 400 with INVALID_INPUT."""
    fake_doc = b"%PDF-1.4 Fake PDF content not an image"
    files = {"file": ("report.pdf", fake_doc, "application/pdf")}

    response = client.post("/api/v1/ai/easyocr/extract", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_easyocr_extract_corrupted_image(client):
    """Verifies that corrupted image bytes return HTTP 400 with INVALID_INPUT."""
    corrupted_bytes = b"\xff\xd8\xff\xe0" + b"garbage random corrupted binary data" * 10
    files = {"file": ("corrupted.jpg", corrupted_bytes, "image/jpeg")}

    response = client.post("/api/v1/ai/easyocr/extract", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"


def test_easyocr_extract_empty_file(client):
    """Verifies that an empty file payload returns HTTP 400 with INVALID_INPUT."""
    files = {"file": ("empty.jpg", b"", "image/jpeg")}

    response = client.post("/api/v1/ai/easyocr/extract", files=files)
    assert response.status_code == 400
    payload = response.json()
    assert payload["status"] == "error"
    assert payload["error"] == "INVALID_INPUT"
