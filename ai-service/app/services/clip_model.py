"""
SahyogCity AI Service — CLIP Model Wrapper

Implements BaseAIModel for local CLIP visual embedding generation and cosine similarity on CPU.
Uses openai/clip-vit-base-patch32 (ViT-B/32, ~340MB) for ₹0 open-source visual similarity & duplicate detection.
"""

import io
import os
import time
from typing import Any, Dict, List, Optional, Tuple
from PIL import Image
import torch

from app.config import settings
from app.models.schemas import (
    ImageMetadata,
    InferenceTiming,
    ModelMetadata,
    ModelStatusEnum,
    ModelTypeEnum,
)
from app.services.base_model import BaseAIModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("models.clip")


class ClipModel(BaseAIModel):
    """
    Local CLIP ViT-B/32 model wrapper for generating 512-dimensional visual embeddings
    and computing visual cosine similarity on CPU.
    """

    def __init__(
        self,
        model_name: Optional[str] = None,
        weights_path: Optional[str] = None,
        device: str = "cpu",
    ):
        super().__init__(
            name="clip",
            model_type=ModelTypeEnum.IMAGE_EMBEDDING,
            description="Semantic image understanding & visual similarity search using CLIP ViT-B/32 on CPU.",
            target_phase="Phase 9C",
            device=device,
            version="ViT-B/32",
            metadata={
                "architecture": "ViT-B/32",
                "embedding_dimension": settings.clip_embedding_dim,
                "model_name": model_name or settings.clip_model_name,
                "weights_path": weights_path or settings.clip_model_path,
            },
        )
        self.model_name = model_name or settings.clip_model_name
        self.weights_path = weights_path or settings.clip_model_path
        self._processor: Optional[Any] = None

    def load(self) -> None:
        """
        Loads CLIP model and processor into memory on the configured compute device (CPU).
        """
        try:
            self.status = ModelStatusEnum.LOADING
            logger.info(
                f"Loading CLIP model '{self.model_name}' from: {self.weights_path} [device={self.device}]..."
            )

            os.makedirs(self.weights_path, exist_ok=True)

            from transformers import CLIPModel as HFClipModel, CLIPProcessor

            # Load processor & model from local cache / hub
            processor = CLIPProcessor.from_pretrained(
                self.model_name,
                cache_dir=self.weights_path,
            )
            model = HFClipModel.from_pretrained(
                self.model_name,
                cache_dir=self.weights_path,
            )

            # Configure for CPU inference
            model.to(self.device)
            model.eval()

            self._processor = processor
            self._model_instance = model
            self.status = ModelStatusEnum.READY

            logger.info(
                f"CLIP ViT-B/32 model loaded successfully! Embedding dimension: {settings.clip_embedding_dim}."
            )
        except Exception as err:
            self.status = ModelStatusEnum.FAILED
            self._model_instance = None
            self._processor = None
            logger.error(f"Failed to load CLIP model: {str(err)}", exc_info=True)
            raise

    def unload(self) -> None:
        """
        Unloads CLIP model and processor from memory.
        """
        logger.info("Unloading CLIP model from memory...")
        self._model_instance = None
        self._processor = None
        self.status = ModelStatusEnum.NOT_LOADED
        logger.info("CLIP model unloaded.")

    def _decode_image(self, image_input: Any, filename: str = "upload.jpg") -> Tuple[Image.Image, ImageMetadata]:
        """
        Safely decodes image bytes or PIL Image in memory and returns (PIL.Image, ImageMetadata).
        """
        pil_image = None
        size_bytes = 0

        if isinstance(image_input, Image.Image):
            pil_image = image_input
            size_bytes = len(pil_image.tobytes())
            detected_format = pil_image.format or "PNG"
        elif isinstance(image_input, (bytes, bytearray)):
            if not image_input or len(image_input) == 0:
                raise InvalidInputException("Image payload is empty.")
            size_bytes = len(image_input)
            try:
                pil_image = Image.open(io.BytesIO(image_input))
                detected_format = pil_image.format or "JPEG"
            except Exception as err:
                raise InvalidInputException(f"Invalid or corrupted image content: {str(err)}")
        else:
            raise InvalidInputException("Unsupported image input type for CLIP inference.")

        # Ensure image is RGB
        if pil_image.mode != "RGB":
            try:
                pil_image = pil_image.convert("RGB")
            except Exception as err:
                raise InvalidInputException(f"Failed to convert image to RGB: {str(err)}")

        width, height = pil_image.size
        mime_subtype = detected_format.lower()
        if mime_subtype in ["jpg", "jpeg"]:
            mime_type = "image/jpeg"
        elif mime_subtype == "png":
            mime_type = "image/png"
        elif mime_subtype == "webp":
            mime_type = "image/webp"
        else:
            mime_type = f"image/{mime_subtype}"

        metadata = ImageMetadata(
            filename=filename,
            content_type=mime_type,
            width=width,
            height=height,
            size_bytes=size_bytes,
        )

        return pil_image, metadata

    def get_image_embedding(
        self,
        image_input: Any,
        filename: str = "upload.jpg",
    ) -> Tuple[List[float], ImageMetadata, InferenceTiming]:
        """
        Generates an L2-normalized 512-dimensional embedding vector for an input image.

        :param image_input: PIL.Image or raw image bytes.
        :param filename: Original uploaded file name for telemetry.
        :return: (embedding_vector, image_metadata, timing)
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        start_total = time.perf_counter()

        # 1. Preprocess / Decode Image
        start_prep = time.perf_counter()
        pil_image, image_meta = self._decode_image(image_input, filename=filename)
        inputs = self._processor(images=pil_image, return_tensors="pt").to(self.device)
        prep_ms = (time.perf_counter() - start_prep) * 1000.0

        # 2. Forward pass through CLIP Vision Encoder
        start_infer = time.perf_counter()
        with torch.no_grad():
            image_features = self._model_instance.get_image_features(**inputs)
        infer_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. L2 Normalization
        start_post = time.perf_counter()
        with torch.no_grad():
            norm_features = image_features / image_features.norm(dim=-1, keepdim=True)
            vector_list = norm_features[0].cpu().numpy().tolist()
            # Round floats to 6 decimal places for clean serialization
            rounded_vector = [round(float(val), 6) for val in vector_list]
        post_ms = (time.perf_counter() - start_post) * 1000.0

        total_ms = (time.perf_counter() - start_total) * 1000.0

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(infer_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return rounded_vector, image_meta, timing

    def compute_similarity(
        self,
        image1_input: Any,
        image2_input: Any,
        filename1: str = "image1.jpg",
        filename2: str = "image2.jpg",
    ) -> Tuple[float, ImageMetadata, ImageMetadata, InferenceTiming]:
        """
        Computes the visual cosine similarity between two input images.

        :param image1_input: PIL.Image or bytes for first image.
        :param image2_input: PIL.Image or bytes for second image.
        :param filename1: Filename for image 1.
        :param filename2: Filename for image 2.
        :return: (similarity_score, image1_meta, image2_meta, timing)
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        start_total = time.perf_counter()

        # 1. Preprocess / Decode Both Images
        start_prep = time.perf_counter()
        pil_img1, meta1 = self._decode_image(image1_input, filename=filename1)
        pil_img2, meta2 = self._decode_image(image2_input, filename=filename2)

        inputs1 = self._processor(images=pil_img1, return_tensors="pt").to(self.device)
        inputs2 = self._processor(images=pil_img2, return_tensors="pt").to(self.device)
        prep_ms = (time.perf_counter() - start_prep) * 1000.0

        # 2. Extract Features
        start_infer = time.perf_counter()
        with torch.no_grad():
            feat1 = self._model_instance.get_image_features(**inputs1)
            feat2 = self._model_instance.get_image_features(**inputs2)
        infer_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. L2 Normalize and Compute Cosine Similarity
        start_post = time.perf_counter()
        with torch.no_grad():
            norm1 = feat1 / feat1.norm(dim=-1, keepdim=True)
            norm2 = feat2 / feat2.norm(dim=-1, keepdim=True)
            cos_sim = torch.cosine_similarity(norm1, norm2).item()
            # Clamp to range [-1.0, 1.0]
            similarity_score = round(max(-1.0, min(1.0, float(cos_sim))), 6)
        post_ms = (time.perf_counter() - start_post) * 1000.0

        total_ms = (time.perf_counter() - start_total) * 1000.0

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(infer_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return similarity_score, meta1, meta2, timing

    def predict(self, input_data: Any, **kwargs) -> Any:
        """
        Generic prediction dispatcher.
        """
        if isinstance(input_data, dict):
            if "image1" in input_data and "image2" in input_data:
                return self.compute_similarity(input_data["image1"], input_data["image2"], **kwargs)
            if "image" in input_data:
                return self.get_image_embedding(input_data["image"], **kwargs)
        return self.get_image_embedding(input_data, **kwargs)
