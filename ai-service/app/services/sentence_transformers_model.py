"""
SahyogCity AI Service — Sentence Transformers Model Wrapper

Implements BaseAIModel for local Sentence Transformers dense text embedding generation
and semantic cosine similarity computation on CPU.
Uses sentence-transformers/all-MiniLM-L6-v2 (~80-90MB, 384 dimensions) for ₹0 open-source
civic text understanding, category routing, department matching, and semantic duplicate clustering.
"""

import os
import time
from typing import Any, Dict, List, Optional, Tuple, Union
import torch

from app.config import settings
from app.models.schemas import (
    InferenceTiming,
    ModelMetadata,
    ModelStatusEnum,
    ModelTypeEnum,
    TextEmbedData,
    TextMetrics,
    TextSimilarityData,
)
from app.services.base_model import BaseAIModel
from app.utils.exceptions import InvalidInputException, ModelNotLoadedException
from app.utils.logging import get_logger

logger = get_logger("models.sentence_transformers")


class SentenceTransformersModel(BaseAIModel):
    """
    Local Sentence Transformers model wrapper for generating 384-dimensional text embeddings
    and computing semantic cosine similarity on CPU.
    """

    def __init__(
        self,
        model_name: Optional[str] = None,
        weights_path: Optional[str] = None,
        device: str = "cpu",
    ):
        super().__init__(
            name="sentence_transformers",
            model_type=ModelTypeEnum.TEXT_EMBEDDING,
            description="Dense text embeddings for civic category routing, department matching, and semantic duplicate clustering.",
            target_phase="Phase 9F",
            device=device,
            version="all-MiniLM-L6-v2",
            metadata={
                "architecture": "all-MiniLM-L6-v2",
                "embedding_dimension": settings.sentence_transformers_embedding_dim,
                "model_name": model_name or settings.sentence_transformers_model_name,
                "weights_path": weights_path or settings.sentence_transformers_model_path,
                "max_seq_length": settings.sentence_transformers_max_seq_length,
                "default_duplicate_threshold": settings.sentence_transformers_default_threshold,
            },
        )
        self.model_name = model_name or settings.sentence_transformers_model_name
        self.weights_path = weights_path or settings.sentence_transformers_model_path

    def load(self) -> None:
        """
        Loads Sentence Transformers model into memory on the configured compute device (CPU).
        """
        try:
            self.status = ModelStatusEnum.LOADING
            logger.info(
                f"Loading Sentence Transformers model '{self.model_name}' from: {self.weights_path} [device={self.device}]..."
            )

            os.makedirs(self.weights_path, exist_ok=True)

            from sentence_transformers import SentenceTransformer

            # Load model instance targeting local persistent volume cache
            model = SentenceTransformer(
                self.model_name,
                cache_folder=self.weights_path,
                device=self.device,
            )

            # Ensure model is in eval mode on CPU
            model.eval()

            self._model_instance = model
            self.status = ModelStatusEnum.READY

            logger.info(
                f"Sentence Transformers ({self.model_name}) loaded successfully! "
                f"Embedding dimension: {settings.sentence_transformers_embedding_dim}, "
                f"Max seq length: {model.max_seq_length}."
            )
        except Exception as err:
            self.status = ModelStatusEnum.FAILED
            self._model_instance = None
            logger.error(f"Failed to load Sentence Transformers model: {str(err)}", exc_info=True)
            raise

    def unload(self) -> None:
        """
        Unloads model from memory and releases resources.
        """
        logger.info("Unloading Sentence Transformers model from memory...")
        self._model_instance = None
        self.status = ModelStatusEnum.NOT_LOADED
        logger.info("Sentence Transformers model unloaded.")

    def _validate_text(self, text: str, field_name: str = "text") -> str:
        """Validates a single string input."""
        if text is None:
            raise InvalidInputException(f"Field '{field_name}' cannot be null.")
        
        cleaned = text.strip()
        if not cleaned:
            raise InvalidInputException(f"Field '{field_name}' cannot be empty or whitespace only.")

        if len(text) > settings.sentence_transformers_max_char_length:
            raise InvalidInputException(
                f"Text in '{field_name}' exceeds maximum character limit of "
                f"{settings.sentence_transformers_max_char_length} characters (received {len(text)})."
            )

        return cleaned

    def embed_text(
        self,
        text: Optional[str] = None,
        texts: Optional[List[str]] = None,
        normalize: bool = True,
        truncate: bool = True,
    ) -> Tuple[TextEmbedData, InferenceTiming]:
        """
        Generates 384-dimensional dense text embeddings for single or batch string inputs.

        :param text: Optional single string.
        :param texts: Optional batch list of strings.
        :param normalize: Whether to L2-normalize vectors to unit length (||v||=1.0).
        :param truncate: Whether to truncate tokens exceeding max sequence length.
        :return: Tuple of (TextEmbedData, InferenceTiming)
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        start_total = time.perf_counter()

        # 1. Validation & Input Preparation
        start_prep = time.perf_counter()
        if text is None and texts is None:
            raise InvalidInputException("Either 'text' or 'texts' must be provided.")

        if text is not None and texts is not None:
            raise InvalidInputException("Provide either 'text' (single) or 'texts' (batch), not both.")

        is_batch = texts is not None
        if is_batch:
            if not isinstance(texts, list):
                raise InvalidInputException("'texts' must be a list of strings.")
            if len(texts) == 0:
                raise InvalidInputException("'texts' list cannot be empty.")
            if len(texts) > settings.sentence_transformers_max_batch_size:
                raise InvalidInputException(
                    f"Batch size exceeds maximum limit of {settings.sentence_transformers_max_batch_size} items "
                    f"(received {len(texts)})."
                )

            cleaned_inputs = [self._validate_text(t, f"texts[{i}]") for i, t in enumerate(texts)]
        else:
            cleaned_inputs = [self._validate_text(text, "text")]

        prep_ms = (time.perf_counter() - start_prep) * 1000.0

        # 2. Forward Pass Inference
        start_infer = time.perf_counter()
        with torch.no_grad():
            embeddings_tensor = self._model_instance.encode(
                cleaned_inputs,
                convert_to_tensor=True,
                normalize_embeddings=normalize,
                device=self.device,
            )
        infer_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. Post-Processing & Vector Serialization
        start_post = time.perf_counter()
        embeddings_list = embeddings_tensor.cpu().numpy().tolist()

        if is_batch:
            rounded_embeddings = [
                [round(float(val), 6) for val in vec]
                for vec in embeddings_list
            ]
            embed_data = TextEmbedData(
                dimension=settings.sentence_transformers_embedding_dim,
                embedding=None,
                embeddings=rounded_embeddings,
                is_normalized=normalize,
                norm=None,
                character_count=None,
                word_count=None,
                total_texts=len(rounded_embeddings),
            )
        else:
            single_vec = [round(float(val), 6) for val in embeddings_list[0]]
            # Calculate actual L2 norm of the vector
            norm_val = float(torch.tensor(single_vec).norm().item()) if normalize else None
            char_count = len(cleaned_inputs[0])
            word_count = len(cleaned_inputs[0].split())

            embed_data = TextEmbedData(
                dimension=settings.sentence_transformers_embedding_dim,
                embedding=single_vec,
                embeddings=None,
                is_normalized=normalize,
                norm=round(norm_val, 4) if norm_val is not None else None,
                character_count=char_count,
                word_count=word_count,
                total_texts=1,
            )
        post_ms = (time.perf_counter() - start_post) * 1000.0

        total_ms = (time.perf_counter() - start_total) * 1000.0

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(infer_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return embed_data, timing

    def compute_similarity(
        self,
        text1: str,
        text2: str,
        threshold: float = 0.80,
    ) -> Tuple[TextSimilarityData, InferenceTiming]:
        """
        Computes the semantic cosine similarity between two input texts and evaluates duplicate heuristic.

        :param text1: First text string.
        :param text2: Second text string.
        :param threshold: Initial configurable heuristic threshold for duplicate detection.
        :return: Tuple of (TextSimilarityData, InferenceTiming)
        """
        if not self.is_ready():
            raise ModelNotLoadedException(self.name)

        start_total = time.perf_counter()

        # 1. Validation & Input Preparation
        start_prep = time.perf_counter()
        clean_text1 = self._validate_text(text1, "text1")
        clean_text2 = self._validate_text(text2, "text2")

        if threshold < -1.0 or threshold > 1.0:
            raise InvalidInputException(f"Similarity threshold must be between -1.0 and 1.0 (received {threshold}).")

        metrics1 = TextMetrics(
            character_count=len(clean_text1),
            word_count=len(clean_text1.split()),
        )
        metrics2 = TextMetrics(
            character_count=len(clean_text2),
            word_count=len(clean_text2.split()),
        )
        prep_ms = (time.perf_counter() - start_prep) * 1000.0

        # 2. Forward Pass Inference
        start_infer = time.perf_counter()
        with torch.no_grad():
            embeddings = self._model_instance.encode(
                [clean_text1, clean_text2],
                convert_to_tensor=True,
                normalize_embeddings=True,
                device=self.device,
            )
        infer_ms = (time.perf_counter() - start_infer) * 1000.0

        # 3. Compute Cosine Similarity (Dot product of L2-normalized unit vectors)
        start_post = time.perf_counter()
        vec1 = embeddings[0]
        vec2 = embeddings[1]
        cos_sim = torch.dot(vec1, vec2).item()

        # Clamp strictly to [-1.0, 1.0]
        similarity_score = round(max(-1.0, min(1.0, float(cos_sim))), 6)
        similarity_percent = round(max(0.0, min(100.0, ((similarity_score + 1.0) / 2.0) * 100.0)), 2)
        is_duplicate = bool(similarity_score >= threshold)

        sim_data = TextSimilarityData(
            similarity_score=similarity_score,
            similarity_percent=similarity_percent,
            is_probable_duplicate=is_duplicate,
            metric="cosine",
            threshold=threshold,
            text1_metrics=metrics1,
            text2_metrics=metrics2,
        )
        post_ms = (time.perf_counter() - start_post) * 1000.0

        total_ms = (time.perf_counter() - start_total) * 1000.0

        timing = InferenceTiming(
            preprocess_ms=round(prep_ms, 2),
            inference_ms=round(infer_ms, 2),
            postprocess_ms=round(post_ms, 2),
            total_ms=round(total_ms, 2),
        )

        return sim_data, timing

    def predict(self, input_data: Any, **kwargs) -> Any:
        """
        Generic prediction dispatcher for text embedding and similarity.
        """
        if isinstance(input_data, dict):
            if "text1" in input_data and "text2" in input_data:
                return self.compute_similarity(input_data["text1"], input_data["text2"], **kwargs)
            if "text" in input_data or "texts" in input_data:
                return self.embed_text(
                    text=input_data.get("text"),
                    texts=input_data.get("texts"),
                    **kwargs
                )
        if isinstance(input_data, list):
            return self.embed_text(texts=input_data, **kwargs)
        if isinstance(input_data, str):
            return self.embed_text(text=input_data, **kwargs)

        raise InvalidInputException("Unsupported input format for Sentence Transformers model.")
