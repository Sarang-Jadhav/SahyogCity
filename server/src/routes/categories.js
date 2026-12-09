/**
 * SahyogCity Backend — Category Routes
 *
 * Mounts at /api/v1/categories
 *
 * Routes:
 *   GET    /       → List categories (public / staff / admin)
 *   GET    /:id    → Get single category details (public / staff / admin)
 *   POST   /       → Admin only: create a new category
 *   PATCH  /:id    → Admin only: update an existing category
 */

'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/rbac');
const {
  validateListCategories,
  validateGetCategoryById,
  validateCreateCategory,
  validateUpdateCategory,
} = require('../validators/categoryValidator');
const categoryController = require('../controllers/categoryController');

const router = Router();

/**
 * GET /api/v1/categories
 * Lists categories with optional filtering by department, parent category, active status, or search.
 */
router.get(
  '/',
  validateListCategories,
  categoryController.listCategories
);

/**
 * GET /api/v1/categories/:id
 * Retrieves a single category by UUID with linked subcategories and SLA rules.
 */
router.get(
  '/:id',
  validateGetCategoryById,
  categoryController.getCategoryById
);

/**
 * POST /api/v1/categories
 * Creates a new civic category (Admin only).
 */
router.post(
  '/',
  authenticate,
  requireAdmin,
  validateCreateCategory,
  categoryController.createCategory
);

/**
 * PATCH /api/v1/categories/:id
 * Updates an existing category (Admin only).
 */
router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validateGetCategoryById,
  validateUpdateCategory,
  categoryController.updateCategory
);

module.exports = router;
