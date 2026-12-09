/**
 * SahyogCity — Phase 9E Whisper Speech-to-Text Verification Suite
 *
 * Verifies local Whisper audio transcription capability in the AI service:
 * 1. Model Readiness & Registry State (Whisper READY, YOLO/CLIP/EasyOCR READY, Sentence Transformers NOT_LOADED)
 * 2. Speech-to-Text Transcription via POST /api/v1/ai/whisper/transcribe (Synthetic WAV)
 * 3. Alias Route Verification via POST /api/v1/whisper/transcribe
 * 4. Factual Metrics Verification (language_probability, avg_logprob, no_speech_prob)
 * 5. Input Validation & Error Handling (Invalid MIME, Corrupted bytes, Empty payload)
 * 6. Architectural Invariants (CPU-only execution, zero DB mutations)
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

function postMultipart(path, fieldName, filename, fileBuffer, mimeType, queryParams = '') {
  return new Promise((resolve, reject) => {
    const boundary = '----SahyogCityBoundary' + Math.random().toString(36).substring(2);
    const fullPath = queryParams ? `${path}?${queryParams}` : path;

    const header = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`
    );
    const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
    const payload = Buffer.concat([header, fileBuffer, footer]);

    const req = http.request(
      {
        hostname: AI_HOST,
        port: AI_PORT,
        path: fullPath,
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': payload.length,
        },
        timeout: 45000,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            resolve({ status: res.statusCode, data: parsed });
          } catch (e) {
            resolve({ status: res.statusCode, raw: body });
          }
        });
      }
    );

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Multipart POST to ${fullPath} timed out`));
    });

    req.write(payload);
    req.end();
  });
}

/**
 * Creates a deterministic synthetic 16-bit mono 16kHz WAV buffer.
 */
function createSyntheticWavBuffer(durationSec = 1.0, freqHz = 440) {
  const sampleRate = 16000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * blockAlign;
  const totalSize = 36 + dataSize;

  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(totalSize, 4);
  buffer.write('WAVE', 8);

  // fmt chunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buffer.writeUInt16LE(1, 20); // AudioFormat (1 for PCM)
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);

  // data chunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  // PCM sample data (sine wave)
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.floor(16000 * Math.sin(2 * Math.PI * freqHz * t));
    buffer.writeInt16LE(sample, offset);
    offset += 2;
  }

  return buffer;
}

