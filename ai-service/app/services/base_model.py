"""
SahyogCity AI Service — Base Model Interface

Defines the abstract base class and common lifecycle contract for all local AI models.
Future model implementations (YOLO, CLIP, EasyOCR, Whisper, SentenceTransformers)
will inherit from BaseAIModel.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, Optional
from app.models.schemas import ModelMetadata, ModelStatusEnum, ModelTypeEnum
from app.utils.exceptions import ModelNotLoadedException
from app.utils.logging import get_logger


class BaseAIModel(ABC):
    """
    Abstract base class providing standard lifecycle management and inference interface
    for SahyogCity local AI models.
    """

    def __init__(
        self,
        name: str,
        model_type: ModelTypeEnum,
        description: str,
        target_phase: str,
        device: str = "cpu",
        version: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self.name = name.lower().strip()
        self.model_type = model_type
        self.description = description
        self.target_phase = target_phase
        self.device = device
        self.version = version
        self.metadata = metadata or {}
        self.status = ModelStatusEnum.NOT_LOADED
        self._model_instance: Optional[Any] = None
        self.logger = get_logger(f"models.{self.name}")

    @abstractmethod
    def load(self) -> None:
        """
        Loads model weights into memory on the assigned compute device.
        Must set self.status to ModelStatusEnum.READY upon success or ModelStatusEnum.FAILED on error.
        """
        pass

    @abstractmethod
    def unload(self) -> None:
        """
        Unloads model weights from memory and releases hardware resources.
        Sets self.status to ModelStatusEnum.NOT_LOADED.
        """
        pass

    @abstractmethod
    def predict(self, input_data: Any, **kwargs) -> Any:
        """
        Executes inference using the loaded model.

        :param input_data: Preprocessed input tensor, image, text, or audio stream.
        :return: Structured inference results.
        :raises ModelNotLoadedException: If called while model is not in READY state.
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

    def is_ready(self) -> bool:
        """Returns True if the model is loaded and ready for inference."""
        return self.status == ModelStatusEnum.READY and self._model_instance is not None

    def get_metadata(self) -> ModelMetadata:
        """Returns a snapshot of the model's metadata and current status."""
        return ModelMetadata(
            name=self.name,
            model_type=self.model_type,
            description=self.description,
            status=self.status,
            device=self.device,
            target_phase=self.target_phase,
            is_loaded=self.is_ready(),
            version=self.version,
            metadata=self.metadata,
        )
