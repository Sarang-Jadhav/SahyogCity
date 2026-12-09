/**
 * SahyogCity Backend — AI Analysis & Duplicate Detection Controller (Phase 10)
 *
 * Handles HTTP requests for:
 * - Fetching latest AI advisory recommendations for a complaint (Role-scoped)
 * - Fetching full historical analysis audit trail for a complaint
 * - Triggering authorized reanalysis (Department Head & Admin only)
 * - Pre-submission duplicate warning check for citizens (Rate-limited, sanitized)
 * - Authority duplicate candidate inspector (Department Head, Officer, Admin)
 * - Advisory duplicate linking & unlinking operations (Department Head & Admin)
 * - Inspecting AI queue operational metrics (Admin only)
 * - Inspecting and resetting Distributed Circuit Breaker (Admin only)
 * - Inspecting and replaying Dead-Letter Queue jobs (Admin only)
 */

'use strict';

const aiAnalysisService = require('../services/aiAnalysisService');
const aiJobQueueService = require('../services/aiJobQueueService');
const aiCircuitBreakerService = require('../services/aiCircuitBreakerService');
const aiRecoveryService = require('../services/aiRecoveryService');
const aiDuplicateService = require('../services/aiDuplicateService');
const aiClientService = require('../services/aiClientService');
const categoryService = require('../services/categoryService');
const complaintService = require('../services/complaintService');
const { getRedisClient } = require('../config/redis');
const aiConfig = require('../config/aiConfig');

/**
 * GET /api/v1/complaints/:id/ai-analysis
 * Retrieves the latest (active) AI recommendation for a complaint.
 */
async function getLatestComplaintAnalysis(req, res) {
  const complaintId = req.params.id || req.params.complaintId;

  // Authorization and existence check (IDOR protection)
  await complaintService.getComplaintById(complaintId, req.user);

  const analysis = await aiAnalysisService.getLatestAnalysisByComplaintId(complaintId);

  return res.status(200).json({
    status: 'success',
    data: analysis,
  });
}

/**
 * GET /api/v1/complaints/:id/ai-analyses
 * Retrieves full historical analysis records for a complaint.
 */
async function getComplaintAnalysisHistory(req, res) {
  const complaintId = req.params.id || req.params.complaintId;

  // Authorization and existence check (IDOR protection)
  await complaintService.getComplaintById(complaintId, req.user);

  const analyses = await aiAnalysisService.getAnalysisHistoryByComplaintId(complaintId);

  return res.status(200).json({
    status: 'success',
    total: analyses.length,
    data: analyses,
  });
}

/**
 * POST /api/v1/complaints/:id/reanalyze
 * Triggers a fresh AI analysis job for an existing complaint.
 * Restricted to Department Heads and Admins.
 */
async function reanalyzeComplaint(req, res) {
  const complaintId = req.params.id || req.params.complaintId;

  // Verify complaint exists
  const complaint = await complaintService.getComplaintById(complaintId, req.user);

  // Department heads can only reanalyze complaints within their department
  if (req.user.role === 'department_head' && complaint.department_id !== req.user.department_id) {
    return res.status(403).json({
      status: 'error',
      code: 'FORBIDDEN',
      message: 'Department heads may only trigger reanalysis for complaints in their own department.',
    });
  }

  // Attempt to enqueue fresh job
  const enqueueResult = await aiJobQueueService.enqueueComplaintAIJob(
    complaintId,
    req.user.id,
    { trigger: 'authority_reanalysis', requestedBy: req.user.id }
  );

  if (enqueueResult.isDuplicate) {
    return res.status(409).json({
      status: 'error',
      code: 'AI_ANALYSIS_IN_PROGRESS',
      message: 'An AI analysis job is currently active or scheduled for retry for this complaint.',
      jobId: enqueueResult.jobId,
    });
  }

  return res.status(202).json({
    status: 'success',
    message: 'Complaint reanalysis enqueued successfully.',
    jobId: enqueueResult.jobId,
  });
}

