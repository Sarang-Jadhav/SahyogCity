"""
SahyogCity AI Service — Standardized Pydantic Data Contracts

Defines domain models, enums, request schemas, and response envelopes
for health, readiness, model management, system introspection, and YOLO image analysis.
"""

from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class ModelStatusEnum(str, Enum):
    """Lifecycle status states for local AI models."""
    NOT_LOADED = "not_loaded"
    LOADING = "loading"
    READY = "ready"
    FAILED = "failed"
    DISABLED = "disabled"


class ModelTypeEnum(str, Enum):
    """Categorical types of AI models supported in SahyogCity."""
    OBJECT_DETECTION = "object_detection"
    IMAGE_EMBEDDING = "image_embedding"
    OCR = "ocr"
    AUDIO_TRANSCRIPTION = "audio_transcription"
    TEXT_EMBEDDING = "text_embedding"
    CUSTOM = "custom"


class HealthResponse(BaseModel):
    """Liveness response schema for GET /health."""
    model_config = ConfigDict(protected_namespaces=())

    status: str = Field(default="ok", description="Service health indicator")
    service: str = Field(default="sahyogcity-ai-service", description="Service identifier")
    version: str = Field(default="1.0.0-phase9c", description="Current service release version")
    environment: str = Field(description="Active runtime environment")
    timestamp: str = Field(description="ISO-8601 UTC timestamp of the check")
    device: str = Field(description="Configured compute device (cpu | cuda | mps)")
    uptime_seconds: float = Field(description="Process uptime in seconds")


class ModelMetadata(BaseModel):
    """Descriptive metadata and runtime status for a registered AI model."""
    model_config = ConfigDict(protected_namespaces=())

    name: str = Field(description="Unique identifier of the model (e.g. yolo, clip, whisper)")
    model_type: ModelTypeEnum = Field(description="Functional category of the model")
    description: str = Field(description="Human-readable description of model purpose and capabilities")
    status: ModelStatusEnum = Field(default=ModelStatusEnum.NOT_LOADED, description="Current lifecycle state")
    device: str = Field(default="cpu", description="Compute device assigned to this model")
    target_phase: str = Field(description="Associated project implementation phase (e.g. Phase 9B)")
    is_loaded: bool = Field(default=False, description="Whether model weights are actively loaded in memory")
    version: Optional[str] = Field(default=None, description="Model architecture or checkpoint version")
    metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Additional arbitrary metadata")


class ReadinessResponse(BaseModel):
    """Readiness response schema for GET /ready, separating service health from model readiness."""
    model_config = ConfigDict(protected_namespaces=())

    status: str = Field(default="ready", description="Overall readiness status")
    service_ready: bool = Field(default=True, description="Whether the FastAPI web server is ready for requests")
    models_loaded: bool = Field(default=False, description="Whether all required core models are loaded in memory")
    total_registered_models: int = Field(description="Total count of models registered in the ModelManager")
    total_loaded_models: int = Field(description="Count of models with status READY")
    models: Dict[str, Dict[str, Any]] = Field(description="Summary dictionary of registered model states")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


class ModelListResponse(BaseModel):
    """Envelope response for GET /api/v1/models."""
    model_config = ConfigDict(protected_namespaces=())

    status: str = Field(default="success")
    total: int = Field(description="Total number of registered models")
    data: List[ModelMetadata] = Field(description="List of model metadata records")


class ModelInfoResponse(BaseModel):
    """Envelope response for GET /api/v1/models/{name}."""
    model_config = ConfigDict(protected_namespaces=())

    status: str = Field(default="success")
    data: ModelMetadata = Field(description="Model metadata record")


class SystemInfoResponse(BaseModel):
    """System introspection response for GET /api/v1/info."""
    model_config = ConfigDict(protected_namespaces=())

    service: str = Field(default="sahyogcity-ai-service")
    version: str = Field(default="1.0.0-phase9c")
    environment: str = Field(description="Runtime environment")
    device: str = Field(description="Compute device")
    model_dir: str = Field(description="Local models directory")
    python_version: str = Field(description="Active Python interpreter version")
    supported_model_types: List[str] = Field(description="List of supported model type categories")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9B: YOLO Image Analysis Schemas
