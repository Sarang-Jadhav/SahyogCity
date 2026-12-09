/**
 * SahyogCity Backend — SLA Rules Routes
 *
 * Mounts at /api/v1/sla-rules (and /api/v1/sla)
 *
 * Routes:
 *   GET    /       → List SLA rules (public / staff / admin)
 *   GET    /:id    → Get single SLA rule details (public / staff / admin)
 *   POST   /       → Admin only: create a new SLA rule
 *   PATCH  /:id    → Admin only: update an existing SLA rule
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/rbac');
const {
  validateListSlaRules,
  validateGetSlaRuleById,
  validateCreateSlaRule,
  validateUpdateSlaRule,
} = require('../validators/slaValidator');
const slaController = require('../controllers/slaController');

const router = Router();

/**
 * GET /api/v1/sla-rules
 * Lists SLA rules with optional filtering by category, priority, active status, or search.
 */
router.get(
  '/',
  validateListSlaRules,
  slaController.listSlaRules
);

/**
 * GET /api/v1/sla-rules/:id
 * Retrieves a single SLA rule by UUID with joined category and department.
 */
router.get(
  '/:id',
  validateGetSlaRuleById,
  slaController.getSlaRuleById
);

/**
 * POST /api/v1/sla-rules
 * Creates a new SLA rule (Admin only).
 */
router.post(
  '/',
  authenticate,
  requireAdmin,
  validateCreateSlaRule,
  slaController.createSlaRule
);

/**
 * PATCH /api/v1/sla-rules/:id
 * Updates an existing SLA rule (Admin only).
 */
router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validateGetSlaRuleById,
  validateUpdateSlaRule,
  slaController.updateSlaRule
);

module.exports = router;
