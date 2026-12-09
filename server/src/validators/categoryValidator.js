/**
 * SahyogCity Backend — Category Validators
 *
 * Input validation for category listing, retrieval, creation, and modification.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates query parameters for listing categories.
 */
function validateListCategories(req, res, next) {
  const errors = [];
  const { department_id, parent_id, is_active, search } = req.query;

  if (department_id !== undefined && department_id !== '') {
    if (!UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  if (parent_id !== undefined && parent_id !== '') {
    if (!UUID_REGEX.test(parent_id)) {
      errors.push({ field: 'parent_id', message: 'parent_id must be a valid UUID.' });
    }
  }

  if (is_active !== undefined && is_active !== '') {
    if (is_active !== 'true' && is_active !== 'false') {
      errors.push({ field: 'is_active', message: 'is_active must be a boolean (true or false).' });
    } else {
      req.query.is_active = is_active === 'true';
    }
  }

  if (search !== undefined && search !== '') {
    if (typeof search !== 'string' || search.trim().length > 100) {
      errors.push({ field: 'search', message: 'search term must be at most 100 characters.' });
    } else {
      req.query.search = search.trim();
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates path parameter for retrieving a single category.
 */
function validateGetCategoryById(req, res, next) {
  const errors = [];
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Category ID must be a valid UUID.' });
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates body payload for creating a category (Admin only).
 */
function validateCreateCategory(req, res, next) {
  const errors = [];
  const { name, code, description, department_id, parent_id, is_active } = req.body || {};

  // name
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    errors.push({ field: 'name', message: 'Category name is required.' });
  } else if (name.trim().length < 2 || name.trim().length > 100) {
    errors.push({ field: 'name', message: 'Category name must be between 2 and 100 characters.' });
  }

  // code
  if (!code || typeof code !== 'string' || code.trim().length === 0) {
    errors.push({ field: 'code', message: 'Category code is required.' });
  } else if (code.trim().length < 2 || code.trim().length > 50) {
    errors.push({ field: 'code', message: 'Category code must be between 2 and 50 characters.' });
  }

  // description (optional)
  if (description !== undefined && description !== null && typeof description !== 'string') {
    errors.push({ field: 'description', message: 'Description must be a string.' });
  }

  // department_id (optional UUID)
  if (department_id !== undefined && department_id !== null && department_id !== '') {
    if (typeof department_id !== 'string' || !UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  // parent_id (optional UUID)
  if (parent_id !== undefined && parent_id !== null && parent_id !== '') {
    if (typeof parent_id !== 'string' || !UUID_REGEX.test(parent_id)) {
      errors.push({ field: 'parent_id', message: 'parent_id must be a valid UUID.' });
    }
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.name = name.trim();
  req.body.code = code.trim().toUpperCase();
  if (description && typeof description === 'string') {
    req.body.description = description.trim();
  }

  next();
}

/**
 * Validates body payload for updating a category (Admin only).
 */
function validateUpdateCategory(req, res, next) {
  const errors = [];
  const { id } = req.params;
  const { name, code, description, department_id, parent_id, is_active } = req.body || {};

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Invalid category ID format. Must be a valid UUID.' });
  }

  // name (optional)
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push({ field: 'name', message: 'Category name must be between 2 and 100 characters.' });
    }
  }

  // code (optional)
  if (code !== undefined) {
    if (typeof code !== 'string' || code.trim().length < 2 || code.trim().length > 50) {
      errors.push({ field: 'code', message: 'Category code must be between 2 and 50 characters.' });
    }
  }

  // description (optional)
  if (description !== undefined && description !== null && typeof description !== 'string') {
    errors.push({ field: 'description', message: 'Description must be a string.' });
  }

  // department_id (optional UUID or null)
  if (department_id !== undefined && department_id !== null && department_id !== '') {
    if (typeof department_id !== 'string' || !UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  // parent_id (optional UUID or null)
  if (parent_id !== undefined && parent_id !== null && parent_id !== '') {
    if (typeof parent_id !== 'string' || !UUID_REGEX.test(parent_id)) {
      errors.push({ field: 'parent_id', message: 'parent_id must be a valid UUID.' });
    } else if (parent_id === id) {
      errors.push({ field: 'parent_id', message: 'A category cannot be its own parent.' });
    }
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  if (name) req.body.name = name.trim();
  if (code) req.body.code = code.trim().toUpperCase();
  if (description && typeof description === 'string') req.body.description = description.trim();

  next();
}

module.exports = {
  validateListCategories,
  validateGetCategoryById,
  validateCreateCategory,
  validateUpdateCategory,
};