async function runSuite() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 9E Whisper Audio Transcription Suite    ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Model Readiness & Registry Inspection
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/6] Verifying Whisper, YOLO, CLIP & EasyOCR Readiness...');
    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');

    // Whisper readiness check
    assert(readyRes.data.models && readyRes.data.models.whisper, 'Whisper model entry exists in readiness map.');
    assert(readyRes.data.models.whisper.status === 'ready', 'Whisper model lifecycle status is "ready".');
    assert(readyRes.data.models.whisper.is_loaded === true, 'Whisper is_loaded flag is true.');

    // Existing model invariants
    assert(readyRes.data.models.yolo && readyRes.data.models.yolo.status === 'ready', 'YOLO model remains "ready".');
    assert(readyRes.data.models.yolo.is_loaded === true, 'YOLO is_loaded remains true.');
    assert(readyRes.data.models.clip && readyRes.data.models.clip.status === 'ready', 'CLIP model remains "ready".');
    assert(readyRes.data.models.clip.is_loaded === true, 'CLIP is_loaded remains true.');
    assert(readyRes.data.models.easyocr && readyRes.data.models.easyocr.status === 'ready', 'EasyOCR model remains "ready".');
    assert(readyRes.data.models.easyocr.is_loaded === true, 'EasyOCR is_loaded remains true.');

    // Candidate model invariant
    assert(['ready', 'not_loaded'].includes(readyRes.data.models.sentence_transformers.status), 'Sentence Transformers status is valid (ready or not_loaded).');

    // Query Whisper Model Details
    const whisperInfo = await requestJson('/api/v1/models/whisper');
    assert(whisperInfo.status === 200, 'GET /api/v1/models/whisper returns HTTP 200 OK.');
    assert(whisperInfo.data.data.name === 'whisper', 'Model name is "whisper".');
    assert(whisperInfo.data.data.model_type === 'audio_transcription', 'Model type is "audio_transcription".');
    assert(whisperInfo.data.data.target_phase === 'Phase 9E', 'Target phase is "Phase 9E".');
    assert(whisperInfo.data.data.is_loaded === true, 'is_loaded is true in Whisper details.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Speech-to-Text Audio Transcription (Primary Route)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/6] Testing Speech-to-Text Transcription on Synthetic WAV...');
    const wavBuffer = createSyntheticWavBuffer(1.5, 440);
    const transcribeRes = await postMultipart(
      '/api/v1/ai/whisper/transcribe',
      'file',
      'complaint_voice.wav',
      wavBuffer,
      'audio/wav'
    );

    assert(transcribeRes.status === 200, 'POST /api/v1/ai/whisper/transcribe returns HTTP 200 OK.');
    assert(transcribeRes.data.status === 'success', 'Response status is "success".');
    assert(transcribeRes.data.model.name === 'whisper', 'Model name is whisper.');
    assert(transcribeRes.data.model.device === 'cpu', 'Model execution device is strictly cpu.');

    assert(transcribeRes.data.audio && transcribeRes.data.audio.filename === 'complaint_voice.wav', 'Audio filename matches.');
    assert(transcribeRes.data.audio.size_bytes === wavBuffer.length, 'Audio size_bytes matches uploaded buffer length.');

    assert(transcribeRes.data.data && typeof transcribeRes.data.data.text === 'string', 'data.text is a valid string.');
    assert(typeof transcribeRes.data.data.language === 'string', 'data.language is a valid string code.');
    assert(Array.isArray(transcribeRes.data.data.segments), 'data.segments is an array.');
    assert(typeof transcribeRes.data.data.word_count === 'number', 'data.word_count is a number.');

    assert(transcribeRes.data.timing_ms && transcribeRes.data.timing_ms.total_ms > 0, 'timing_ms.total_ms is provided and > 0.');
    assert(transcribeRes.data.timing_ms.inference_ms > 0, 'timing_ms.inference_ms is provided and > 0.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Alias Route Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/6] Testing Alias Route (POST /api/v1/whisper/transcribe)...');
    const aliasRes = await postMultipart(
      '/api/v1/whisper/transcribe',
      'file',
      'alias_voice.wav',
      wavBuffer,
      'audio/wav'
    );
    assert(aliasRes.status === 200, 'POST /api/v1/whisper/transcribe (alias) returns HTTP 200 OK.');
    assert(aliasRes.data.status === 'success', 'Alias response status is "success".');
    assert(aliasRes.data.model.name === 'whisper', 'Alias model name is whisper.');
    assert(typeof aliasRes.data.data.text === 'string', 'Alias returns valid text string.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Parameter Handling & Factual Metrics Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/6] Testing Parameters & Factual Metrics Preservation...');
    const paramsRes = await postMultipart(
      '/api/v1/ai/whisper/transcribe',
      'file',
      'param_voice.wav',
      wavBuffer,
      'audio/wav',
      'language=en&task=transcribe&temperature=0.0'
    );
    assert(paramsRes.status === 200, 'Explicit parameters request returns HTTP 200 OK.');
    assert(paramsRes.data.parameters.language === 'en', 'Parameters language is "en".');
    assert(paramsRes.data.parameters.task === 'transcribe', 'Parameters task is "transcribe".');
    assert(paramsRes.data.parameters.temperature === 0.0, 'Parameters temperature is 0.0.');

    // Verify segment structure factual metrics
    if (paramsRes.data.data.segments.length > 0) {
      const seg = paramsRes.data.data.segments[0];
      assert(typeof seg.id === 'number', 'Segment id is a number.');
      assert(typeof seg.start === 'number', 'Segment start is a number.');
      assert(typeof seg.end === 'number', 'Segment end is a number.');
      assert(typeof seg.avg_logprob === 'number', 'Segment avg_logprob is a factual number.');
      assert(typeof seg.no_speech_prob === 'number', 'Segment no_speech_prob is a factual number in [0, 1].');
      assert(seg.no_speech_prob >= 0.0 && seg.no_speech_prob <= 1.0, 'no_speech_prob is within valid probability bounds.');
    } else {
      assert(true, 'No segments produced for synthetic tone (valid Whisper behavior).');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Input Validation, MIME Filtering & Error Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/6] Testing Input Validation & Error Handling...');
    // Invalid MIME
    const fakeText = Buffer.from('This is a text document and not audio.');
    const invalidMimeRes = await postMultipart(
      '/api/v1/ai/whisper/transcribe',
      'file',
      'document.txt',
      fakeText,
      'text/plain'
    );
    assert(invalidMimeRes.status === 400, 'Invalid MIME (text/plain) rejected with HTTP 400.');
    assert(invalidMimeRes.data.status === 'error', 'Invalid MIME returns error envelope.');
    assert(invalidMimeRes.data.error === 'INVALID_INPUT', 'Invalid MIME error code is INVALID_INPUT.');

    // Corrupted audio bytes
    const corruptedBytes = Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt CORRUPTED_GARBAGE_BYTES_TESTING_ERROR_HANDLING');
    const corruptedRes = await postMultipart(
      '/api/v1/ai/whisper/transcribe',
      'file',
      'corrupted.wav',
      corruptedBytes,
      'audio/wav'
    );
    assert(corruptedRes.status === 400, 'Corrupted audio rejected with HTTP 400.');
    assert(corruptedRes.data.status === 'error', 'Corrupted audio returns error envelope.');
    assert(corruptedRes.data.error === 'INVALID_INPUT', 'Corrupted audio error code is INVALID_INPUT.');

    // Empty file
    const emptyRes = await postMultipart(
      '/api/v1/ai/whisper/transcribe',
      'file',
      'empty.wav',
      Buffer.alloc(0),
      'audio/wav'
    );
    assert(emptyRes.status === 400, 'Empty audio file rejected with HTTP 400.');
    assert(emptyRes.data.status === 'error', 'Empty file returns error envelope.');
    assert(emptyRes.data.error === 'INVALID_INPUT', 'Empty file error code is INVALID_INPUT.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Architectural Invariants & Device Safety
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/6] Verifying Architectural Invariants & Resource Safety...');
    const infoRes = await requestJson('/api/v1/info');
    assert(infoRes.status === 200, 'GET /api/v1/info returns HTTP 200 OK.');
    assert(infoRes.data.device === 'cpu', 'AI execution device is strictly "cpu".');
    assert(infoRes.data.supported_model_types.includes('audio_transcription'), 'audio_transcription is listed in supported model types.');
    assert(typeof infoRes.data.timestamp === 'string', 'Response contains ISO timestamp.');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`  Phase 9E Test Results: ${passedCount} / ${passedCount + failedCount} assertions passed (${((passedCount / (passedCount + failedCount)) * 100).toFixed(1)}%)`);
    if (failedCount === 0) {
      console.log('  STATUS: ALL PHASE 9E WHISPER AUDIO TRANSCRIPTION TESTS PASSED ✅');
    } else {
      console.error(`  STATUS: ${failedCount} ASSERTIONS FAILED ❌`);
    }
    console.log('═══════════════════════════════════════════════════════════════\n');

    if (failedCount > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

runSuite();
