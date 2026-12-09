/**
 * SahyogCity Backend — Analytics Validators
 *
 * Input validation for analytics filter query parameters and sub-endpoints.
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
const VALID_INTERVALS = ['day', 'week', 'month', 'year'];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates query parameters for analytics requests.
 */
function validateAnalyticsFilters(req, res, next) {
  const errors = [];
  const {
    startDate,
    fromDate,
    from,
    endDate,
    toDate,
    to,
    ward_id,
    wardId,
    ward,
    department_id,
    departmentId,
    department,
    category_id,
    categoryId,
    category,
    status,
    priority,
    severity,
    interval,
  } = req.query;

  // 1. Date Range Validation
  const startVal = startDate || fromDate || from;
  const endVal = endDate || toDate || to;
  let parsedStart = null;
  let parsedEnd = null;

  if (startVal !== undefined && startVal !== '') {
    parsedStart = new Date(startVal);
    if (isNaN(parsedStart.getTime())) {
      errors.push({ field: 'startDate', message: 'startDate must be a valid ISO 8601 date string.' });
    }
  }

  if (endVal !== undefined && endVal !== '') {
    parsedEnd = new Date(endVal);
    if (isNaN(parsedEnd.getTime())) {
      errors.push({ field: 'endDate', message: 'endDate must be a valid ISO 8601 date string.' });
    }
  }

  if (parsedStart && parsedEnd && !isNaN(parsedStart.getTime()) && !isNaN(parsedEnd.getTime())) {
    if (parsedStart > parsedEnd) {
      errors.push({ field: 'dateRange', message: 'startDate cannot be after endDate.' });
    }
  }

  // 2. UUID Filters
  const targetWard = ward_id || wardId || ward;
  if (targetWard !== undefined && targetWard !== '') {
    if (!UUID_REGEX.test(targetWard)) {
      errors.push({ field: 'ward_id', message: 'ward_id must be a valid UUID.' });
    }
  }

  const targetDept = department_id || departmentId || department;
  if (targetDept !== undefined && targetDept !== '') {
    if (!UUID_REGEX.test(targetDept)) {
      errors.push({ field: 'department_id', message: 'department_id must be a valid UUID.' });
    }
  }

  const targetCat = category_id || categoryId || category;
  if (targetCat !== undefined && targetCat !== '') {
    if (!UUID_REGEX.test(targetCat)) {
      errors.push({ field: 'category_id', message: 'category_id must be a valid UUID.' });
    }
  }

  // 3. Status Filter (single or comma-separated)
  if (status !== undefined && status !== '') {
    const statuses = String(status).split(',').map((s) => s.trim().toUpperCase());
    for (const s of statuses) {
      if (!VALID_STATUSES.includes(s)) {
        errors.push({
          field: 'status',
          message: `Invalid status "${s}". Allowed: [${VALID_STATUSES.join(', ')}].`,
        });
      }
    }
  }

  // 4. Priority Filter (single or comma-separated)
  if (priority !== undefined && priority !== '') {
    const priorities = String(priority).split(',').map((p) => p.trim().toUpperCase());
    for (const p of priorities) {
      if (!VALID_PRIORITIES.includes(p)) {
        errors.push({
          field: 'priority',
          message: `Invalid priority "${p}". Allowed: [${VALID_PRIORITIES.join(', ')}].`,
        });
      }
    }
  }

  // 5. Severity Filter (single or comma-separated)
  if (severity !== undefined && severity !== '') {
    const severities = String(severity).split(',').map((s) => s.trim().toUpperCase());
    for (const s of severities) {
      if (!VALID_SEVERITIES.includes(s)) {
        errors.push({
          field: 'severity',
          message: `Invalid severity "${s}". Allowed: [${VALID_SEVERITIES.join(', ')}].`,
        });
      }
    }
  }

  // 6. Interval Filter (for trends)
  if (interval !== undefined && interval !== '') {
    const lowerInterval = String(interval).trim().toLowerCase();
    if (!VALID_INTERVALS.includes(lowerInterval)) {
      errors.push({
        field: 'interval',
        message: `Invalid interval "${interval}". Allowed: [${VALID_INTERVALS.join(', ')}].`,
      });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateAnalyticsFilters,
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_SEVERITIES,
  VALID_INTERVALS,
};
