/**
 * SahyogCity Backend — AI Background Consumer Worker (Phase 10 Hardened)
 *
 * Consumes pending AI analysis jobs from the Redis queue, executes multimodal AI
 * inference outside any database transactions, strictly validates the advisory results,
 * performs near-duplicate matching across the municipality, and persists all results
 * into PostgreSQL within a short atomic transaction.
 *
 * Phase 10 Enhancements:
 * 1. Stage 2A: Optical Character Recognition (EasyOCR) & Audio Voice Note Transcription (Whisper).
 * 2. Stage 2B: High-dimensional Dense Vector Embedding generation (MiniLM 384-dim, CLIP 512-dim) and Redis caching.
 * 3. Stage 2C: 5-Factor Near-Duplicate Detection Engine with PostGIS spatial pre-filtering and dynamic proportional weight normalization.
 * 4. Active lock renewal TTL heartbeats at each major processing stage.
 * 5. Non-blocking error isolation for optional media enrichment steps (AI_MODALITY_ENRICHMENT_SKIPPED).
 * 6. Preserves all Phase 9H/9I Circuit Breaker, Canary Probing, Exponential Backoff Retry, and DLQ semantics.
 */

'use strict';

const { getPool } = require('../config/database');
const { getRedisClient } = require('../config/redis');
const aiJobQueueService = require('../services/aiJobQueueService');
const aiCircuitBreakerService = require('../services/aiCircuitBreakerService');
const aiClientService = require('../services/aiClientService');
const aiDuplicateService = require('../services/aiDuplicateService');
const aiResultValidator = require('../validators/aiResultValidator');
const aiAnalysisService = require('../services/aiAnalysisService');
const mediaStorageService = require('../services/mediaStorageService');
const emitter = require('../realtime/emitter');

let isWorkerRunning = false;
let workerLoopTimeout = null;
const WORKER_ID = `worker_${process.pid || '1'}`;
const POLL_INTERVAL_MS = 1000;

const BASE_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 30000;

/**
 * Computes exponential backoff with full jitter.
 * Delay = random(0, min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2^(attempt-1)))
 *
 * @param {number} attempt - Current attempt number (1-based).
 * @returns {number} Backoff delay in milliseconds.
 */
function calculateBackoffDelay(attempt) {
  const cap = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.floor(Math.random() * cap);
}

/**
 * Helper to convert a readable stream from MinIO into a Buffer.
 *
 * @param {ReadableStream} readableStream
 * @returns {Promise<Buffer>}
 */
