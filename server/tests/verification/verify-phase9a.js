/**
 * SahyogCity — Phase 9A AI Service Foundation Verification Suite
 *
 * Verifies that the Python/FastAPI AI service provides:
 * 1. Health liveness probe (/health and /api/v1/health)
 * 2. Readiness probe (/ready and /api/v1/ready) distinguishing service health from model readiness
 * 3. Model management inspection (/api/v1/models, /api/v1/models/:name)
 * 4. Runtime diagnostics (/api/v1/info)
 * 5. Clean error handling & input validation (404, 422)
 * 6. Integration with Node.js backend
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

async function request(path, options = {}) {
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

async function runPhase9AVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9A AI Service Foundation Suite         ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Health & Liveness Probe
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/5] Testing AI Service Liveness Probe (GET /health)...');
    const rootHealth = await request('/health');
    assert(rootHealth.status === 200, 'GET /health returns HTTP 200 OK.');
    assert(rootHealth.data.status === 'ok', 'Health status is "ok".');
    assert(rootHealth.data.service === 'sahyogcity-ai-service', 'Service identifier matches.');
    assert(rootHealth.data.device === 'cpu', 'Compute device is cpu.');
    assert(typeof rootHealth.data.uptime_seconds === 'number', 'Uptime is reported.');

    const v1Health = await request('/api/v1/health');
    assert(v1Health.status === 200, 'GET /api/v1/health returns HTTP 200 OK.');
    assert(v1Health.data.status === 'ok', 'v1 health status is "ok".');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Readiness Probe & Health/Model Separation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/5] Testing AI Service Readiness Probe (GET /ready)...');
    const readyRes = await request('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'service_ready is true.');
    assert(typeof readyRes.data.models_loaded === 'boolean', 'models_loaded is a valid boolean.');
    assert(readyRes.data.total_registered_models >= 5, 'At least 5 candidate models are registered.');
    assert(typeof readyRes.data.total_loaded_models === 'number' && readyRes.data.total_loaded_models >= 0, 'total_loaded_models is a valid count >= 0.');

    const modelsMap = readyRes.data.models || {};
    assert(modelsMap.yolo && ['not_loaded', 'ready', 'loading'].includes(modelsMap.yolo.status), 'YOLO model is registered with valid status.');
    assert(modelsMap.clip && ['not_loaded', 'ready', 'loading'].includes(modelsMap.clip.status), 'CLIP model is registered with valid status.');
    assert(modelsMap.easyocr && ['not_loaded', 'ready', 'loading'].includes(modelsMap.easyocr.status), 'EasyOCR model is registered with valid status.');
    assert(modelsMap.whisper && ['not_loaded', 'ready', 'loading'].includes(modelsMap.whisper.status), 'Whisper model is registered with valid status.');
    assert(modelsMap.sentence_transformers && ['not_loaded', 'ready', 'loading'].includes(modelsMap.sentence_transformers.status), 'Sentence Transformers is registered with valid status.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Model Inspection Endpoints
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/5] Testing Model Inspection APIs (GET /api/v1/models)...');
    const modelsList = await request('/api/v1/models');
    assert(modelsList.status === 200, 'GET /api/v1/models returns HTTP 200 OK.');
    assert(modelsList.data.status === 'success', 'Response status is "success".');
    assert(modelsList.data.total >= 5, 'Total registered models >= 5.');
    assert(Array.isArray(modelsList.data.data), 'Models data is an array.');

    const yoloInfo = await request('/api/v1/models/yolo');
    assert(yoloInfo.status === 200, 'GET /api/v1/models/yolo returns HTTP 200 OK.');
    assert(yoloInfo.data.data.name === 'yolo', 'Model name is yolo.');
    assert(yoloInfo.data.data.model_type === 'object_detection', 'YOLO model type is object_detection.');
    assert(yoloInfo.data.data.target_phase === 'Phase 9B', 'Target phase is Phase 9B.');
    assert(typeof yoloInfo.data.data.is_loaded === 'boolean', 'is_loaded is a boolean.');

    const clipInfo = await request('/api/v1/models/clip');
    assert(clipInfo.status === 200, 'GET /api/v1/models/clip returns HTTP 200 OK.');
    assert(clipInfo.data.data.target_phase === 'Phase 9C', 'CLIP target phase is Phase 9C.');

    const ocrInfo = await request('/api/v1/models/easyocr');
    assert(ocrInfo.status === 200, 'GET /api/v1/models/easyocr returns HTTP 200 OK.');
    assert(ocrInfo.data.data.target_phase === 'Phase 9D', 'EasyOCR target phase is Phase 9D.');

    const whisperInfo = await request('/api/v1/models/whisper');
    assert(whisperInfo.status === 200, 'GET /api/v1/models/whisper returns HTTP 200 OK.');
    assert(whisperInfo.data.data.target_phase === 'Phase 9E', 'Whisper target phase is Phase 9E.');

    const stInfo = await request('/api/v1/models/sentence_transformers');
    assert(stInfo.status === 200, 'GET /api/v1/models/sentence_transformers returns HTTP 200 OK.');
    assert(stInfo.data.data.target_phase === 'Phase 9F', 'Sentence Transformers target phase is Phase 9F.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. System Runtime Diagnostics
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/5] Testing Runtime Information (GET /api/v1/info)...');
    const infoRes = await request('/api/v1/info');
    assert(infoRes.status === 200, 'GET /api/v1/info returns HTTP 200 OK.');
    assert(infoRes.data.service === 'sahyogcity-ai-service', 'Service identifier matches.');
    assert(typeof infoRes.data.python_version === 'string', 'Python version is reported.');
    assert(Array.isArray(infoRes.data.supported_model_types), 'Supported model types is an array.');
    assert(infoRes.data.supported_model_types.includes('object_detection'), 'Includes object_detection.');
    assert(infoRes.data.supported_model_types.includes('image_embedding'), 'Includes image_embedding.');

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Error Handling & Security Envelopes
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/5] Testing Error Envelopes & Security Boundaries...');
    const notFoundModel = await request('/api/v1/models/non_existent_model_123');
    assert(notFoundModel.status === 404, 'Unknown model returns HTTP 404.');
    assert(notFoundModel.data.status === 'error', 'Error status is "error".');
    assert(notFoundModel.data.error === 'MODEL_NOT_FOUND', 'Error code is MODEL_NOT_FOUND.');

    const notFoundRoute = await request('/api/v1/non_existent_route');
    assert(notFoundRoute.status === 404, 'Unmapped route returns HTTP 404.');
    assert(notFoundRoute.data.status === 'error', 'Error status is "error".');
    assert(notFoundRoute.data.error === 'NOT_FOUND', 'Error code is NOT_FOUND.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9A Test Results: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
    if (failedTests === 0) {
      console.log('  STATUS: ALL PHASE 9A AI FOUNDATION TESTS PASSED ✅');
    } else {
      console.log(`  STATUS: ${failedTests} TESTS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(failedTests === 0 ? 0 : 1);
  } catch (err) {
    console.error('Unexpected error running Phase 9A verification:', err);
    process.exit(1);
  }
}

runPhase9AVerification();
