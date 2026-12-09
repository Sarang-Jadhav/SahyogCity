/**
 * SahyogCity Backend — Platform Audit & Activity Service
 *
 * Provides a unified, multi-source activity inspection stream derived directly
 * from existing PostgreSQL 16 tables:
 * 1. complaint_status_history
 * 2. complaint_resolutions
 * 3. citizen_reviews
 * 4. complaint_ai_analyses
 * 5. notifications
 *
 * Features:
 * - Source-qualified composite identifiers (<SOURCE>:<UUID>)
 * - SQL-level department scoping for Department Heads (never in-memory filtering)
 * - Parameterized text search on verified columns
 * - Pagination and date range filtering
 * - Summary activity KPIs
 * - Single-event detailed inspection
 * - Strict zero-migration adherence (backed 100% by migrations 001–010)
 */

'use strict';

const { getPool } = require('../config/database');

/**
 * Builds the subquery for complaint_status_history
 */
function buildStatusHistoryQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx) {
  const whereClauses = [];

  if (deptId) {
    whereClauses.push(`c.department_id = $${params.length + 1}`);
    params.push(deptId);
  }

  if (searchParamIdx) {
    whereClauses.push(`(
      csh.remarks ILIKE $${searchParamIdx} OR
      u.name ILIKE $${searchParamIdx} OR
      u.email ILIKE $${searchParamIdx} OR
      c.title ILIKE $${searchParamIdx}
    )`);
  }

  if (fromDateIdx) {
    whereClauses.push(`csh.created_at >= $${fromDateIdx}`);
  }
  if (toDateIdx) {
    whereClauses.push(`csh.created_at <= $${toDateIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  return `
    SELECT
      csh.id AS record_id,
      'STATUS_HISTORY' AS source,
      'complaint_status_history' AS source_table,
      'STATUS_TRANSITION: ' || COALESCE(csh.from_status, 'INIT') || ' -> ' || csh.to_status AS activity_type,
      csh.created_at AS timestamp,
      csh.changed_by AS actor_id,
      COALESCE(u.name, 'Automated System') AS actor_name,
      u.email AS actor_email,
      u.role_id AS actor_role,
      'COMPLAINT' AS entity_type,
      csh.complaint_id AS entity_id,
      c.title AS entity_title,
      c.department_id AS department_id,
      d.name AS department_name,
      jsonb_build_object(
        'from_status', csh.from_status,
        'to_status', csh.to_status,
        'remarks', csh.remarks,
        'metadata', csh.metadata
      ) AS details
    FROM complaint_status_history csh
    LEFT JOIN complaints c ON csh.complaint_id = c.id
    LEFT JOIN users u ON csh.changed_by = u.id
    LEFT JOIN departments d ON c.department_id = d.id
    ${whereSql}
  `;
}

/**
 * Builds the subquery for complaint_resolutions
 */
function buildResolutionsQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx) {
  const whereClauses = [];

  if (deptId) {
    whereClauses.push(`(o.department_id = $${params.length + 1} OR c.department_id = $${params.length + 1})`);
    params.push(deptId);
  }

  if (searchParamIdx) {
    whereClauses.push(`(
      cr.resolution_notes ILIKE $${searchParamIdx} OR
      cr.action_taken ILIKE $${searchParamIdx} OR
      u.name ILIKE $${searchParamIdx} OR
      u.email ILIKE $${searchParamIdx} OR
      c.title ILIKE $${searchParamIdx}
    )`);
  }

  if (fromDateIdx) {
    whereClauses.push(`cr.resolved_at >= $${fromDateIdx}`);
  }
  if (toDateIdx) {
    whereClauses.push(`cr.resolved_at <= $${toDateIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  return `
    SELECT
      cr.id AS record_id,
      'RESOLUTION' AS source,
      'complaint_resolutions' AS source_table,
      'OFFICER_RESOLUTION' AS activity_type,
      cr.resolved_at AS timestamp,
      o.user_id AS actor_id,
      u.name AS actor_name,
      u.email AS actor_email,
      'officer'::varchar AS actor_role,
      'COMPLAINT' AS entity_type,
      cr.complaint_id AS entity_id,
      c.title AS entity_title,
      o.department_id AS department_id,
      d.name AS department_name,
      jsonb_build_object(
        'resolution_notes', cr.resolution_notes,
        'action_taken', cr.action_taken,
        'officer_designation', o.designation,
        'badge_number', o.badge_number
      ) AS details
    FROM complaint_resolutions cr
    LEFT JOIN complaints c ON cr.complaint_id = c.id
    LEFT JOIN officers o ON cr.officer_id = o.id
    LEFT JOIN users u ON o.user_id = u.id
    LEFT JOIN departments d ON o.department_id = d.id
    ${whereSql}
  `;
}

/**
 * Builds the subquery for citizen_reviews
 */
function buildCitizenReviewsQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx) {
  const whereClauses = [];

  if (deptId) {
    whereClauses.push(`c.department_id = $${params.length + 1}`);
    params.push(deptId);
  }

  if (searchParamIdx) {
    whereClauses.push(`(
      crw.feedback ILIKE $${searchParamIdx} OR
      crw.rejection_reason ILIKE $${searchParamIdx} OR
      u.name ILIKE $${searchParamIdx} OR
      u.email ILIKE $${searchParamIdx} OR
      c.title ILIKE $${searchParamIdx}
    )`);
  }

  if (fromDateIdx) {
    whereClauses.push(`crw.reviewed_at >= $${fromDateIdx}`);
  }
  if (toDateIdx) {
    whereClauses.push(`crw.reviewed_at <= $${toDateIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  return `
    SELECT
      crw.id AS record_id,
      'CITIZEN_REVIEW' AS source,
      'citizen_reviews' AS source_table,
      CASE WHEN crw.is_satisfied THEN 'CITIZEN_REVIEW_ACCEPTED' ELSE 'CITIZEN_REVIEW_REJECTED' END AS activity_type,
      crw.reviewed_at AS timestamp,
      crw.citizen_id AS actor_id,
      u.name AS actor_name,
      u.email AS actor_email,
      'citizen'::varchar AS actor_role,
      'COMPLAINT' AS entity_type,
      crw.complaint_id AS entity_id,
      c.title AS entity_title,
      c.department_id AS department_id,
      d.name AS department_name,
      jsonb_build_object(
        'is_satisfied', crw.is_satisfied,
        'rating', crw.rating,
        'feedback', crw.feedback,
        'rejection_reason', crw.rejection_reason
      ) AS details
    FROM citizen_reviews crw
    LEFT JOIN complaints c ON crw.complaint_id = c.id
    LEFT JOIN users u ON crw.citizen_id = u.id
    LEFT JOIN departments d ON c.department_id = d.id
    ${whereSql}
  `;
}

/**
 * Builds the subquery for complaint_ai_analyses
 */
function buildAiAnalysesQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx) {
  const whereClauses = [];

  if (deptId) {
    whereClauses.push(`(caa.recommended_department_id = $${params.length + 1} OR c.department_id = $${params.length + 1})`);
    params.push(deptId);
  }

  if (searchParamIdx) {
    whereClauses.push(`(
      caa.error_message ILIKE $${searchParamIdx} OR
      caa.job_id ILIKE $${searchParamIdx} OR
      c.title ILIKE $${searchParamIdx}
    )`);
  }

  if (fromDateIdx) {
    whereClauses.push(`caa.created_at >= $${fromDateIdx}`);
  }
  if (toDateIdx) {
    whereClauses.push(`caa.created_at <= $${toDateIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  return `
    SELECT
      caa.id AS record_id,
      'AI_ANALYSIS' AS source,
      'complaint_ai_analyses' AS source_table,
      'AI_ANALYSIS_' || caa.status AS activity_type,
      caa.created_at AS timestamp,
      NULL::uuid AS actor_id,
      'FastAPI AI Pipeline'::varchar AS actor_name,
      NULL::varchar AS actor_email,
      'ai_service'::varchar AS actor_role,
      'COMPLAINT' AS entity_type,
      caa.complaint_id AS entity_id,
      c.title AS entity_title,
      caa.recommended_department_id AS department_id,
      d.name AS department_name,
      jsonb_build_object(
        'job_id', caa.job_id,
        'status', caa.status,
        'analysis_type', caa.analysis_type,
        'error_message', caa.error_message,
        'recommended_severity', caa.recommended_severity,
        'recommended_priority', caa.recommended_priority,
        'priority_score', caa.priority_score,
        'category_name', cat.name
      ) AS details
    FROM complaint_ai_analyses caa
    LEFT JOIN complaints c ON caa.complaint_id = c.id
    LEFT JOIN departments d ON caa.recommended_department_id = d.id
    LEFT JOIN categories cat ON caa.recommended_category_id = cat.id
    ${whereSql}
  `;
}

/**
 * Builds the subquery for notifications
 */
function buildNotificationsQuery(params, deptId, userId, searchParamIdx, fromDateIdx, toDateIdx) {
  const whereClauses = [];

  if (deptId) {
    // For Dept Heads, only include notifications for officers in their department or addressed to themselves
    whereClauses.push(`(o.department_id = $${params.length + 1} OR n.user_id = $${params.length + 2})`);
    params.push(deptId);
    params.push(userId);
  }

  if (searchParamIdx) {
    whereClauses.push(`(
      n.title ILIKE $${searchParamIdx} OR
      n.message ILIKE $${searchParamIdx} OR
      u.name ILIKE $${searchParamIdx} OR
      u.email ILIKE $${searchParamIdx}
    )`);
  }

  if (fromDateIdx) {
    whereClauses.push(`n.created_at >= $${fromDateIdx}`);
  }
  if (toDateIdx) {
    whereClauses.push(`n.created_at <= $${toDateIdx}`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  return `
    SELECT
      n.id AS record_id,
      'NOTIFICATION' AS source,
      'notifications' AS source_table,
      'NOTIFICATION_' || n.type AS activity_type,
      n.created_at AS timestamp,
      n.user_id AS actor_id,
      u.name AS actor_name,
      u.email AS actor_email,
      u.role_id AS actor_role,
      'NOTIFICATION' AS entity_type,
      n.id AS entity_id,
      n.title AS entity_title,
      o.department_id AS department_id,
      NULL::varchar AS department_name,
      jsonb_build_object(
        'title', n.title,
        'message', n.message,
        'type', n.type,
        'is_read', n.is_read,
        'read_at', n.read_at,
        'metadata', n.metadata
      ) AS details
    FROM notifications n
    LEFT JOIN users u ON n.user_id = u.id
    LEFT JOIN officers o ON o.user_id = u.id
    ${whereSql}
  `;
}

/**
 * Retrieves paginated audit & activity logs.
 * @param {Object} options - Validated query options
 * @param {Object} user - Authenticated user { id, role, department_id }
 * @returns {Promise<Object>} Formatted activity response with pagination
 */
async function getAuditLogs(options, user) {
  const pool = getPool();
  const { page, limit, source, search, fromDate, toDate, sort } = options;
  const offset = (page - 1) * limit;

  // Resolve department scoping for department heads
  const isDeptHead = user.role === 'department_head';
  const deptId = isDeptHead ? user.department_id : null;

  const params = [];

  // Index references for common search and date parameters
  let searchParamIdx = null;
  if (search) {
    params.push(`%${search}%`);
    searchParamIdx = params.length;
  }

  let fromDateIdx = null;
  if (fromDate) {
    params.push(fromDate);
    fromDateIdx = params.length;
  }

  let toDateIdx = null;
  if (toDate) {
    params.push(toDate);
    toDateIdx = params.length;
  }

  const queries = [];

  if (source === 'ALL' || source === 'STATUS_HISTORY') {
    queries.push(buildStatusHistoryQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx));
  }
  if (source === 'ALL' || source === 'RESOLUTION') {
    queries.push(buildResolutionsQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx));
  }
  if (source === 'ALL' || source === 'CITIZEN_REVIEW') {
    queries.push(buildCitizenReviewsQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx));
  }
  if (source === 'ALL' || source === 'AI_ANALYSIS') {
    queries.push(buildAiAnalysesQuery(params, deptId, searchParamIdx, fromDateIdx, toDateIdx));
  }
  if (source === 'ALL' || source === 'NOTIFICATION') {
    queries.push(buildNotificationsQuery(params, deptId, user.id, searchParamIdx, fromDateIdx, toDateIdx));
  }

  const unionSql = queries.join(' UNION ALL ');

  params.push(limit);
  const limitIdx = params.length;
  params.push(offset);
  const offsetIdx = params.length;

  const finalSql = `
    WITH unified_events AS (
      ${unionSql}
    )
    SELECT
      COUNT(*) OVER() AS full_count,
      record_id,
      source,
      source_table,
      activity_type,
      timestamp,
      actor_id,
      actor_name,
      actor_email,
      actor_role,
      entity_type,
      entity_id,
      entity_title,
      department_id,
      department_name,
      details
    FROM unified_events
    ORDER BY timestamp ${sort}
    LIMIT $${limitIdx} OFFSET $${offsetIdx};
  `;

  const result = await pool.query(finalSql, params);

  const total = result.rows.length > 0 ? parseInt(result.rows[0].full_count, 10) : 0;
  const totalPages = Math.ceil(total / limit) || 1;

  const events = result.rows.map((row) => ({
    compound_id: `${row.source}:${row.record_id}`,
    record_id: row.record_id,
    source: row.source,
    source_table: row.source_table,
    activity_type: row.activity_type,
    timestamp: row.timestamp,
    actor: {
      id: row.actor_id,
      name: row.actor_name,
      email: row.actor_email,
      role: row.actor_role,
    },
    related_entity: {
      type: row.entity_type,
      id: row.entity_id,
      title: row.entity_title,
    },
    department: {
      id: row.department_id,
      name: row.department_name,
    },
    details: row.details,
  }));

  return {
    status: 'success',
    data: {
      events,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
      filters: {
        source,
        search,
        fromDate,
        toDate,
        sort,
      },
      scope: {
        isDepartmentScoped: isDeptHead,
        departmentId: deptId,
      },
    },
  };
}

/**
 * Retrieves a single audit event detail by source and record ID.
 * @param {string} source - Source type ('STATUS_HISTORY', 'RESOLUTION', etc.)
 * @param {string} recordId - UUID of the record
 * @param {Object} user - Authenticated user { id, role, department_id }
 * @returns {Promise<Object|null>} Detailed event object or null
 */
async function getAuditEventById(source, recordId, user) {
  const pool = getPool();
  const isDeptHead = user.role === 'department_head';
  const deptId = isDeptHead ? user.department_id : null;

  let query = '';
  let params = [recordId];

  if (source === 'STATUS_HISTORY') {
    query = `
      SELECT
        csh.id AS record_id,
        'STATUS_HISTORY' AS source,
        'complaint_status_history' AS source_table,
        'STATUS_TRANSITION: ' || COALESCE(csh.from_status, 'INIT') || ' -> ' || csh.to_status AS activity_type,
        csh.created_at AS timestamp,
        csh.changed_by AS actor_id,
        COALESCE(u.name, 'Automated System') AS actor_name,
        u.email AS actor_email,
        u.role_id AS actor_role,
        'COMPLAINT' AS entity_type,
        csh.complaint_id AS entity_id,
        c.title AS entity_title,
        c.description AS entity_description,
        c.status AS complaint_status,
        c.priority AS complaint_priority,
        c.department_id AS department_id,
        d.name AS department_name,
        jsonb_build_object(
          'from_status', csh.from_status,
          'to_status', csh.to_status,
          'remarks', csh.remarks,
          'metadata', csh.metadata
        ) AS details
      FROM complaint_status_history csh
      LEFT JOIN complaints c ON csh.complaint_id = c.id
      LEFT JOIN users u ON csh.changed_by = u.id
      LEFT JOIN departments d ON c.department_id = d.id
      WHERE csh.id = $1
    `;
    if (deptId) {
      query += ` AND c.department_id = $2`;
      params.push(deptId);
    }
  } else if (source === 'RESOLUTION') {
    query = `
      SELECT
        cr.id AS record_id,
        'RESOLUTION' AS source,
        'complaint_resolutions' AS source_table,
        'OFFICER_RESOLUTION' AS activity_type,
        cr.resolved_at AS timestamp,
        o.user_id AS actor_id,
        u.name AS actor_name,
        u.email AS actor_email,
        'officer'::varchar AS actor_role,
        'COMPLAINT' AS entity_type,
        cr.complaint_id AS entity_id,
        c.title AS entity_title,
        c.description AS entity_description,
        c.status AS complaint_status,
        c.priority AS complaint_priority,
        o.department_id AS department_id,
        d.name AS department_name,
        jsonb_build_object(
          'resolution_notes', cr.resolution_notes,
          'action_taken', cr.action_taken,
          'officer_designation', o.designation,
          'badge_number', o.badge_number
        ) AS details
      FROM complaint_resolutions cr
      LEFT JOIN complaints c ON cr.complaint_id = c.id
      LEFT JOIN officers o ON cr.officer_id = o.id
      LEFT JOIN users u ON o.user_id = u.id
      LEFT JOIN departments d ON o.department_id = d.id
      WHERE cr.id = $1
    `;
    if (deptId) {
      query += ` AND (o.department_id = $2 OR c.department_id = $2)`;
      params.push(deptId);
    }
  } else if (source === 'CITIZEN_REVIEW') {
    query = `
      SELECT
        crw.id AS record_id,
        'CITIZEN_REVIEW' AS source,
        'citizen_reviews' AS source_table,
        CASE WHEN crw.is_satisfied THEN 'CITIZEN_REVIEW_ACCEPTED' ELSE 'CITIZEN_REVIEW_REJECTED' END AS activity_type,
        crw.reviewed_at AS timestamp,
        crw.citizen_id AS actor_id,
        u.name AS actor_name,
        u.email AS actor_email,
        'citizen'::varchar AS actor_role,
        'COMPLAINT' AS entity_type,
        crw.complaint_id AS entity_id,
        c.title AS entity_title,
        c.description AS entity_description,
        c.status AS complaint_status,
        c.priority AS complaint_priority,
        c.department_id AS department_id,
        d.name AS department_name,
        jsonb_build_object(
          'is_satisfied', crw.is_satisfied,
          'rating', crw.rating,
          'feedback', crw.feedback,
          'rejection_reason', crw.rejection_reason
        ) AS details
      FROM citizen_reviews crw
      LEFT JOIN complaints c ON crw.complaint_id = c.id
      LEFT JOIN users u ON crw.citizen_id = u.id
      LEFT JOIN departments d ON c.department_id = d.id
      WHERE crw.id = $1
    `;
    if (deptId) {
      query += ` AND c.department_id = $2`;
      params.push(deptId);
    }
  } else if (source === 'AI_ANALYSIS') {
    query = `
      SELECT
        caa.id AS record_id,
        'AI_ANALYSIS' AS source,
        'complaint_ai_analyses' AS source_table,
        'AI_ANALYSIS_' || caa.status AS activity_type,
        caa.created_at AS timestamp,
        NULL::uuid AS actor_id,
        'FastAPI AI Pipeline'::varchar AS actor_name,
        NULL::varchar AS actor_email,
        'ai_service'::varchar AS actor_role,
        'COMPLAINT' AS entity_type,
        caa.complaint_id AS entity_id,
        c.title AS entity_title,
        c.description AS entity_description,
        c.status AS complaint_status,
        c.priority AS complaint_priority,
        caa.recommended_department_id AS department_id,
        d.name AS department_name,
        jsonb_build_object(
          'job_id', caa.job_id,
          'status', caa.status,
          'analysis_type', caa.analysis_type,
          'error_message', caa.error_message,
          'recommended_severity', caa.recommended_severity,
          'recommended_priority', caa.recommended_priority,
          'priority_score', caa.priority_score,
          'category_name', cat.name
        ) AS details
      FROM complaint_ai_analyses caa
      LEFT JOIN complaints c ON caa.complaint_id = c.id
      LEFT JOIN departments d ON caa.recommended_department_id = d.id
      LEFT JOIN categories cat ON caa.recommended_category_id = cat.id
      WHERE caa.id = $1
    `;
    if (deptId) {
      query += ` AND (caa.recommended_department_id = $2 OR c.department_id = $2)`;
      params.push(deptId);
    }
  } else if (source === 'NOTIFICATION') {
    query = `
      SELECT
        n.id AS record_id,
        'NOTIFICATION' AS source,
        'notifications' AS source_table,
        'NOTIFICATION_' || n.type AS activity_type,
        n.created_at AS timestamp,
        n.user_id AS actor_id,
        u.name AS actor_name,
        u.email AS actor_email,
        u.role_id AS actor_role,
        'NOTIFICATION' AS entity_type,
        n.id AS entity_id,
        n.title AS entity_title,
        o.department_id AS department_id,
        NULL::varchar AS department_name,
        jsonb_build_object(
          'title', n.title,
          'message', n.message,
          'type', n.type,
          'is_read', n.is_read,
          'read_at', n.read_at,
          'metadata', n.metadata
        ) AS details
      FROM notifications n
      LEFT JOIN users u ON n.user_id = u.id
      LEFT JOIN officers o ON o.user_id = u.id
      WHERE n.id = $1
    `;
    if (deptId) {
      query += ` AND (o.department_id = $2 OR n.user_id = $3)`;
      params.push(deptId);
      params.push(user.id);
    }
  }

  const result = await pool.query(query, params);
  if (result.rows.length === 0) {
    return null;
  }

  const row = result.rows[0];
  return {
    compound_id: `${row.source}:${row.record_id}`,
    record_id: row.record_id,
    source: row.source,
    source_table: row.source_table,
    activity_type: row.activity_type,
    timestamp: row.timestamp,
    actor: {
      id: row.actor_id,
      name: row.actor_name,
      email: row.actor_email,
      role: row.actor_role,
    },
    related_entity: {
      type: row.entity_type,
      id: row.entity_id,
      title: row.entity_title,
      description: row.entity_description,
      status: row.complaint_status,
      priority: row.complaint_priority,
    },
    department: {
      id: row.department_id,
      name: row.department_name,
    },
    details: row.details,
  };
}

/**
 * Retrieves high-level audit summary metrics.
 * @param {Object} user - Authenticated user { id, role, department_id }
 * @returns {Promise<Object>} Summary KPI metrics
 */
async function getAuditSummary(user) {
  const pool = getPool();
  const isDeptHead = user.role === 'department_head';
  const deptId = isDeptHead ? user.department_id : null;

  const params = [];
  const statusHistQuery = buildStatusHistoryQuery(params, deptId, null, null, null);
  const resolutionsQuery = buildResolutionsQuery(params, deptId, null, null, null);
  const reviewsQuery = buildCitizenReviewsQuery(params, deptId, null, null, null);
  const aiAnalysesQuery = buildAiAnalysesQuery(params, deptId, null, null, null);
  const notifsQuery = buildNotificationsQuery(params, deptId, user.id, null, null, null);

  const unionSql = `
    WITH unified_events AS (
      ${statusHistQuery}
      UNION ALL
      ${resolutionsQuery}
      UNION ALL
      ${reviewsQuery}
      UNION ALL
      ${aiAnalysesQuery}
      UNION ALL
      ${notifsQuery}
    )
    SELECT
      COUNT(*) AS total_activities,
      COUNT(*) FILTER (WHERE timestamp >= NOW() - INTERVAL '24 hours') AS activities_last_24h,
      COUNT(*) FILTER (WHERE timestamp >= NOW() - INTERVAL '7 days') AS activities_last_7d,
      COUNT(*) FILTER (WHERE source = 'STATUS_HISTORY') AS count_status_history,
      COUNT(*) FILTER (WHERE source = 'RESOLUTION') AS count_resolutions,
      COUNT(*) FILTER (WHERE source = 'CITIZEN_REVIEW') AS count_citizen_reviews,
      COUNT(*) FILTER (WHERE source = 'AI_ANALYSIS') AS count_ai_analyses,
      COUNT(*) FILTER (WHERE source = 'NOTIFICATION') AS count_notifications
    FROM unified_events;
  `;

  const result = await pool.query(unionSql, params);
  const row = result.rows[0];

  return {
    status: 'success',
    data: {
      totalActivities: parseInt(row.total_activities || '0', 10),
      activitiesLast24h: parseInt(row.activities_last_24h || '0', 10),
      activitiesLast7d: parseInt(row.activities_last_7d || '0', 10),
      sourceDistribution: {
        STATUS_HISTORY: parseInt(row.count_status_history || '0', 10),
        RESOLUTION: parseInt(row.count_resolutions || '0', 10),
        CITIZEN_REVIEW: parseInt(row.count_citizen_reviews || '0', 10),
        AI_ANALYSIS: parseInt(row.count_ai_analyses || '0', 10),
        NOTIFICATION: parseInt(row.count_notifications || '0', 10),
      },
      scope: {
        isDepartmentScoped: isDeptHead,
        departmentId: deptId,
      },
    },
  };
}

module.exports = {
  getAuditLogs,
  getAuditEventById,
  getAuditSummary,
};
