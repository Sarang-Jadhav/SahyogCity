"""
SahyogCity AI Service — Model Manager Tests
"""

import pytest
from app.services.base_model import BaseAIModel
from app.services.model_manager import ModelManager
from app.models.schemas import ModelStatusEnum, ModelTypeEnum
from app.utils.exceptions import ModelNotFoundException, ModelNotLoadedException, ModelRegistrationException


class MockDetectorModel(BaseAIModel):
    """Mock implementation of BaseAIModel for testing lifecycle hooks."""

    def __init__(self):
        super().__init__(
            name="mock_detector",
            model_type=ModelTypeEnum.OBJECT_DETECTION,
            description="Test mock detector for unit testing",
            target_phase="Phase 9A Test",
            device="cpu",
            version="1.0.0",
        )
        self.load_count = 0
        self.unload_count = 0

    def load(self):
        self.load_count += 1
        self._model_instance = {"weights": "mock_weights"}
        self.status = ModelStatusEnum.READY

    def unload(self):
        self.unload_count += 1
        self._model_instance = None
        self.status = ModelStatusEnum.NOT_LOADED

    def predict(self, input_data, **kwargs):
        super().predict(input_data, **kwargs)
        return {"detected": True, "input": input_data}


def test_initial_registry_state(fresh_model_manager):
    """Verifies that the default registry contains 5 candidate models in NOT_LOADED state."""
    models = fresh_model_manager.list_models()
    assert len(models) >= 5

    names = [m.name for m in models]
    assert "yolo" in names
    assert "clip" in names
    assert "easyocr" in names
    assert "whisper" in names
    assert "sentence_transformers" in names

    for m in models:
        assert m.status == ModelStatusEnum.NOT_LOADED
        assert m.is_loaded is False


def test_custom_model_registration_and_lifecycle(fresh_model_manager):
    """Verifies registering a custom model and cycling through load/unload states."""
    mock_model = MockDetectorModel()
    fresh_model_manager.register_model(mock_model)

    assert fresh_model_manager.is_registered("mock_detector")
    assert fresh_model_manager.is_loaded("mock_detector") is False
    assert fresh_model_manager.get_model_status("mock_detector") == ModelStatusEnum.NOT_LOADED

    # Test load
    success = fresh_model_manager.load_model("mock_detector")
    assert success is True
    assert fresh_model_manager.is_loaded("mock_detector") is True
    assert fresh_model_manager.get_model_status("mock_detector") == ModelStatusEnum.READY
    assert mock_model.load_count == 1

    # Test predict when loaded
    result = mock_model.predict("test_image.jpg")
    assert result["detected"] is True

    # Test unload
    fresh_model_manager.unload_model("mock_detector")
    assert fresh_model_manager.is_loaded("mock_detector") is False
    assert fresh_model_manager.get_model_status("mock_detector") == ModelStatusEnum.NOT_LOADED
    assert mock_model.unload_count == 1

    # Test predict when unloaded (should raise ModelNotLoadedException)
    with pytest.raises(ModelNotLoadedException):
        mock_model.predict("test_image.jpg")


def test_invalid_registration_raises_error(fresh_model_manager):
    """Verifies that registering an invalid object raises ModelRegistrationException."""
    with pytest.raises(ModelRegistrationException):
        fresh_model_manager.register_model("invalid_string_object")


def test_unregistered_model_raises_not_found(fresh_model_manager):
    """Verifies that querying an unregistered model raises ModelNotFoundException."""
    assert fresh_model_manager.is_registered("non_existent_model") is False
    with pytest.raises(ModelNotFoundException):
        fresh_model_manager.get_model("non_existent_model")

    with pytest.raises(ModelNotFoundException):
        fresh_model_manager.get_model_metadata("non_existent_model")


def test_unload_all(fresh_model_manager):
    """Verifies unload_all unloads all loaded models."""
    model_a = MockDetectorModel()
    fresh_model_manager.register_model(model_a)
    fresh_model_manager.load_model("mock_detector")
    assert model_a.is_ready() is True

    fresh_model_manager.unload_all()
    assert model_a.is_ready() is False
