"""
SahyogCity AI Service — Configuration Management

Reads environment variables using pydantic-settings.
All configuration is sourced from environment variables with sensible defaults.
No secrets are hardcoded.

Phase 9B: YOLO Image Analysis.
"""

import os
from typing import Optional
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings sourced from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        protected_namespaces=(),
    )

    # Service Configuration
    ai_service_port: int = Field(default=8000, description="Port for the FastAPI service")
    ai_service_host: str = Field(default="0.0.0.0", description="Host address to bind the service")
    environment: str = Field(default="development", description="Runtime environment: development | production | test")
    log_level: str = Field(default="INFO", description="Logging level: DEBUG | INFO | WARNING | ERROR")
    max_upload_size_mb: int = Field(default=25, description="Maximum payload/file upload size in megabytes")

    # Model Storage Directory
    model_dir: str = Field(default="/app/models", description="Directory for local AI model weights and artifacts")

    # Compute Device (cpu | cuda | mps)
    ai_device: str = Field(default="cpu", description="Target compute device for AI inference (default: cpu)")

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9B: YOLO Model Configuration
    # ─────────────────────────────────────────────────────────────────────────
    yolo_model_path: str = Field(
        default="/app/models/yolov8n.pt",
        description="Path to local YOLOv8 Nano weights file"
    )
    yolo_default_conf: float = Field(
        default=0.25,
        description="Default confidence threshold for YOLO detections (0.01 to 1.0)"
    )
    yolo_default_iou: float = Field(
        default=0.45,
        description="Default Intersection-Over-Union (IoU) threshold for NMS"
    )
    yolo_auto_load: bool = Field(
        default=True,
        description="Whether to load YOLO model weights into memory during service startup"
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9C: CLIP Model Configuration
    # ─────────────────────────────────────────────────────────────────────────
    clip_model_name: str = Field(
        default="openai/clip-vit-base-patch32",
        description="CLIP model identifier from Hugging Face Hub"
    )
    clip_model_path: str = Field(
        default="/app/models/clip",
        description="Local directory path where CLIP model weights are stored"
    )
    clip_auto_load: bool = Field(
        default=True,
        description="Whether to load CLIP model weights into memory during service startup"
    )
    clip_embedding_dim: int = Field(
        default=512,
        description="Dimension size of CLIP visual embeddings"
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9D: EasyOCR Model Configuration
    # ─────────────────────────────────────────────────────────────────────────
    easyocr_model_path: str = Field(
        default="/app/models/easyocr",
        description="Local directory path where EasyOCR detector and recognizer models are stored"
    )
    easyocr_languages: str = Field(
        default="en",
        description="Comma-separated language codes for EasyOCR (e.g. 'en')"
    )
    easyocr_auto_load: bool = Field(
        default=True,
        description="Whether to load EasyOCR model into memory during service startup"
    )
    easyocr_default_min_conf: float = Field(
        default=0.20,
        description="Default minimum confidence threshold for text region extraction"
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9E: Whisper Model Configuration
    # ─────────────────────────────────────────────────────────────────────────
    whisper_model_name: str = Field(
        default="base",
        description="Whisper model architecture size (e.g. 'base')"
    )
    whisper_model_path: str = Field(
        default="/app/models/whisper",
        description="Local directory path where Whisper model weights are stored"
    )
    whisper_auto_load: bool = Field(
        default=True,
        description="Whether to load Whisper model into memory during service startup"
    )
    whisper_default_language: Optional[str] = Field(
        default=None,
        description="Default language code for Whisper (e.g. 'en'); None for auto-detection"
    )
    whisper_default_temperature: float = Field(
        default=0.0,
        description="Default decoding temperature (0.0 for deterministic greedy decoding)"
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9F: Sentence Transformers Model Configuration
    # ─────────────────────────────────────────────────────────────────────────
    sentence_transformers_model_name: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2",
        description="Sentence Transformers model identifier from Hugging Face Hub"
    )
    sentence_transformers_model_path: str = Field(
        default="/app/models/sentence_transformers",
        description="Local directory path where Sentence Transformers model weights are stored"
    )
    sentence_transformers_auto_load: bool = Field(
        default=True,
        description="Whether to load Sentence Transformers model into memory during service startup"
    )
    sentence_transformers_embedding_dim: int = Field(
        default=384,
        description="Embedding dimension of the Sentence Transformers model"
    )
    sentence_transformers_default_threshold: float = Field(
        default=0.80,
        description="Initial configurable heuristic threshold for duplicate detection"
    )
    sentence_transformers_max_seq_length: int = Field(
        default=256,
        description="Maximum sequence length in WordPiece tokens (model default truncation)"
    )
    sentence_transformers_max_char_length: int = Field(
        default=4096,
        description="Maximum allowable text input length in characters"
    )
    sentence_transformers_max_batch_size: int = Field(
        default=32,
        description="Maximum number of texts allowable in a single batch request"
    )

    # ─────────────────────────────────────────────────────────────────────────
    # Phase 9G: Explainable Priority Scoring & Recommendation Engine
    # ─────────────────────────────────────────────────────────────────────────
    priority_severity_base_low: int = Field(
        default=20,
        description="Base priority score contribution for LOW severity"
    )
    priority_severity_base_medium: int = Field(
        default=40,
        description="Base priority score contribution for MEDIUM severity"
    )
    priority_severity_base_high: int = Field(
        default=70,
        description="Base priority score contribution for HIGH severity"
    )
    priority_severity_base_critical: int = Field(
        default=90,
        description="Base priority score contribution for CRITICAL severity"
    )
    priority_category_max_bonus: int = Field(
        default=10,
        description="Maximum bonus score contribution for safety-critical civic categories"
    )
    priority_evidence_max_bonus: int = Field(
        default=5,
        description="Maximum bonus score contribution for strong multimodal AI evidence"
    )
    priority_context_max_bonus: int = Field(
        default=5,
        description="Maximum bonus score contribution for sensitive/high-impact context"
    )
    priority_cluster_max_bonus: int = Field(
        default=5,
        description="Maximum bonus score contribution for duplicate/cluster volume"
    )
    priority_threshold_low_max: int = Field(
        default=29,
        description="Upper score bound for LOW priority tier (0-29)"
    )
    priority_threshold_medium_max: int = Field(
        default=59,
        description="Upper score bound for MEDIUM priority tier (30-59)"
    )
    priority_threshold_high_max: int = Field(
        default=79,
        description="Upper score bound for HIGH priority tier (60-79)"
    )
    priority_threshold_critical_max: int = Field(
        default=100,
        description="Upper score bound for CRITICAL priority tier (80-100)"
    )


# Singleton settings instance
settings = Settings()
