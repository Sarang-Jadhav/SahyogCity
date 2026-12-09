/**
 * SahyogCity Backend — User Management Routes
 *
 * Mounts at /api/v1/users
 *
 * Routes:
 *   GET    /         → Admin only: list all users (paginated, filtered)
 *   GET    /:id      → Self or Admin: retrieve a single user
 *   PATCH  /:id      → Self (profile fields) or Admin (role/status)
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin, requireSelfOrRole } = require('../middleware/rbac');
const {
  validateListUsers,
  validateGetUserById,
  validateUpdateUser,
} = require('../validators/userValidator');
const userController = require('../controllers/userController');

const router = Router();

/**
 * GET /api/v1/users
 * Lists all users with pagination and optional filtering.
 * Restricted to admin only.
 */
router.get(
  '/',
  authenticate,
  requireAdmin,
  validateListUsers,
  userController.listUsers
);

/**
 * GET /api/v1/users/:id
 * Retrieves a single user by UUID.
 * Accessible by the user themselves or an admin.
 */
router.get(
  '/:id',
  authenticate,
  requireSelfOrRole(['admin'], 'id'),
  validateGetUserById,
  userController.getUserById
);

/**
 * PATCH /api/v1/users/:id
 * Updates a user's profile.
 * Self can update: name, phone.
 * Admin can additionally update: role_id, is_active.
 */
router.patch(
  '/:id',
  authenticate,
  requireSelfOrRole(['admin'], 'id'),
  validateGetUserById,
  validateUpdateUser,
  userController.updateUser
);

module.exports = router;
