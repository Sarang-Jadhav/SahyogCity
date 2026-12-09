/**
 * SahyogCity Backend — Analytics Assistant Validator
 *
 * Validates natural-language analytics questions and optional structured filters.
 * Rejects SQL injection attempts, raw SQL fragments, and out-of-bounds payloads.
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

// Common SQL injection and database exploit signatures
const SQL_INJECTION_PATTERNS = [
  /\bselect\b/i,
  /\binsert\b/i,
  /\bupdate\b/i,
  /\bdelete\b/i,
  /\bdrop\b/i,
  /\btruncate\b/i,
  /\balter\b/i,
  /\bunion\b/i,
  /\bjoin\b/i,
  /\bexec\b/i,
  /\bexecute\b/i,
  /\bcast\b\s*\(/i,
  /\bpg_sleep\b/i,
  /--/,
  /\/\*/,
  /;\s*$/,
];

function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Assistant request validation failed.',
    details: errors,
  });
}

/**
 * Middleware: Validates POST /api/v1/analytics/assistant body
 */
function validateAssistantQuery(req, res, next) {
  const errors = [];
  const body = req.body || {};
  const { question, filters } = body;

  // 1. Question Validation
  if (question === undefined || question === null || typeof question !== 'string') {
    errors.push({ field: 'question', message: 'question is required and must be a string.' });
  } else {
    const trimmed = question.trim();
    if (trimmed.length < 3) {
      errors.push({ field: 'question', message: 'question must be at least 3 characters in length.' });
    } else if (trimmed.length > 500) {
      errors.push({ field: 'question', message: 'question cannot exceed 500 characters in length.' });
    } else {
      // Check for SQL injection patterns
      for (const pattern of SQL_INJECTION_PATTERNS) {
        if (pattern.test(trimmed)) {
          errors.push({
            field: 'question',
            message: 'Question contains prohibited SQL keywords or dangerous characters.',
          });
          break;
        }
      }
    }
  }

  // 2. Optional Filters Validation
  if (filters !== undefined && filters !== null) {
    if (typeof filters !== 'object' || Array.isArray(filters)) {
      errors.push({ field: 'filters', message: 'filters must be a JSON object.' });
    } else {
      // Date Range Validation
      const rawStart = filters.startDate || filters.fromDate || filters.from;
      const rawEnd = filters.endDate || filters.toDate || filters.to;

      let parsedStart = null;
      let parsedEnd = null;

      if (rawStart !== undefined && rawStart !== '') {
        parsedStart = new Date(rawStart);
        if (isNaN(parsedStart.getTime())) {
          errors.push({ field: 'filters.startDate', message: 'startDate must be a valid ISO 8601 date string.' });
        }
      }

      if (rawEnd !== undefined && rawEnd !== '') {
        parsedEnd = new Date(rawEnd);
        if (isNaN(parsedEnd.getTime())) {
          errors.push({ field: 'filters.endDate', message: 'endDate must be a valid ISO 8601 date string.' });
        }
      }

      if (parsedStart && parsedEnd && !isNaN(parsedStart.getTime()) && !isNaN(parsedEnd.getTime())) {
        if (parsedStart > parsedEnd) {
          errors.push({ field: 'filters.dateRange', message: 'startDate cannot be after endDate.' });
        }
      }

      // UUID Validation
      const targetWard = filters.ward_id || filters.wardId || filters.ward;
      if (targetWard !== undefined && targetWard !== '') {
        if (!UUID_REGEX.test(targetWard)) {
          errors.push({ field: 'filters.ward_id', message: 'ward_id must be a valid UUID.' });
        }
      }

      const targetDept = filters.department_id || filters.departmentId || filters.department;
      if (targetDept !== undefined && targetDept !== '') {
        if (!UUID_REGEX.test(targetDept)) {
          errors.push({ field: 'filters.department_id', message: 'department_id must be a valid UUID.' });
        }
      }

      const targetCat = filters.category_id || filters.categoryId || filters.category;
      if (targetCat !== undefined && targetCat !== '') {
        if (!UUID_REGEX.test(targetCat)) {
          errors.push({ field: 'filters.category_id', message: 'category_id must be a valid UUID.' });
        }
      }

      // Status Validation
      if (filters.status !== undefined && filters.status !== '') {
        const statuses = String(filters.status).split(',').map((s) => s.trim().toUpperCase());
        for (const s of statuses) {
          if (!VALID_STATUSES.includes(s)) {
            errors.push({
              field: 'filters.status',
              message: `Invalid status "${s}". Allowed: [${VALID_STATUSES.join(', ')}].`,
            });
          }
        }
      }

      // Priority Validation
      if (filters.priority !== undefined && filters.priority !== '') {
        const priorities = String(filters.priority).split(',').map((p) => p.trim().toUpperCase());
        for (const p of priorities) {
          if (!VALID_PRIORITIES.includes(p)) {
            errors.push({
              field: 'filters.priority',
              message: `Invalid priority "${p}". Allowed: [${VALID_PRIORITIES.join(', ')}].`,
            });
          }
        }
      }

      // Severity Validation
      if (filters.severity !== undefined && filters.severity !== '') {
        const severities = String(filters.severity).split(',').map((s) => s.trim().toUpperCase());
        for (const s of severities) {
          if (!VALID_SEVERITIES.includes(s)) {
            errors.push({
              field: 'filters.severity',
              message: `Invalid severity "${s}". Allowed: [${VALID_SEVERITIES.join(', ')}].`,
            });
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  next();
}

module.exports = {
  validateAssistantQuery,
  SQL_INJECTION_PATTERNS,
};
