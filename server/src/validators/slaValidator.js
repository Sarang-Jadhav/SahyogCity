/**
 * SahyogCity Backend — SLA Rules Management Validators
 *
 * Input validation for SLA rules listing, retrieval, creation, and updates:
 * - Validates priority enums ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
 * - Validates positive integer hours for resolution targets
 * - Validates mathematical hierarchy constraints:
 *     0 < warning_threshold_hours <= resolution_time_hours <= escalation_hours
 * - Validates UUID parameters for category and rule IDs
 */

'use strict';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates query parameters for listing SLA rules.
 */
function validateListSlaRules(req, res, next) {
  const errors = [];
  const { category_id, priority, is_active, search } = req.query;

  if (category_id !== undefined && category_id !== '') {
    if (category_id !== 'global' && category_id !== 'null' && !UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'Category ID must be a valid UUID or "global".' });
    }
  }

  if (priority !== undefined && priority !== '') {
    if (!VALID_PRIORITIES.includes(priority.toUpperCase())) {
      errors.push({
        field: 'priority',
        message: `Priority must be one of: ${VALID_PRIORITIES.join(', ')}.`,
      });
    } else {
      req.query.priority = priority.toUpperCase();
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
 * Validates path parameter for retrieving or modifying a single SLA rule.
 */
function validateGetSlaRuleById(req, res, next) {
  const errors = [];
  const { id } = req.params;

  if (!id || !UUID_REGEX.test(id)) {
    errors.push({ field: 'id', message: 'SLA Rule ID must be a valid UUID.' });
    return sendValidationError(res, errors);
  }

  next();
}

/**
 * Validates body payload for creating an SLA rule (Admin only).
 */
function validateCreateSlaRule(req, res, next) {
  const errors = [];
  const {
    category_id,
    priority,
    resolution_time_hours,
    warning_threshold_hours,
    escalation_hours,
    is_active,
  } = req.body || {};

  // category_id (optional: null/undefined for global default rule, or UUID)
  if (category_id !== undefined && category_id !== null && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'Category ID must be a valid UUID.' });
    }
  }

  // priority (required)
  if (!priority || typeof priority !== 'string' || !VALID_PRIORITIES.includes(priority.trim().toUpperCase())) {
    errors.push({
      field: 'priority',
      message: `Priority is required and must be one of: ${VALID_PRIORITIES.join(', ')}.`,
    });
  }

  // resolution_time_hours (required, integer > 0)
  const resHours = parseInt(resolution_time_hours, 10);
  if (resolution_time_hours === undefined || resolution_time_hours === null || isNaN(resHours) || resHours <= 0) {
    errors.push({
      field: 'resolution_time_hours',
      message: 'Resolution time hours is required and must be a positive integer (> 0).',
    });
  }

  // warning_threshold_hours (optional, integer > 0 and <= resolution_time_hours)
  let warnHours = undefined;
  if (warning_threshold_hours !== undefined && warning_threshold_hours !== null && warning_threshold_hours !== '') {
    warnHours = parseInt(warning_threshold_hours, 10);
    if (isNaN(warnHours) || warnHours <= 0) {
      errors.push({
        field: 'warning_threshold_hours',
        message: 'Warning threshold hours must be a positive integer (> 0).',
      });
    } else if (!isNaN(resHours) && resHours > 0 && warnHours > resHours) {
      errors.push({
        field: 'warning_threshold_hours',
        message: 'Warning threshold hours must be less than or equal to resolution time hours.',
      });
    }
  }

  // escalation_hours (optional, integer >= resolution_time_hours)
  let escHours = undefined;
  if (escalation_hours !== undefined && escalation_hours !== null && escalation_hours !== '') {
    escHours = parseInt(escalation_hours, 10);
    if (isNaN(escHours) || escHours <= 0) {
      errors.push({
        field: 'escalation_hours',
        message: 'Escalation hours must be a positive integer (> 0).',
      });
    } else if (!isNaN(resHours) && resHours > 0 && escHours < resHours) {
      errors.push({
        field: 'escalation_hours',
        message: 'Escalation hours must be greater than or equal to resolution time hours.',
      });
    }
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.category_id = category_id && category_id !== '' ? category_id : null;
  req.body.priority = priority.trim().toUpperCase();
  req.body.resolution_time_hours = resHours;
  if (warnHours !== undefined) req.body.warning_threshold_hours = warnHours;
  if (escHours !== undefined) req.body.escalation_hours = escHours;
  if (is_active !== undefined) req.body.is_active = Boolean(is_active);

  next();
}

