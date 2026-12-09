/**
 * SahyogCity Backend — Ward Management Validators
 *
 * Input validation for geographic ward listing, inspection, creation, and updates.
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
 * Validates query parameters for listing wards.
 */
function validateListWards(req, res, next) {
  const errors = [];
  const { is_active, search } = req.query;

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
 * Validates path parameter for retrieving a single ward.
 */
function validateGetWardById(req, res, next) {
  const errors = [];
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Ward ID must be a valid UUID.' });
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates body payload for creating a ward (Admin only).
 */
function validateCreateWard(req, res, next) {
  const errors = [];
  const { name, ward_number, description, is_active, boundary, geojson } = req.body || {};

  // name
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    errors.push({ field: 'name', message: 'Ward name is required.' });
  } else if (name.trim().length < 2 || name.trim().length > 100) {
    errors.push({ field: 'name', message: 'Ward name must be between 2 and 100 characters.' });
  }

  // ward_number
  if (!ward_number || typeof ward_number !== 'string' || ward_number.trim().length === 0) {
    errors.push({ field: 'ward_number', message: 'Ward number is required.' });
  } else if (ward_number.trim().length < 1 || ward_number.trim().length > 50) {
    errors.push({ field: 'ward_number', message: 'Ward number must be between 1 and 50 characters.' });
  }

  // description (optional)
  if (description !== undefined && description !== null && typeof description !== 'string') {
    errors.push({ field: 'description', message: 'Description must be a string.' });
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  // boundary / geojson (optional geometry object)
  const geom = boundary || geojson;
  if (geom !== undefined && geom !== null) {
    if (typeof geom !== 'object' || !geom.type || !geom.coordinates) {
      errors.push({ field: 'boundary', message: 'Boundary must be a valid GeoJSON geometry object (Polygon or MultiPolygon).' });
    } else if (!['Polygon', 'MultiPolygon'].includes(geom.type)) {
      errors.push({ field: 'boundary', message: 'Boundary geometry type must be Polygon or MultiPolygon.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.name = name.trim();
  req.body.ward_number = ward_number.trim().toUpperCase();
  if (description && typeof description === 'string') {
    req.body.description = description.trim();
  }
  if (geom) {
    req.body.boundary = geom;
  }

  next();
}

/**
 * Validates body payload for updating a ward (Admin only).
 */
function validateUpdateWard(req, res, next) {
  const errors = [];
  const { id } = req.params;
  const { name, ward_number, description, is_active, boundary, geojson } = req.body || {};

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Invalid ward ID format. Must be a valid UUID.' });
  }

  // name (optional)
  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      errors.push({ field: 'name', message: 'Ward name must be between 2 and 100 characters.' });
    }
  }

  // ward_number (optional)
  if (ward_number !== undefined) {
    if (typeof ward_number !== 'string' || ward_number.trim().length < 1 || ward_number.trim().length > 50) {
      errors.push({ field: 'ward_number', message: 'Ward number must be between 1 and 50 characters.' });
    }
  }

  // description (optional)
  if (description !== undefined && description !== null && typeof description !== 'string') {
    errors.push({ field: 'description', message: 'Description must be a string.' });
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  // boundary / geojson (optional geometry object)
  const geom = boundary || geojson;
  if (geom !== undefined && geom !== null) {
    if (typeof geom !== 'object' || !geom.type || !geom.coordinates) {
      errors.push({ field: 'boundary', message: 'Boundary must be a valid GeoJSON geometry object (Polygon or MultiPolygon).' });
    } else if (!['Polygon', 'MultiPolygon'].includes(geom.type)) {
      errors.push({ field: 'boundary', message: 'Boundary geometry type must be Polygon or MultiPolygon.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  if (name) req.body.name = name.trim();
  if (ward_number) req.body.ward_number = ward_number.trim().toUpperCase();
  if (description && typeof description === 'string') req.body.description = description.trim();
  if (geom) req.body.boundary = geom;

  next();
}

module.exports = {
  validateListWards,
  validateGetWardById,
  validateCreateWard,
  validateUpdateWard,
};
