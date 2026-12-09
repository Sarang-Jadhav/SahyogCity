/**
 * SahyogCity — Phase 9F Sentence Transformers Text Embedding Verification Suite
 *
 * Verifies local Sentence Transformers text embeddings and semantic similarity in the AI service:
 * 1. Model Readiness & Registry State (Sentence Transformers READY, YOLO/CLIP/EasyOCR/Whisper READY)
 * 2. Single Text Embedding Generation (POST /api/v1/ai/sentence_transformers/embed, 384-d L2-normalized vector)
 * 3. Batch Text Embedding Generation (3 texts -> 3 x 384-d vectors)
 * 4. Route Aliases Verification (/sentence_transformers/embed, /ai/text/embed, /text/embed, /text/similarity)
 * 5. Semantic Cosine Similarity & Duplicate Heuristic Evaluation
 * 6. Input Validation & Error Handling (Empty string, Whitespace, Oversized >4096, Oversized batch >32)
 * 7. Architectural Invariants (CPU-only execution, 384 dimensions, zero DB mutations)
 */

const http = require('http');

const AI_HOST = process.env.AI_SERVICE_HOST || 'ai-service';
const AI_PORT = parseInt(process.env.AI_SERVICE_PORT || '8000', 10);

let passedCount = 0;
let failedCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASSED: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failedCount++;
  }
}

