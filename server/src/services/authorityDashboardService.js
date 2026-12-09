/**
 * SahyogCity Backend — Authority Dashboard Service
 *
 * Computes workload, assignment queues, and SLA metrics for municipal authorities:
 * - Officer Dashboard: Assigned workloads, active tasks, SLA timers, and urgent complaints
 * - Department Head Dashboard: Department queue, unassigned issues, officer roster, SLA compliance
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'AUTHORITY_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Retrieves dashboard metrics and assigned complaint queues for a field officer.
 *
 * @param {string} officerUserId - User UUID of the officer.
 * @returns {Promise<object>} Dashboard metrics and assigned issues.
 */
async function getOfficerDashboardMetrics(officerUserId) {
  const pool = getPool();

  // 1. Resolve officer record
  const offRes = await pool.query(`
    SELECT o.id, o.user_id, u.name AS user_name, o.department_id, d.name AS department_name,
           o.designation, o.badge_number, o.is_available, o.current_workload
    FROM officers o
    JOIN users u ON u.id = o.user_id
    JOIN departments d ON d.id = o.department_id
    WHERE o.user_id = $1;
  `, [officerUserId]);

  if (offRes.rows.length === 0) {
    throw createError('Officer profile not found.', 404, 'OFFICER_NOT_FOUND');
  }

  const officer = offRes.rows[0];

  // 2. Aggregate status metrics
  const metricsQuery = `
    SELECT 
      COUNT(*)::INTEGER AS total_assigned,
      COUNT(*) FILTER (WHERE status IN ('ASSIGNED', 'REOPENED'))::INTEGER AS pending,
      COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::INTEGER AS in_progress,
      COUNT(*) FILTER (WHERE status = 'ESCALATED')::INTEGER AS escalated,
      COUNT(*) FILTER (WHERE status = 'RESOLVED')::INTEGER AS resolved,
      COUNT(*) FILTER (WHERE status = 'CLOSED')::INTEGER AS closed,
      COUNT(*) FILTER (
        WHERE status NOT IN ('RESOLVED', 'CLOSED') 
          AND sla_deadline IS NOT NULL 
          AND sla_deadline < NOW()
      )::INTEGER AS sla_breached
    FROM complaints
    WHERE assigned_officer_id = $1;
  `;

  const metricsRes = await pool.query(metricsQuery, [officer.id]);
  const metrics = metricsRes.rows[0] || {
    total_assigned: 0,
    pending: 0,
    in_progress: 0,
    escalated: 0,
    resolved: 0,
    closed: 0,
    sla_breached: 0,
  };

  // 3. Fetch active assigned complaints sorted by urgency / SLA deadline
  const complaintsQuery = `
    SELECT 
      c.id,
      c.title,
      c.description,
      c.category_id,
      cat.name AS category_name,
      c.ward_id,
      w.name AS ward_name,
      c.status,
      c.priority,
      c.severity,
      c.address,
      c.sla_deadline,
      c.created_at,
      CASE 
        WHEN c.sla_deadline IS NOT NULL AND c.sla_deadline < NOW() THEN true 
        ELSE false 
      END AS is_sla_breached,
      u.name AS citizen_name
    FROM complaints c
    JOIN users u ON u.id = c.citizen_id
    LEFT JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN wards w ON w.id = c.ward_id
    WHERE c.assigned_officer_id = $1
      AND c.status NOT IN ('RESOLVED', 'CLOSED')
    ORDER BY 
      CASE WHEN c.status = 'ESCALATED' THEN 0 ELSE 1 END,
      c.sla_deadline ASC NULLS LAST,
      c.created_at DESC
    LIMIT 20;
  `;

  const complaintsRes = await pool.query(complaintsQuery, [officer.id]);

  return {
    officer,
    metrics,
    activeComplaints: complaintsRes.rows,
  };
}

/**
 * Retrieves department-wide overview, unassigned queue, and officer roster for a Department Head.
 *
 * @param {string} headUserId - User UUID of the department head.
 * @returns {Promise<object>} Head dashboard metrics, queues, and officer roster.
 */