# ─────────────────────────────────────────────────────────────────────────────

class BoundingBoxNormalized(BaseModel):
    """Normalized bounding box coordinates (values between 0.0 and 1.0)."""
    x_min: float = Field(description="Normalized left coordinate (0.0 - 1.0)")
    y_min: float = Field(description="Normalized top coordinate (0.0 - 1.0)")
    x_max: float = Field(description="Normalized right coordinate (0.0 - 1.0)")
    y_max: float = Field(description="Normalized bottom coordinate (0.0 - 1.0)")


class BoundingBox(BaseModel):
    """Absolute and normalized bounding box coordinates for a detected object."""
    x_min: float = Field(description="Left pixel coordinate")
    y_min: float = Field(description="Top pixel coordinate")
    x_max: float = Field(description="Right pixel coordinate")
    y_max: float = Field(description="Bottom pixel coordinate")
    width: float = Field(description="Box width in pixels")
    height: float = Field(description="Box height in pixels")
    normalized: BoundingBoxNormalized = Field(description="Normalized relative coordinates")


class YoloDetection(BaseModel):
    """Structured detection item returned by YOLO inference."""
    class_id: int = Field(description="COCO class index ID")
    class_name: str = Field(description="Detected label name (e.g. car, traffic light, stop sign, person, dog)")
    confidence: float = Field(description="Prediction confidence score (0.0 - 1.0)")
    bounding_box: BoundingBox = Field(description="Bounding box coordinates")


class ImageMetadata(BaseModel):
    """Technical metadata for the processed image."""
    filename: str = Field(description="Original uploaded file name")
    content_type: str = Field(description="Detected MIME content type")
    width: int = Field(description="Image width in pixels")
    height: int = Field(description="Image height in pixels")
    size_bytes: int = Field(description="Image file size in bytes")


class InferenceTiming(BaseModel):
    """Latency breakdown for inference execution in milliseconds."""
    preprocess_ms: float = Field(description="Image decoding and tensor preprocessing time in ms")
    inference_ms: float = Field(description="Model neural network forward-pass execution time in ms")
    postprocess_ms: float = Field(description="Postprocessing and vector normalization time in ms")
    total_ms: float = Field(description="End-to-end processing latency in ms")


class YoloAnalysisSummary(BaseModel):
    """High-level summary of detections in the image."""
    total_detections: int = Field(description="Number of detected objects passing the confidence threshold")
    detected_classes: List[str] = Field(description="Unique list of detected class names")
    class_counts: Dict[str, int] = Field(description="Count breakdown per detected class")


class YoloAnalysisResponse(BaseModel):
    """Complete response envelope for POST /api/v1/ai/yolo/analyze."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, device, phase)")
    image: ImageMetadata = Field(description="Input image metadata")
    parameters: Dict[str, Any] = Field(description="Inference parameters used (confidence threshold, IOU threshold)")
    summary: YoloAnalysisSummary = Field(description="Summary of detection counts")
    detections: List[YoloDetection] = Field(description="List of detected objects with bounding boxes")
    timing_ms: InferenceTiming = Field(description="Inference execution timing metrics")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9C: CLIP Image Embedding & Similarity Schemas
# ─────────────────────────────────────────────────────────────────────────────

class ClipEmbedData(BaseModel):
    """Normalized embedding vector payload."""
    dimension: int = Field(default=512, description="Vector embedding dimension size")
    embedding: List[float] = Field(description="L2-normalized 512-dimensional float vector")
    is_normalized: bool = Field(default=True, description="Whether the embedding vector has unit norm (||v||=1.0)")
    norm: float = Field(default=1.0, description="Calculated L2 norm of the vector")


class ClipEmbedResponse(BaseModel):
    """Complete response envelope for POST /api/v1/ai/clip/embed."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    image: ImageMetadata = Field(description="Input image metadata")
    data: ClipEmbedData = Field(description="Generated visual embedding vector")
    timing_ms: InferenceTiming = Field(description="Latency metrics for preprocessing, inference, and normalization")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


