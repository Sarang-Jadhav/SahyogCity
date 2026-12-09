# SahyogCity AI Service — Dockerfile
# Python 3.11 slim for the FastAPI service
# Phase 9B: AI Service with local CPU-optimized YOLOv8 Nano

FROM python:3.11-slim

# Set working directory
WORKDIR /app

# Install system dependencies (curl for healthcheck, libgl/libglib for opencv/imaging, ffmpeg for audio decoding)
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl libgl1 libglib2.0-0 ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first for layer caching
COPY requirements.txt ./

# Install CPU-only PyTorch first to prevent downloading 1.5GB+ NVIDIA CUDA packages
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch torchvision

# Install remaining Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code (tests/ is excluded from runtime image; mounted in dev via docker-compose.yml)
COPY main.py ./
COPY app/ ./app/

# Create model directory
RUN mkdir -p /app/models

# Expose FastAPI port
EXPOSE 8000

# Health check
HEALTHCHECK --interval=15s --timeout=5s --retries=5 --start-period=30s \
  CMD curl -f http://localhost:8000/health || exit 1

# Start Uvicorn server
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