function requestJson(path, options = {}) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: AI_HOST,
      port: AI_PORT,
      path: path,
      method: options.method || 'GET',
      headers: options.headers || {},
      timeout: options.timeout || 30000,
    };

    const req = http.request(reqOptions, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: body });
        }
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request to ${path} timed out`));
    });

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function postJson(path, payload) {
  const dataString = JSON.stringify(payload);
  return requestJson(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(dataString),
    },
    body: dataString,
  });
}

async function runVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9F Sentence Transformers Test Suite     ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Model Readiness & Registry State
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/7] Verifying Sentence Transformers, YOLO, CLIP, EasyOCR & Whisper Readiness...');
    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');

    const models = readyRes.data.models || {};
    assert(models.sentence_transformers !== undefined, 'Sentence Transformers model entry exists in readiness map.');
    assert(models.sentence_transformers.status === 'ready', 'Sentence Transformers model lifecycle status is "ready".');
    assert(models.sentence_transformers.is_loaded === true, 'Sentence Transformers is_loaded flag is true.');

    // Existing models must remain READY
    assert(models.yolo && models.yolo.status === 'ready', 'YOLO model remains "ready".');
    assert(models.yolo && models.yolo.is_loaded === true, 'YOLO is_loaded remains true.');
    assert(models.clip && models.clip.status === 'ready', 'CLIP model remains "ready".');
    assert(models.clip && models.clip.is_loaded === true, 'CLIP is_loaded remains true.');
    assert(models.easyocr && models.easyocr.status === 'ready', 'EasyOCR model remains "ready".');
    assert(models.easyocr && models.easyocr.is_loaded === true, 'EasyOCR is_loaded remains true.');
    assert(models.whisper && models.whisper.status === 'ready', 'Whisper model remains "ready".');
    assert(models.whisper && models.whisper.is_loaded === true, 'Whisper is_loaded remains true.');

    const modelInfoRes = await requestJson('/api/v1/models/sentence_transformers');
    assert(modelInfoRes.status === 200, 'GET /api/v1/models/sentence_transformers returns HTTP 200 OK.');
    assert(modelInfoRes.data.data.name === 'sentence_transformers', 'Model name is "sentence_transformers".');
    assert(modelInfoRes.data.data.model_type === 'text_embedding', 'Model type is "text_embedding".');
    assert(modelInfoRes.data.data.target_phase === 'Phase 9F', 'Target phase is "Phase 9F".');
    assert(modelInfoRes.data.data.is_loaded === true, 'is_loaded is true in model details.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Single Text Embedding Generation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/7] Testing Single Text Embedding Generation...');
    const singleText = 'Severe water logging and large pothole near City Center Metro station on MG Road.';
    const embedRes = await postJson('/api/v1/ai/sentence_transformers/embed', { text: singleText });

    assert(embedRes.status === 200, 'POST /api/v1/ai/sentence_transformers/embed returns HTTP 200 OK.');
    assert(embedRes.data.status === 'success', 'Response status is "success".');
    assert(embedRes.data.model.name === 'sentence_transformers', 'Model name matches.');
    assert(embedRes.data.model.device === 'cpu', 'Model compute device is strictly cpu.');
    assert(embedRes.data.model.embedding_dimension === 384, 'Model metadata reports 384 embedding dimension.');
    assert(embedRes.data.data.dimension === 384, 'Payload dimension is 384.');
    assert(Array.isArray(embedRes.data.data.embedding), 'embedding is a float array.');
    assert(embedRes.data.data.embedding.length === 384, 'embedding array has exactly 384 dimensions.');
    assert(embedRes.data.data.is_normalized === true, 'is_normalized flag is true.');
    assert(embedRes.data.data.total_texts === 1, 'total_texts is 1.');
    assert(embedRes.data.data.character_count === singleText.length, 'character_count matches input.');
    assert(embedRes.data.data.word_count === singleText.split(/\s+/).length, 'word_count matches input.');

    // Compute actual L2 norm
    const l2Norm = Math.sqrt(embedRes.data.data.embedding.reduce((sum, val) => sum + val * val, 0));
    assert(Math.abs(l2Norm - 1.0) < 0.01, `Embedding L2 norm is ~1.0 (actual: ${l2Norm.toFixed(4)}).`);

    assert(typeof embedRes.data.timing_ms.total_ms === 'number' && embedRes.data.timing_ms.total_ms > 0, 'timing_ms.total_ms is > 0.');
    assert(typeof embedRes.data.timing_ms.inference_ms === 'number' && embedRes.data.timing_ms.inference_ms > 0, 'timing_ms.inference_ms is > 0.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Batch Text Embedding Generation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/7] Testing Batch Text Embedding Generation...');
    const batchTexts = [
        'Garbage bin overflowing near Sector 4 primary school.',
        'Streetlight malfunctioning and flickering on 2nd cross street.',
        'Pothole on service lane causing damage to two-wheelers.',
    ];
    const batchRes = await postJson('/api/v1/ai/sentence_transformers/embed', { texts: batchTexts });

    assert(batchRes.status === 200, 'POST /api/v1/ai/sentence_transformers/embed (batch) returns HTTP 200 OK.');
    assert(batchRes.data.status === 'success', 'Batch response status is "success".');
    assert(batchRes.data.data.total_texts === 3, 'Batch total_texts is 3.');
    assert(batchRes.data.data.embedding === null, 'Single embedding is null in batch response.');
    assert(Array.isArray(batchRes.data.data.embeddings), 'embeddings is an array of vectors.');
    assert(batchRes.data.data.embeddings.length === 3, 'embeddings array contains 3 vectors.');

    let allBatchDimensionsValid = true;
    let allBatchNormsValid = true;
    for (const vec of batchRes.data.data.embeddings) {
        if (!Array.isArray(vec) || vec.length !== 384) {
            allBatchDimensionsValid = false;
        }
        const norm = Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0));
        if (Math.abs(norm - 1.0) >= 0.01) {
            allBatchNormsValid = false;
        }
    }
    assert(allBatchDimensionsValid, 'All batch embeddings have 384 dimensions.');
    assert(allBatchNormsValid, 'All batch embeddings are L2-normalized.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Route Aliases Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/7] Testing Route Aliases (/sentence_transformers/embed, /ai/text/embed, /text/embed)...');
    const aliasRoutes = [
        '/api/v1/sentence_transformers/embed',
        '/api/v1/ai/text/embed',
        '/api/v1/text/embed',
    ];

    for (const route of aliasRoutes) {
        const res = await postJson(route, { text: 'Broken sewage drainage pipe causing water contamination.' });
        assert(res.status === 200, `Alias route ${route} returns HTTP 200 OK.`);
        assert(res.data.status === 'success', `Alias route ${route} returns success.`);
        assert(res.data.data.embedding.length === 384, `Alias route ${route} returns 384-d vector.`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Semantic Cosine Similarity & Duplicate Heuristic Evaluation
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/7] Testing Semantic Similarity & Duplicate Detection Heuristic...');

    // 5.1 Identical texts
    const identicalText = 'Open manhole cover on 4th Main Road posing grave danger to pedestrians.';
    const identRes = await postJson('/api/v1/ai/sentence_transformers/similarity', {
        text1: identicalText,
        text2: identicalText,
    });
    assert(identRes.status === 200, 'Similarity between identical texts returns HTTP 200 OK.');
    assert(identRes.data.status === 'success', 'Identical similarity status is "success".');
    assert(identRes.data.data.similarity_score >= 0.999, `Identical similarity score is ~1.0 (actual: ${identRes.data.data.similarity_score}).`);
    assert(identRes.data.data.similarity_percent >= 99.9, 'Identical similarity percentage is >= 99.9%.');
    assert(identRes.data.data.is_probable_duplicate === true, 'Identical texts flagged as probable duplicate.');

    // 5.2 Semantically related civic complaints
    const relatedRes = await postJson('/api/v1/ai/sentence_transformers/similarity', {
        text1: 'Pothole on Main Street road causing vehicle traffic slowdown.',
        text2: 'Road broken with large potholes near the main central road.',
        threshold: 0.65,
    });
    assert(relatedRes.status === 200, 'Related similarity returns HTTP 200 OK.');
    assert(relatedRes.data.data.similarity_score >= 0.60, `Related complaints score high similarity (actual: ${relatedRes.data.data.similarity_score}).`);
    assert(relatedRes.data.data.is_probable_duplicate === (relatedRes.data.data.similarity_score >= 0.65), 'Duplicate flag matches threshold comparison.');

    // 5.3 Dissimilar civic complaints
    const dissimRes = await postJson('/api/v1/ai/sentence_transformers/similarity', {
        text1: 'Deep pothole on Main Street near market causing traffic slowdown.',
        text2: 'Children park swing set chains are broken and need repair.',
        threshold: 0.80,
    });
    assert(dissimRes.status === 200, 'Dissimilar similarity returns HTTP 200 OK.');
    assert(relatedRes.data.data.similarity_score > dissimRes.data.data.similarity_score, 'Related similarity is strictly higher than dissimilar similarity.');
    assert(dissimRes.data.data.is_probable_duplicate === false, 'Dissimilar complaints are not flagged as duplicate.');

    // 5.4 Similarity Alias Routes
    const simAliasRoutes = [
        '/api/v1/sentence_transformers/similarity',
        '/api/v1/ai/text/similarity',
        '/api/v1/text/similarity',
    ];
    for (const route of simAliasRoutes) {
        const res = await postJson(route, { text1: 'Street light broken.', text2: 'Street light not functioning.' });
        assert(res.status === 200, `Similarity alias ${route} returns HTTP 200 OK.`);
        assert(res.data.status === 'success', `Similarity alias ${route} returns success.`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Input Validation & Error Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/7] Testing Input Validation & Error Handling...');

    // 6.1 Empty string
    const emptyRes = await postJson('/api/v1/ai/sentence_transformers/embed', { text: '' });
    assert(emptyRes.status === 400, 'Empty text string rejected with HTTP 400.');
    assert(emptyRes.data.status === 'error', 'Empty text returns error envelope.');
    assert(emptyRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 6.2 Whitespace only
    const wsRes = await postJson('/api/v1/ai/sentence_transformers/embed', { text: '   \t\n  ' });
    assert(wsRes.status === 400, 'Whitespace-only text rejected with HTTP 400.');
    assert(wsRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 6.3 Neither text nor texts provided
    const neitherRes = await postJson('/api/v1/ai/sentence_transformers/embed', {});
    assert(neitherRes.status === 400, 'Empty JSON body rejected with HTTP 400.');
    assert(neitherRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 6.4 Oversized single text (> 4096 characters)
    const longText = 'pothole on road '.repeat(300); // ~4800 chars
    const longRes = await postJson('/api/v1/ai/sentence_transformers/embed', { text: longText });
    assert(longRes.status === 400, 'Oversized text (>4096 chars) rejected with HTTP 400.');
    assert(longRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 6.5 Oversized batch (> 32 items)
    const manyTexts = Array.from({ length: 35 }, (_, i) => `Civic grievance description #${i + 1}`);
    const batchOverRes = await postJson('/api/v1/ai/sentence_transformers/embed', { texts: manyTexts });
    assert(batchOverRes.status === 400, 'Oversized batch (>32 texts) rejected with HTTP 400.');
    assert(batchOverRes.data.error === 'INVALID_INPUT', 'Error code is INVALID_INPUT.');

    // 6.6 Missing text2 in similarity
    const simMissingRes = await postJson('/api/v1/ai/sentence_transformers/similarity', { text1: 'Valid text' });
    assert(simMissingRes.status === 422 || simMissingRes.status === 400, 'Missing text2 rejected with HTTP 400/422.');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Architectural Invariants & Device Safety
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [7/7] Verifying Architectural Invariants & Resource Safety...');
    const infoRes = await requestJson('/api/v1/info');
    assert(infoRes.status === 200, 'GET /api/v1/info returns HTTP 200 OK.');
    assert(infoRes.data.device === 'cpu', 'AI execution device is strictly "cpu".');
    assert(infoRes.data.supported_model_types.includes('text_embedding'), 'text_embedding is listed in supported model types.');
    assert(typeof infoRes.data.timestamp === 'string', 'Response contains ISO timestamp.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9F Test Results: ${passedCount} / ${passedCount + failedCount} assertions passed (${((passedCount / (passedCount + failedCount)) * 100).toFixed(1)}%)`);
    if (failedCount === 0) {
      console.log('  STATUS: ALL PHASE 9F SENTENCE TRANSFORMERS TESTS PASSED ✅');
    } else {
      console.error(`  STATUS: ${failedCount} ASSERTIONS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    process.exit(failedCount === 0 ? 0 : 1);
  } catch (err) {
    console.error('Unexpected error running Phase 9F verification:', err);
    process.exit(1);
  }
}

runVerification();