/**
 * Validates body payload for updating an existing SLA rule (Admin only).
 */
function validateUpdateSlaRule(req, res, next) {
  const errors = [];
  const {
    category_id,
    priority,
    resolution_time_hours,
    warning_threshold_hours,
    escalation_hours,
    is_active,
  } = req.body || {};

  // category_id (optional)
  if (category_id !== undefined && category_id !== null && category_id !== '') {
    if (!UUID_REGEX.test(category_id)) {
      errors.push({ field: 'category_id', message: 'Category ID must be a valid UUID.' });
    }
  }

  // priority (optional)
  if (priority !== undefined) {
    if (typeof priority !== 'string' || !VALID_PRIORITIES.includes(priority.trim().toUpperCase())) {
      errors.push({
        field: 'priority',
        message: `Priority must be one of: ${VALID_PRIORITIES.join(', ')}.`,
      });
    }
  }

  // resolution_time_hours (optional)
  let resHours = undefined;
  if (resolution_time_hours !== undefined) {
    resHours = parseInt(resolution_time_hours, 10);
    if (isNaN(resHours) || resHours <= 0) {
      errors.push({
        field: 'resolution_time_hours',
        message: 'Resolution time hours must be a positive integer (> 0).',
      });
    }
  }

  // warning_threshold_hours (optional)
  let warnHours = undefined;
  if (warning_threshold_hours !== undefined && warning_threshold_hours !== null && warning_threshold_hours !== '') {
    warnHours = parseInt(warning_threshold_hours, 10);
    if (isNaN(warnHours) || warnHours <= 0) {
      errors.push({
        field: 'warning_threshold_hours',
        message: 'Warning threshold hours must be a positive integer (> 0).',
      });
    }
  }

  // escalation_hours (optional)
  let escHours = undefined;
  if (escalation_hours !== undefined && escalation_hours !== null && escalation_hours !== '') {
    escHours = parseInt(escalation_hours, 10);
    if (isNaN(escHours) || escHours <= 0) {
      errors.push({
        field: 'escalation_hours',
        message: 'Escalation hours must be a positive integer (> 0).',
      });
    }
  }

  // Direct cross-field check if both provided in body
  if (resHours !== undefined && warnHours !== undefined && warnHours > resHours) {
    errors.push({
      field: 'warning_threshold_hours',
      message: 'Warning threshold hours must be less than or equal to resolution time hours.',
    });
  }

  if (resHours !== undefined && escHours !== undefined && escHours < resHours) {
    errors.push({
      field: 'escalation_hours',
      message: 'Escalation hours must be greater than or equal to resolution time hours.',
    });
  }

  // is_active (optional boolean)
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    errors.push({ field: 'is_active', message: 'is_active must be a boolean.' });
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  if (category_id !== undefined) {
    req.body.category_id = category_id && category_id !== '' ? category_id : null;
  }
  if (priority !== undefined) {
    req.body.priority = priority.trim().toUpperCase();
  }
  if (resHours !== undefined) {
    req.body.resolution_time_hours = resHours;
  }
  if (warnHours !== undefined) {
    req.body.warning_threshold_hours = warnHours;
  }
  if (escHours !== undefined) {
    req.body.escalation_hours = escHours;
  }
  if (is_active !== undefined) {
    req.body.is_active = Boolean(is_active);
  }

  next();
}

module.exports = {
  validateListSlaRules,
  validateGetSlaRuleById,
  validateCreateSlaRule,
  validateUpdateSlaRule,
};