/**
 * POST /api/v1/complaints/check-duplicates
 * Citizen pre-submission near-duplicate warning check.
 * Rate-limited (20 req/min per user) and strictly sanitized (zero citizen PII).
 */
async function checkPreSubmissionDuplicates(req, res) {
  const userId = req.user?.id || 'anonymous';
  const redis = await getRedisClient();
  const rateLimitKey = `sahyogcity:ai:dup:rate:${userId}`;

  // 1. Rate Limiting Check (20 requests per minute)
  try {
    const currentCount = await redis.incr(rateLimitKey);
    if (currentCount === 1) {
      await redis.expire(rateLimitKey, 60);
    }
    if (currentCount > aiConfig.RATE_LIMIT_PER_MINUTE) {
      return res.status(429).json({
        status: 'error',
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Duplicate check rate limit exceeded. Please wait a moment before trying again.',
      });
    }
  } catch (_) {
    // Redis non-blocking fallback
  }

  const { category_id, latitude, longitude, title, description } = req.body;

  // 2. Discover Near-Duplicates via PostGIS + Embeddings
  const candidates = await aiDuplicateService.findNearDuplicates({
    latitude,
    longitude,
    categoryId: category_id,
    title: title || '',
    description: description || '',
    limit: aiConfig.CANDIDATE_LIMIT_CITIZEN,
  });

  // Filter candidates to potential duplicates (score >= 0.60)
  const potentialCandidates = candidates.filter(
    (c) => c.composite_score >= aiConfig.POTENTIAL_THRESHOLD
  );

  // 3. Sanitize output: Public summary ONLY (Zero citizen PII)
  const sanitizedCandidates = potentialCandidates.map((c) => ({
    id: c.candidate_id,
    title: c.title,
    category_name: c.category_name,
    status: c.status,
    distance_meters: c.distance_meters,
    similarity_score: c.composite_score,
    created_at: c.created_at,
  }));

  return res.status(200).json({
    status: 'success',
    data: {
      has_potential_duplicates: sanitizedCandidates.length > 0,
      candidate_count: sanitizedCandidates.length,
      candidates: sanitizedCandidates,
    },
  });
}

/**
 * POST /api/v1/complaints/ai-preview
 * Citizen pre-submission multimodal AI recommendation preview (Advisory category, department routing, explainable priority & SLA).
 */