class ClipSimilarityData(BaseModel):
    """Visual similarity comparison result for two images."""
    similarity_score: float = Field(description="Cosine similarity score between image1 and image2 (-1.0 to 1.0)")
    similarity_percent: float = Field(default=0.0, description="Similarity percentage mapped to [0.0, 100.0]%")
    is_probable_duplicate: bool = Field(default=False, description="Flag indicating if similarity exceeds duplicate threshold (>= 0.90)")
    metric: str = Field(default="cosine", description="Distance/similarity metric applied")
    image1: ImageMetadata = Field(description="First input image metadata")
    image2: ImageMetadata = Field(description="Second input image metadata")


class ClipSimilarityResponse(BaseModel):
    """Complete response envelope for POST /api/v1/ai/clip/similarity."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    data: ClipSimilarityData = Field(description="Cosine similarity comparison payload")
    timing_ms: InferenceTiming = Field(description="End-to-end timing metrics for both image inferences and similarity computation")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9D: EasyOCR Text Extraction Schemas
# ─────────────────────────────────────────────────────────────────────────────

class TextRegion(BaseModel):
    """Single detected and recognized text region in an image."""
    text: str = Field(description="Extracted text content")
    confidence: float = Field(description="Confidence score for this text region (0.0 to 1.0)")
    bbox: List[List[int]] = Field(description="4 polygon corner points: [[x1, y1], [x2, y2], [x3, y3], [x4, y4]]")
    bounding_box: List[int] = Field(description="Axis-aligned rectangular box: [x_min, y_min, x_max, y_max]")
    normalized_bounding_box: List[float] = Field(description="Normalized coordinates: [norm_x_min, norm_y_min, norm_x_max, norm_y_max]")


class OcrSummary(BaseModel):
    """Aggregated summary of OCR extraction results."""
    total_regions: int = Field(default=0, description="Total number of recognized text regions above threshold")
    average_confidence: float = Field(default=0.0, description="Average confidence score across all accepted regions")
    highest_confidence: float = Field(default=0.0, description="Highest confidence score among accepted regions")
    has_text: bool = Field(default=False, description="Whether any text was detected and recognized above threshold")


class OcrExtractData(BaseModel):
    """Payload for extracted OCR text and detected regions."""
    full_text: str = Field(default="", description="Aggregated multi-line text extracted from the image")
    summary: OcrSummary = Field(description="Summary metrics of OCR extraction")
    regions: List[TextRegion] = Field(default_factory=list, description="List of recognized text regions with bounding boxes and confidence")


class OcrExtractResponse(BaseModel):
    """Complete response envelope for POST /api/v1/ai/easyocr/extract."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    image: ImageMetadata = Field(description="Input image metadata")
    data: OcrExtractData = Field(description="Extracted OCR text payload and regions")
    timing_ms: InferenceTiming = Field(description="Latency metrics for preprocessing, detection, recognition, and postprocessing")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9E: Whisper Audio Transcription Schemas
# ─────────────────────────────────────────────────────────────────────────────

class AudioMetadata(BaseModel):
    """Technical metadata for the processed audio file."""
    filename: str = Field(description="Original uploaded file name")
    content_type: str = Field(description="Detected MIME content type")
    size_bytes: int = Field(description="Audio file size in bytes")
    duration_seconds: Optional[float] = Field(default=None, description="Calculated duration of audio in seconds")


class WhisperSegment(BaseModel):
    """Individual transcription segment with timestamp bounds and factual Whisper metrics."""
    id: int = Field(description="Sequential segment index")
    start: float = Field(description="Segment start timestamp in seconds")
    end: float = Field(description="Segment end timestamp in seconds")
    text: str = Field(description="Transcribed text segment")
    avg_logprob: float = Field(description="Average log probability of tokens in this segment")
    no_speech_prob: float = Field(description="Estimated probability that this segment contains no speech")


