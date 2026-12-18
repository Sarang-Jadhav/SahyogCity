/**
 * SahyogCity Backend — Officer Management Routes
 *
 * Mounts at /api/v1/officers
 *
 * Routes:
 *   POST   /         → Admin only: create an officer record (promotes citizen → officer)
 *   GET    /         → Staff/Admin: list officers (department-scoped for non-admins)
 *   GET    /:id      → Staff/Admin: retrieve officer profile (Admin: all, Head: own dept, Officer: self only)
 *   PATCH  /:id      → Dept Head (own dept) or Admin (global): update officer record
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin, requireStaff, requireDepartmentHead } = require('../middleware/rbac');
const {
  validateCreateOfficer,
  validateListOfficers,
  validateUpdateOfficer,
  validateGetOfficerById,
} = require('../validators/officerValidator');
const officerController = require('../controllers/officerController');

const router = Router();

/**
 * POST /api/v1/officers
 * Creates an officer record for an existing user.
 * Also promotes the user's role_id from 'citizen' to 'officer'.
 * Restricted to admin only.
 */
router.post(
  '/',
  authenticate,
  requireAdmin,
  validateCreateOfficer,
  officerController.createOfficer
);

/**
 * GET /api/v1/officers
 * Lists officers with pagination.
 * - Admins: can list all officers, optionally filtered by department.
 * - Department Heads / Officers: scoped to their own department only.
 */
router.get(
  '/',
  authenticate,
  requireStaff,
  validateListOfficers,
  officerController.listOfficers
);

/**
 * GET /api/v1/officers/:id
 * Retrieves a single officer by their officer record UUID.
 * Accessible to any authenticated staff or admin.
 */
router.get(
  '/:id',
  authenticate,
  requireStaff,
  validateGetOfficerById,
  officerController.getOfficerById
);

/**
 * PATCH /api/v1/officers/:id
 * Updates an officer record.
 * - Department Heads: can update officers in their own department only (no dept reassignment).
 * - Admins: can update any officer, including department reassignment.
 */
router.patch(
  '/:id',
  authenticate,
  requireDepartmentHead,
  validateGetOfficerById,
  validateUpdateOfficer,
  officerController.updateOfficer
);

module.exports = router;
