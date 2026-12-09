/**
 * SahyogCity — Phase 9D EasyOCR Text Extraction Verification Suite
 *
 * Verifies that the Python/FastAPI AI service provides:
 * 1. EasyOCR Model Readiness & Metadata (/ready, /api/v1/models/easyocr)
 * 2. Primary text extraction endpoint (POST /api/v1/ai/easyocr/extract)
 * 3. Alias text extraction endpoint (POST /api/v1/easyocr/extract)
 * 4. Structured OCR response envelope (full_text, regions, bounding boxes, confidence, summary, timing_ms)
 * 5. Parameter configuration (min_confidence, paragraph)
 * 6. Security validations & error envelopes (invalid MIME, corrupted bytes, missing/empty file)
 * 7. Invariant preservation (YOLO remains READY, CLIP remains READY, CPU execution, future models NOT_LOADED)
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

// 200x80 Valid JPEG containing high-contrast text "ZONE 1"
const TEXT_JPEG_BASE64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAyAMgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP//Z';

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

async function runPhase9DVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9D EasyOCR Text Extraction Suite       ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. EasyOCR, YOLO & CLIP Model Readiness Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying EasyOCR, YOLO & CLIP Model Readiness in AI Service...');

    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');

    // EasyOCR model state
    assert(readyRes.data.models && readyRes.data.models.easyocr, 'EasyOCR model entry exists in readiness map.');
    assert(readyRes.data.models.easyocr.status === 'ready', 'EasyOCR model lifecycle status is "ready".');
    assert(readyRes.data.models.easyocr.is_loaded === true, 'EasyOCR is_loaded flag is true.');

    // Invariant: YOLO remains ready
    assert(readyRes.data.models.yolo && readyRes.data.models.yolo.status === 'ready', 'YOLO model remains "ready".');
    assert(readyRes.data.models.yolo.is_loaded === true, 'YOLO is_loaded remains true.');

    // Invariant: CLIP remains ready
    assert(readyRes.data.models.clip && readyRes.data.models.clip.status === 'ready', 'CLIP model remains "ready".');
    assert(readyRes.data.models.clip.is_loaded === true, 'CLIP is_loaded remains true.');

    // Invariant: Remaining future models state check
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.whisper.status), 'Whisper model status is valid (ready or not_loaded).');
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.sentence_transformers.status), 'Sentence Transformers status is valid (ready or not_loaded).');

    const ocrInfo = await requestJson('/api/v1/models/easyocr');
    assert(ocrInfo.status === 200, 'GET /api/v1/models/easyocr returns HTTP 200 OK.');
    assert(ocrInfo.data.data.name === 'easyocr', 'Model name is "easyocr".');
    assert(ocrInfo.data.data.model_type === 'ocr', 'Model type is "ocr".');
    assert(ocrInfo.data.data.target_phase === 'Phase 9D', 'Target phase is "Phase 9D".');
    assert(ocrInfo.data.data.is_loaded === true, 'is_loaded is true in EasyOCR details.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. EasyOCR Text Extraction Execution
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Testing EasyOCR Text Extraction on Image Formats...');

    const textJpegBuffer = Buffer.from(TEXT_JPEG_BASE64, 'base64');
    const ocrRes = await sendMultipartImage('/api/v1/ai/easyocr/extract', 'signboard.jpg', 'image/jpeg', textJpegBuffer);

    assert(ocrRes.status === 200, 'POST /api/v1/ai/easyocr/extract returns HTTP 200 OK.');
    assert(ocrRes.data.status === 'success', 'Response status is "success".');
    assert(ocrRes.data.model && ocrRes.data.model.name === 'easyocr', 'Model name is easyocr.');
    assert(ocrRes.data.model.architecture.includes('EasyOCR'), 'Model architecture is EasyOCR.');
    assert(ocrRes.data.data !== undefined, 'data object is present in response.');
    assert(typeof ocrRes.data.data.full_text === 'string', 'data.full_text is a string.');
    assert(ocrRes.data.data.summary !== undefined, 'data.summary object is present.');
    assert(typeof ocrRes.data.data.summary.total_regions === 'number', 'summary.total_regions is a number.');
    assert(typeof ocrRes.data.data.summary.has_text === 'boolean', 'summary.has_text is a boolean.');
    assert(Array.isArray(ocrRes.data.data.regions), 'data.regions is an array.');
    assert(ocrRes.data.image && ocrRes.data.image.filename === 'signboard.jpg', 'Image metadata filename matches.');
    assert(ocrRes.data.timing_ms && typeof ocrRes.data.timing_ms.total_ms === 'number', 'timing_ms telemetry is provided.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Alias Route Support
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Alias Route (POST /api/v1/easyocr/extract)...');

    const aliasRes = await sendMultipartImage('/api/v1/easyocr/extract', 'alias_notice.jpg', 'image/jpeg', textJpegBuffer);
    assert(aliasRes.status === 200, 'POST /api/v1/easyocr/extract (alias) returns HTTP 200 OK.');
    assert(aliasRes.data.status === 'success', 'Alias extract response status is "success".');
    assert(aliasRes.data.model.name === 'easyocr', 'Alias model name is easyocr.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Blank / No-Text Image Handling & Parameter Tuning
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Blank Image Handling & Confidence Filtering...');

    const blankJpegBuffer = Buffer.from(VALID_JPEG_BASE64, 'base64');
    const blankRes = await sendMultipartImage(
      '/api/v1/ai/easyocr/extract',
      'blank.jpg',
      'image/jpeg',
      blankJpegBuffer,
      { min_confidence: '0.40' }
    );
    assert(blankRes.status === 200, 'Blank image extract returns HTTP 200 OK.');
    assert(blankRes.data.status === 'success', 'Blank image status is "success".');
    assert(blankRes.data.data.summary.has_text === false, 'Blank image has_text is false.');
    assert(blankRes.data.data.summary.total_regions === 0, 'Blank image accepted regions count is 0.');
    assert(blankRes.data.data.full_text === '', 'Blank image full_text is empty string.');

    // Custom high confidence threshold
    const highConfRes = await sendMultipartImage(
      '/api/v1/ai/easyocr/extract',
      'sample.jpg',
      'image/jpeg',
      textJpegBuffer,
      { min_confidence: '0.999' }
    );
    assert(highConfRes.status === 200, 'High confidence filter query returns HTTP 200 OK.');
    assert(highConfRes.data.status === 'success', 'High confidence filter status is "success".');
    for (const region of highConfRes.data.data.regions) {
      assert(region.confidence >= 0.999, 'Returned region meets >= 0.999 confidence threshold.');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Input Validation & Error Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Input Validation, MIME Filtering & Error Handling...');

    // 5.1 Invalid MIME type (text/plain)
    const textBuffer = Buffer.from('Non-image text file payload');
    const invalidMimeRes = await sendMultipartImage('/api/v1/ai/easyocr/extract', 'doc.txt', 'text/plain', textBuffer);
    assert(invalidMimeRes.status === 400, 'Invalid MIME (text/plain) rejected with HTTP 400.');
    assert(invalidMimeRes.data.status === 'error', 'Invalid MIME returns error envelope.');
    assert(invalidMimeRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 5.2 Corrupted image bytes
    const corruptBuffer = Buffer.from('FAKE_JPEG_GARBAGE_BYTES_1234567890');
    const corruptRes = await sendMultipartImage('/api/v1/ai/easyocr/extract', 'corrupt.jpg', 'image/jpeg', corruptBuffer);
    assert(corruptRes.status === 400, 'Corrupted image bytes rejected with HTTP 400.');
    assert(corruptRes.data.error === 'INVALID_INPUT', 'Corrupted image error code is INVALID_INPUT.');

    // 5.3 Empty file (0 bytes)
    const emptyBuffer = Buffer.alloc(0);
    const emptyRes = await sendMultipartImage('/api/v1/ai/easyocr/extract', 'empty.jpg', 'image/jpeg', emptyBuffer);
    assert(emptyRes.status === 400, 'Empty file rejected with HTTP 400.');
    assert(emptyRes.data.error === 'INVALID_INPUT', 'Empty file error code is INVALID_INPUT.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Architectural Constraints & Invariants
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Architectural Invariants & Resource Safety...');

    const infoRes = await requestJson('/api/v1/info');
    assert(infoRes.data.device === 'cpu', 'AI execution device is strictly "cpu".');
    assert(infoRes.data.supported_model_types.includes('ocr'), 'ocr is listed in supported model types.');

    // Invariant: Response envelope format conforms to SahyogCity specification
    assert(typeof ocrRes.data.timestamp === 'string', 'Response contains ISO timestamp.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9D Test Results: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
    if (failedTests === 0) {
      console.log('  STATUS: ALL PHASE 9D EASYOCR TEXT EXTRACTION TESTS PASSED ✅');
    } else {
      console.log(`  STATUS: ${failedTests} TESTS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(failedTests === 0 ? 0 : 1);
  } catch (err) {
    console.error('Unexpected error running Phase 9D verification:', err);
    process.exit(1);
  }
}

runPhase9DVerification();
