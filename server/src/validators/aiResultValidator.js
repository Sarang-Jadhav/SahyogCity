/**
 * SahyogCity Backend — AI Result Validator
 *
 * Validates responses from the Python/FastAPI AI recommendation engine
 * before persistence into PostgreSQL.
 *
 * Enforces domain constraints:
 * - Status envelope: status = 'success', is_recommendation = true
 * - Priority scores: total_score in [0.0, 100.0], tier in (LOW, MEDIUM, HIGH, CRITICAL)
 * - Department codes: valid municipal codes
 * - Confidence bounds: [0.0, 1.0]
 * - Factor breakdowns & explanation arrays
 * - Sanitization of raw response structures
 */

'use strict';

const VALID_PRIORITY_TIERS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const VALID_SEVERITY_TIERS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const VALID_DEPARTMENT_CODES = new Set([
  'DEPT_ROADS',
  'DEPT_SANITATION',
  'DEPT_WATER',
  'DEPT_ELECTRICITY',
  'DEPT_TRAFFIC',
  'DEPT_PUBLIC_SAFETY',
  'DEPT_ENVIRONMENT',
  'DEPT_PARKS',
]);

function createValidationError(message) {
  const error = new Error(`AI Result Validation Failed: ${message}`);
  error.statusCode = 422;
  error.code = 'INVALID_AI_RESPONSE';
  return error;
}

/**
 * Validates and normalizes an AI service recommendation response.
 *
 * @param {object} raw - Raw JSON response from AI service.
 * @returns {object} Validated, normalized, and sanitized AI recommendation record.
 * @throws {Error} If response does not meet domain invariants.
 */
