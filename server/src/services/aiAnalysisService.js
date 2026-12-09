/**
 * SahyogCity Backend — AI Analysis Service
 *
 * Database persistence and retrieval layer for AI analysis records (`complaint_ai_analyses`).
 *
 * Implements:
 * - Deterministic UNIQUE(job_id) idempotency with ON CONFLICT DO NOTHING
 * - Querying latest active recommendation via `ORDER BY created_at DESC LIMIT 1`
 * - Full audit trail retrieval for historical reanalysis runs
 * - Resolution of department/category UUIDs from recommended codes/names
 */

'use strict';

const { getPool } = require('../config/database');

const AI_ANALYSIS_SELECT_FIELDS = `
  a.id,
  a.complaint_id,
  a.job_id,
  a.analysis_type,
  a.status,
  a.model_name,
  a.model_version,
  a.recommended_priority,
  a.priority_score,
  a.recommended_severity,
  a.recommended_category_id,
  cat.name AS recommended_category_name,
  cat.code AS recommended_category_code,
  a.recommended_department_id,
  dept.name AS recommended_department_name,
  dept.code AS recommended_department_code,
  a.priority_confidence,
  a.department_confidence,
  a.severity_confidence,
  a.category_confidence,
  a.factors,
  a.explanations,
  a.evidence_summary,
  a.raw_response,
  a.is_recommendation,
  a.requires_authority_confirmation,
  a.requires_authority_review,
  a.execution_timing_ms,
  a.error_message,
  a.created_at,
  a.updated_at
`;

const AI_ANALYSIS_JOINS = `
  FROM complaint_ai_analyses a
  LEFT JOIN departments dept ON dept.id = a.recommended_department_id
  LEFT JOIN categories cat ON cat.id = a.recommended_category_id
`;

/**
 * Resolves department UUID and category UUID from database based on AI recommendation outputs.
 *
 * @param {object} client - Active database client or pool.
 * @param {string} departmentCode - e.g. 'DEPT_ROADS'.
 * @param {string} categoryName - e.g. 'Pothole'.
 * @returns {Promise<{departmentId: string|null, categoryId: string|null}>}
 */
async function resolveDepartmentAndCategory(client, departmentCode, categoryName) {
  let departmentId = null;
  let categoryId = null;

  if (departmentCode) {
    const deptRes = await client.query(
      'SELECT id FROM departments WHERE code = $1 OR name ILIKE $2 LIMIT 1;',
      [departmentCode, `%${departmentCode.replace(/^DEPT_/, '')}%`]
    );
    if (deptRes.rows.length > 0) {
      departmentId = deptRes.rows[0].id;
    }
  }

  if (categoryName) {
    const catRes = await client.query(
      'SELECT id FROM categories WHERE name ILIKE $1 OR code ILIKE $1 LIMIT 1;',
      [categoryName]
    );
    if (catRes.rows.length > 0) {
      categoryId = catRes.rows[0].id;
    }
  }

  return { departmentId, categoryId };
}

/**
 * Persists an AI analysis result into complaint_ai_analyses with UNIQUE(job_id) idempotency.
 *
 * @param {object} dbClient - PostgreSQL client (within transaction) or pool.
 * @param {object} analysisData - Validated analysis result fields.
 * @returns {Promise<object>} Created or existing record.
 */
