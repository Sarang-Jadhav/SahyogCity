/**
 * SahyogCity Backend — Complaint Core Routes
 *
 * Mounts at /api/v1/complaints
 *
 * Routes:
 *   POST   /              → Create complaint (Authenticated citizen)
 *   GET    /              → List complaints (Role-based scoped & filtered)
 *   GET    /stats         → Get citizen complaint statistics
 *   GET    /:id           → Get single complaint details
 *   GET    /:id/history   → Get complaint status transition audit trail
 *   PATCH  /:id           → Update complaint details (Citizen/Admin)
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const {
  validateCreateComplaint,
  validateListComplaints,
  validateGetComplaintById,
  validateUpdateComplaint,
  validateNearbyComplaints,
  validateCheckDuplicates,
  validateLinkDuplicate,
  validateUnlinkDuplicate,
} = require('../validators/complaintValidator');
const complaintController = require('../controllers/complaintController');
const mediaController = require('../controllers/mediaController');
const workflowController = require('../controllers/workflowController');
const resolutionController = require('../controllers/resolutionController');
const {
  requireRole,
  requireStaff,
  requireDepartmentHead,
  requireOfficer,
} = require('../middleware/rbac');
const {
  uploadSingleMedia,
  validateUploadedFile,
} = require('../validators/mediaValidator');
const {
  validateVerifyComplaint,
  validateAssignComplaint,
  validateStartProgress,
  validateEscalateComplaint,
} = require('../validators/workflowValidator');
const {
  validateResolveComplaint,
  validateCitizenReview,
} = require('../validators/resolutionValidator');
const {
  validateSendMessage,
  validateGetChatMessages,
} = require('../validators/chatValidator');
const chatController = require('../controllers/chatController');
const aiController = require('../controllers/aiController');

const router = Router();

/**
 * POST /api/v1/complaints
 * Submits a new civic complaint.
 */
router.post(
  '/',
  authenticate,
  validateCreateComplaint,
  complaintController.createComplaint
);

/**
 * GET /api/v1/complaints/stats
 * Retrieves aggregated dashboard statistics for the logged-in citizen.
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.get(
  '/stats',
  authenticate,
  complaintController.getCitizenStats
);

/**
 * GET /api/v1/complaints/nearby
 * Searches for complaints within a specified radius (in meters) of GPS coordinates.
 * Uses PostGIS ST_DWithin and ST_Distance.
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.get(
  '/nearby',
  authenticate,
  validateNearbyComplaints,
  complaintController.getNearbyComplaints
);

/**
 * POST /api/v1/complaints/check-duplicates
 * Citizen pre-submission duplicate warning check (Rate-limited, sanitized).
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.post(
  '/check-duplicates',
  authenticate,
  validateCheckDuplicates,
  aiController.checkPreSubmissionDuplicates
);

/**
 * POST /api/v1/complaints/ai-preview
 * Citizen pre-submission multimodal AI recommendation preview (Advisory routing & explainable priority).
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.post(
  '/ai-preview',
  authenticate,
  uploadSingleMedia,
  aiController.previewComplaintAI
);

/**
 * GET /api/v1/complaints/authority/officer-dashboard
 * Retrieves workload metrics and active assigned queue for an officer.
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.get(
  '/authority/officer-dashboard',
  authenticate,
  requireRole(['officer', 'admin']),
  workflowController.getOfficerDashboard
);

/**
 * GET /api/v1/complaints/authority/head-dashboard
 * Retrieves department queue, unassigned issues, and officer roster for a Department Head.
 * Note: Must be registered before /:id to prevent routing collisions.
 */
router.get(
  '/authority/head-dashboard',
  authenticate,
  requireDepartmentHead,
  workflowController.getHeadDashboard
);

/**
 * GET /api/v1/complaints
 * Lists complaints with role-based scoping and query parameter filtering.
 */
router.get(
  '/',
  authenticate,
  validateListComplaints,
  complaintController.listComplaints
);

/**
 * GET /api/v1/complaints/:id
 * Retrieves detailed information for a single complaint.
 */
router.get(
  '/:id',
  authenticate,
  validateGetComplaintById,
  complaintController.getComplaintById
);

/**
 * GET /api/v1/complaints/:id/history
 * Retrieves the complete chronological status transition history for a complaint.
 */
router.get(
  '/:id/history',
  authenticate,
  validateGetComplaintById,
  complaintController.getComplaintHistory
);

/**
 * POST /api/v1/complaints/:id/verify
 * Verifies a complaint, optionally updating priority/severity/department.
 */
router.post(
  '/:id/verify',
  authenticate,
  requireDepartmentHead,
  validateGetComplaintById,
  validateVerifyComplaint,
  workflowController.verifyComplaint
);

/**
 * POST /api/v1/complaints/:id/assign
 * Assigns or reassigns a complaint to a department and/or officer.
 */
router.post(
  '/:id/assign',
  authenticate,
  requireDepartmentHead,
  validateGetComplaintById,
  validateAssignComplaint,
  workflowController.assignComplaint
);

/**
 * POST /api/v1/complaints/:id/start-progress
 * Marks an assigned complaint as IN_PROGRESS when field work begins.
 */
router.post(
  '/:id/start-progress',
  authenticate,
  requireOfficer,
  validateGetComplaintById,
  validateStartProgress,
  workflowController.startProgress
);

/**
 * POST /api/v1/complaints/:id/escalate
 * Triggers escalation on a complaint.
 */
router.post(
  '/:id/escalate',
  authenticate,
  requireStaff,
  validateGetComplaintById,
  validateEscalateComplaint,
  workflowController.escalateComplaint
);

/**
 * POST /api/v1/complaints/:id/media
 * Uploads and attaches a media file (Image, Video, or Audio) to a complaint.
 */
