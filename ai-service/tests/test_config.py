"""
SahyogCity AI Service — Configuration Tests
"""

import pytest
from app.config import Settings


def test_default_settings():
    """Verifies default settings structure."""
    settings = Settings()
    assert settings.ai_service_port == 8000
    assert settings.ai_service_host == "0.0.0.0"
    assert settings.ai_device in ["cpu", "cuda", "mps"]
    assert settings.model_dir == "/app/models"
    assert settings.max_upload_size_mb >= 10
    assert settings.environment in ["development", "production", "test"]


def test_settings_custom_overrides(monkeypatch):
    """Verifies that environment variables correctly override default settings."""
    monkeypatch.setenv("AI_SERVICE_PORT", "9090")
    monkeypatch.setenv("AI_DEVICE", "cpu")
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("MODEL_DIR", "/custom/models")

    custom_settings = Settings()
    assert custom_settings.ai_service_port == 9090
    assert custom_settings.ai_device == "cpu"
    assert custom_settings.environment == "test"
    assert custom_settings.model_dir == "/custom/models"


def test_no_hardcoded_api_keys():
    """Verifies that no paid API keys or cloud AI credentials exist in Settings."""
    settings = Settings()
    # Ensure no OpenAI, Gemini, or Anthropic API key fields exist
    assert not hasattr(settings, "openai_api_key")
    assert not hasattr(settings, "gemini_api_key")
    assert not hasattr(settings, "anthropic_api_key")
