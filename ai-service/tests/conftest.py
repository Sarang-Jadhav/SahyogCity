"""
SahyogCity AI Service — Pytest Test Configuration & Fixtures
"""

import pytest
from fastapi.testclient import TestClient
from app.main import create_app
from app.services.model_manager import ModelManager


@pytest.fixture(scope="session")
def app():
    """Provides a fresh FastAPI application instance for the test session."""
    return create_app()


@pytest.fixture(scope="session")
def client(app):
    """Provides a synchronous HTTP TestClient."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="function")
def fresh_model_manager():
    """Provides an isolated ModelManager instance for unit testing."""
    return ModelManager(device="cpu")