class WhisperTranscribeData(BaseModel):
    """Payload for transcribed speech data and detected language."""
    text: str = Field(description="Full concatenated transcription text")
    language: str = Field(description="Detected or specified ISO 639-1 language code (e.g. 'en', 'hi')")
    language_probability: Optional[float] = Field(default=None, description="Raw softmax probability for detected language token (0.0 to 1.0)")
    segments: List[WhisperSegment] = Field(default_factory=list, description="List of timed transcription segments")
    word_count: int = Field(default=0, description="Total word count of transcribed text")


class WhisperTranscribeResponse(BaseModel):
    """Complete response envelope for POST /api/v1/ai/whisper/transcribe."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    audio: AudioMetadata = Field(description="Technical metadata of uploaded audio file")
    parameters: Dict[str, Any] = Field(description="Transcription parameters (language, task, temperature, device)")
    data: WhisperTranscribeData = Field(description="Transcribed speech payload and segment metadata")
    timing_ms: InferenceTiming = Field(description="Latency breakdown for preprocessing, inference, postprocessing, and total time")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9F: Sentence Transformers Text Embedding & Semantic Similarity Schemas
# ─────────────────────────────────────────────────────────────────────────────

class TextEmbedRequest(BaseModel):
    """Request payload for text embedding generation (single string or batch array)."""
    text: Optional[str] = Field(default=None, description="Single text string to encode (up to 4096 characters)")
    texts: Optional[List[str]] = Field(default=None, description="Batch array of text strings to encode (up to 32 items)")
    normalize: bool = Field(default=True, description="Whether to L2-normalize embeddings to unit length (||v||=1.0)")
    truncate: bool = Field(default=True, description="Whether to truncate input tokens exceeding model max sequence length")


class TextEmbedData(BaseModel):
    """Payload containing generated text embedding vector(s)."""
    dimension: int = Field(default=384, description="Vector embedding dimension size")
    embedding: Optional[List[float]] = Field(default=None, description="384-dimensional float vector for single text input")
    embeddings: Optional[List[List[float]]] = Field(default=None, description="List of 384-dimensional float vectors for batch input")
    is_normalized: bool = Field(default=True, description="Whether vectors are unit-normalized")
    norm: Optional[float] = Field(default=1.0, description="Calculated L2 norm of single embedding vector")
    character_count: Optional[int] = Field(default=None, description="Character count of processed single text")
    word_count: Optional[int] = Field(default=None, description="Word count of processed single text")
    total_texts: int = Field(default=1, description="Number of text strings processed in request")


class TextEmbedResponse(BaseModel):
    """Standardized response envelope for POST /api/v1/ai/sentence_transformers/embed."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    data: TextEmbedData = Field(description="Generated text embedding payload")
    timing_ms: InferenceTiming = Field(description="Latency breakdown for preprocessing, inference, postprocessing, and total time")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


class TextMetrics(BaseModel):
    """Basic text size metrics."""
    character_count: int = Field(description="Number of characters in text string")
    word_count: int = Field(description="Number of whitespace-separated words in text string")


class TextSimilarityRequest(BaseModel):
    """Request payload for semantic cosine similarity comparison between two texts."""
    text1: str = Field(description="First text string (up to 4096 characters)")
    text2: str = Field(description="Second text string (up to 4096 characters)")
    threshold: Optional[float] = Field(default=0.80, description="Initial configurable heuristic threshold for duplicate detection")


class TextSimilarityData(BaseModel):
    """Payload for semantic cosine similarity and duplicate heuristic evaluation."""
    similarity_score: float = Field(description="Cosine similarity score between text1 and text2 (-1.0 to 1.0)")
    similarity_percent: float = Field(default=0.0, description="Cosine similarity score mapped to percentage [0.0, 100.0]%")
    is_probable_duplicate: bool = Field(default=False, description="Flag indicating if similarity exceeds duplicate heuristic threshold")
    metric: str = Field(default="cosine", description="Distance/similarity metric applied")
    threshold: float = Field(default=0.80, description="Heuristic threshold applied for duplicate evaluation")
    text1_metrics: TextMetrics = Field(description="Text length metrics for first input")
    text2_metrics: TextMetrics = Field(description="Text length metrics for second input")


