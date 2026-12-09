/**
 * SahyogCity Backend — AI Client Service
 *
 * Communicates with the FastAPI AI microservice over the internal Docker network.
 * Transmits multimodal complaint requests via multipart/form-data (metadata JSON + in-memory media binary streams).
 *
 * Contract:
 * - Authoritative entrypoint: POST /api/v1/ai/recommend
 * - Subphase 10A Optical Character Recognition: POST /api/v1/ai/easyocr/extract
 * - Subphase 10A Audio Transcription: POST /api/v1/ai/whisper/transcribe
 * - Subphase 10B Dense Text Embeddings: POST /api/v1/ai/sentence_transformers/embed
 * - Subphase 10B Visual Embeddings: POST /api/v1/ai/clip/embed
 * - Maximum 25 MB request payload ceiling
 * - Private MinIO streams, zero public URLs, zero base64 encoding
 * - Strict error classification (Transient vs Permanent) for retry and circuit breaker isolation
 */

'use strict';

const config = require('../config');

const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB ceiling
const REQUEST_TIMEOUT_MS = 30000; // 30 seconds

class AIClientError extends Error {
  constructor(message, statusCode = 502, code = 'AI_SERVICE_ERROR', details = null) {
    super(message);
    this.name = 'AIClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Classifies an error caught during AI execution into Transient (Retryable) vs Permanent (Non-Retryable).
 *
 * Only transient service/network errors increment the circuit breaker and schedule retries.
 * Client errors (400, 413, 422), domain validation errors, and storage 404s are isolated.
 *
 * @param {Error|any} error
 * @returns {{ isTransient: boolean, category: string, statusCode: number|null }}
 */
function classifyError(error) {
  if (!error) {
    return { isTransient: false, category: 'UNKNOWN', statusCode: null };
  }

  // 1. Structured AIClientError inspection
  if (error instanceof AIClientError || error.name === 'AIClientError' || error.statusCode || error.code) {
    const status = error.statusCode || null;
    const code = error.code || '';

    // Permanent client/payload/validation errors (isolated from circuit breaker)
    if (status === 400 || code === 'INVALID_REQUEST') {
      return { isTransient: false, category: 'INVALID_REQUEST', statusCode: 400 };
    }
    if (status === 413 || code === 'PAYLOAD_TOO_LARGE') {
      return { isTransient: false, category: 'PAYLOAD_TOO_LARGE', statusCode: 413 };
    }
    if (status === 422 || code === 'UNPROCESSABLE_ENTITY' || code === 'SCHEMA_VALIDATION_ERROR') {
      return { isTransient: false, category: 'SCHEMA_VALIDATION_ERROR', statusCode: 422 };
    }

    // Transient service errors (502, 503, 504, timeout, connection drop)
    if (
      status === 502 ||
      status === 503 ||
      status === 504 ||
      code === 'AI_TIMEOUT' ||
      code === 'AI_CONNECTION_FAILED' ||
      code === 'SERVICE_UNAVAILABLE'
    ) {
      return { isTransient: true, category: 'SERVICE_UNAVAILABLE', statusCode: status || 503 };
    }
  }

  // 2. Network socket / system errors
  const errCode = error.code || '';
  const errMsg = (error.message || '').toLowerCase();

  if (
    errCode === 'ECONNREFUSED' ||
    errCode === 'ETIMEDOUT' ||
    errCode === 'EHOSTUNREACH' ||
    errCode === 'ECONNRESET' ||
    errCode === 'EPIPE' ||
    error.name === 'TimeoutError' ||
    error.name === 'AbortError' ||
    errMsg.includes('timeout') ||
    errMsg.includes('econnrefused') ||
    errMsg.includes('failed to connect')
  ) {
    return { isTransient: true, category: 'NETWORK_ERROR', statusCode: 503 };
  }

  // 3. Domain validation errors from aiResultValidator
  if (
    errMsg.includes('validation') ||
    errMsg.includes('domain rule') ||
    errMsg.includes('invalid priority') ||
    errMsg.includes('invalid department') ||
    errMsg.includes('confidence')
  ) {
    return { isTransient: false, category: 'DOMAIN_VALIDATION_ERROR', statusCode: 422 };
  }

  // 4. MinIO media errors
  if (errMsg.includes('nosuchkey') || errMsg.includes('not found') || errCode === 'NoSuchKey') {
    return { isTransient: false, category: 'MEDIA_NOT_FOUND', statusCode: 404 };
  }

  // Default: Non-transient unhandled exception
  return { isTransient: false, category: 'INTERNAL_ERROR', statusCode: 500 };
}

/**
 * Sends a multimodal recommendation request to the AI service.
 *
 * @param {object} params
 * @param {object} params.metadata - Complaint metadata (title, description, category, severity, location, etc.).
 * @param {Array<{buffer: Buffer, filename: string, mimeType: string}>} [params.mediaFiles=[]] - Attached image/audio binary buffers.
 * @returns {Promise<object>} Raw parsed JSON response from the AI service.
 * @throws {AIClientError} If request fails, times out, or exceeds upload ceiling.
 */
async function generateRecommendation({ metadata, mediaFiles = [] }) {
  if (!metadata || typeof metadata !== 'object') {
    throw new AIClientError('metadata object is required for AI recommendation.', 400, 'INVALID_REQUEST');
  }

  // 1. Enforce 25 MB total upload ceiling
  let totalMediaBytes = 0;
  if (Array.isArray(mediaFiles)) {
    for (const file of mediaFiles) {
      if (file && file.buffer) {
        totalMediaBytes += file.buffer.length;
      }
    }
  }

  if (totalMediaBytes > MAX_UPLOAD_SIZE_BYTES) {
    throw new AIClientError(
      `Media payload (${(totalMediaBytes / (1024 * 1024)).toFixed(2)} MB) exceeds 25 MB request ceiling.`,
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  // 2. Construct multipart/form-data payload
  const formData = new FormData();

  // Part 1: metadata JSON string
  const metadataJsonString = JSON.stringify(metadata);
  formData.append('metadata', metadataJsonString);

  // Part 2+: Image and Audio binary files (Video is strictly metadata-only in Phase 9H)
  if (Array.isArray(mediaFiles)) {
    for (const file of mediaFiles) {
      if (!file || !file.buffer || !file.filename) continue;

      const mime = (file.mimeType || '').toLowerCase();
      // Skip video files — video is strictly metadata-only
      if (mime.startsWith('video/')) {
        continue;
      }

      // Append image or audio binary
      const blob = new Blob([file.buffer], { type: mime || 'application/octet-stream' });
      formData.append('media_file', blob, file.filename);
    }
  }

  // 3. Issue HTTP request over internal network
  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ai/recommend`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const responseText = await response.text();
    let responseJson;
    try {
      responseJson = JSON.parse(responseText);
    } catch (_) {
      throw new AIClientError(
        `AI Service returned non-JSON response (HTTP ${response.status}): ${responseText.substring(0, 200)}`,
        response.status || 502,
        'AI_INVALID_RESPONSE'
      );
    }

    if (!response.ok) {
      const errorMsg = responseJson.message || responseJson.detail || responseJson.error || `HTTP ${response.status}`;
      throw new AIClientError(
        `AI Service error (${response.status}): ${errorMsg}`,
        response.status,
        'AI_SERVICE_HTTP_ERROR',
        responseJson
      );
    }

    return responseJson;
  } catch (err) {
    if (err instanceof AIClientError) {
      throw err;
    }
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AIClientError(`AI Service request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, 504, 'AI_TIMEOUT');
    }
    throw new AIClientError(`Failed to connect to AI service: ${err.message}`, 503, 'AI_CONNECTION_FAILED');
  }
}

/**
 * Extracts OCR text from an image buffer using EasyOCR.
 *
 * @param {object} params
 * @param {Buffer} params.buffer - Image binary buffer.
 * @param {string} [params.filename='upload.jpg'] - Image filename.
 * @param {string} [params.mimeType='image/jpeg'] - Image MIME type.
 * @param {number} [params.minConfidence=0.3] - Minimum confidence threshold.
 * @param {boolean} [params.paragraph=false] - Whether to combine into paragraph blocks.
 * @returns {Promise<object>} Extracted text data including full_text, regions, and summary.
 */
async function extractOcr({ buffer, filename = 'upload.jpg', mimeType = 'image/jpeg', minConfidence = 0.3, paragraph = false }) {
  if (!buffer || buffer.length === 0) {
    throw new AIClientError('Image buffer is required for OCR extraction.', 400, 'INVALID_REQUEST');
  }

  const formData = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  formData.append('file', blob, filename);

  const queryParams = new URLSearchParams({
    min_confidence: minConfidence.toString(),
    paragraph: paragraph.toString(),
  });

  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ai/easyocr/extract?${queryParams.toString()}`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const responseJson = await response.json();
    if (!response.ok) {
      const errorMsg = responseJson.message || responseJson.detail || `HTTP ${response.status}`;
      throw new AIClientError(`EasyOCR error (${response.status}): ${errorMsg}`, response.status, 'OCR_ERROR', responseJson);
    }

    return responseJson;
  } catch (err) {
    if (err instanceof AIClientError) throw err;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AIClientError(`EasyOCR request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, 504, 'AI_TIMEOUT');
    }
    throw new AIClientError(`Failed to connect to EasyOCR service: ${err.message}`, 503, 'AI_CONNECTION_FAILED');
  }
}

