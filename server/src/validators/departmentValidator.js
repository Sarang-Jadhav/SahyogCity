/**
 * SahyogCity Backend — Department Management Validators
 *
 * Input validation for department listing, retrieval, creation, and update endpoints.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const CODE_REGEX = /^[A-Z0-9_-]{2,50}$/i;

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates query parameters for listing departments.
 */
function validateListDepartments(req, res, next) {
  const errors = [];
  let { page, limit, is_active, search } = req.query;

  if (page !== undefined) {
    const pageNum = parseInt(page, 10);
    if (isNaN(pageNum) || pageNum < 1) {
      errors.push({ field: 'page', message: 'Page must be an integer greater than or equal to 1.' });
    } else {
      req.query.page = pageNum;
    }
  }

  if (limit !== undefined) {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({ field: 'limit', message: 'Limit must be an integer between 1 and 100.' });
    } else {
      req.query.limit = limitNum;
    }
  }

  if (is_active !== undefined && is_active !== '') {
    if (is_active === 'true' || is_active === true) {
      req.query.is_active = true;
    } else if (is_active === 'false' || is_active === false) {
      req.query.is_active = false;
    } else {
      errors.push({ field: 'is_active', message: 'is_active must be true or false.' });
    }
  }

  if (search !== undefined && typeof search === 'string') {
    if (search.length > 100) {
      errors.push({ field: 'search', message: 'Search term cannot exceed 100 characters.' });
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
 * Validates department UUID parameter in route.
 */
function validateGetDepartmentById(req, res, next) {
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    return sendValidationError(res, [
      { field: 'id', message: 'Invalid department ID format. Must be a valid UUID.' },
    ]);
  }

  next();
}

/**
 * Validates body payload for creating a department.
 */
function validateCreateDepartment(req, res, next) {
  const { name, code, description, contact_email, contact_phone, is_active } = req.body || {};
  const errors = [];

  // Name (required, 2-100 chars)
  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
    errors.push({ field: 'name', message: 'Department name is required and must be between 2 and 100 characters.' });
  }

  // Code (required, 2-50 alphanumeric/dash/underscore chars)
  if (!code || typeof code !== 'string' || !CODE_REGEX.test(code.trim())) {
    errors.push({ field: 'code', message: 'Department code is required and must be 2-50 alphanumeric characters (uppercase letters, numbers, hyphens, underscores).' });
  }

  // Description (optional, max 1000 chars)
  if (description !== undefined && description !== null) {
    if (typeof description !== 'string' || description.length > 1000) {
      errors.push({ field: 'description', message: 'Description cannot exceed 1000 characters.' });
    }
  }

  // Contact Email (optional, valid email format)
  if (contact_email !== undefined && contact_email !== null && contact_email !== '') {
    if (typeof contact_email !== 'string' || !EMAIL_REGEX.test(contact_email.trim())) {
      errors.push({ field: 'contact_email', message: 'Invalid contact email format.' });
    }
  }

  // Contact Phone (optional, 10-15 digits)
  if (contact_phone !== undefined && contact_phone !== null && contact_phone !== '') {
    if (typeof contact_phone !== 'string' || !PHONE_REGEX.test(contact_phone.trim().replace(/[\s-]/g, ''))) {
      errors.push({ field: 'contact_phone', message: 'Contact phone must contain 10 to 15 digits.' });
    }
  }

  // is_active (optional, boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  // Normalization
  req.body.name = name.trim();
  req.body.code = code.trim().toUpperCase();
  if (description) req.body.description = description.trim();
  if (contact_email) req.body.contact_email = contact_email.trim().toLowerCase();
  if (contact_phone) req.body.contact_phone = contact_phone.trim().replace(/[\s-]/g, '');

  next();
}

/**
 * Validates body payload for updating a department.
 */
function validateUpdateDepartment(req, res, next) {
  const { id } = req.params;
  const { name, code, description, contact_email, contact_phone, is_active } = req.body || {};
  const errors = [];

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Invalid department ID format. Must be a valid UUID.' });
  }

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push({ field: 'name', message: 'Department name must be between 2 and 100 characters.' });
    }
  }

  if (code !== undefined) {
    if (typeof code !== 'string' || !CODE_REGEX.test(code.trim())) {
      errors.push({ field: 'code', message: 'Department code must be 2-50 alphanumeric characters.' });
    }
  }

  if (description !== undefined && description !== null) {
    if (typeof description !== 'string' || description.length > 1000) {
      errors.push({ field: 'description', message: 'Description cannot exceed 1000 characters.' });
    }
  }

  if (contact_email !== undefined && contact_email !== null && contact_email !== '') {
    if (typeof contact_email !== 'string' || !EMAIL_REGEX.test(contact_email.trim())) {
      errors.push({ field: 'contact_email', message: 'Invalid contact email format.' });
    }
  }

  if (contact_phone !== undefined && contact_phone !== null && contact_phone !== '') {
    if (typeof contact_phone !== 'string' || !PHONE_REGEX.test(contact_phone.trim().replace(/[\s-]/g, ''))) {
      errors.push({ field: 'contact_phone', message: 'Contact phone must contain 10 to 15 digits.' });
    }
  }

  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  // Normalization
  if (name) req.body.name = name.trim();
  if (code) req.body.code = code.trim().toUpperCase();
  if (description !== undefined) req.body.description = description ? description.trim() : null;
  if (contact_email !== undefined) req.body.contact_email = contact_email ? contact_email.trim().toLowerCase() : null;
  if (contact_phone !== undefined) req.body.contact_phone = contact_phone ? contact_phone.trim().replace(/[\s-]/g, '') : null;

  next();
}

module.exports = {
  validateListDepartments,
  validateGetDepartmentById,
  validateCreateDepartment,
  validateUpdateDepartment,
  UUID_REGEX,
};
