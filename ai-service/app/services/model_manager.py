"""
SahyogCity AI Service — Model Manager

Provides a centralized registry and lifecycle manager for local AI models.
Handles model discovery, status inspection, loading/unloading hooks, and readiness reporting.

In Phase 9B:
- YOLO (YOLOv8 Nano) is integrated with active implementation and lifecycle hooks.
- CLIP, EasyOCR, Whisper, and Sentence Transformers remain as NOT_LOADED placeholders.
"""

from typing import Any, Dict, List, Optional
from app.config import settings
from app.models.schemas import ModelMetadata, ModelStatusEnum, ModelTypeEnum
from app.services.base_model import BaseAIModel
from app.services.yolo_model import YoloModel
from app.services.clip_model import ClipModel
from app.services.easyocr_model import EasyOcrModel
from app.services.whisper_model import WhisperModel
from app.services.sentence_transformers_model import SentenceTransformersModel
from app.utils.exceptions import ModelNotFoundException, ModelRegistrationException
from app.utils.logging import get_logger

logger = get_logger("model_manager")


class ModelManager:
    """
    Central model registry and lifecycle controller.
    """

    def __init__(self, device: Optional[str] = None):
        self.device = device or settings.ai_device
        self._models: Dict[str, BaseAIModel] = {}
        self._placeholders: Dict[str, ModelMetadata] = {}
        self._initialize_default_registry()

    def _initialize_default_registry(self) -> None:
        """
        Pre-registers standard SahyogCity model definitions:
        - Phase 9B: YoloModel instance registered.
        - Phase 9C: ClipModel instance registered.
        - Phase 9D: EasyOcrModel instance registered.
        - Phase 9E: WhisperModel instance registered.
        - Phase 9F: SentenceTransformersModel instance registered.
        """
        # 1. Register Active YOLO model instance (Phase 9B)
        try:
            yolo_instance = YoloModel(
                weights_path=settings.yolo_model_path,
                device=self.device,
            )
            self._models["yolo"] = yolo_instance
            logger.debug("Registered active YoloModel instance into ModelManager.")
        except Exception as err:
            logger.error(f"Failed to instantiate YoloModel: {str(err)}")

        # 2. Register Active CLIP model instance (Phase 9C)
        try:
            clip_instance = ClipModel(
                model_name=settings.clip_model_name,
                weights_path=settings.clip_model_path,
                device=self.device,
            )
            self._models["clip"] = clip_instance
            logger.debug("Registered active ClipModel instance into ModelManager.")
        except Exception as err:
            logger.error(f"Failed to instantiate ClipModel: {str(err)}")

        # 3. Register Active EasyOCR model instance (Phase 9D)
        try:
            easyocr_instance = EasyOcrModel(
                weights_path=settings.easyocr_model_path,
                languages=settings.easyocr_languages,
                device=self.device,
            )
            self._models["easyocr"] = easyocr_instance
            logger.debug("Registered active EasyOcrModel instance into ModelManager.")
        except Exception as err:
            logger.error(f"Failed to instantiate EasyOcrModel: {str(err)}")

        # 4. Register Active Whisper model instance (Phase 9E)
        try:
            whisper_instance = WhisperModel(
                model_name=settings.whisper_model_name,
                weights_path=settings.whisper_model_path,
                device=self.device,
            )
            self._models["whisper"] = whisper_instance
            logger.debug("Registered active WhisperModel instance into ModelManager.")
        except Exception as err:
            logger.error(f"Failed to instantiate WhisperModel: {str(err)}")

        # 5. Register Active Sentence Transformers model instance (Phase 9F)
        try:
            sentence_transformers_instance = SentenceTransformersModel(
                model_name=settings.sentence_transformers_model_name,
                weights_path=settings.sentence_transformers_model_path,
                device=self.device,
            )
            self._models["sentence_transformers"] = sentence_transformers_instance
            logger.debug("Registered active SentenceTransformersModel instance into ModelManager.")
        except Exception as err:
            logger.error(f"Failed to instantiate SentenceTransformersModel: {str(err)}")

    def register_model(self, model: BaseAIModel) -> None:
        """
        Registers an active BaseAIModel instance into the registry.
        """
        if not isinstance(model, BaseAIModel):
            raise ModelRegistrationException("Registered object must inherit from BaseAIModel.")

        name = model.name.lower().strip()
        self._models[name] = model
        # Remove from placeholders if present
        self._placeholders.pop(name, None)
        logger.info(f"Registered active model instance: '{name}' ({model.model_type.value})")

    def unregister_model(self, name: str) -> None:
        """Removes a model instance from the active registry."""
        normalized = name.lower().strip()
        if normalized in self._models:
            model = self._models.pop(normalized)
            if model.is_ready():
                model.unload()
            logger.info(f"Unregistered model instance: '{normalized}'")

    def is_registered(self, name: str) -> bool:
        """Checks if a model is present in the registry (as an instance or placeholder)."""
        normalized = name.lower().strip()
        return normalized in self._models or normalized in self._placeholders

    def is_loaded(self, name: str) -> bool:
        """Checks if a model is registered and actively loaded in memory."""
        normalized = name.lower().strip()
        if normalized in self._models:
            return self._models[normalized].is_ready()
        return False

    def get_model(self, name: str) -> Optional[BaseAIModel]:
        """
        Retrieves the active model instance by name.
        Raises ModelNotFoundException if not registered.
        """
        normalized = name.lower().strip()
        if normalized in self._models:
            return self._models[normalized]
        if normalized in self._placeholders:
            return None
        raise ModelNotFoundException(normalized)

    def get_model_status(self, name: str) -> ModelStatusEnum:
        """Returns the current lifecycle status for a model."""
        normalized = name.lower().strip()
        if normalized in self._models:
            return self._models[normalized].status
        if normalized in self._placeholders:
            return self._placeholders[normalized].status
        raise ModelNotFoundException(normalized)

    def get_model_metadata(self, name: str) -> ModelMetadata:
        """Retrieves metadata snapshot for a model."""
        normalized = name.lower().strip()
        if normalized in self._models:
            return self._models[normalized].get_metadata()
        if normalized in self._placeholders:
            return self._placeholders[normalized]
        raise ModelNotFoundException(normalized)

    def list_models(self) -> List[ModelMetadata]:
        """Returns a list of all registered models (active instances and placeholders)."""
        results: List[ModelMetadata] = []
        seen = set()
        for name, model in self._models.items():
            results.append(model.get_metadata())
            seen.add(name)

        for name, meta in self._placeholders.items():
            if name not in seen:
                results.append(meta)

        return sorted(results, key=lambda m: m.name)

    def load_model(self, name: str) -> bool:
        """
        Triggers load() on a registered model instance.
        """
        normalized = name.lower().strip()
        if normalized not in self._models:
            if normalized in self._placeholders:
                logger.warning(f"Model '{normalized}' has not been implemented yet ({self._placeholders[normalized].target_phase}).")
                return False
            raise ModelNotFoundException(normalized)

        model = self._models[normalized]
        model.load()
        return model.is_ready()

    def unload_model(self, name: str) -> bool:
        """
        Triggers unload() on a registered model instance.
        """
        normalized = name.lower().strip()
        if normalized not in self._models:
            if normalized in self._placeholders:
                return True
            raise ModelNotFoundException(normalized)

        model = self._models[normalized]
        model.unload()
        return True

    def unload_all(self) -> None:
        """Unloads all loaded models."""
        for name, model in self._models.items():
            if model.is_ready():
                model.unload()
        logger.info("Unloaded all active AI models.")

    def get_readiness_summary(self) -> Dict[str, Any]:
        """
        Generates a summary of model readiness for the GET /ready endpoint.
        """
        models_meta = self.list_models()
        total_registered = len(models_meta)
        total_loaded = sum(1 for m in models_meta if m.is_loaded)

        model_dict = {}
        for m in models_meta:
            model_dict[m.name] = {
                "status": m.status.value,
                "type": m.model_type.value,
                "target_phase": m.target_phase,
                "is_loaded": m.is_loaded,
                "device": m.device,
            }

        return {
            "service_ready": True,
            "models_loaded": total_loaded > 0 and total_loaded == total_registered,
            "total_registered_models": total_registered,
            "total_loaded_models": total_loaded,
            "models": model_dict,
        }


# Global default model manager singleton instance
model_manager = ModelManager()