async function streamToBuffer(readableStream) {
  const chunks = [];
  for await (const chunk of readableStream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Retrieves full complaint context, coordinates, and media for AI inference.
 *
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<{metadata: object, mediaFiles: Array<object>, citizenId: string|null, departmentId: string|null, categoryId: string|null, createdAt: Date}>}
 */
async function loadComplaintContext(complaintId) {
  const pool = getPool();

  // 1. Fetch complaint metadata
  const compQuery = `
    SELECT 
      c.id,
      c.citizen_id,
      c.category_id,
      c.title,
      c.description,
      c.address,
      c.priority AS citizen_priority,
      c.severity AS citizen_severity,
      c.department_id,
      c.ward_id,
      c.created_at,
      cat.name AS category_name,
      CASE WHEN c.location IS NOT NULL THEN ST_Y(c.location) ELSE NULL END AS latitude,
      CASE WHEN c.location IS NOT NULL THEN ST_X(c.location) ELSE NULL END AS longitude
    FROM complaints c
    LEFT JOIN categories cat ON cat.id = c.category_id
    WHERE c.id = $1
    LIMIT 1;
  `;
  const compRes = await pool.query(compQuery, [complaintId]);
  if (compRes.rows.length === 0) {
    const notFoundErr = new Error(`Complaint ${complaintId} not found in database.`);
    notFoundErr.code = 'COMPLAINT_DELETED';
    throw notFoundErr;
  }
  const complaint = compRes.rows[0];

  // 2. Count nearby cluster complaints in same ward/category
  let clusterCount = 0;
  if (complaint.ward_id) {
    const clusterRes = await pool.query(
      `SELECT COUNT(*)::int AS count 
       FROM complaints 
       WHERE ward_id = $1 AND id != $2 AND created_at >= NOW() - INTERVAL '7 days';`,
      [complaint.ward_id, complaintId]
    );
    clusterCount = clusterRes.rows[0]?.count || 0;
  }

  // 3. Sensitive zone detection (address or description text keywords)
  const fullText = `${complaint.title || ''} ${complaint.description || ''} ${complaint.address || ''}`.toLowerCase();
  const isSensitiveZone = /hospital|school|college|emergency|arterial|icu|clinic|metro|railway/.test(fullText);

  const metadata = {
    title: complaint.title || '',
    description: complaint.description || '',
    category_name: complaint.category_name || null,
    category_id: complaint.category_id || null,
    citizen_severity: complaint.citizen_severity || 'MEDIUM',
    location: complaint.latitude !== null && complaint.longitude !== null
      ? { latitude: complaint.latitude, longitude: complaint.longitude, address: complaint.address }
      : (complaint.address ? { address: complaint.address } : null),
    cluster_count: clusterCount,
    is_sensitive_zone: isSensitiveZone,
  };

  // 4. Fetch attached media metadata and load image/audio streams into memory
  const mediaQuery = `
    SELECT id, minio_object_name, bucket_name, file_name, mime_type, media_type, file_size
    FROM complaint_media
    WHERE complaint_id = $1;
  `;
  const mediaRes = await pool.query(mediaQuery, [complaintId]);
  const mediaFiles = [];

  for (const m of mediaRes.rows) {
    // Only load image and audio binary streams — video is strictly metadata-only
    if (m.media_type === 'IMAGE' || m.media_type === 'AUDIO') {
      try {
        const stream = await mediaStorageService.getMediaStream(m.bucket_name, m.minio_object_name);
        const buffer = await streamToBuffer(stream);
        mediaFiles.push({
          id: m.id,
          mediaType: m.media_type,
          buffer,
          filename: m.file_name,
          mimeType: m.mime_type,
        });
      } catch (mediaErr) {
        console.warn(`[aiWorker] Failed to load media ${m.minio_object_name} from MinIO:`, mediaErr.message);
      }
    }
  }

  return {
    metadata,
    mediaFiles,
    citizenId: complaint.citizen_id,
    departmentId: complaint.department_id,
    categoryId: complaint.category_id,
    createdAt: complaint.created_at,
  };
}

/**
 * Handles terminal job failure by recording a FAILED analysis row, transitioning complaint
 * to VERIFICATION_REQUIRED, and safely releasing active complaint locks.
 *
 * @param {string} jobId - Job ID.
 * @param {string} complaintId - Complaint UUID.
 * @param {string} errorMessage - Error description.
 * @param {string} remarks - Audit remarks.
 * @param {string|null} citizenId - Citizen user UUID.
 * @param {string|null} departmentId - Department UUID.
 */
async function handleTerminalJobFailure(jobId, complaintId, errorMessage, remarks, citizenId = null, departmentId = null) {
  const pool = getPool();
  const rawError = typeof errorMessage === 'string' ? errorMessage : (errorMessage?.message || String(errorMessage || 'AI service execution error'));
  const sanitizedError = rawError.substring(0, 1000);

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // 1. Record FAILED analysis in PostgreSQL (idempotent with UNIQUE(job_id))
    await aiAnalysisService.saveAnalysisResult(client, {
      complaint_id: complaintId,
      job_id: jobId,
      analysis_type: 'RECOMMENDATION',
      status: 'FAILED',
      error_message: sanitizedError,
      is_recommendation: true,
      requires_authority_confirmation: true,
    });

    // 2. Fetch current status before updating
    const currentStatusRes = await client.query('SELECT status FROM complaints WHERE id = $1 FOR UPDATE;', [complaintId]);
    const currentStatus = currentStatusRes.rows[0]?.status || 'AI_PROCESSING';

    // 3. Transition complaint to VERIFICATION_REQUIRED (unblock workflow)
    await client.query(
      `UPDATE complaints 
       SET status = 'VERIFICATION_REQUIRED', updated_at = NOW() 
       WHERE id = $1 AND status IN ('SUBMITTED', 'AI_PROCESSING');`,
      [complaintId]
    );

    // 4. Insert audit history record
    if (currentStatus !== 'VERIFICATION_REQUIRED') {
      await client.query(
        `INSERT INTO complaint_status_history (
          complaint_id, changed_by, from_status, to_status, remarks, metadata
        ) VALUES ($1, NULL, $2, 'VERIFICATION_REQUIRED', $3, $4);`,
        [
          complaintId,
          currentStatus,
          remarks || 'AI analysis failed; routed to manual verification',
          JSON.stringify({ error: sanitizedError.substring(0, 200), job_id: jobId }),
        ]
      );
    }

    await client.query('COMMIT');
  } catch (dbErr) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error(`[aiWorker] Failed to write terminal failure to DB for complaint ${complaintId}:`, dbErr.message);
  } finally {
    if (client) client.release();
  }

  // 5. Move job to Dead-Letter Queue (DLQ)
  await aiJobQueueService.moveToDeadLetter(jobId, sanitizedError);

  // 6. Release active complaint lock safely
  await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);

  // 7. Emit realtime failure event
  try {
    emitter.emitAIProcessingFailed({
      complaintId,
      jobId,
      error: sanitizedError,
      routedToManualVerification: true,
      citizenId,
      departmentId,
    });
  } catch (_) {}
}

