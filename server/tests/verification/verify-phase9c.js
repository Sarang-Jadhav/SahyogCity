/**
 * SahyogCity — Phase 9C CLIP Image Embeddings & Visual Similarity Verification Suite
 *
 * Verifies that the Python/FastAPI AI service provides:
 * 1. CLIP ViT-B/32 Model Readiness & Metadata (/ready, /api/v1/models/clip)
 * 2. Primary embedding endpoint (POST /api/v1/ai/clip/embed)
 * 3. Primary similarity endpoint (POST /api/v1/ai/clip/similarity)
 * 4. Alias endpoints (POST /api/v1/clip/embed, POST /api/v1/clip/similarity)
 * 5. 512-dimensional L2-normalized vector output & telemetry (embedding_dim, timing_ms, image)
 * 6. Pairwise cosine visual similarity computation & duplicate flagging
 * 7. Security validations & error envelopes (invalid MIME, corrupted bytes, missing/empty file)
 * 8. Invariant preservation (YOLO remains READY, CPU execution, future models NOT_LOADED)
 */

'use strict';

const config = require('../../src/config/index');

const AI_BASE_URL = config.AI_SERVICE_URL || 'http://ai-service:8000';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ PASSED: ${message}`);
  } else {
    failedTests++;
    console.error(`  ❌ FAILED: ${message}`);
  }
}

async function requestJson(path, options = {}) {
  const url = `${AI_BASE_URL.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// 100x100 Valid Red JPEG
const VALID_JPEG_BASE64 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABkAGQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDi6KKK+ZP3EKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//Z';

// 100x100 Valid Green PNG
const VALID_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAIAAAD/gAIDAAAA5klEQVR4nO3QQQkAIADAQLV/Z63gXiLcJRibYw8urdcBPzErMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCswKzArMCs4iV8Bx6UARfcAAAAASUVORK5CYII=';

function computeL2Norm(vec) {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

async function sendSingleMultipart(path, filename, mimeType, buffer) {
  const url = `${AI_BASE_URL.replace(/\/$/, '')}${path}`;
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);

  const header = Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  const payload = Buffer.concat([header, buffer, footer]);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': payload.length.toString(),
    },
    body: payload,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function sendPairMultipart(path, file1, file2) {
  const url = `${AI_BASE_URL.replace(/\/$/, '')}${path}`;
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);

  const parts = [];

  if (file1) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="image1"; filename="${file1.filename}"\r\n` +
        `Content-Type: ${file1.mimeType}\r\n\r\n`
      )
    );
    parts.push(file1.buffer);
    parts.push(Buffer.from('\r\n'));
  }

  if (file2) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="image2"; filename="${file2.filename}"\r\n` +
        `Content-Type: ${file2.mimeType}\r\n\r\n`
      )
    );
    parts.push(file2.buffer);
    parts.push(Buffer.from('\r\n'));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const payload = Buffer.concat(parts);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': payload.length.toString(),
    },
    body: payload,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runPhase9CVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9C CLIP Image Embeddings & Similarity   ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. CLIP & Model Readiness Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying CLIP & YOLO Model Readiness in AI Service...');

    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');
    assert(readyRes.data.models && readyRes.data.models.clip, 'CLIP model entry exists in readiness map.');
    assert(readyRes.data.models.clip.status === 'ready', 'CLIP model lifecycle status is "ready".');
    assert(readyRes.data.models.clip.is_loaded === true, 'CLIP is_loaded flag is true.');

    // Invariant: YOLO remains ready
    assert(readyRes.data.models.yolo && readyRes.data.models.yolo.status === 'ready', 'YOLO model remains "ready".');
    assert(readyRes.data.models.yolo.is_loaded === true, 'YOLO is_loaded remains true.');

    // Invariant: Remaining models state check
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.easyocr.status), 'EasyOCR model status is valid (ready or not_loaded).');
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.whisper.status), 'Whisper model status is valid (ready or not_loaded).');
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.sentence_transformers.status), 'Sentence Transformers status is valid (ready or not_loaded).');

    const clipInfo = await requestJson('/api/v1/models/clip');
    assert(clipInfo.status === 200, 'GET /api/v1/models/clip returns HTTP 200 OK.');
    assert(clipInfo.data.data.name === 'clip', 'Model name is "clip".');
    assert(clipInfo.data.data.model_type === 'image_embedding', 'Model type is "image_embedding".');
    assert(clipInfo.data.data.target_phase === 'Phase 9C', 'Target phase is "Phase 9C".');
    assert(clipInfo.data.data.is_loaded === true, 'is_loaded is true in CLIP details.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. CLIP Image Embedding Generation (JPEG & PNG)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Testing CLIP Image Embedding Generation...');

    const jpegBuffer = Buffer.from(VALID_JPEG_BASE64, 'base64');
    const embedJpegRes = await sendSingleMultipart('/api/v1/ai/clip/embed', 'sample_pothole.jpg', 'image/jpeg', jpegBuffer);

    assert(embedJpegRes.status === 200, 'POST /api/v1/ai/clip/embed with JPEG returns HTTP 200 OK.');
    assert(embedJpegRes.data.status === 'success', 'Response status is "success".');
    assert(embedJpegRes.data.model && embedJpegRes.data.model.name === 'clip', 'Model name is clip.');
    assert(embedJpegRes.data.model.architecture.includes('CLIP ViT-B/32'), 'Architecture is ViT-B/32.');
    assert(embedJpegRes.data.data && embedJpegRes.data.data.dimension === 512, 'data.dimension is 512.');
    assert(Array.isArray(embedJpegRes.data.data.embedding), 'data.embedding is an array.');
    assert(embedJpegRes.data.data.embedding.length === 512, 'embedding vector length is exactly 512.');

    const l2Norm = computeL2Norm(embedJpegRes.data.data.embedding);
    assert(Math.abs(l2Norm - 1.0) < 0.01, `Embedding vector is L2 normalized (|norm - 1.0| < 0.01, actual: ${l2Norm.toFixed(4)}).`);

    assert(embedJpegRes.data.image && embedJpegRes.data.image.filename === 'sample_pothole.jpg', 'Image metadata filename matches.');
    assert(embedJpegRes.data.image.content_type === 'image/jpeg', 'Content type is image/jpeg.');
    assert(embedJpegRes.data.timing_ms && typeof embedJpegRes.data.timing_ms.total_ms === 'number', 'timing_ms telemetry is provided.');

    const pngBuffer = Buffer.from(VALID_PNG_BASE64, 'base64');
    const embedPngRes = await sendSingleMultipart('/api/v1/ai/clip/embed', 'test_garbage.png', 'image/png', pngBuffer);
    assert(embedPngRes.status === 200, 'POST /api/v1/ai/clip/embed with PNG returns HTTP 200 OK.');
    assert(embedPngRes.data.status === 'success', 'PNG embedding status is "success".');
    assert(embedPngRes.data.data.embedding.length === 512, 'PNG embedding length is 512.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Alias Routes Support
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Alias Routes (POST /api/v1/clip/embed & similarity)...');

    const aliasEmbedRes = await sendSingleMultipart('/api/v1/clip/embed', 'alias_embed.jpg', 'image/jpeg', jpegBuffer);
    assert(aliasEmbedRes.status === 200, 'POST /api/v1/clip/embed (alias) returns HTTP 200 OK.');
    assert(aliasEmbedRes.data.status === 'success', 'Alias embed status is "success".');
    assert(aliasEmbedRes.data.data.embedding.length === 512, 'Alias embed returns 512-dim vector.');

    const aliasSimRes = await sendPairMultipart(
      '/api/v1/clip/similarity',
      { filename: 'img1.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer },
      { filename: 'img2.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer }
    );
    assert(aliasSimRes.status === 200, 'POST /api/v1/clip/similarity (alias) returns HTTP 200 OK.');
    assert(aliasSimRes.data.status === 'success', 'Alias similarity status is "success".');
    assert(aliasSimRes.data.data.similarity_score >= 0.99, 'Alias similarity for identical images is >= 0.99.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Pairwise Cosine Similarity & Duplicate Flagging
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Visual Cosine Similarity & Duplicate Detection...');

    // 4.1 Identical Images -> Similarity >= 0.99, is_probable_duplicate = true
    const identicalSimRes = await sendPairMultipart(
      '/api/v1/ai/clip/similarity',
      { filename: 'report_evidence.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer },
      { filename: 'duplicate_evidence.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer }
    );

    assert(identicalSimRes.status === 200, 'Identical images similarity returns HTTP 200 OK.');
    assert(identicalSimRes.data.status === 'success', 'Similarity response status is "success".');
    assert(identicalSimRes.data.data.similarity_score >= 0.99, `Identical images similarity is >= 0.99 (actual: ${identicalSimRes.data.data.similarity_score.toFixed(4)}).`);
    assert(identicalSimRes.data.data.similarity_score <= 1.0001, `Identical images similarity is <= 1.0001 (actual: ${identicalSimRes.data.data.similarity_score.toFixed(4)}).`);
    assert(identicalSimRes.data.data.similarity_percent >= 99.0, 'similarity_percent is >= 99.0%.');
    assert(identicalSimRes.data.data.is_probable_duplicate === true, 'is_probable_duplicate is true for identical images.');
    assert(identicalSimRes.data.data.image1 && identicalSimRes.data.data.image1.filename === 'report_evidence.jpg', 'image1 metadata matches.');
    assert(identicalSimRes.data.data.image2 && identicalSimRes.data.data.image2.filename === 'duplicate_evidence.jpg', 'image2 metadata matches.');
    assert(identicalSimRes.data.timing_ms && typeof identicalSimRes.data.timing_ms.total_ms === 'number', 'timing_ms provided.');

    // 4.2 Different Images (Red JPEG vs Green PNG) -> Valid score in [-1.0, 1.0], lower than identical
    const diffSimRes = await sendPairMultipart(
      '/api/v1/ai/clip/similarity',
      { filename: 'red_pothole.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer },
      { filename: 'green_park.png', mimeType: 'image/png', buffer: pngBuffer }
    );

    assert(diffSimRes.status === 200, 'Different images similarity returns HTTP 200 OK.');
    assert(diffSimRes.data.status === 'success', 'Different images similarity status is "success".');
    const diffScore = diffSimRes.data.data.similarity_score;
    assert(diffScore >= -1.0 && diffScore <= 1.0, `Different images similarity is in valid cosine range [-1.0, 1.0] (actual: ${diffScore.toFixed(4)}).`);
    assert(diffScore < identicalSimRes.data.data.similarity_score, `Different images similarity (${diffScore.toFixed(4)}) is strictly lower than identical images (${identicalSimRes.data.data.similarity_score.toFixed(4)}).`);
    assert(diffSimRes.data.data.similarity_percent >= 0 && diffSimRes.data.data.similarity_percent <= 100, 'similarity_percent is a valid percentage in [0, 100].');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Input Validation & Error Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Input Validation, MIME Filtering & Error Handling...');

    // 5.1 Invalid MIME type (text/plain)
    const textBuffer = Buffer.from('Non-image text file payload');
    const invalidMimeRes = await sendSingleMultipart('/api/v1/ai/clip/embed', 'doc.txt', 'text/plain', textBuffer);
    assert(invalidMimeRes.status === 400, 'Invalid MIME (text/plain) rejected with HTTP 400.');
    assert(invalidMimeRes.data.status === 'error', 'Invalid MIME returns error envelope.');
    assert(invalidMimeRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 5.2 Corrupted image bytes
    const corruptBuffer = Buffer.from('FAKE_JPEG_GARBAGE_BYTES_1234567890');
    const corruptRes = await sendSingleMultipart('/api/v1/ai/clip/embed', 'corrupt.jpg', 'image/jpeg', corruptBuffer);
    assert(corruptRes.status === 400, 'Corrupted image bytes rejected with HTTP 400.');
    assert(corruptRes.data.error === 'INVALID_INPUT', 'Corrupted image error code is INVALID_INPUT.');

    // 5.3 Empty file (0 bytes)
    const emptyBuffer = Buffer.alloc(0);
    const emptyRes = await sendSingleMultipart('/api/v1/ai/clip/embed', 'empty.jpg', 'image/jpeg', emptyBuffer);
    assert(emptyRes.status === 400, 'Empty file rejected with HTTP 400.');
    assert(emptyRes.data.error === 'INVALID_INPUT', 'Empty file error code is INVALID_INPUT.');

    // 5.4 Corrupted second image in similarity comparison
    const corruptPairRes = await sendPairMultipart(
      '/api/v1/ai/clip/similarity',
      { filename: 'valid.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer },
      { filename: 'corrupted.jpg', mimeType: 'image/jpeg', buffer: corruptBuffer }
    );
    assert(corruptPairRes.status === 400, 'Corrupted second image in similarity rejected with HTTP 400.');
    assert(corruptPairRes.data.error === 'INVALID_INPUT', 'Corrupted image pair returns INVALID_INPUT.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Architectural Constraints & Invariants
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Architectural Invariants & Resource Safety...');

    const infoRes = await requestJson('/api/v1/info');
    assert(infoRes.data.device === 'cpu', 'AI execution device is strictly "cpu".');
    assert(infoRes.data.supported_model_types.includes('image_embedding'), 'image_embedding is listed in supported model types.');

    // Invariant: Response envelope format conforms to SahyogCity specification
    assert(typeof embedJpegRes.data.timestamp === 'string', 'Response contains ISO timestamp.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9C Test Results: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
    if (failedTests === 0) {
      console.log('  STATUS: ALL PHASE 9C CLIP EMBEDDING & SIMILARITY TESTS PASSED ✅');
    } else {
      console.log(`  STATUS: ${failedTests} TESTS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(failedTests === 0 ? 0 : 1);
  } catch (err) {
    console.error('Unexpected error running Phase 9C verification:', err);
    process.exit(1);
  }
}

runPhase9CVerification();