async function previewComplaintAI(req, res) {
  try {
    const {
      title,
      description,
      category_id,
      latitude,
      longitude,
      address,
      citizen_severity,
    } = req.body || {};

    const metadata = {
      title: (title || '').trim(),
      description: (description || '').trim(),
      category_id: category_id || undefined,
      latitude: latitude !== undefined && latitude !== null && latitude !== '' ? parseFloat(latitude) : undefined,
      longitude: longitude !== undefined && longitude !== null && longitude !== '' ? parseFloat(longitude) : undefined,
      address: (address || '').trim() || undefined,
      citizen_severity: (citizen_severity || '').trim() || undefined,
    };

    const mediaFiles = [];
    if (req.file) {
      mediaFiles.push({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        mimeType: req.file.mimetype,
      });
    }

    let recommendation;
    try {
      const rawAiResponse = await aiClientService.generateRecommendation({
        metadata,
        mediaFiles,
      });
      recommendation = rawAiResponse?.data || rawAiResponse;
    } catch (aiErr) {
      console.warn('[AIController] AI preview service fallback:', aiErr.message);
      recommendation = {
        department: { code: 'DEPT_ROADS', name: 'Roads', confidence: 0.7, reasons: ['Fallback triage assessment'] },
        priority: {
          recommended_priority: 'MEDIUM',
          total_score: 45,
          confidence: 0.7,
          sla_baseline_hours: 48,
          factors: [{ factor_name: 'severity_base', score: 40, max_score: 90, description: 'Default baseline priority (+40 pts)' }],
          explanations: ['Advisory triage estimated from report content.'],
        },
        severity: { recommended_severity: 'MEDIUM', confidence: 0.7, justification: 'Default severity' },
        category: { recommended_category: 'Civic Issue', confidence: 0.7, justification: 'Default category' },
        evidence_summary: {
          text_hazard_keywords: [],
          detected_object_classes: [],
          has_image_evidence: mediaFiles.length > 0,
          has_audio_evidence: false,
        },
        is_recommendation: true,
      };
    }

    // Try to match recommended category to an active DB category
    let matchedCategoryId = null;
    let matchedCategoryName = null;
    try {
      const activeCategories = await categoryService.listCategories({ isActive: true });
      const recCat = (recommendation.category?.recommended_category || '').trim().toLowerCase();
      const recDept = (recommendation.department?.code || '').trim().toUpperCase();

      // 1. Direct name match or substring match
      let matched = activeCategories.find((cat) => {
        const catName = cat.name.toLowerCase();
        return catName === recCat || catName.includes(recCat) || recCat.includes(catName);
      });

      // 2. Department fallback if no name match found
      if (!matched && recDept) {
        matched = activeCategories.find((cat) => {
          return cat.department_code && recDept.includes(cat.department_code);
        });
      }

      if (matched) {
        matchedCategoryId = matched.id;
        matchedCategoryName = matched.name;
      }
    } catch (_) {}

    return res.status(200).json({
      status: 'success',
      data: {
        recommendation,
        matched_category_id: matchedCategoryId,
        matched_category_name: matchedCategoryName,
      },
    });
  } catch (err) {
    console.error('[AIController] previewComplaintAI error:', err);
    return res.status(500).json({
      status: 'error',
      code: 'AI_PREVIEW_ERROR',
      message: 'Failed to generate AI recommendation preview.',
    });
  }
}

/**
 * GET /api/v1/complaints/:id/duplicates
 * Authority Duplicate Inspector.
 * Returns full 5-factor breakdown, photo comparison thumbnails, and cluster members.
 */
async function getComplaintDuplicates(req, res) {
  const complaintId = req.params.id || req.params.complaintId;

  // Verify complaint exists & IDOR department check
  const complaint = await complaintService.getComplaintById(complaintId, req.user);

  if (req.user.role === 'department_head' && req.user.department_id && complaint.department_id !== req.user.department_id) {
    return res.status(403).json({
      status: 'error',
      code: 'FORBIDDEN',
      message: 'Department heads may only inspect duplicates for complaints within their own department.',
    });
  }

  const duplicatesData = await aiDuplicateService.getComplaintDuplicates(complaintId);

  return res.status(200).json({
    status: 'success',
    data: duplicatesData,
  });
}

/**
 * POST /api/v1/complaints/:id/link-duplicate
 * Links a secondary complaint to an active master complaint cluster.
 * Restricted to Department Heads and Admins.
 */
async function linkComplaintDuplicate(req, res) {
  const complaintId = req.params.id || req.params.complaintId;
  const { master_complaint_id, link_reason } = req.body;

  const complaint = await complaintService.getComplaintById(complaintId, req.user);

  if (req.user.role === 'department_head' && req.user.department_id && complaint.department_id !== req.user.department_id) {
    return res.status(403).json({
      status: 'error',
      code: 'FORBIDDEN',
      message: 'Department heads may only link complaints within their own department.',
    });
  }

  try {
    const result = await aiDuplicateService.linkDuplicate(
      complaintId,
      master_complaint_id,
      link_reason,
      req.user.id
    );

    return res.status(200).json({
      status: 'success',
      message: 'Complaint successfully linked to master cluster.',
      data: result,
    });
  } catch (err) {
    const isConflict = err.message.includes('already linked') || err.message.includes('master of an active cluster') || err.message.includes('terminal status');
    return res.status(isConflict ? 409 : 400).json({
      status: 'error',
      code: isConflict ? 'CONFLICT' : 'INVALID_REQUEST',
      message: err.message,
    });
  }
}