class TextSimilarityResponse(BaseModel):
    """Standardized response envelope for POST /api/v1/ai/sentence_transformers/similarity."""
    status: str = Field(default="success")
    model: Dict[str, Any] = Field(description="Model details (name, architecture, version, device, target_phase)")
    data: TextSimilarityData = Field(description="Semantic similarity comparison payload")
    timing_ms: InferenceTiming = Field(description="Latency breakdown for preprocessing, inference, postprocessing, and total time")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


# ─────────────────────────────────────────────────────────────────────────────
# Phase 9G: Explainable Priority Scoring & Recommendation Engine Schemas
# ─────────────────────────────────────────────────────────────────────────────

class PriorityTierEnum(str, Enum):
    """Valid priority tiers for municipal complaints."""
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class SeverityTierEnum(str, Enum):
    """Valid severity tiers for municipal complaints."""
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class ScoreFactorContribution(BaseModel):
    """Itemized contribution of a single factor in the explainable priority score."""
    factor_name: str = Field(description="Identifier of the scoring factor")
    score: float = Field(description="Points contributed by this factor")
    max_score: float = Field(description="Maximum points possible for this factor")
    description: str = Field(description="Human-readable explanation of this factor's contribution")


class PriorityScoreRequest(BaseModel):
    """Request payload for isolated explainable priority scoring."""
    severity: str = Field(description="Severity tier: LOW, MEDIUM, HIGH, CRITICAL")
    category_name: Optional[str] = Field(default=None, description="Civic category name (e.g. Sewage, Pothole)")
    text: Optional[str] = Field(default=None, description="Complaint text or combined description (up to 4096 characters)")
    cluster_count: int = Field(default=0, ge=0, description="Count of duplicate or nearby cluster reports (>= 0)")
    is_sensitive_zone: bool = Field(default=False, description="Flag indicating proximity to hospital, school, or critical arterial infrastructure")
    has_strong_evidence: bool = Field(default=False, description="Flag indicating strong corroborating evidence")


class PriorityRecommendationData(BaseModel):
    """Payload for explainable priority calculation and factor audit trail."""
    recommended_priority: str = Field(description="Recommended priority tier: LOW, MEDIUM, HIGH, CRITICAL")
    total_score: float = Field(description="Deterministic total score (0.0 to 100.0)")
    confidence: float = Field(description="Confidence score for priority recommendation (0.0 to 1.0)")
    sla_baseline_hours: int = Field(description="Standard SLA baseline in hours (12, 24, 48, 72)")
    factors: List[ScoreFactorContribution] = Field(description="Itemized factor contribution breakdown")
    explanations: List[str] = Field(description="Human-readable explanation list")


class PriorityScoreResponse(BaseModel):
    """Standardized response envelope for POST /api/v1/ai/priority/score."""
    status: str = Field(default="success")
    is_recommendation: bool = Field(default=True, description="Always true; AI outputs are advisory recommendations")
    requires_authority_confirmation: bool = Field(default=True, description="Always true; human authorities retain final override power")
    data: PriorityRecommendationData = Field(description="Priority scoring payload")
    timing_ms: Dict[str, float] = Field(description="Latency breakdown in milliseconds")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")


class DepartmentRecommendation(BaseModel):
    """Advisory department recommendation for municipal routing."""
    code: str = Field(description="Municipal department code (e.g. DEPT_ROADS, DEPT_SANITATION)")
    name: str = Field(description="Municipal department name")
    confidence: float = Field(description="Confidence score for department routing (0.0 to 1.0)")
    reasons: List[str] = Field(description="List of justifications/reasons for recommendation")
    requires_authority_review: bool = Field(default=False, description="True if evidence is ambiguous or confidence is low")


