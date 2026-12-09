/**
 * SahyogCity Backend — Platform Audit & Activity Validator
 *
 * Validates request parameters for multi-source activity inspection.
 */

'use strict';

const ALLOWED_SOURCES = [
  'ALL',
  'STATUS_HISTORY',
  'RESOLUTION',
  'CITIZEN_REVIEW',
  'AI_ANALYSIS',
  'NOTIFICATION',
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validate query parameters for GET /api/v1/audit
 * @param {Object} query - Express req.query
 * @returns {Object} Validation result { isValid: boolean, error?: string, sanitized?: Object }
 */
function validateAuditQuery(query = {}) {
  // 1. Page
  let page = 1;
  if (query.page !== undefined) {
    page = parseInt(query.page, 10);
    if (isNaN(page) || page < 1) {
      return { isValid: false, error: 'Query parameter "page" must be a positive integer >= 1.' };
    }
  }

  // 2. Limit
  let limit = 20;
  if (query.limit !== undefined) {
    limit = parseInt(query.limit, 10);
    if (isNaN(limit) || limit < 1 || limit > 100) {
      return { isValid: false, error: 'Query parameter "limit" must be an integer between 1 and 100.' };
    }
  }

  // 3. Source
  let source = 'ALL';
  if (query.source) {
    const rawSource = String(query.source).toUpperCase().trim();
    if (!ALLOWED_SOURCES.includes(rawSource)) {
      return {
        isValid: false,
        error: `Invalid source filter "${query.source}". Allowed sources: [${ALLOWED_SOURCES.join(', ')}].`,
      };
    }
    source = rawSource;
  }

  // 4. Search
  let search = null;
  if (query.search && typeof query.search === 'string') {
    const trimmed = query.search.trim();
    if (trimmed.length > 0) {
      if (trimmed.length > 100) {
        return { isValid: false, error: 'Search string exceeds maximum allowed length of 100 characters.' };
      }
      search = trimmed;
    }
  }

  // 5. Dates
  let fromDate = null;
  if (query.from_date) {
    const parsed = new Date(query.from_date);
    if (isNaN(parsed.getTime())) {
      return { isValid: false, error: 'Invalid "from_date" timestamp format. Must be an ISO date string.' };
    }
    fromDate = parsed.toISOString();
  }

  let toDate = null;
  if (query.to_date) {
    const parsed = new Date(query.to_date);
    if (isNaN(parsed.getTime())) {
      return { isValid: false, error: 'Invalid "to_date" timestamp format. Must be an ISO date string.' };
    }
    toDate = parsed.toISOString();
  }

  // 6. Sort
  let sort = 'DESC';
  if (query.sort) {
    const rawSort = String(query.sort).toUpperCase().trim();
    if (rawSort !== 'ASC' && rawSort !== 'DESC') {
      return { isValid: false, error: 'Query parameter "sort" must be either "ASC" or "DESC".' };
    }
    sort = rawSort;
  }

  return {
    isValid: true,
    sanitized: {
      page,
      limit,
      source,
      search,
      fromDate,
      toDate,
      sort,
    },
  };
}

/**
 * Validate compound event ID for GET /api/v1/audit/events/:compoundId
 * Format: <SOURCE>:<UUID>
 * @param {string} compoundId - Compound event ID string
 * @returns {Object} Validation result { isValid: boolean, error?: string, source?: string, recordId?: string }
 */
function validateCompoundId(compoundId) {
  if (!compoundId || typeof compoundId !== 'string') {
    return { isValid: false, error: 'Event ID must be a non-empty string in format <SOURCE>:<UUID>.' };
  }

  const parts = compoundId.trim().split(':');
  if (parts.length !== 2) {
    return {
      isValid: false,
      error: 'Invalid compound event ID format. Expected <SOURCE>:<UUID> (e.g. STATUS_HISTORY:123e4567-e89b-12d3-a456-426614174000).',
    };
  }

  const source = parts[0].toUpperCase().trim();
  const recordId = parts[1].trim();

  const validSources = ALLOWED_SOURCES.filter((s) => s !== 'ALL');
  if (!validSources.includes(source)) {
    return {
      isValid: false,
      error: `Invalid source prefix "${source}". Allowed sources: [${validSources.join(', ')}].`,
    };
  }

  if (!UUID_REGEX.test(recordId)) {
    return {
      isValid: false,
      error: `Invalid UUID format for record ID "${recordId}".`,
    };
  }

  return {
    isValid: true,
    source,
    recordId,
  };
}

module.exports = {
  validateAuditQuery,
  validateCompoundId,
  ALLOWED_SOURCES,
};
