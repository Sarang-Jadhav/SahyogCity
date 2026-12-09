/**
 * SahyogCity Backend — Complaint Validators
 *
 * Input validation for complaint creation, listing, retrieval, and updates.
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'AI_PROCESSING',
  'VERIFICATION_REQUIRED',
  'VERIFIED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
  'CITIZEN_REVIEW',
  'CLOSED',
  'ESCALATED',
  'REOPENED',
];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const VALID_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates payload for creating a new complaint.
 */
function validateCreateComplaint(req, res, next) {
  const errors = [];
  const {
    title,
    description,
    category_id,
    ward_id,
    latitude,
    longitude,
    address,
    priority,
    severity,
  } = req.body;

  // Title validation
  if (!title || typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 200) {
    errors.push({
      field: 'title',
      message: 'Title is required and must be between 3 and 200 characters.',
    });
  } else {
    req.body.title = title.trim();
  }

  // Description validation
  if (!description || typeof description !== 'string' || description.trim().length < 5 || description.trim().length > 5000) {
    errors.push({
      field: 'description',
      message: 'Description is required and must be between 5 and 5000 characters.',
    });
  } else {
    req.body.description = description.trim();
  }

  // Category ID validation (optional)
  if (category_id !== undefined && category_id !== null && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  // Ward ID validation (optional)
  if (ward_id !== undefined && ward_id !== null && ward_id !== '') {
    if (!UUID_REGEX.test(ward_id)) {
      errors.push({ field: 'ward_id', message: 'ward_id must be a valid UUID.' });
    }
  }

  // Department ID validation (optional)
  if (req.body.department_id !== undefined && req.body.department_id !== null && req.body.department_id !== '') {
    if (!UUID_REGEX.test(req.body.department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  // Coordinates validation (optional, but if one is provided, both must be valid)
  const hasLat = latitude !== undefined && latitude !== null && latitude !== '';
  const hasLng = longitude !== undefined && longitude !== null && longitude !== '';

  if (hasLat || hasLng) {
    if (!hasLat || !hasLng) {
      errors.push({
        field: 'location',
        message: 'Both latitude and longitude must be provided together.',
      });
    } else {
      const latNum = parseFloat(latitude);
      const lngNum = parseFloat(longitude);

      if (isNaN(latNum) || latNum < -90 || latNum > 90) {
        errors.push({ field: 'latitude', message: 'Latitude must be a valid number between -90 and 90.' });
      } else {
        req.body.latitude = latNum;
      }

      if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
        errors.push({ field: 'longitude', message: 'Longitude must be a valid number between -180 and 180.' });
      } else {
        req.body.longitude = lngNum;
      }
    }
  }

  // Address validation (optional)
  if (address !== undefined && address !== null && address !== '') {
    if (typeof address !== 'string' || address.trim().length > 500) {
      errors.push({ field: 'address', message: 'Address must be a string of at most 500 characters.' });
    } else {
      req.body.address = address.trim();
    }
  }

  // Priority validation (optional)
  if (priority !== undefined && priority !== null && priority !== '') {
    if (!VALID_PRIORITIES.includes(priority)) {
      errors.push({
        field: 'priority',
        message: `Priority must be one of: [${VALID_PRIORITIES.join(', ')}].`,
      });
    }
  } else {
    req.body.priority = 'MEDIUM';
  }

  // Severity validation (optional)
  if (severity !== undefined && severity !== null && severity !== '') {
    if (!VALID_SEVERITIES.includes(severity)) {
      errors.push({
        field: 'severity',
        message: `Severity must be one of: [${VALID_SEVERITIES.join(', ')}].`,
      });
    }
  } else {
    req.body.severity = 'MEDIUM';
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates query parameters for listing complaints.
 */
function validateListComplaints(req, res, next) {
  const errors = [];
  const {
    page,
    limit,
    status,
    priority,
    severity,
    category_id,
    ward_id,
    department_id,
    search,
    date_from,
    date_to,
  } = req.query;

  if (page !== undefined && page !== '') {
    const pageNum = parseInt(page, 10);
    if (isNaN(pageNum) || pageNum < 1) {
      errors.push({ field: 'page', message: 'Page must be an integer greater than or equal to 1.' });
    } else {
      req.query.page = pageNum;
    }
  } else {
    req.query.page = 1;
  }

  if (limit !== undefined && limit !== '') {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({ field: 'limit', message: 'Limit must be an integer between 1 and 100.' });
    } else {
      req.query.limit = limitNum;
    }
  } else {
    req.query.limit = 20;
  }

  if (status !== undefined && status !== '') {
    if (!VALID_STATUSES.includes(status)) {
      errors.push({
        field: 'status',
        message: `Status must be one of: [${VALID_STATUSES.join(', ')}].`,
      });
    }
  }

  if (priority !== undefined && priority !== '') {
    if (!VALID_PRIORITIES.includes(priority)) {
      errors.push({
        field: 'priority',
        message: `Priority must be one of: [${VALID_PRIORITIES.join(', ')}].`,
      });
    }
  }

  if (severity !== undefined && severity !== '') {
    if (!VALID_SEVERITIES.includes(severity)) {
      errors.push({
        field: 'severity',
        message: `Severity must be one of: [${VALID_SEVERITIES.join(', ')}].`,
      });
    }
  }

  if (category_id !== undefined && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  if (ward_id !== undefined && ward_id !== '') {
    if (!UUID_REGEX.test(ward_id)) {
      errors.push({ field: 'ward_id', message: 'ward_id must be a valid UUID.' });
    }
  }

  if (department_id !== undefined && department_id !== '') {
    if (!UUID_REGEX.test(department_id)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  if (search !== undefined && search !== '') {
    if (typeof search !== 'string' || search.trim().length > 100) {
      errors.push({ field: 'search', message: 'search query must be at most 100 characters.' });
    } else {
      req.query.search = search.trim();
    }
  }

  if (date_from !== undefined && date_from !== '') {
    const d = new Date(date_from);
    if (isNaN(d.getTime())) {
      errors.push({ field: 'date_from', message: 'date_from must be a valid ISO date string.' });
    }
  }

  if (date_to !== undefined && date_to !== '') {
    const d = new Date(date_to);
    if (isNaN(d.getTime())) {
      errors.push({ field: 'date_to', message: 'date_to must be a valid ISO date string.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates path parameter for single complaint lookup or sub-resource actions.
 */
function validateGetComplaintById(req, res, next) {
  const errors = [];
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'Complaint ID must be a valid UUID.' });
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates body for updating a complaint.
 */
function validateUpdateComplaint(req, res, next) {
  const errors = [];
  const {
    title,
    description,
    category_id,
    ward_id,
    latitude,
    longitude,
    address,
    priority,
    severity,
  } = req.body;

  let fieldsCount = 0;

  if (title !== undefined) {
    fieldsCount++;
    if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 200) {
      errors.push({ field: 'title', message: 'Title must be between 3 and 200 characters.' });
    } else {
      req.body.title = title.trim();
    }
  }

  if (description !== undefined) {
    fieldsCount++;
    if (typeof description !== 'string' || description.trim().length < 5 || description.trim().length > 5000) {
      errors.push({ field: 'description', message: 'Description must be between 5 and 5000 characters.' });
    } else {
      req.body.description = description.trim();
    }
  }

  if (category_id !== undefined && category_id !== null && category_id !== '') {
    fieldsCount++;
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  if (ward_id !== undefined && ward_id !== null && ward_id !== '') {
    fieldsCount++;
    if (!UUID_REGEX.test(ward_id)) {
      errors.push({ field: 'ward_id', message: 'ward_id must be a valid UUID.' });
    }
  }

  const hasLat = latitude !== undefined && latitude !== null && latitude !== '';
  const hasLng = longitude !== undefined && longitude !== null && longitude !== '';

  if (hasLat || hasLng) {
    fieldsCount++;
    if (!hasLat || !hasLng) {
      errors.push({
        field: 'location',
        message: 'Both latitude and longitude must be provided together.',
      });
    } else {
      const latNum = parseFloat(latitude);
      const lngNum = parseFloat(longitude);

      if (isNaN(latNum) || latNum < -90 || latNum > 90) {
        errors.push({ field: 'latitude', message: 'Latitude must be a valid number between -90 and 90.' });
      } else {
        req.body.latitude = latNum;
      }

      if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
        errors.push({ field: 'longitude', message: 'Longitude must be a valid number between -180 and 180.' });
      } else {
        req.body.longitude = lngNum;
      }
    }
  }

  if (address !== undefined) {
    fieldsCount++;
    if (address !== null && (typeof address !== 'string' || address.trim().length > 500)) {
      errors.push({ field: 'address', message: 'Address must be a string of at most 500 characters.' });
    } else if (typeof address === 'string') {
      req.body.address = address.trim();
    }
  }

  if (priority !== undefined) {
    fieldsCount++;
    if (!VALID_PRIORITIES.includes(priority)) {
      errors.push({ field: 'priority', message: `Priority must be one of: [${VALID_PRIORITIES.join(', ')}].` });
    }
  }

  if (severity !== undefined) {
    fieldsCount++;
    if (!VALID_SEVERITIES.includes(severity)) {
      errors.push({ field: 'severity', message: `Severity must be one of: [${VALID_SEVERITIES.join(', ')}].` });
    }
  }

  if (fieldsCount === 0) {
    errors.push({
      field: 'body',
      message: 'At least one valid field must be provided for update.',
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates query parameters for searching nearby complaints.
 */
function validateNearbyComplaints(req, res, next) {
  const errors = [];
  const { latitude, longitude, radius, limit, category_id, status } = req.query;

  // Latitude validation (required)
  if (latitude === undefined || latitude === null || latitude === '') {
    errors.push({ field: 'latitude', message: 'Latitude is required.' });
  } else {
    const latNum = parseFloat(latitude);
    if (isNaN(latNum) || latNum < -90 || latNum > 90) {
      errors.push({ field: 'latitude', message: 'Latitude must be a valid number between -90 and 90.' });
    } else {
      req.query.latitude = latNum;
    }
  }

  // Longitude validation (required)
  if (longitude === undefined || longitude === null || longitude === '') {
    errors.push({ field: 'longitude', message: 'Longitude is required.' });
  } else {
    const lngNum = parseFloat(longitude);
    if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      errors.push({ field: 'longitude', message: 'Longitude must be a valid number between -180 and 180.' });
    } else {
      req.query.longitude = lngNum;
    }
  }

  // Radius validation (optional, meters: 10m to 50000m, default 1000m)
  if (radius !== undefined && radius !== '') {
    const radiusNum = parseFloat(radius);
    if (isNaN(radiusNum) || radiusNum < 10 || radiusNum > 50000) {
      errors.push({ field: 'radius', message: 'Radius must be a number between 10 and 50000 meters.' });
    } else {
      req.query.radius = radiusNum;
    }
  } else {
    req.query.radius = 1000;
  }

  // Limit validation (optional, 1 to 100, default 20)
  if (limit !== undefined && limit !== '') {
    const limitNum = parseInt(limit, 10);
    if (isNaN(limitNum) || limitNum < 1 || limitNum > 100) {
      errors.push({ field: 'limit', message: 'Limit must be an integer between 1 and 100.' });
    } else {
      req.query.limit = limitNum;
    }
  } else {
    req.query.limit = 20;
  }

  // Category ID validation (optional)
  if (category_id !== undefined && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  // Status validation (optional)
  if (status !== undefined && status !== '') {
    if (!VALID_STATUSES.includes(status)) {
      errors.push({
        field: 'status',
        message: `Status must be one of: [${VALID_STATUSES.join(', ')}].`,
      });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates payload for pre-submission duplicate check.
 */
function validateCheckDuplicates(req, res, next) {
  const errors = [];
  const { category_id, latitude, longitude, title, description } = req.body;

  if (category_id !== undefined && category_id !== null && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  if (latitude === undefined || latitude === null || typeof latitude !== 'number' || isNaN(latitude) || latitude < -90 || latitude > 90) {
    errors.push({ field: 'latitude', message: 'Valid latitude between -90 and 90 is required.' });
  }

  if (longitude === undefined || longitude === null || typeof longitude !== 'number' || isNaN(longitude) || longitude < -180 || longitude > 180) {
    errors.push({ field: 'longitude', message: 'Valid longitude between -180 and 180 is required.' });
  }

  if (title !== undefined && title !== null && typeof title === 'string') {
    req.body.title = title.trim();
  }

  if (description !== undefined && description !== null && typeof description === 'string') {
    req.body.description = description.trim();
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates payload for linking duplicate complaints.
 */
function validateLinkDuplicate(req, res, next) {
  const errors = [];
  const complaintId = req.params.id || req.params.complaintId;
  const { master_complaint_id, link_reason } = req.body;

  if (!complaintId || !UUID_REGEX.test(complaintId)) {
    errors.push({ field: 'id', message: 'Complaint ID in URL must be a valid UUID.' });
  }

  if (!master_complaint_id || !UUID_REGEX.test(master_complaint_id)) {
    errors.push({ field: 'master_complaint_id', message: 'master_complaint_id is required and must be a valid UUID.' });
  }

  if (complaintId && master_complaint_id && complaintId === master_complaint_id) {
    errors.push({ field: 'master_complaint_id', message: 'Cannot link a complaint to itself.' });
  }

  if (link_reason !== undefined && link_reason !== null && typeof link_reason !== 'string') {
    errors.push({ field: 'link_reason', message: 'link_reason must be a string.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates payload for unlinking duplicate complaints.
 */
function validateUnlinkDuplicate(req, res, next) {
  const errors = [];
  const complaintId = req.params.id || req.params.complaintId;
  const { unlink_reason } = req.body;

  if (!complaintId || !UUID_REGEX.test(complaintId)) {
    errors.push({ field: 'id', message: 'Complaint ID in URL must be a valid UUID.' });
  }

  if (unlink_reason !== undefined && unlink_reason !== null && typeof unlink_reason !== 'string') {
    errors.push({ field: 'unlink_reason', message: 'unlink_reason must be a string.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateCreateComplaint,
  validateListComplaints,
  validateGetComplaintById,
  validateUpdateComplaint,
  validateNearbyComplaints,
  validateCheckDuplicates,
  validateLinkDuplicate,
  validateUnlinkDuplicate,
};