async function saveAnalysisResult(dbClient, analysisData) {
  const {
    complaint_id,
    job_id,
    analysis_type = 'RECOMMENDATION',
    status = 'COMPLETED',
    model_name = 'sahyogcity-multimodal-engine',
    model_version = '1.0.0-phase9g',
    recommended_priority = null,
    priority_score = null,
    recommended_severity = null,
    recommended_category_id = null,
    recommended_department_id = null,
    priority_confidence = null,
    department_confidence = null,
    severity_confidence = null,
    category_confidence = null,
    factors = [],
    explanations = [],
    evidence_summary = {},
    raw_response = {},
    is_recommendation = true,
    requires_authority_confirmation = true,
    requires_authority_review = false,
    execution_timing_ms = {},
    error_message = null,
  } = analysisData;

  const insertQuery = `
    INSERT INTO complaint_ai_analyses (
      complaint_id,
      job_id,
      analysis_type,
      status,
      model_name,
      model_version,
      recommended_priority,
      priority_score,
      recommended_severity,
      recommended_category_id,
      recommended_department_id,
      priority_confidence,
      department_confidence,
      severity_confidence,
      category_confidence,
      factors,
      explanations,
      evidence_summary,
      raw_response,
      is_recommendation,
      requires_authority_confirmation,
      requires_authority_review,
      execution_timing_ms,
      error_message
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11,
      $12, $13, $14, $15,
      $16, $17, $18, $19,
      $20, $21, $22,
      $23, $24
    )
    ON CONFLICT (job_id) DO NOTHING
    RETURNING id, complaint_id, job_id, status, recommended_priority, priority_score, created_at;
  `;

  const values = [
    complaint_id,
    job_id,
    analysis_type,
    status,
    model_name,
    model_version,
    recommended_priority,
    priority_score !== null ? parseFloat(priority_score) : null,
    recommended_severity,
    recommended_category_id,
    recommended_department_id,
    priority_confidence !== null ? parseFloat(priority_confidence) : null,
    department_confidence !== null ? parseFloat(department_confidence) : null,
    severity_confidence !== null ? parseFloat(severity_confidence) : null,
    category_confidence !== null ? parseFloat(category_confidence) : null,
    JSON.stringify(factors),
    JSON.stringify(explanations),
    JSON.stringify(evidence_summary),
    JSON.stringify(raw_response),
    is_recommendation,
    requires_authority_confirmation,
    requires_authority_review,
    JSON.stringify(execution_timing_ms),
    error_message,
  ];

  const res = await dbClient.query(insertQuery, values);
  if (res.rows.length > 0) {
    return res.rows[0];
  }

  // If conflict occurred (duplicate run of same job_id), fetch existing record
  const existing = await dbClient.query(
    'SELECT id, complaint_id, job_id, status, recommended_priority, priority_score, created_at FROM complaint_ai_analyses WHERE job_id = $1;',
    [job_id]
  );
  return existing.rows[0] || null;
}

/**
 * Retrieves the latest (active) AI analysis recommendation for a complaint.
 *
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<object|null>} Analysis record or null.
 */
async function getLatestAnalysisByComplaintId(complaintId) {
  const pool = getPool();
  const query = `
    SELECT ${AI_ANALYSIS_SELECT_FIELDS}
    ${AI_ANALYSIS_JOINS}
    WHERE a.complaint_id = $1
    ORDER BY a.created_at DESC
    LIMIT 1;
  `;

  const res = await pool.query(query, [complaintId]);
  return res.rows[0] || null;
}

/**
 * Retrieves full historical list of AI analyses for a complaint (e.g. for audit or reanalysis reviews).
 *
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<Array<object>>} List of analysis records ordered by created_at DESC.
 */
async function getAnalysisHistoryByComplaintId(complaintId) {
  const pool = getPool();
  const query = `
    SELECT ${AI_ANALYSIS_SELECT_FIELDS}
    ${AI_ANALYSIS_JOINS}
    WHERE a.complaint_id = $1
    ORDER BY a.created_at DESC;
  `;

  const res = await pool.query(query, [complaintId]);
  return res.rows;
}

/**
 * Retrieves a single AI analysis record by its primary key UUID.
 *
 * @param {string} analysisId - Analysis UUID.
 * @returns {Promise<object|null>}
 */
async function getAnalysisById(analysisId) {
  const pool = getPool();
  const query = `
    SELECT ${AI_ANALYSIS_SELECT_FIELDS}
    ${AI_ANALYSIS_JOINS}
    WHERE a.id = $1
    LIMIT 1;
  `;

  const res = await pool.query(query, [analysisId]);
  return res.rows[0] || null;
}

module.exports = {
  resolveDepartmentAndCategory,
  saveAnalysisResult,
  getLatestAnalysisByComplaintId,
  getAnalysisHistoryByComplaintId,
  getAnalysisById,
};