async function getDepartmentHeadDashboardMetrics(headUserId) {
  const pool = getPool();

  // 1. Resolve department from head's officer record
  const headRes = await pool.query(`
    SELECT o.id, o.department_id, d.name AS department_name, d.code AS department_code
    FROM officers o
    JOIN departments d ON d.id = o.department_id
    WHERE o.user_id = $1;
  `, [headUserId]);

  if (headRes.rows.length === 0) {
    throw createError('Department Head profile not found.', 404, 'HEAD_PROFILE_NOT_FOUND');
  }

  const dept = headRes.rows[0];

  // 2. Department metrics aggregation
  const metricsQuery = `
    SELECT 
      COUNT(*)::INTEGER AS total_complaints,
      COUNT(*) FILTER (
        WHERE status IN ('SUBMITTED', 'VERIFICATION_REQUIRED', 'VERIFIED') 
          AND assigned_officer_id IS NULL
      )::INTEGER AS unassigned_queue,
      COUNT(*) FILTER (WHERE status = 'VERIFIED')::INTEGER AS verified,
      COUNT(*) FILTER (WHERE status = 'ASSIGNED')::INTEGER AS assigned,
      COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::INTEGER AS in_progress,
      COUNT(*) FILTER (WHERE status = 'ESCALATED')::INTEGER AS escalated,
      COUNT(*) FILTER (WHERE status = 'RESOLVED')::INTEGER AS resolved,
      COUNT(*) FILTER (WHERE status = 'CLOSED')::INTEGER AS closed,
      COUNT(*) FILTER (
        WHERE status NOT IN ('RESOLVED', 'CLOSED') 
          AND sla_deadline IS NOT NULL 
          AND sla_deadline < NOW()
      )::INTEGER AS sla_breached
    FROM complaints
    WHERE department_id = $1;
  `;

  const metricsRes = await pool.query(metricsQuery, [dept.department_id]);
  const metrics = metricsRes.rows[0] || {
    total_complaints: 0,
    unassigned_queue: 0,
    verified: 0,
    assigned: 0,
    in_progress: 0,
    escalated: 0,
    resolved: 0,
    closed: 0,
    sla_breached: 0,
  };

  // 3. Officer Roster with real-time workloads
  const officersQuery = `
    SELECT 
      o.id,
      o.user_id,
      u.name AS user_name,
      u.email AS user_email,
      u.phone AS user_phone,
      o.designation,
      o.badge_number,
      o.is_available,
      o.current_workload,
      COUNT(c.id) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_assigned_count
    FROM officers o
    JOIN users u ON u.id = o.user_id
    LEFT JOIN complaints c ON c.assigned_officer_id = o.id
    WHERE o.department_id = $1
    GROUP BY o.id, u.id
    ORDER BY o.is_available DESC, o.current_workload ASC, u.name ASC;
  `;

  const officersRes = await pool.query(officersQuery, [dept.department_id]);

  // 4. Unassigned queue items needing verification / officer assignment
  const unassignedQuery = `
    SELECT 
      c.id,
      c.title,
      c.description,
      c.category_id,
      cat.name AS category_name,
      c.ward_id,
      w.name AS ward_name,
      c.status,
      c.priority,
      c.severity,
      c.address,
      c.sla_deadline,
      c.created_at,
      u.name AS citizen_name
    FROM complaints c
    JOIN users u ON u.id = c.citizen_id
    LEFT JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN wards w ON w.id = c.ward_id
    WHERE c.department_id = $1
      AND c.status IN ('SUBMITTED', 'VERIFICATION_REQUIRED', 'VERIFIED')
      AND c.assigned_officer_id IS NULL
    ORDER BY 
      CASE c.priority 
        WHEN 'CRITICAL' THEN 1 
        WHEN 'HIGH' THEN 2 
        WHEN 'MEDIUM' THEN 3 
        ELSE 4 
      END,
      c.created_at ASC
    LIMIT 20;
  `;

  const unassignedRes = await pool.query(unassignedQuery, [dept.department_id]);

  return {
    department: {
      id: dept.department_id,
      name: dept.department_name,
      code: dept.department_code,
    },
    metrics,
    officers: officersRes.rows,
    unassignedQueue: unassignedRes.rows,
  };
}

module.exports = {
  getOfficerDashboardMetrics,
  getDepartmentHeadDashboardMetrics,
};
