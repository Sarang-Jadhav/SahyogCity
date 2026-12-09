"""
SahyogCity AI Service — Error Handling & Security Tests
"""

import pytest


def test_404_not_found_standardized_envelope(client):
    """Verifies that accessing an unmapped route returns a standardized error envelope."""
    response = client.get("/non_existent_route_404")
    assert response.status_code == 404

    data = response.json()
    assert data["status"] == "error"
    assert data["error"] == "NOT_FOUND"
    assert "message" in data


def test_validation_error_standardized_envelope(client):
    """Verifies that invalid URL parameters return a clean 422 error envelope without tracebacks."""
    # model_name has max_length=50
    long_name = "a" * 100
    response = client.get(f"/api/v1/models/{long_name}")
    assert response.status_code == 422

    data = response.json()
    assert data["status"] == "error"
    assert data["error"] == "VALIDATION_ERROR"
    assert "details" in data
    assert len(data["details"]) > 0