/**
 * Transcribes an audio recording buffer using Whisper.
 *
 * @param {object} params
 * @param {Buffer} params.buffer - Audio binary buffer.
 * @param {string} [params.filename='audio.wav'] - Audio filename.
 * @param {string} [params.mimeType='audio/wav'] - Audio MIME type.
 * @returns {Promise<object>} Transcribed text, language, segments, and timing.
 */
async function transcribeAudio({ buffer, filename = 'audio.wav', mimeType = 'audio/wav' }) {
  if (!buffer || buffer.length === 0) {
    throw new AIClientError('Audio buffer is required for Whisper transcription.', 400, 'INVALID_REQUEST');
  }

  const formData = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  formData.append('file', blob, filename);

  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ai/whisper/transcribe`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const responseJson = await response.json();
    if (!response.ok) {
      const errorMsg = responseJson.message || responseJson.detail || `HTTP ${response.status}`;
      throw new AIClientError(`Whisper error (${response.status}): ${errorMsg}`, response.status, 'WHISPER_ERROR', responseJson);
    }

    return responseJson;
  } catch (err) {
    if (err instanceof AIClientError) throw err;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AIClientError(`Whisper request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, 504, 'AI_TIMEOUT');
    }
    throw new AIClientError(`Failed to connect to Whisper service: ${err.message}`, 503, 'AI_CONNECTION_FAILED');
  }
}

