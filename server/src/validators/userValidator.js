/**
 * SahyogCity Backend — User Management Validators
 *
 * Input validation for user listing, retrieval, and profile update endpoints.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const VALID_ROLES = ['citizen', 'officer', 'department_head', 'admin'];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates query parameters for listing users (Admin only).
 */
function validateListUsers(req, res, next) {
  const errors = [];
  let { page, limit, role, is_active, search } = req.query;

  if (page !== undefined) {
    const pageNum = parseInt(page, 10);
    if (isNaN(pageNum) || pageNum < 1) {
      errors.push({ field: 'page', message: 'Page must be an integer greater than or equal to 1.' });
    } else {
      req.query.page = pageNum;
    }
  } else {
    req.query.page = 1;
  }

  if (limit !== undefined) {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({ field: 'limit', message: 'Limit must be an integer between 1 and 100.' });
    } else {
      req.query.limit = limitNum;
    }
  } else {
    req.query.limit = 20;
  }

  if (role !== undefined && role !== '') {
    if (!VALID_ROLES.includes(role)) {
      errors.push({
        field: 'role',
        message: `Role must be one of: [${VALID_ROLES.join(', ')}].`,
      });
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
 * Validates user ID param in route.
 */
function validateGetUserById(req, res, next) {
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    return sendValidationError(res, [
      { field: 'id', message: 'Invalid user ID format. Must be a valid UUID.' },
    ]);
  }

  next();
}

/**
 * Validates user update body and prevents unauthorized privilege escalation.
 */
function validateUpdateUser(req, res, next) {
  const { id } = req.params;
  const { name, phone, role_id, role, is_active } = req.body || {};
  const errors = [];
  const callerRole = req.user?.role;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Invalid user ID format. Must be a valid UUID.' });
  }

  // Name validation
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 150) {
      errors.push({ field: 'name', message: 'Name must be a string between 2 and 150 characters.' });
    }
  }

  // Phone validation
  if (phone !== undefined && phone !== null && phone !== '') {
    if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim().replace(/[\s-]/g, ''))) {
      errors.push({ field: 'phone', message: 'Phone number must contain 10 to 15 digits.' });
    }
  }

  // Privilege escalation check: role or status modifications
  const targetRole = role_id !== undefined ? role_id : role;
  if (targetRole !== undefined) {
    if (callerRole !== 'admin') {
      return res.status(403).json({
        status: 'error',
        error: 'FORBIDDEN',
        message: 'Only administrators are permitted to change user roles.',
      });
    }

    if (!VALID_ROLES.includes(targetRole)) {
      errors.push({
        field: 'role_id',
        message: `role_id must be one of: [${VALID_ROLES.join(', ')}].`,
      });
    }
  }

  if (is_active !== undefined) {
    if (callerRole !== 'admin') {
      return res.status(403).json({
        status: 'error',
        error: 'FORBIDDEN',
        message: 'Only administrators are permitted to change user active status.',
      });
    }

    if (typeof is_active !== 'boolean') {
      errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  // Normalize
  if (name) req.body.name = name.trim();
  if (phone && typeof phone === 'string') req.body.phone = phone.trim().replace(/[\s-]/g, '');

  next();
}

module.exports = {
  validateListUsers,
  validateGetUserById,
  validateUpdateUser,
  UUID_REGEX,
};
