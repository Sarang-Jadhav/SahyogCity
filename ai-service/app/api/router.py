"""
SahyogCity AI Service — Central API Router

Aggregates versioned routes under /api/v1 prefix:
- Health & Readiness: /api/v1/health, /api/v1/ready
- Model Metadata: /api/v1/models
- System Info: /api/v1/info
- YOLO Object Detection: /api/v1/ai/yolo/analyze, /api/v1/yolo/analyze
"""

from fastapi import APIRouter
from app.api.v1 import health, models, info, yolo, clip, easyocr, whisper, sentence_transformers, recommendations

api_v1_router = APIRouter(prefix="/api/v1")

# Mount v1 feature routers
api_v1_router.include_router(health.router, tags=["Health"])
api_v1_router.include_router(models.router)
api_v1_router.include_router(info.router)

# Mount YOLO router under both /ai/yolo and /yolo for route flexibility
api_v1_router.include_router(yolo.router, prefix="/ai/yolo")
api_v1_router.include_router(yolo.router, prefix="/yolo")

# Mount CLIP router under both /ai/clip and /clip for route flexibility
api_v1_router.include_router(clip.router, prefix="/ai/clip")
api_v1_router.include_router(clip.router, prefix="/clip")

# Mount EasyOCR router under both /ai/easyocr and /easyocr for route flexibility
api_v1_router.include_router(easyocr.router, prefix="/ai/easyocr")
api_v1_router.include_router(easyocr.router, prefix="/easyocr")

# Mount Whisper router under both /ai/whisper and /whisper for route flexibility
api_v1_router.include_router(whisper.router, prefix="/ai/whisper")
api_v1_router.include_router(whisper.router, prefix="/whisper")

# Mount Sentence Transformers router under /ai/sentence_transformers, /sentence_transformers, /ai/text, /text
api_v1_router.include_router(sentence_transformers.router, prefix="/ai/sentence_transformers")
api_v1_router.include_router(sentence_transformers.router, prefix="/sentence_transformers")
api_v1_router.include_router(sentence_transformers.router, prefix="/ai/text")
api_v1_router.include_router(sentence_transformers.router, prefix="/text")

# Mount Recommendations & Priority Scoring router under /ai and root for alias flexibility
api_v1_router.include_router(recommendations.router, prefix="/ai")
api_v1_router.include_router(recommendations.router)