/**
 * Generates a dense 384-dimensional text embedding vector using Sentence Transformers.
 *
 * @param {object} params
 * @param {string} params.text - Input text string.
 * @param {boolean} [params.normalize=true] - Whether to L2-normalize the vector.
 * @returns {Promise<number[]>} Array of 384 Float32 numbers.
 */
async function generateTextEmbedding({ text, normalize = true }) {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    throw new AIClientError('Text string is required for text embedding generation.', 400, 'INVALID_REQUEST');
  }

  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ai/sentence_transformers/embed`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, normalize }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const responseJson = await response.json();
    if (!response.ok) {
      const errorMsg = responseJson.message || responseJson.detail || `HTTP ${response.status}`;
      throw new AIClientError(`SentenceTransformers error (${response.status}): ${errorMsg}`, response.status, 'TEXT_EMBED_ERROR', responseJson);
    }

    return responseJson.data?.embedding || [];
  } catch (err) {
    if (err instanceof AIClientError) throw err;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AIClientError(`Text embedding request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, 504, 'AI_TIMEOUT');
    }
    throw new AIClientError(`Failed to connect to SentenceTransformers service: ${err.message}`, 503, 'AI_CONNECTION_FAILED');
  }
}

/**
 * Generates a dense 512-dimensional visual embedding vector using CLIP.
 *
 * @param {object} params
 * @param {Buffer} params.buffer - Image binary buffer.
 * @param {string} [params.filename='image.jpg'] - Image filename.
 * @param {string} [params.mimeType='image/jpeg'] - Image MIME type.
 * @param {boolean} [params.normalize=true] - Whether to L2-normalize the vector.
 * @returns {Promise<number[]>} Array of 512 Float32 numbers.
 */
async function generateImageEmbedding({ buffer, filename = 'image.jpg', mimeType = 'image/jpeg', normalize = true }) {
  if (!buffer || buffer.length === 0) {
    throw new AIClientError('Image buffer is required for CLIP embedding generation.', 400, 'INVALID_REQUEST');
  }

  const formData = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  formData.append('file', blob, filename);

  const queryParams = new URLSearchParams({ normalize: normalize.toString() });
  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ai/clip/embed?${queryParams.toString()}`;

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const responseJson = await response.json();
    if (!response.ok) {
      const errorMsg = responseJson.message || responseJson.detail || `HTTP ${response.status}`;
      throw new AIClientError(`CLIP error (${response.status}): ${errorMsg}`, response.status, 'CLIP_EMBED_ERROR', responseJson);
    }

    return responseJson.data?.embedding || [];
  } catch (err) {
    if (err instanceof AIClientError) throw err;
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new AIClientError(`CLIP embedding request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, 504, 'AI_TIMEOUT');
    }
    throw new AIClientError(`Failed to connect to CLIP service: ${err.message}`, 503, 'AI_CONNECTION_FAILED');
  }
}

/**
 * Checks AI Service health status.
 *
 * @returns {Promise<object>} Health response object.
 */
async function checkHealth() {
  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/health`;
  const res = await fetch(targetUrl, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new AIClientError(`AI Service health check returned HTTP ${res.status}`, res.status);
  }
  return await res.json();
}

/**
 * Checks AI Service model readiness.
 *
 * @returns {Promise<object>} Readiness response object.
 */
async function checkReadiness() {
  const targetUrl = `${config.AI_SERVICE_URL.replace(/\/+$/, '')}/api/v1/ready`;
  const res = await fetch(targetUrl, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new AIClientError(`AI Service readiness check returned HTTP ${res.status}`, res.status);
  }
  return await res.json();
}

module.exports = {
  MAX_UPLOAD_SIZE_BYTES,
  AIClientError,
  classifyError,
  generateRecommendation,
  extractOcr,
  transcribeAudio,
  generateTextEmbedding,
  generateImageEmbedding,
  checkHealth,
  checkReadiness,
};