class SeverityRecommendation(BaseModel):
    """Advisory severity assessment."""
    recommended_severity: str = Field(description="Recommended severity tier: LOW, MEDIUM, HIGH, CRITICAL")
    confidence: float = Field(description="Confidence score (0.0 to 1.0)")
    matches_citizen_input: Optional[bool] = Field(default=None, description="Whether recommended severity matches citizen input")
    justification: str = Field(description="Explanation for severity recommendation")


class CategoryRecommendation(BaseModel):
    """Advisory category validation or inference."""
    recommended_category: str = Field(description="Recommended civic category name")
    confidence: float = Field(description="Confidence score (0.0 to 1.0)")
    matches_citizen_input: Optional[bool] = Field(default=None, description="Whether recommended category matches citizen input")
    justification: Optional[str] = Field(default=None, description="Explanation for category recommendation")


class EvidenceSummary(BaseModel):
    """Summary of multimodal evidence extracted and utilized."""
    text_hazard_keywords: List[str] = Field(default_factory=list, description="Hazard keywords detected in text description")
    ocr_keywords: List[str] = Field(default_factory=list, description="Hazard keywords detected in OCR extracted text")
    audio_keywords: List[str] = Field(default_factory=list, description="Hazard keywords detected in transcribed audio")
    detected_object_classes: List[str] = Field(default_factory=list, description="Object class labels detected by YOLO")
    has_image_evidence: bool = Field(default=False, description="Whether image evidence was processed")
    has_audio_evidence: bool = Field(default=False, description="Whether audio evidence was processed")


class LocationInput(BaseModel):
    """Optional geographic coordinates and address input."""
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0, description="Latitude coordinate")
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0, description="Longitude coordinate")
    address: Optional[str] = Field(default=None, description="Address or landmark text")


class ObjectDetectionInput(BaseModel):
    """Object detection item for recommendation reasoning."""
    class_name: str = Field(description="Detected object class label")
    confidence: float = Field(default=1.0, ge=0.0, le=1.0, description="Detection confidence score")


class RecommendationRequest(BaseModel):
    """Request payload for full multimodal complaint recommendation."""
    title: Optional[str] = Field(default=None, description="Complaint title (up to 200 characters)")
    description: Optional[str] = Field(default=None, description="Complaint detailed description (up to 4096 characters)")
    category_name: Optional[str] = Field(default=None, description="Citizen-selected category name")
    citizen_severity: Optional[str] = Field(default=None, description="Citizen-selected severity: LOW, MEDIUM, HIGH, CRITICAL")
    location: Optional[LocationInput] = Field(default=None, description="Location coordinates and address")
    extracted_ocr_text: Optional[str] = Field(default=None, description="Extracted OCR text if image was processed")
    transcribed_audio_text: Optional[str] = Field(default=None, description="Transcribed audio text if audio was processed")
    detected_objects: Optional[List[ObjectDetectionInput]] = Field(default=None, description="List of detected objects from YOLO")
    cluster_count: int = Field(default=0, ge=0, description="Count of duplicate or nearby cluster complaints")
    is_sensitive_zone: bool = Field(default=False, description="Flag indicating sensitive zone")


class RecommendationData(BaseModel):
    """Aggregated recommendation data payload."""
    department: DepartmentRecommendation = Field(description="Recommended municipal department")
    priority: PriorityRecommendationData = Field(description="Recommended priority and explainable score")
    severity: SeverityRecommendation = Field(description="Recommended severity")
    category: CategoryRecommendation = Field(description="Recommended category")
    evidence_summary: EvidenceSummary = Field(description="Summary of ingested evidence")


class RecommendationResponse(BaseModel):
    """Standardized response envelope for POST /api/v1/ai/recommend."""
    status: str = Field(default="success")
    is_recommendation: bool = Field(default=True, description="Always true; AI outputs are advisory recommendations")
    requires_authority_confirmation: bool = Field(default=True, description="Always true; human authorities retain final override power")
    data: RecommendationData = Field(description="Multimodal recommendation payload")
    timing_ms: Dict[str, float] = Field(description="Latency breakdown in milliseconds")
    timestamp: str = Field(description="ISO-8601 UTC timestamp")