router.post(
  '/:id/media',
  authenticate,
  validateGetComplaintById,
  uploadSingleMedia,
  validateUploadedFile,
  mediaController.uploadMedia
);

/**
 * GET /api/v1/complaints/:id/media
 * Lists all media files attached to a complaint.
 */
router.get(
  '/:id/media',
  authenticate,
  validateGetComplaintById,
  mediaController.listComplaintMedia
);

/**
 * POST /api/v1/complaints/:id/resolve
 * Resolves an assigned complaint with resolution notes and action taken.
 */
router.post(
  '/:id/resolve',
  authenticate,
  requireOfficer,
  validateGetComplaintById,
  validateResolveComplaint,
  resolutionController.resolveComplaint
);

/**
 * POST /api/v1/complaints/:id/resolution/media
 * Uploads resolution evidence media (photo/video) for a complaint.
 */
router.post(
  '/:id/resolution/media',
  authenticate,
  requireOfficer,
  validateGetComplaintById,
  uploadSingleMedia,
  validateUploadedFile,
  resolutionController.uploadResolutionMedia
);

/**
 * GET /api/v1/complaints/:id/resolution
 * Retrieves the resolution record and attached evidence media for a complaint.
 */
router.get(
  '/:id/resolution',
  authenticate,
  validateGetComplaintById,
  resolutionController.getComplaintResolution
);

/**
 * POST /api/v1/complaints/:id/review
 * Submits citizen review (accept -> CLOSED or reject -> REOPENED) for a resolved complaint.
 */
router.post(
  '/:id/review',
  authenticate,
  validateGetComplaintById,
  validateCitizenReview,
  resolutionController.submitCitizenReview
);

/**
 * GET /api/v1/complaints/:id/reviews
 * Retrieves the complete citizen review history for a complaint.
 */
router.get(
  '/:id/reviews',
  authenticate,
  validateGetComplaintById,
  resolutionController.getComplaintReviews
);

/**
 * GET /api/v1/complaints/:id/chat
 * Retrieves the chat conversation and participants for a complaint.
 */
router.get(
  '/:id/chat',
  authenticate,
  validateGetComplaintById,
  chatController.getComplaintConversation
);

/**
 * POST /api/v1/complaints/:id/chat
 * Initializes or fetches the chat conversation for a complaint.
 */
router.post(
  '/:id/chat',
  authenticate,
  validateGetComplaintById,
  chatController.createComplaintConversation
);

/**
 * GET /api/v1/complaints/:id/chat/messages
 * Retrieves paginated messages for a complaint conversation.
 */
router.get(
  '/:id/chat/messages',
  authenticate,
  validateGetComplaintById,
  validateGetChatMessages,
  chatController.getChatMessages
);

/**
 * POST /api/v1/complaints/:id/chat/messages
 * Posts a new persistent chat message to the complaint conversation.
 */
router.post(
  '/:id/chat/messages',
  authenticate,
  validateGetComplaintById,
  validateSendMessage,
  chatController.sendChatMessage
);

/**
 * POST /api/v1/complaints/:id/chat/read
 * Marks a complaint conversation as read for the authenticated user.
 */
router.post(
  '/:id/chat/read',
  authenticate,
  validateGetComplaintById,
  chatController.markChatRead
);

/**
 * GET /api/v1/complaints/:id/chat/unread
 * Retrieves the unread message count for the authenticated user.
 */
router.get(
  '/:id/chat/unread',
  authenticate,
  validateGetComplaintById,
  chatController.getChatUnreadCount
);

/**
 * GET /api/v1/complaints/:id/ai-analysis
 * Retrieves latest AI recommendation for a complaint.
 */
router.get(
  '/:id/ai-analysis',
  authenticate,
  validateGetComplaintById,
  aiController.getLatestComplaintAnalysis
);

/**
 * GET /api/v1/complaints/:id/ai-analyses
 * Retrieves historical AI analysis records for a complaint.
 */
router.get(
  '/:id/ai-analyses',
  authenticate,
  validateGetComplaintById,
  aiController.getComplaintAnalysisHistory
);

/**
 * POST /api/v1/complaints/:id/reanalyze
 * Triggers a fresh AI analysis job (Department Head & Admin only).
 */
router.post(
  '/:id/reanalyze',
  authenticate,
  validateGetComplaintById,
  requireRole(['department_head', 'admin']),
  aiController.reanalyzeComplaint
);

/**
 * GET /api/v1/complaints/:id/duplicates
 * Authority Duplicate Inspector: Retrieves 5-factor candidate matches and cluster status.
 */
router.get(
  '/:id/duplicates',
  authenticate,
  validateGetComplaintById,
  requireRole(['department_head', 'admin', 'officer']),
  aiController.getComplaintDuplicates
);

/**
 * POST /api/v1/complaints/:id/link-duplicate
 * Links a secondary complaint to an active master complaint cluster.
 */
router.post(
  '/:id/link-duplicate',
  authenticate,
  validateGetComplaintById,
  validateLinkDuplicate,
  requireRole(['department_head', 'admin']),
  aiController.linkComplaintDuplicate
);

/**
 * POST /api/v1/complaints/:id/unlink-duplicate
 * Unlinks a secondary complaint from its master cluster.
 */
router.post(
  '/:id/unlink-duplicate',
  authenticate,
  validateGetComplaintById,
  validateUnlinkDuplicate,
  requireRole(['department_head', 'admin']),
  aiController.unlinkComplaintDuplicate
);

/**
 * PATCH /api/v1/complaints/:id
 * Updates details of an existing complaint.
 */
router.patch(
  '/:id',
  authenticate,
  validateGetComplaintById,
  validateUpdateComplaint,
  complaintController.updateComplaint
);

module.exports = router;