/**
 * Executes degraded heuristic fallback when Circuit Breaker is OPEN.
 *
 * @param {string} jobId - Job ID.
 * @param {string} complaintId - Complaint UUID.
 * @param {string|null} citizenId
 * @param {string|null} departmentId
 */
async function handleDegradedFallback(jobId, complaintId, citizenId = null, departmentId = null) {
  const pool = getPool();
  console.warn(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'warn',
      event: 'AI_DEGRADED_FALLBACK_EXECUTED',
      jobId,
      complaintId,
      reason: 'Circuit breaker is OPEN. Applying heuristic rule defaults.',
    })
  );

  let client;
  let savedAnalysis = null;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // Fetch complaint priority/severity for default rule fallback
    const compRes = await client.query(
      `SELECT citizen_id, department_id, category_id, priority, severity, title, description 
       FROM complaints WHERE id = $1 FOR UPDATE;`,
      [complaintId]
    );

    if (compRes.rows.length === 0) {
      await client.query('ROLLBACK');
      await aiJobQueueService.moveToDeadLetter(jobId, 'Complaint was deleted before fallback execution');
      await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);
      return;
    }

    const complaint = compRes.rows[0];
    citizenId = citizenId || complaint.citizen_id;
    departmentId = departmentId || complaint.department_id;

    // Persist degraded analysis record
    savedAnalysis = await aiAnalysisService.saveAnalysisResult(client, {
      complaint_id: complaintId,
      job_id: jobId,
      analysis_type: 'RECOMMENDATION',
      status: 'FAILED',
      error_message: 'AI microservice offline (Circuit Breaker OPEN); applied degraded fallback',
      model_name: 'sahyogcity-degraded-heuristic-engine',
      model_version: '1.0.0-phase9i-fallback',
      recommended_priority: complaint.priority || 'MEDIUM',
      priority_score: complaint.priority === 'CRITICAL' ? 90.0 : complaint.priority === 'HIGH' ? 70.0 : 50.0,
      recommended_severity: complaint.severity || 'MEDIUM',
      recommended_category_id: complaint.category_id,
      recommended_department_id: complaint.department_id,
      priority_confidence: 0.500,
      department_confidence: 0.500,
      severity_confidence: 0.500,
      category_confidence: 0.500,
      factors: {
        degraded_mode: true,
        circuit_state: 'OPEN',
        fallback_reason: 'AI microservice temporarily unavailable; applied citizen/heuristic baseline.',
      },
      explanations: [
        'AI microservice temporarily offline. Assigned baseline citizen priority for authority verification.',
      ],
      evidence_summary: {
        mode: 'DEGRADED_HEURISTIC_FALLBACK',
      },
      raw_response: { mode: 'DEGRADED_FALLBACK' },
      is_recommendation: true,
      requires_authority_confirmation: true,
      requires_authority_review: true,
      execution_timing_ms: { total_ms: 0 },
    });

    // Transition complaint to VERIFICATION_REQUIRED
    await client.query(
      `UPDATE complaints 
       SET status = 'VERIFICATION_REQUIRED', updated_at = NOW() 
       WHERE id = $1 AND status IN ('SUBMITTED', 'AI_PROCESSING');`,
      [complaintId]
    );

    // Audit status history transition
    await client.query(
      `INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, NULL, 'AI_PROCESSING', 'VERIFICATION_REQUIRED', 'Degraded AI fallback completed; unblocked for manual verification', $2);`,
      [
        complaintId,
        JSON.stringify({
          job_id: jobId,
          degraded_mode: true,
          ai_analysis_id: savedAnalysis?.id,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    if (client) client.release();
  }

  // Mark job completed in queue and release lock
  await aiJobQueueService.markJobCompleted(jobId);
  await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);

  // Emit realtime completed event with degraded flag
  try {
    emitter.emitAIProcessingCompleted({
      complaintId,
      jobId,
      analysisId: savedAnalysis?.id,
      priorityScore: 50.0,
      recommendedPriority: 'MEDIUM',
      isDegradedFallback: true,
      citizenId,
      departmentId,
    });
  } catch (_) {}
}

/**
 * Processes a single claimed AI analysis job through Stages 1, 2 (Multimodal + Duplicates), 3, and 4.
 *
 * @param {object|string} jobOrJobId - Claimed job hash from Redis or job ID string.
 * @returns {Promise<boolean>} True if successfully processed or handled terminally, false if scheduled for retry.
 */
async function processJob(jobOrJobId) {
  let job = jobOrJobId;
  if (typeof jobOrJobId === 'string') {
    try {
      const redis = await getRedisClient();
      const jobData = await redis.hGetAll(`sahyogcity:ai:job:${jobOrJobId}`);
      if (jobData && jobData.id) {
        job = {
          ...jobData,
          id: jobOrJobId,
          complaintId: jobData.complaintId,
          citizenId: jobData.citizenId || null,
          attempts: parseInt(jobData.attempts || '1', 10),
        };
      } else {
        job = { id: jobOrJobId, complaintId: jobOrJobId };
      }
    } catch (_) {
      job = { id: jobOrJobId, complaintId: jobOrJobId };
    }
  }

  const jobId = job.id;
  const complaintId = job.complaintId;
  let citizenId = job.citizenId || null;
  let departmentId = null;
  const pool = getPool();
  let isCanary = false;

  console.log(`[aiWorker] Starting processing for AI job ${jobId} (Complaint: ${complaintId}, Attempt: ${job.attempts || 1})`);

  // ---------------------------------------------------------------------------
  // CIRCUIT BREAKER GUARD & CANARY LEASE
  // ---------------------------------------------------------------------------
  const circuit = await aiCircuitBreakerService.getCircuitState();

  if (circuit.state === 'OPEN') {
    // Fast-path: Service is known down. Execute Degraded Heuristic Fallback immediately.
    await handleDegradedFallback(jobId, complaintId, citizenId, departmentId);
    return true;
  }

  if (circuit.state === 'HALF_OPEN') {
    // Attempt to acquire canary probe lease
    const acquired = await aiCircuitBreakerService.acquireCanaryLease(WORKER_ID);
    if (!acquired) {
      // Another worker is actively probing. Delay this job slightly.
      console.log(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'info',
          event: 'AI_CANARY_PROBE_IN_PROGRESS_HOLD',
          jobId,
          workerId: WORKER_ID,
        })
      );
      await aiJobQueueService.scheduleJobRetry(jobId, 3000, 'Canary probe in progress by another worker');
      return false;
    }
    isCanary = true;
  }

  try {
    // -------------------------------------------------------------------------
    // STAGE 1: Short DB Operation — Set status to AI_PROCESSING
    // -------------------------------------------------------------------------
    const preUpdate = await pool.query(
      `UPDATE complaints 
       SET status = 'AI_PROCESSING', updated_at = NOW() 
       WHERE id = $1 AND status = 'SUBMITTED'
       RETURNING citizen_id, department_id;`,
      [complaintId]
    );

    if (preUpdate.rows.length > 0) {
      citizenId = citizenId || preUpdate.rows[0].citizen_id;
      departmentId = preUpdate.rows[0].department_id;

      await pool.query(
        `INSERT INTO complaint_status_history (
          complaint_id, changed_by, from_status, to_status, remarks, metadata
        ) VALUES ($1, NULL, 'SUBMITTED', 'AI_PROCESSING', 'AI analysis claimed by background worker', $2);`,
        [complaintId, JSON.stringify({ job_id: jobId })]
      );
    }

    // Emit started event
    try {
      emitter.emitAIProcessingStarted({
        complaintId,
        jobId,
        citizenId,
        departmentId,
      });
    } catch (_) {}

    // -------------------------------------------------------------------------
    // STAGE 2: Multimodal AI Inference & Near-Duplicate Detection (Phase 10)
    // -------------------------------------------------------------------------
    await aiJobQueueService.renewActiveLockTTL(complaintId, jobId, 900);
    await aiJobQueueService.updateHeartbeat(jobId);

    const context = await loadComplaintContext(complaintId);
    citizenId = context.citizenId || citizenId;
    departmentId = context.departmentId || departmentId;

    // Subphase 10A: Media Ingestion & Text Enrichment (EasyOCR + Whisper)
    let ocrText = '';
    let audioText = '';
    const evidenceSummary = { ocr: null, audio_transcription: null };

    // Process up to 3 images with EasyOCR
    const imageFiles = (context.mediaFiles || []).filter((f) => f.mediaType === 'IMAGE').slice(0, 3);
    if (imageFiles.length > 0) {
      for (const img of imageFiles) {
        try {
          const ocrRes = await aiClientService.extractOcr({
            buffer: img.buffer,
            filename: img.filename,
            mimeType: img.mimeType,
          });
          if (ocrRes && ocrRes.data && ocrRes.data.full_text) {
            ocrText += (ocrText ? ' ' : '') + ocrRes.data.full_text;
            evidenceSummary.ocr = {
              extracted_text: ocrRes.data.full_text,
              confidence: ocrRes.data.summary?.avg_confidence || 0.9,
              word_count: ocrRes.data.summary?.total_words || 0,
            };
          }
        } catch (ocrErr) {
          console.warn(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              event: 'AI_MODALITY_ENRICHMENT_SKIPPED',
              modality: 'OCR',
              jobId,
              complaintId,
              error: ocrErr.message,
            })
          );
        }
      }
    }

    // Process 1 audio voice note with Whisper
    const audioFile = (context.mediaFiles || []).find((f) => f.mediaType === 'AUDIO');
    if (audioFile) {
      try {
        const whisperRes = await aiClientService.transcribeAudio({
          buffer: audioFile.buffer,
          filename: audioFile.filename,
          mimeType: audioFile.mimeType,
        });
        if (whisperRes && whisperRes.data && whisperRes.data.text) {
          audioText = whisperRes.data.text;
          evidenceSummary.audio_transcription = {
            text: whisperRes.data.text,
            language: whisperRes.data.language || 'en',
            duration_seconds: whisperRes.data.duration_seconds || null,
          };
        }
      } catch (whisperErr) {
        console.warn(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            event: 'AI_MODALITY_ENRICHMENT_SKIPPED',
            modality: 'WHISPER',
            jobId,
            complaintId,
            error: whisperErr.message,
          })
        );
      }
    }

    // Subphase 10B: Embedding Generation & Caching (Sentence Transformers + CLIP)
    await aiJobQueueService.renewActiveLockTTL(complaintId, jobId, 900);
    const unifiedText = [context.metadata.title, context.metadata.description, ocrText, audioText]
      .filter(Boolean)
      .join(' ');

    let textEmbedding = [];
    if (unifiedText.trim().length > 0) {
      try {
        textEmbedding = await aiDuplicateService.getOrGenerateTextEmbedding(complaintId, unifiedText);
      } catch (embErr) {
        console.warn(`[aiWorker] Text embedding generation skipped for complaint ${complaintId}:`, embErr.message);
      }
    }

    const imageEmbeddings = [];
    for (const img of imageFiles) {
      try {
        const imgEmb = await aiDuplicateService.getOrGenerateImageEmbedding(
          complaintId,
          img.id,
          img.buffer,
          img.filename,
          img.mimeType
        );
        if (imgEmb && imgEmb.length === 512) {
          imageEmbeddings.push(imgEmb);
        }
      } catch (imgEmbErr) {
        console.warn(`[aiWorker] Image embedding generation skipped for complaint ${complaintId}:`, imgEmbErr.message);
      }
    }

    // Subphase 10C: Multimodal Near-Duplicate Detection Engine
    await aiJobQueueService.renewActiveLockTTL(complaintId, jobId, 900);
    let duplicateCandidates = [];
    if (context.metadata.location && context.metadata.location.latitude && context.metadata.location.longitude) {
      try {
        duplicateCandidates = await aiDuplicateService.findNearDuplicates({
          complaintId,
          latitude: context.metadata.location.latitude,
          longitude: context.metadata.location.longitude,
          categoryId: context.metadata.category_id,
          departmentId: context.departmentId,
          title: context.metadata.title,
          description: context.metadata.description,
          textEmbedding,
          imageEmbeddings,
          createdAt: context.createdAt,
        });
      } catch (dupErr) {
        console.warn(`[aiWorker] Near-duplicate candidate detection skipped: ${dupErr.message}`);
      }
    }

    // Issue core recommendation request to FastAPI AI service
    await aiJobQueueService.renewActiveLockTTL(complaintId, jobId, 900);
    const rawResponse = await aiClientService.generateRecommendation({
      metadata: context.metadata,
      mediaFiles: context.mediaFiles,
    });

    // Validate response payload against domain rules
    const validated = aiResultValidator.validateAIResult(rawResponse);

    // Merge Phase 10 enrichment results into factors and evidence_summary
    const enrichedFactors = {
      ...(typeof validated.factors === 'object' && !Array.isArray(validated.factors) ? validated.factors : {}),
      raw_factors: validated.factors,
      duplicate_candidates: duplicateCandidates,
      text_embedding_meta: {
        dimension: textEmbedding.length,
        has_embedding: textEmbedding.length === 384,
      },
      image_embeddings_meta: {
        count: imageEmbeddings.length,
        dimension: 512,
      },
    };

    const mergedEvidenceSummary = {
      ...(typeof validated.evidence_summary === 'object' ? validated.evidence_summary : {}),
      ...(evidenceSummary.ocr ? { ocr: evidenceSummary.ocr } : {}),
      ...(evidenceSummary.audio_transcription ? { audio_transcription: evidenceSummary.audio_transcription } : {}),
    };

    // -------------------------------------------------------------------------
    // STAGE 3: Short Atomic PostgreSQL Persistence Transaction
    // -------------------------------------------------------------------------
    const client = await pool.connect();
    let savedAnalysis = null;
    try {
      await client.query('BEGIN');

      // Resolve department & category UUIDs
      const { departmentId: resolvedDeptId, categoryId: resolvedCatId } =
        await aiAnalysisService.resolveDepartmentAndCategory(
          client,
          validated.recommended_department_code,
          validated.recommended_category_name
        );

      // Persist complaint_ai_analyses row (UNIQUE(job_id) idempotency)
      savedAnalysis = await aiAnalysisService.saveAnalysisResult(client, {
        complaint_id: complaintId,
        job_id: jobId,
        analysis_type: 'RECOMMENDATION',
        status: 'COMPLETED',
        model_name: validated.model_name,
        model_version: validated.model_version,
        recommended_priority: validated.recommended_priority,
        priority_score: validated.priority_score,
        recommended_severity: validated.recommended_severity,
        recommended_category_id: resolvedCatId,
        recommended_department_id: resolvedDeptId,
        priority_confidence: validated.priority_confidence,
        department_confidence: validated.department_confidence,
        severity_confidence: validated.severity_confidence,
        category_confidence: validated.category_confidence,
        factors: enrichedFactors,
        explanations: validated.explanations,
        evidence_summary: mergedEvidenceSummary,
        raw_response: validated.sanitized_raw,
        is_recommendation: true,
        requires_authority_confirmation: true,
        requires_authority_review: validated.requires_authority_review,
        execution_timing_ms: validated.timing_ms,
        error_message: null,
      });

      // Transition complaint to VERIFICATION_REQUIRED
      await client.query(
        `UPDATE complaints 
         SET status = 'VERIFICATION_REQUIRED', updated_at = NOW() 
         WHERE id = $1 AND status = 'AI_PROCESSING';`,
        [complaintId]
      );

      // Audit status history transition
      await client.query(
        `INSERT INTO complaint_status_history (
          complaint_id, changed_by, from_status, to_status, remarks, metadata
        ) VALUES ($1, NULL, 'AI_PROCESSING', 'VERIFICATION_REQUIRED', 'AI analysis completed successfully', $2);`,
        [
          complaintId,
          JSON.stringify({
            ai_analysis_id: savedAnalysis?.id,
            priority_score: validated.priority_score,
            recommended_priority: validated.recommended_priority,
            recommended_department_code: validated.recommended_department_code,
            duplicate_candidate_count: duplicateCandidates.length,
          }),
        ]
      );

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    // -------------------------------------------------------------------------
    // STAGE 4: Post-Commit Realtime Events & Queue Finalization
    // -------------------------------------------------------------------------
    if (isCanary) {
      await aiCircuitBreakerService.recordCanaryResult(WORKER_ID, true);
    }

    await aiJobQueueService.markJobCompleted(jobId);

    try {
      emitter.emitAIProcessingCompleted({
        complaintId,
        jobId,
        analysisId: savedAnalysis?.id,
        priorityScore: validated.priority_score,
        recommendedPriority: validated.recommended_priority,
        recommendedDepartment: savedAnalysis?.recommended_department_id || validated.recommended_department_code,
        citizenId,
        departmentId,
        duplicateCandidatesCount: duplicateCandidates.length,
      });
    } catch (emitErr) {
      console.error('[aiWorker] Failed to emit ai_completed realtime event:', emitErr.message);
    }

    // Ownership-safe release of active lock
    await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);

    console.log(`[aiWorker] Successfully completed AI analysis job ${jobId} for complaint ${complaintId}`);
    return true;
  } catch (error) {
    if (isCanary) {
      await aiCircuitBreakerService.recordCanaryResult(WORKER_ID, false);
    }

    const classified = aiClientService.classifyError(error);

    // -------------------------------------------------------------------------
    // Branch A: Transient / Retryable Error
    // -------------------------------------------------------------------------
    if (classified.isTransient) {
      // Record failure in circuit breaker counter
      await aiCircuitBreakerService.recordTransientFailure();

      if (job.attempts < job.maxAttempts) {
        const delayMs = calculateBackoffDelay(job.attempts);
        console.warn(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: 'warn',
            event: 'AI_JOB_RETRY_SCHEDULED',
            jobId,
            complaintId,
            attempt: job.attempts,
            maxAttempts: job.maxAttempts,
            delayMs,
            error: error.message,
          })
        );

        // Move to delayed ZSET (preserves original job_id)
        await aiJobQueueService.scheduleJobRetry(jobId, delayMs, error.message);

        // Extend active complaint lock TTL so no duplicate job can be enqueued
        await aiJobQueueService.renewActiveLockTTL(
          complaintId,
          jobId,
          Math.ceil(delayMs / 1000) + 900
        );

        return false;
      }

      // Retry Exhaustion (attempts >= maxAttempts)
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          event: 'AI_JOB_RETRY_EXHAUSTED',
          jobId,
          complaintId,
          attempts: job.attempts,
          maxAttempts: job.maxAttempts,
          error: error.message,
        })
      );

      await handleTerminalJobFailure(
        jobId,
        complaintId,
        `Retry attempts exhausted (${job.maxAttempts}): ${error.message}`,
        'AI analysis exhausted retries; unblocked for manual verification',
        citizenId,
        departmentId
      );

      return true;
    }

    // -------------------------------------------------------------------------
    // Branch B: Permanent / Non-Retryable Error (Client error, Validation error, Missing complaint)
    // -------------------------------------------------------------------------
    if (error.code === 'COMPLAINT_DELETED' || (error.message && error.message.includes('not found in database'))) {
      console.warn(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'warn',
          event: 'AI_JOB_ABORTED_COMPLAINT_DELETED',
          jobId,
          complaintId,
        })
      );
      try {
        const redis = await getRedisClient();
        await redis.lRem(aiJobQueueService.QUEUE_PROCESSING, 1, jobId);
        await redis.hSet(`${aiJobQueueService.KEY_JOB_PREFIX}${jobId}`, {
          status: 'DROPPED',
          error: 'Complaint deleted from database before worker execution',
        });
      } catch (_) {}
      await aiJobQueueService.releaseActiveLockSafe(complaintId, jobId);
      return false;
    }

    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'AI_PERMANENT_ERROR_FAST_FAIL',
        jobId,
        complaintId,
        category: classified.category,
        statusCode: classified.statusCode,
        error: error.message,
      })
    );

    await handleTerminalJobFailure(
      jobId,
      complaintId,
      `Permanent AI execution error (${classified.category}): ${error.message}`,
      'AI analysis encountered permanent error; unblocked for manual verification',
      citizenId,
      departmentId
    );

    return true;
  }
}

