/**
 * SahyogCity Backend — Ward Routes
 *
 * Mounts at /api/v1/wards
 *
 * Routes:
 *   GET    /       → List wards (public / staff / admin)
 *   GET    /:id    → Get single ward details with PostGIS geometry & assignment rules (public / staff / admin)
 *   POST   /       → Admin only: create a new ward
 *   PATCH  /:id    → Admin only: update an existing ward
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/rbac');
const {
  validateListWards,
  validateGetWardById,
  validateCreateWard,
  validateUpdateWard,
} = require('../validators/wardValidator');
const wardController = require('../controllers/wardController');

const router = Router();

/**
 * GET /api/v1/wards
 * Lists wards with optional filtering by active status or search query.
 */
router.get(
  '/',
  validateListWards,
  wardController.listWards
);

/**
 * GET /api/v1/wards/:id
 * Retrieves a single ward by UUID with PostGIS GeoJSON boundary and assignment rules.
 */
router.get(
  '/:id',
  validateGetWardById,
  wardController.getWardById
);

/**
 * POST /api/v1/wards
 * Creates a new geographic ward (Admin only).
 */
router.post(
  '/',
  authenticate,
  requireAdmin,
  validateCreateWard,
  wardController.createWard
);

/**
 * PATCH /api/v1/wards/:id
 * Updates an existing ward (Admin only).
 */
router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validateGetWardById,
  validateUpdateWard,
  wardController.updateWard
);

module.exports = router;