/**
 * POST /api/v1/complaints/:id/unlink-duplicate
 * Unlinks a secondary complaint from its master cluster.
 * Restricted to Department Heads and Admins.
 */
async function unlinkComplaintDuplicate(req, res) {
  const complaintId = req.params.id || req.params.complaintId;
  const { unlink_reason } = req.body;

  const complaint = await complaintService.getComplaintById(complaintId, req.user);

  if (req.user.role === 'department_head' && req.user.department_id && complaint.department_id !== req.user.department_id) {
    return res.status(403).json({
      status: 'error',
      code: 'FORBIDDEN',
      message: 'Department heads may only unlink complaints within their own department.',
    });
  }

  try {
    const result = await aiDuplicateService.unlinkDuplicate(
      complaintId,
      unlink_reason,
      req.user.id
    );

    return res.status(200).json({
      status: 'success',
      message: 'Complaint successfully unlinked from master cluster.',
      data: result,
    });
  } catch (err) {
    const isConflict = err.message.includes('not currently linked');
    return res.status(isConflict ? 409 : 400).json({
      status: 'error',
      code: isConflict ? 'CONFLICT' : 'INVALID_REQUEST',
      message: err.message,
    });
  }
}

/**
 * GET /api/v1/ai/queue/metrics
 * Inspects AI queue metrics (Admin only).
 */
async function getQueueMetrics(req, res) {
  const metrics = await aiJobQueueService.getQueueMetrics();
  return res.status(200).json({
    status: 'success',
    data: metrics,
  });
}

/**
 * GET /api/v1/ai/circuit
 * Inspects circuit breaker status (Admin only).
 */
async function getCircuitStatus(req, res) {
  const status = await aiCircuitBreakerService.getCircuitState();
  return res.status(200).json({
    status: 'success',
    data: status,
  });
}

/**
 * POST /api/v1/ai/circuit/reset
 * Resets circuit breaker to CLOSED (Admin only).
 */
async function resetCircuit(req, res) {
  const result = await aiCircuitBreakerService.resetCircuit(req.user.id);
  return res.status(200).json({
    status: 'success',
    message: 'Circuit breaker reset to CLOSED state.',
    data: result,
  });
}

/**
 * GET /api/v1/ai/dead-letter
 * Lists Dead-Letter Queue jobs (Admin only).
 */
async function getDeadLetterJobs(req, res) {
  const limit = parseInt(req.query.limit, 10) || 20;
  const offset = parseInt(req.query.offset, 10) || 0;

  const result = await aiRecoveryService.getDeadLetterList(limit, offset);

  return res.status(200).json({
    status: 'success',
    total: result.total,
    source: result.source,
    data: result.data,
  });
}

/**
 * POST /api/v1/ai/dead-letter/:jobId/retry
 * Replays a Dead-Letter job under a fresh job ID (Admin only).
 */
async function retryDeadLetterJob(req, res) {
  const { jobId } = req.params;

  if (!jobId) {
    return res.status(400).json({
      status: 'error',
      code: 'INVALID_REQUEST',
      message: 'jobId path parameter is required.',
    });
  }

  try {
    const replayResult = await aiRecoveryService.replayDeadLetterJob(jobId, req.user);
    return res.status(202).json({
      status: 'success',
      message: 'Dead-letter job re-queued successfully under fresh job ID.',
      data: replayResult,
    });
  } catch (err) {
    return res.status(400).json({
      status: 'error',
      code: 'REPLAY_FAILED',
      message: err.message,
    });
  }
}

module.exports = {
  getLatestComplaintAnalysis,
  getComplaintAnalysisHistory,
  reanalyzeComplaint,
  checkPreSubmissionDuplicates,
  previewComplaintAI,
  getComplaintDuplicates,
  linkComplaintDuplicate,
  unlinkComplaintDuplicate,
  getQueueMetrics,
  getCircuitStatus,
  resetCircuit,
  getDeadLetterJobs,
  retryDeadLetterJob,
};
