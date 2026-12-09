/**
 * SahyogCity Backend — Officer Management Validators
 *
 * Input validation for officer creation, listing, and modification endpoints.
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
 * Validates officer creation body (Admin only).
 */
function validateCreateOfficer(req, res, next) {
  const { user_id, department_id, designation, badge_number, is_available } = req.body || {};
  const errors = [];

  // user_id
  if (!user_id || typeof user_id !== 'string' || !UUID_REGEX.test(user_id)) {
    errors.push({ field: 'user_id', message: 'Valid user_id (UUID) is required.' });
  }

  // department_id
  if (!department_id || typeof department_id !== 'string' || !UUID_REGEX.test(department_id)) {
    errors.push({ field: 'department_id', message: 'Valid department_id (UUID) is required.' });
  }

  // designation
  if (!designation || typeof designation !== 'string' || designation.trim().length === 0) {
    errors.push({ field: 'designation', message: 'Designation is required.' });
  } else if (designation.trim().length < 2 || designation.trim().length > 100) {
    errors.push({ field: 'designation', message: 'Designation must be between 2 and 100 characters.' });
  }

  // badge_number (optional)
  if (badge_number !== undefined && badge_number !== null && badge_number !== '') {
    if (typeof badge_number !== 'string' || badge_number.trim().length > 50) {
      errors.push({ field: 'badge_number', message: 'Badge number cannot exceed 50 characters.' });
    }
  }

  // is_available (optional)
  if (is_available !== undefined && typeof is_available !== 'boolean') {
    errors.push({ field: 'is_available', message: 'is_available must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.designation = designation.trim();
  if (badge_number && typeof badge_number === 'string') {
    req.body.badge_number = badge_number.trim();
  }

  next();
}

/**
 * Validates query parameters for listing officers.
 */
function validateListOfficers(req, res, next) {
  const errors = [];
  let { page, limit, department_id, is_available, search } = req.query;

  if (page !== undefined) {
    const pageNum = parseInt(page, 10);
    if (isNaN(pageNum) || pageNum < 1) {
      errors.push({ field: 'page', message: 'Page must be an integer >= 1.' });
    } else {
      req.query.page = pageNum;
    }
  } else {
    req.query.page = 1;
  }

  if (limit !== undefined) {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({ field: 'limit', message: 'Limit must be between 1 and 100.' });
    } else {
      req.query.limit = limitNum;
    }
  } else {
    req.query.limit = 20;
  }

  if (department_id !== undefined && department_id !== '') {
    if (!UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  if (is_available !== undefined && is_available !== '') {
    if (is_available === 'true' || is_available === true) {
      req.query.is_available = true;
    } else if (is_available === 'false' || is_available === false) {
      req.query.is_available = false;
    } else {
      errors.push({ field: 'is_available', message: 'is_available must be true or false.' });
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
 * Validates officer update body.
 */
function validateUpdateOfficer(req, res, next) {
  const { id } = req.params;
  const { designation, badge_number, is_available, current_workload, department_id } = req.body || {};
  const errors = [];
  const callerRole = req.user?.role;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Invalid officer ID format. Must be a valid UUID.' });
  }

  if (designation !== undefined) {
    if (typeof designation !== 'string' || designation.trim().length < 2 || designation.trim().length > 100) {
      errors.push({ field: 'designation', message: 'Designation must be between 2 and 100 characters.' });
    }
  }

  if (badge_number !== undefined && badge_number !== null) {
    if (typeof badge_number !== 'string' || badge_number.trim().length > 50) {
      errors.push({ field: 'badge_number', message: 'Badge number cannot exceed 50 characters.' });
    }
  }

  if (is_available !== undefined && typeof is_available !== 'boolean') {
    errors.push({ field: 'is_available', message: 'is_available must be a boolean.' });
  }

  if (current_workload !== undefined) {
    const workloadNum = parseInt(current_workload, 10);
    if (isNaN(workloadNum) || workloadNum < 0) {
      errors.push({ field: 'current_workload', message: 'current_workload must be a non-negative integer.' });
    } else {
      req.body.current_workload = workloadNum;
    }
  }

  // Department reassignment: only Admin
  if (department_id !== undefined) {
    if (callerRole !== 'admin') {
      return res.status(403).json({
        status: 'error',
        error: 'FORBIDDEN',
        message: 'Only municipal administrators are permitted to reassign officers to different departments.',
      });
    }

    if (!UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  if (designation) req.body.designation = designation.trim();
  if (badge_number && typeof badge_number === 'string') req.body.badge_number = badge_number.trim();

  next();
}

module.exports = {
  validateCreateOfficer,
  validateListOfficers,
  validateUpdateOfficer,
  validateGetOfficerById,
};

/**
 * Validates officer ID param in route.
 */
function validateGetOfficerById(req, res, next) {
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    return sendValidationError(res, [
      { field: 'id', message: 'Invalid officer ID format. Must be a valid UUID.' },
    ]);
  }

  next();
}

