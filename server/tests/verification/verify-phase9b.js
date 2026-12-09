/**
 * SahyogCity — Phase 9B YOLO Image Analysis Verification Suite
 *
 * Verifies that the Python/FastAPI AI service provides:
 * 1. YOLOv8 Nano Model Readiness & Metadata (/ready, /api/v1/models/yolo)
 * 2. Primary inference endpoint (POST /api/v1/ai/yolo/analyze)
 * 3. Alias inference endpoint (POST /api/v1/yolo/analyze)
 * 4. Image decoding & analysis across supported formats (JPEG, PNG)
 * 5. Structured response envelope & telemetry (detections, bbox, timing_ms, image, summary)
 * 6. Query parameter configuration (confidence_threshold, iou_threshold)
 * 7. Security validations & error envelopes (invalid MIME, corrupted bytes, missing/empty file)
 * 8. In-memory processing safety & performance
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

async function sendMultipartImage(path, filename, mimeType, buffer, queryParams = {}) {
  const baseUrl = `${AI_BASE_URL.replace(/\/$/, '')}${path}`;
  const queryStr = new URLSearchParams(queryParams).toString();
  const url = queryStr ? `${baseUrl}?${queryStr}` : baseUrl;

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

async function runPhase9BVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9B YOLO Image Analysis Suite           ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. YOLO Model Readiness & Status
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying YOLO Model Readiness & Status in AI Service...');
    
    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');
    assert(readyRes.data.models && readyRes.data.models.yolo, 'YOLO model entry exists in readiness map.');
    assert(readyRes.data.models.yolo.status === 'ready', 'YOLO model lifecycle status is "ready".');
    assert(readyRes.data.models.yolo.is_loaded === true, 'YOLO is_loaded flag is true.');

    // Invariant: candidate models state check
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.clip.status), 'CLIP model status is valid (ready or not_loaded).');
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.whisper.status), 'Whisper model status is valid (ready or not_loaded).');
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.sentence_transformers.status), 'Sentence Transformers status is valid (ready or not_loaded).');

    const yoloInfo = await requestJson('/api/v1/models/yolo');
    assert(yoloInfo.status === 200, 'GET /api/v1/models/yolo returns HTTP 200 OK.');
    assert(yoloInfo.data.data.name === 'yolo', 'Model name is "yolo".');
    assert(yoloInfo.data.data.model_type === 'object_detection', 'Model type is "object_detection".');
    assert(yoloInfo.data.data.target_phase === 'Phase 9B', 'Target phase is "Phase 9B".');
    assert(yoloInfo.data.data.is_loaded === true, 'is_loaded is true in model details.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. YOLO Analysis — Valid Image Formats (JPEG & PNG)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Testing YOLO Inference on Valid Image Formats...');

    const jpegBuffer = Buffer.from(VALID_JPEG_BASE64, 'base64');
    const jpegRes = await sendMultipartImage('/api/v1/ai/yolo/analyze', 'sample_pothole.jpg', 'image/jpeg', jpegBuffer);

    assert(jpegRes.status === 200, 'POST /api/v1/ai/yolo/analyze with JPEG returns HTTP 200 OK.');
    assert(jpegRes.data.status === 'success', 'Response status is "success".');
    assert(jpegRes.data.model && jpegRes.data.model.name === 'yolo', 'Model name is yolo.');
    assert(jpegRes.data.model && jpegRes.data.model.architecture === 'YOLOv8 Nano', 'Model architecture is YOLOv8 Nano.');
    assert(Array.isArray(jpegRes.data.detections), 'Detections is an array.');
    assert(jpegRes.data.image !== undefined, 'image metadata object is provided.');
    assert(jpegRes.data.image.filename === 'sample_pothole.jpg', 'image filename matches.');
    assert(jpegRes.data.image.content_type === 'image/jpeg', 'image content_type is image/jpeg.');
    assert(jpegRes.data.image.width === 100, 'image width is 100.');
    assert(jpegRes.data.image.height === 100, 'image height is 100.');
    assert(jpegRes.data.timing_ms !== undefined, 'timing_ms object is provided.');
    assert(typeof jpegRes.data.timing_ms.total_ms === 'number', 'timing_ms.total_ms is a number.');
    assert(typeof jpegRes.data.timing_ms.inference_ms === 'number', 'timing_ms.inference_ms is a number.');
    assert(jpegRes.data.summary !== undefined, 'summary object is provided.');
    assert(typeof jpegRes.data.summary.total_detections === 'number', 'summary.total_detections is a number.');

    const pngBuffer = Buffer.from(VALID_PNG_BASE64, 'base64');
    const pngRes = await sendMultipartImage('/api/v1/ai/yolo/analyze', 'test_evidence.png', 'image/png', pngBuffer);
    assert(pngRes.status === 200, 'POST /api/v1/ai/yolo/analyze with PNG returns HTTP 200 OK.');
    assert(pngRes.data.status === 'success', 'PNG analysis status is "success".');
    assert(pngRes.data.image.content_type === 'image/png', 'PNG content_type is image/png.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Alias Route Support
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Alias Route (POST /api/v1/yolo/analyze)...');
    const aliasRes = await sendMultipartImage('/api/v1/yolo/analyze', 'alias_test.jpg', 'image/jpeg', jpegBuffer);
    assert(aliasRes.status === 200, 'POST /api/v1/yolo/analyze (alias) returns HTTP 200 OK.');
    assert(aliasRes.data.status === 'success', 'Alias route response status is "success".');
    assert(aliasRes.data.model.architecture === 'YOLOv8 Nano', 'Alias route architecture matches.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Query Parameter Tuning (Confidence & IOU)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Confidence & IOU Parameter Tuning...');
    const customParamsRes = await sendMultipartImage(
      '/api/v1/ai/yolo/analyze',
      'params_test.jpg',
      'image/jpeg',
      jpegBuffer,
      { confidence_threshold: '0.65', iou_threshold: '0.50' }
    );
    assert(customParamsRes.status === 200, 'Inference with custom confidence_threshold=0.65 and iou_threshold=0.50 returns HTTP 200 OK.');
    assert(customParamsRes.data.status === 'success', 'Custom parameter response is "success".');
    assert(customParamsRes.data.parameters.confidence_threshold === 0.65, 'Applied confidence_threshold is 0.65.');
    assert(customParamsRes.data.parameters.iou_threshold === 0.50, 'Applied iou_threshold is 0.50.');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Input Validation & Security Bounds
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Input Validation, MIME Filtering & Error Handling...');

    // 5.1 Invalid MIME type (text/plain)
    const textBuffer = Buffer.from('This is not an image file');
    const textRes = await sendMultipartImage('/api/v1/ai/yolo/analyze', 'report.txt', 'text/plain', textBuffer);
    assert(textRes.status === 400, 'Invalid MIME (text/plain) rejected with HTTP 400.');
    assert(textRes.data.status === 'error', 'Invalid MIME returns error envelope.');
    assert(textRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 5.2 Corrupted image bytes with valid image/jpeg header
    const corruptBuffer = Buffer.from('FAKE_JPEG_NON_IMAGE_GARBAGE_BYTES_1234567890');
    const corruptRes = await sendMultipartImage('/api/v1/ai/yolo/analyze', 'corrupt.jpg', 'image/jpeg', corruptBuffer);
    assert(corruptRes.status === 400, 'Corrupted image bytes rejected with HTTP 400.');
    assert(corruptRes.data.status === 'error', 'Corrupted image returns error envelope.');
    assert(corruptRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 5.3 Empty file (0 bytes)
    const emptyBuffer = Buffer.alloc(0);
    const emptyRes = await sendMultipartImage('/api/v1/ai/yolo/analyze', 'empty.jpg', 'image/jpeg', emptyBuffer);
    assert(emptyRes.status === 400, 'Empty file payload rejected with HTTP 400.');
    assert(emptyRes.data.status === 'error', 'Empty file returns error envelope.');
    assert(emptyRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Architectural Constraints & Security Invariants
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Architectural Invariants & Resource Safety...');
    
    // Invariant: CPU execution device
    const infoRes = await requestJson('/api/v1/info');
    assert(infoRes.data.device === 'cpu', 'AI execution device is strictly "cpu".');
    
    // Invariant: Response envelope format conforms to SahyogCity specification
    assert(typeof jpegRes.data.timestamp === 'string', 'Response contains ISO timestamp.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9B Test Results: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
    if (failedTests === 0) {
      console.log('  STATUS: ALL PHASE 9B YOLO IMAGE ANALYSIS TESTS PASSED ✅');
    } else {
      console.log(`  STATUS: ${failedTests} TESTS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(failedTests === 0 ? 0 : 1);
  } catch (err) {
    console.error('Unexpected error running Phase 9B verification:', err);
    process.exit(1);
  }
}

runPhase9BVerification();
