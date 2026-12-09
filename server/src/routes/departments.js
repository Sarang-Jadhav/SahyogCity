/**
 * SahyogCity Backend — Department Management Routes
 *
 * Mounts at /api/v1/departments
 *
 * Routes:
 *   GET    /         → Staff / Admin: List all municipal departments
 *   GET    /:id      → Staff / Admin: Retrieve a single department by UUID
 *   POST   /         → Admin only: Create a new municipal department
 *   PATCH  /:id      → Admin only: Update department profile and status
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin, requireStaff } = require('../middleware/rbac');
const {
  validateListDepartments,
  validateGetDepartmentById,
  validateCreateDepartment,
  validateUpdateDepartment,
} = require('../validators/departmentValidator');
const departmentController = require('../controllers/departmentController');

const router = Router();

/**
 * GET /api/v1/departments
 * Lists municipal departments with optional filtering and pagination.
 * Accessible to authorized municipal staff (officer, department_head, admin).
 */
router.get(
  '/',
  authenticate,
  requireStaff,
  validateListDepartments,
  departmentController.listDepartments
);

/**
 * GET /api/v1/departments/:id
 * Retrieves details of a single department by UUID.
 * Accessible to authorized municipal staff.
 */
router.get(
  '/:id',
  authenticate,
  requireStaff,
  validateGetDepartmentById,
  departmentController.getDepartmentById
);

/**
 * POST /api/v1/departments
 * Creates a new municipal department.
 * Restricted to System Administrator.
 */
router.post(
  '/',
  authenticate,
  requireAdmin,
  validateCreateDepartment,
  departmentController.createDepartment
);

/**
 * PATCH /api/v1/departments/:id
 * Updates an existing municipal department.
 * Restricted to System Administrator.
 */
router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validateUpdateDepartment,
  departmentController.updateDepartment
);

module.exports = router;