/**
 * Single iteration of the background worker loop.
 */
async function processNextJob() {
  if (!isWorkerRunning) return;

  try {
    // 1. Process any due delayed retries from Redis ZSET
    await aiJobQueueService.processDelayedRetries();

    // 2. Claim next pending job from queue
    const job = await aiJobQueueService.claimNextJob(WORKER_ID);
    if (job) {
      await processJob(job);
    }
  } catch (err) {
    console.error('[aiWorker] Worker iteration encountered unhandled error:', err.message);
  } finally {
    if (isWorkerRunning) {
      workerLoopTimeout = setTimeout(processNextJob, POLL_INTERVAL_MS);
    }
  }
}

/**
 * Starts the AI background consumer worker.
 */
function startWorker() {
  if (isWorkerRunning) {
    console.warn('[aiWorker] Worker is already running.');
    return;
  }

  isWorkerRunning = true;
  console.log(`[aiWorker] AI background worker started with ID: ${WORKER_ID}`);
  workerLoopTimeout = setTimeout(processNextJob, 500);
}

/**
 * Stops the AI background consumer worker gracefully.
 */
function stopWorker() {
  isWorkerRunning = false;
  if (workerLoopTimeout) {
    clearTimeout(workerLoopTimeout);
    workerLoopTimeout = null;
  }
  console.log(`[aiWorker] AI background worker ${WORKER_ID} stopped gracefully.`);
}

module.exports = {
  startWorker,
  stopWorker,
  processJob,
  loadComplaintContext,
  handleTerminalJobFailure,
  handleJobFailure: handleTerminalJobFailure,
  handleDegradedFallback,
  calculateBackoffDelay,
  WORKER_ID,
};
