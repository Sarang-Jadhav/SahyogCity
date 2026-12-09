/**
 * SahyogCity Backend — Platform Configuration Validator
 *
 * Validates request parameters for platform configuration inspection.
 */

'use strict';

const ALLOWED_CATEGORIES = [
  'ALL',
  'server_runtime',
  'storage_database',
  'ai_duplicate_heuristics',
  'sla_notifications',
  'security_auth',
];

/**
 * Validate configuration query options.
 * @param {Object} query - Express req.query
 * @returns {Object} Validation result { isValid: boolean, error?: string, sanitized?: Object }
 */
function validateConfigQuery(query = {}) {
  const category = (query.category || 'ALL').trim();

  if (category !== 'ALL' && !ALLOWED_CATEGORIES.includes(category)) {
    return {
      isValid: false,
      error: `Invalid category filter "${category}". Allowed categories: [${ALLOWED_CATEGORIES.join(', ')}]`,
    };
  }

  return {
    isValid: true,
    sanitized: {
      category,
    },
  };
}

module.exports = {
  validateConfigQuery,
  ALLOWED_CATEGORIES,
};