function validateAIResult(raw) {
  if (!raw || typeof raw !== 'object') {
    throw createValidationError('Response must be a non-null object');
  }

  if (raw.status !== 'success') {
    throw createValidationError(`Expected status 'success', got '${raw.status}'`);
  }

  if (raw.is_recommendation !== true) {
    throw createValidationError('is_recommendation flag must be boolean true');
  }

  if (raw.requires_authority_confirmation !== true) {
    throw createValidationError('requires_authority_confirmation flag must be boolean true');
  }

  const { data } = raw;
  if (!data || typeof data !== 'object') {
    throw createValidationError('Response is missing data payload');
  }

  // 1. Validate Department Recommendation
  const { department } = data;
  if (!department || typeof department !== 'object') {
    throw createValidationError('Missing department recommendation in data');
  }
  if (!department.code || !VALID_DEPARTMENT_CODES.has(department.code)) {
    throw createValidationError(`Invalid department code '${department.code}'`);
  }
  const deptConfidence = parseFloat(department.confidence);
  if (isNaN(deptConfidence) || deptConfidence < 0.0 || deptConfidence > 1.0) {
    throw createValidationError(`Department confidence must be between 0.0 and 1.0, got '${department.confidence}'`);
  }

  // 2. Validate Priority & Explainable Score
  const { priority } = data;
  if (!priority || typeof priority !== 'object') {
    throw createValidationError('Missing priority recommendation in data');
  }
  const totalScore = parseFloat(priority.total_score);
  if (isNaN(totalScore) || totalScore < 0.0 || totalScore > 100.0) {
    throw createValidationError(`Priority total_score must be between 0.0 and 100.0, got '${priority.total_score}'`);
  }
  if (!priority.recommended_priority || !VALID_PRIORITY_TIERS.has(priority.recommended_priority)) {
    throw createValidationError(`Invalid priority tier '${priority.recommended_priority}'`);
  }
  const priorityConfidence = priority.confidence !== undefined ? parseFloat(priority.confidence) : 1.0;
  if (isNaN(priorityConfidence) || priorityConfidence < 0.0 || priorityConfidence > 1.0) {
    throw createValidationError(`Priority confidence must be between 0.0 and 1.0`);
  }
  if (!Array.isArray(priority.factors) || priority.factors.length === 0) {
    throw createValidationError('Priority factors must be a non-empty array');
  }
  if (!Array.isArray(priority.explanations) || priority.explanations.length === 0) {
    throw createValidationError('Priority explanations must be a non-empty array');
  }

  // 3. Validate Severity Assessment
  const { severity } = data;
  if (!severity || typeof severity !== 'object') {
    throw createValidationError('Missing severity assessment in data');
  }
  if (!severity.recommended_severity || !VALID_SEVERITY_TIERS.has(severity.recommended_severity)) {
    throw createValidationError(`Invalid recommended_severity '${severity.recommended_severity}'`);
  }
  const severityConfidence = severity.confidence !== undefined ? parseFloat(severity.confidence) : 1.0;
  if (isNaN(severityConfidence) || severityConfidence < 0.0 || severityConfidence > 1.0) {
    throw createValidationError(`Severity confidence must be between 0.0 and 1.0`);
  }

  // 4. Validate Category Recommendation
  const { category } = data;
  if (!category || typeof category !== 'object') {
    throw createValidationError('Missing category recommendation in data');
  }
  const categoryConfidence = category.confidence !== undefined ? parseFloat(category.confidence) : 1.0;
  if (isNaN(categoryConfidence) || categoryConfidence < 0.0 || categoryConfidence > 1.0) {
    throw createValidationError(`Category confidence must be between 0.0 and 1.0`);
  }

  // 5. Evidence Summary & Timing
  const evidenceSummary = data.evidence_summary && typeof data.evidence_summary === 'object'
    ? data.evidence_summary
    : {};
  const timingMs = raw.timing_ms && typeof raw.timing_ms === 'object'
    ? raw.timing_ms
    : {};

  // 6. Build Sanitized Raw Response (strip credentials / filesystem paths)
  const sanitizedRaw = {
    status: raw.status,
    is_recommendation: raw.is_recommendation,
    requires_authority_confirmation: raw.requires_authority_confirmation,
    data: {
      department: {
        code: department.code,
        name: department.name || department.code,
        confidence: deptConfidence,
        reasons: Array.isArray(department.reasons) ? department.reasons : [],
        requires_authority_review: Boolean(department.requires_authority_review),
      },
      priority: {
        total_score: totalScore,
        recommended_priority: priority.recommended_priority,
        confidence: priorityConfidence,
        sla_baseline_hours: priority.sla_baseline_hours || 48,
        factors: priority.factors,
        explanations: priority.explanations,
      },
      severity: {
        recommended_severity: severity.recommended_severity,
        confidence: severityConfidence,
        matches_citizen_input: severity.matches_citizen_input,
        justification: severity.justification || '',
      },
      category: {
        recommended_category: category.recommended_category || '',
        confidence: categoryConfidence,
        matches_citizen_input: category.matches_citizen_input,
        justification: category.justification || '',
      },
      evidence_summary: evidenceSummary,
    },
    timing_ms: timingMs,
    timestamp: raw.timestamp || new Date().toISOString(),
  };

  return {
    model_name: 'sahyogcity-multimodal-engine',
    model_version: '1.0.0-phase9g',
    recommended_priority: priority.recommended_priority,
    priority_score: totalScore,
    priority_confidence: priorityConfidence,
    recommended_severity: severity.recommended_severity,
    severity_confidence: severityConfidence,
    recommended_category_name: category.recommended_category || null,
    category_confidence: categoryConfidence,
    recommended_department_code: department.code,
    department_confidence: deptConfidence,
    factors: priority.factors,
    explanations: priority.explanations,
    evidence_summary: evidenceSummary,
    requires_authority_review: Boolean(department.requires_authority_review),
    timing_ms: timingMs,
    sanitized_raw: sanitizedRaw,
  };
}

module.exports = {
  VALID_PRIORITY_TIERS,
  VALID_SEVERITY_TIERS,
  VALID_DEPARTMENT_CODES,
  validateAIResult,
};
