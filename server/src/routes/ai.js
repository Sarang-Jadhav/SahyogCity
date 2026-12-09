/**
 * SahyogCity Backend — AI Integration Routes (Phase 9I Enhanced)
 *
 * Mounts at /api/v1/ai
 *
 * Routes:
 *   GET   /complaints/:id                → Get latest AI recommendation for complaint (Role-scoped)
 *   GET   /complaints/:id/history        → Get all historical AI analyses for complaint (Role-scoped)
 *   POST  /complaints/:id/reanalyze      → Trigger authorized complaint reanalysis (Dept Head / Admin)
 *   GET   /queue/stats                   → Get queue operational metrics (Admin only)
 *   GET   /circuit/status                → Get circuit breaker state and metrics (Admin only)
 *   POST  /circuit/reset                 → Manually reset circuit breaker to CLOSED (Admin only)
 *   GET   /dead-letter                   → List dead-letter jobs with pagination (Admin only)
 *   POST  /dead-letter/:jobId/retry      → Replay dead-letter job under fresh job ID (Admin only)
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { validateGetComplaintById } = require('../validators/complaintValidator');
const aiController = require('../controllers/aiController');

const router = Router();

/**
 * GET /api/v1/ai/complaints/:id
 * Fetches the latest advisory AI recommendation for a complaint.
 */
router.get(
  '/complaints/:id',
  authenticate,
  validateGetComplaintById,
  aiController.getLatestComplaintAnalysis
);

/**
 * GET /api/v1/ai/complaints/:id/history
 * Fetches the complete history of AI analyses for a complaint.
 */
router.get(
  '/complaints/:id/history',
  authenticate,
  validateGetComplaintById,
  aiController.getComplaintAnalysisHistory
);

/**
 * POST /api/v1/ai/complaints/:id/reanalyze
 * Triggers a fresh AI analysis job. Restricted to department heads and admins.
 */
router.post(
  '/complaints/:id/reanalyze',
  authenticate,
  validateGetComplaintById,
  requireRole(['department_head', 'admin']),
  aiController.reanalyzeComplaint
);

/**
 * GET /api/v1/ai/queue/stats
 * Admin endpoint for queue depth introspection.
 */
router.get(
  '/queue/stats',
  authenticate,
  requireRole(['admin']),
  aiController.getQueueMetrics
);

/**
 * GET /api/v1/ai/circuit/status
 * Admin endpoint for distributed circuit breaker status introspection.
 */
router.get(
  '/circuit/status',
  authenticate,
  requireRole(['admin']),
  aiController.getCircuitStatus
);

/**
 * POST /api/v1/ai/circuit/reset
 * Admin endpoint to manually reset circuit breaker state.
 */
router.post(
  '/circuit/reset',
  authenticate,
  requireRole(['admin']),
  aiController.resetCircuit
);

/**
 * GET /api/v1/ai/dead-letter
 * Admin endpoint to list dead-letter jobs.
 */
router.get(
  '/dead-letter',
  authenticate,
  requireRole(['admin']),
  aiController.getDeadLetterJobs
);

/**
 * POST /api/v1/ai/dead-letter/:jobId/retry
 * Admin endpoint to replay a dead-letter job under a fresh job ID.
 */
router.post(
  '/dead-letter/:jobId/retry',
  authenticate,
  requireRole(['admin']),
  aiController.retryDeadLetterJob
);

module.exports = router;
