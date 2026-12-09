/**
 * SahyogCity Backend — Analytics & Reporting Service
 *
 * Implements server-side SQL aggregation and KPI calculation for municipal governance:
 * - Real-time KPI aggregation (Total, Active, Resolved, Closed, Reopened, SLA Compliance, Avg Resolution Time)
 * - Multi-dimensional filtering (Date Range, Ward, Department, Category, Status, Priority, Severity)
 * - Granular breakdown views (Categories, Wards, Departments, Officers, Trends, SLA)
 * - Strict RBAC department scoping (Admin global; Department Head & Officer department-scoped; Citizen forbidden)
 *
 * ₹0 Cost Architecture backed exclusively by PostgreSQL 16 + PostGIS 3.4.
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'ANALYTICS_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Resolves officer record and department scope for staff users.
 *
 * @param {object} user - Authenticated user context { id, role }.
 * @returns {Promise<{ id: string, departmentId: string }|null>}
 */
async function resolveStaffOfficerContext(user) {
  if (user.role === 'admin') {
    return null;
  }

  const pool = getPool();
  const query = `
    SELECT id, department_id, designation, badge_number
    FROM officers
    WHERE user_id = $1;
  `;
  const res = await pool.query(query, [user.id]);

  if (res.rows.length === 0) {
    throw createError(
      'No officer record found for this account. Please contact an administrator.',
      404,
      'OFFICER_NOT_FOUND'
    );
  }

  return {
    id: res.rows[0].id,
    departmentId: res.rows[0].department_id,
  };
}

/**
 * Builds parameterized WHERE clauses for analytics SQL queries.
 *
 * @param {object} filters - Filter query parameters.
 * @param {object} user - Authenticated user context.
 * @param {string} [tableAlias='c'] - SQL alias for the complaints table.
 * @returns {Promise<{ whereClause: string, values: any[], appliedFilters: object }>}
 */
async function buildAnalyticsFilterClauses(filters = {}, user, tableAlias = 'c') {
  if (user.role === 'citizen') {
    throw createError('Citizens do not have access to municipal analytics.', 403, 'FORBIDDEN');
  }

  const conditions = [];
  const values = [];
  const appliedFilters = {};

  // 1. Enforce RBAC & Department Scoping
  if (user.role === 'department_head' || user.role === 'officer') {
    const staffCtx = await resolveStaffOfficerContext(user);
    const requestedDept = filters.department_id || filters.departmentId || filters.department;

    if (requestedDept && requestedDept !== staffCtx.departmentId) {
      throw createError(
        'You do not have permission to access analytics for another municipal department.',
        403,
        'DEPARTMENT_ACCESS_DENIED'
      );
    }

    values.push(staffCtx.departmentId);
    conditions.push(`${tableAlias}.department_id = $${values.length}`);
    appliedFilters.departmentId = staffCtx.departmentId;
    appliedFilters.isDepartmentScoped = true;
  } else if (user.role === 'admin') {
    const requestedDept = filters.department_id || filters.departmentId || filters.department;
    if (requestedDept) {
      values.push(requestedDept);
      conditions.push(`${tableAlias}.department_id = $${values.length}`);
      appliedFilters.departmentId = requestedDept;
    }
  }

  // 2. Date Range Filter
  const rawStart = filters.startDate || filters.fromDate || filters.from;
  const rawEnd = filters.endDate || filters.toDate || filters.to;

  if (rawStart) {
    const parsedStart = new Date(rawStart);
    if (!isNaN(parsedStart.getTime())) {
      values.push(parsedStart.toISOString());
      conditions.push(`${tableAlias}.created_at >= $${values.length}`);
      appliedFilters.startDate = parsedStart.toISOString();
    }
  }

  if (rawEnd) {
    let parsedEnd = new Date(rawEnd);
    // If date string without explicit time (length <= 10, e.g. "2026-09-23"), expand to end-of-day
    if (typeof rawEnd === 'string' && rawEnd.trim().length <= 10) {
      parsedEnd = new Date(`${rawEnd.trim()}T23:59:59.999Z`);
    }
    if (!isNaN(parsedEnd.getTime())) {
      values.push(parsedEnd.toISOString());
      conditions.push(`${tableAlias}.created_at <= $${values.length}`);
      appliedFilters.endDate = parsedEnd.toISOString();
    }
  }

  // 3. Ward Filter
  const targetWard = filters.ward_id || filters.wardId || filters.ward;
  if (targetWard) {
    values.push(targetWard);
    conditions.push(`${tableAlias}.ward_id = $${values.length}`);
    appliedFilters.wardId = targetWard;
  }

  // 4. Category Filter
  const targetCategory = filters.category_id || filters.categoryId || filters.category;
  if (targetCategory) {
    values.push(targetCategory);
    conditions.push(`${tableAlias}.category_id = $${values.length}`);
    appliedFilters.categoryId = targetCategory;
  }

  // 5. Status Filter
  if (filters.status) {
    const statuses = String(filters.status)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (statuses.length === 1) {
      values.push(statuses[0]);
      conditions.push(`${tableAlias}.status = $${values.length}`);
      appliedFilters.status = statuses[0];
    } else if (statuses.length > 1) {
      values.push(statuses);
      conditions.push(`${tableAlias}.status = ANY($${values.length}::VARCHAR[])`);
      appliedFilters.status = statuses;
    }
  }

  // 6. Priority Filter
  if (filters.priority) {
    const priorities = String(filters.priority)
      .split(',')
      .map((p) => p.trim().toUpperCase())
      .filter(Boolean);

    if (priorities.length === 1) {
      values.push(priorities[0]);
      conditions.push(`${tableAlias}.priority = $${values.length}`);
      appliedFilters.priority = priorities[0];
    } else if (priorities.length > 1) {
      values.push(priorities);
      conditions.push(`${tableAlias}.priority = ANY($${values.length}::VARCHAR[])`);
      appliedFilters.priority = priorities;
    }
  }

  // 7. Severity Filter
  if (filters.severity) {
    const severities = String(filters.severity)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (severities.length === 1) {
      values.push(severities[0]);
      conditions.push(`${tableAlias}.severity = $${values.length}`);
      appliedFilters.severity = severities[0];
    } else if (severities.length > 1) {
      values.push(severities);
      conditions.push(`${tableAlias}.severity = ANY($${values.length}::VARCHAR[])`);
      appliedFilters.severity = severities;
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return {
    whereClause,
    values,
    appliedFilters,
  };
}

/**
 * Retrieves core KPI metrics and high-level distributions.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} KPI overview and distributions.
 */
async function getAnalyticsOverview(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');

  // 1. KPI Aggregation Query
  const kpiQuery = `
    SELECT 
      COUNT(*)::INTEGER AS total_complaints,
      COUNT(*) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_complaints,
      COUNT(*) FILTER (WHERE c.status = 'RESOLVED')::INTEGER AS resolved_complaints,
      COUNT(*) FILTER (WHERE c.status = 'CLOSED')::INTEGER AS closed_complaints,
      COUNT(*) FILTER (WHERE c.status = 'REOPENED' OR c.reopen_count > 0)::INTEGER AS reopened_complaints,
      COALESCE(SUM(c.reopen_count), 0)::INTEGER AS total_reopen_events,
      
      -- Average resolution time in hours
      COALESCE(
        ROUND(
          AVG(EXTRACT(EPOCH FROM (c.resolved_at - c.created_at)) / 3600.0) 
          FILTER (WHERE c.resolved_at IS NOT NULL), 
          2
        ), 
        0.0
      )::FLOAT AS avg_resolution_time_hours,
      
      -- Resolution rate %
      CASE 
        WHEN COUNT(*) > 0 THEN 
          ROUND(
            (COUNT(*) FILTER (WHERE c.status IN ('RESOLVED', 'CLOSED'))::NUMERIC / COUNT(*)::NUMERIC) * 100.0, 
            2
          )::FLOAT
        ELSE 0.0 
      END AS resolution_rate_percent,
      
      -- SLA Tracking
      COUNT(*) FILTER (WHERE c.sla_deadline IS NOT NULL)::INTEGER AS total_sla_tracked,
      
      -- SLA Breached: currently open past deadline OR resolved after deadline
      COUNT(*) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS sla_breached_count,
      
      -- SLA Met: resolved within deadline
      COUNT(*) FILTER (
        WHERE c.sla_deadline IS NOT NULL 
          AND c.resolved_at IS NOT NULL 
          AND c.resolved_at <= c.sla_deadline
      )::INTEGER AS sla_met_count,
      
      -- Active SLA Breaches right now
      COUNT(*) FILTER (
        WHERE c.status NOT IN ('RESOLVED', 'CLOSED') 
          AND c.sla_deadline IS NOT NULL 
          AND c.sla_deadline < NOW()
      )::INTEGER AS active_sla_breaches,
      
      -- SLA Compliance Rate %
      CASE 
        WHEN COUNT(*) FILTER (
          WHERE c.sla_deadline IS NOT NULL AND (c.resolved_at IS NOT NULL OR c.sla_deadline < NOW())
        ) > 0 THEN
          ROUND(
            (COUNT(*) FILTER (
              WHERE c.sla_deadline IS NOT NULL AND c.resolved_at IS NOT NULL AND c.resolved_at <= c.sla_deadline
            )::NUMERIC / 
            COUNT(*) FILTER (
              WHERE c.sla_deadline IS NOT NULL AND (c.resolved_at IS NOT NULL OR c.sla_deadline < NOW())
            )::NUMERIC) * 100.0,
            2
          )::FLOAT
        ELSE 100.0
      END AS sla_compliance_rate_percent
    FROM complaints c
    ${whereClause};
  `;

  // 2. Citizen Satisfaction Query
  const satisfactionQuery = `
    SELECT 
      COALESCE(
        ROUND(
          AVG(cr.rating)::NUMERIC,
          2
        ),
        0.0
      )::FLOAT AS avg_citizen_rating,
      COUNT(cr.id) FILTER (WHERE cr.is_satisfied = TRUE)::INTEGER AS satisfied_reviews_count,
      COUNT(cr.id) FILTER (WHERE cr.is_satisfied = FALSE)::INTEGER AS unsatisfied_reviews_count,
      COUNT(cr.id)::INTEGER AS total_citizen_reviews
    FROM complaints c
    JOIN citizen_reviews cr ON cr.complaint_id = c.id
    ${whereClause};
  `;

  // 3. Status Breakdown Query
  const statusQuery = `
    SELECT 
      c.status,
      COUNT(*)::INTEGER AS count,
      ROUND((COUNT(*)::NUMERIC / NULLIF(SUM(COUNT(*)) OVER(), 0) * 100.0), 2)::FLOAT AS percentage
    FROM complaints c
    ${whereClause}
    GROUP BY c.status
    ORDER BY count DESC;
  `;

  // 4. Priority Breakdown Query
  const priorityQuery = `
    SELECT 
      c.priority,
      COUNT(*)::INTEGER AS count,
      ROUND((COUNT(*)::NUMERIC / NULLIF(SUM(COUNT(*)) OVER(), 0) * 100.0), 2)::FLOAT AS percentage
    FROM complaints c
    ${whereClause}
    GROUP BY c.priority
    ORDER BY 
      CASE c.priority 
        WHEN 'CRITICAL' THEN 1 
        WHEN 'HIGH' THEN 2 
        WHEN 'MEDIUM' THEN 3 
        ELSE 4 
      END;
  `;

  // 5. Severity Breakdown Query
  const severityQuery = `
    SELECT 
      c.severity,
      COUNT(*)::INTEGER AS count,
      ROUND((COUNT(*)::NUMERIC / NULLIF(SUM(COUNT(*)) OVER(), 0) * 100.0), 2)::FLOAT AS percentage
    FROM complaints c
    ${whereClause}
    GROUP BY c.severity
    ORDER BY 
      CASE c.severity 
        WHEN 'CRITICAL' THEN 1 
        WHEN 'HIGH' THEN 2 
        WHEN 'MEDIUM' THEN 3 
        ELSE 4 
      END;
  `;

  const [kpiRes, satRes, statusRes, priorityRes, severityRes] = await Promise.all([
    pool.query(kpiQuery, values),
    pool.query(satisfactionQuery, values),
    pool.query(statusQuery, values),
    pool.query(priorityQuery, values),
    pool.query(severityQuery, values),
  ]);

  const kpis = kpiRes.rows[0] || {
    total_complaints: 0,
    active_complaints: 0,
    resolved_complaints: 0,
    closed_complaints: 0,
    reopened_complaints: 0,
    total_reopen_events: 0,
    avg_resolution_time_hours: 0,
    resolution_rate_percent: 0,
    total_sla_tracked: 0,
    sla_breached_count: 0,
    sla_met_count: 0,
    active_sla_breaches: 0,
    sla_compliance_rate_percent: 100.0,
  };

  const satisfaction = satRes.rows[0] || {
    avg_citizen_rating: 0,
    satisfied_reviews_count: 0,
    unsatisfied_reviews_count: 0,
    total_citizen_reviews: 0,
  };

  return {
    filters: appliedFilters,
    kpis: {
      totalComplaints: kpis.total_complaints,
      activeComplaints: kpis.active_complaints,
      resolvedComplaints: kpis.resolved_complaints,
      closedComplaints: kpis.closed_complaints,
      reopenedComplaints: kpis.reopened_complaints,
      totalReopenEvents: kpis.total_reopen_events,
      avgResolutionTimeHours: kpis.avg_resolution_time_hours,
      resolutionRatePercent: kpis.resolution_rate_percent,
      totalSlaTracked: kpis.total_sla_tracked,
      slaBreachedCount: kpis.sla_breached_count,
      slaMetCount: kpis.sla_met_count,
      activeSlaBreaches: kpis.active_sla_breaches,
      slaComplianceRatePercent: kpis.sla_compliance_rate_percent,
      avgCitizenRating: satisfaction.avg_citizen_rating,
      satisfiedReviewsCount: satisfaction.satisfied_reviews_count,
      unsatisfiedReviewsCount: satisfaction.unsatisfied_reviews_count,
      totalCitizenReviews: satisfaction.total_citizen_reviews,
    },
    byStatus: statusRes.rows,
    byPriority: priorityRes.rows,
    bySeverity: severityRes.rows,
  };
}

/**
 * Retrieves category distribution and performance metrics.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Category analytics.
 */
async function getCategoryAnalytics(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');

  const query = `
    SELECT 
      cat.id AS category_id,
      COALESCE(cat.name, 'Uncategorized') AS category_name,
      cat.code AS category_code,
      COUNT(c.id)::INTEGER AS total_complaints,
      COUNT(c.id) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'RESOLVED')::INTEGER AS resolved_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'CLOSED')::INTEGER AS closed_complaints,
      COUNT(c.id) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS sla_breached,
      COALESCE(
        ROUND(
          AVG(EXTRACT(EPOCH FROM (c.resolved_at - c.created_at)) / 3600.0) 
          FILTER (WHERE c.resolved_at IS NOT NULL), 
          2
        ), 
        0.0
      )::FLOAT AS avg_resolution_time_hours,
      ROUND(
        (COUNT(c.id)::NUMERIC / NULLIF(SUM(COUNT(c.id)) OVER(), 0) * 100.0),
        2
      )::FLOAT AS percentage
    FROM complaints c
    LEFT JOIN categories cat ON cat.id = c.category_id
    ${whereClause}
    GROUP BY cat.id, cat.name, cat.code
    ORDER BY total_complaints DESC, cat.name ASC;
  `;

  const res = await pool.query(query, values);
  return {
    filters: appliedFilters,
    categories: res.rows,
  };
}

/**
 * Retrieves ward distribution and spatial metrics.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Ward analytics.
 */
async function getWardAnalytics(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');

  const query = `
    SELECT 
      w.id AS ward_id,
      COALESCE(w.ward_number, 'N/A') AS ward_number,
      COALESCE(w.name, 'Unassigned Ward') AS ward_name,
      COUNT(c.id)::INTEGER AS total_complaints,
      COUNT(c.id) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'RESOLVED')::INTEGER AS resolved_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'CLOSED')::INTEGER AS closed_complaints,
      COUNT(c.id) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS sla_breached,
      ROUND(
        (COUNT(c.id)::NUMERIC / NULLIF(SUM(COUNT(c.id)) OVER(), 0) * 100.0),
        2
      )::FLOAT AS percentage
    FROM complaints c
    LEFT JOIN wards w ON w.id = c.ward_id
    ${whereClause}
    GROUP BY w.id, w.ward_number, w.name
    ORDER BY total_complaints DESC, w.ward_number ASC;
  `;

  const res = await pool.query(query, values);
  return {
    filters: appliedFilters,
    wards: res.rows,
  };
}

/**
 * Retrieves department workload and performance breakdown.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Department analytics.
 */
async function getDepartmentAnalytics(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');

  const query = `
    SELECT 
      d.id AS department_id,
      COALESCE(d.name, 'Unassigned Department') AS department_name,
      d.code AS department_code,
      COUNT(c.id)::INTEGER AS total_complaints,
      COUNT(c.id) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_complaints,
      COUNT(c.id) FILTER (WHERE c.status IN ('SUBMITTED', 'VERIFICATION_REQUIRED'))::INTEGER AS unverified_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'VERIFIED')::INTEGER AS verified_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'ASSIGNED')::INTEGER AS assigned_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'IN_PROGRESS')::INTEGER AS in_progress_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'RESOLVED')::INTEGER AS resolved_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'CLOSED')::INTEGER AS closed_complaints,
      COUNT(c.id) FILTER (WHERE c.status = 'ESCALATED')::INTEGER AS escalated_complaints,
      COUNT(c.id) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS sla_breached,
      COALESCE(
        ROUND(
          AVG(EXTRACT(EPOCH FROM (c.resolved_at - c.created_at)) / 3600.0) 
          FILTER (WHERE c.resolved_at IS NOT NULL), 
          2
        ), 
        0.0
      )::FLOAT AS avg_resolution_time_hours,
      CASE 
        WHEN COUNT(c.id) > 0 THEN 
          ROUND(
            (COUNT(c.id) FILTER (WHERE c.status IN ('RESOLVED', 'CLOSED'))::NUMERIC / COUNT(c.id)::NUMERIC) * 100.0, 
            2
          )::FLOAT
        ELSE 0.0 
      END AS resolution_rate_percent
    FROM complaints c
    LEFT JOIN departments d ON d.id = c.department_id
    ${whereClause}
    GROUP BY d.id, d.name, d.code
    ORDER BY total_complaints DESC, d.name ASC;
  `;

  const res = await pool.query(query, values);
  return {
    filters: appliedFilters,
    departments: res.rows,
  };
}

/**
 * Retrieves officer workload roster and resolution efficiency metrics.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Officer workload analytics.
 */
async function getOfficerAnalytics(filters, user) {
  const pool = getPool();
  let deptCondition = '';
  const values = [];

  // Scoping check for department head / officer
  if (user.role === 'department_head' || user.role === 'officer') {
    const staffCtx = await resolveStaffOfficerContext(user);
    const requestedDept = filters.department_id || filters.departmentId || filters.department;

    if (requestedDept && requestedDept !== staffCtx.departmentId) {
      throw createError(
        'You do not have permission to access analytics for another municipal department.',
        403,
        'DEPARTMENT_ACCESS_DENIED'
      );
    }
    values.push(staffCtx.departmentId);
    deptCondition = `WHERE o.department_id = $${values.length}`;
  } else if (user.role === 'admin') {
    const requestedDept = filters.department_id || filters.departmentId || filters.department;
    if (requestedDept) {
      values.push(requestedDept);
      deptCondition = `WHERE o.department_id = $${values.length}`;
    }
  }

  const query = `
    SELECT 
      o.id AS officer_id,
      o.user_id,
      u.name AS officer_name,
      u.email AS officer_email,
      o.badge_number,
      o.designation,
      d.id AS department_id,
      d.name AS department_name,
      o.is_available,
      o.current_workload,
      COUNT(c.id)::INTEGER AS total_assigned_all_time,
      COUNT(c.id) FILTER (WHERE c.status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active_assigned_count,
      COUNT(c.id) FILTER (WHERE c.status = 'IN_PROGRESS')::INTEGER AS in_progress_count,
      COUNT(c.id) FILTER (WHERE c.status = 'RESOLVED')::INTEGER AS resolved_count,
      COUNT(c.id) FILTER (WHERE c.status = 'CLOSED')::INTEGER AS closed_count,
      COUNT(c.id) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS sla_breached_count,
      COALESCE(
        ROUND(
          AVG(EXTRACT(EPOCH FROM (c.resolved_at - c.created_at)) / 3600.0) 
          FILTER (WHERE c.resolved_at IS NOT NULL), 
          2
        ), 
        0.0
      )::FLOAT AS avg_resolution_time_hours
    FROM officers o
    JOIN users u ON u.id = o.user_id
    JOIN departments d ON d.id = o.department_id
    LEFT JOIN complaints c ON c.assigned_officer_id = o.id
    ${deptCondition}
    GROUP BY o.id, u.id, d.id
    ORDER BY active_assigned_count DESC, o.current_workload DESC, u.name ASC;
  `;

  const res = await pool.query(query, values);
  return {
    officers: res.rows,
  };
}

/**
 * Retrieves time-series trend analytics.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Trends analytics.
 */
async function getTrendsAnalytics(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');
  const validIntervals = ['day', 'week', 'month', 'year'];
  const interval = validIntervals.includes(String(filters.interval).toLowerCase())
    ? String(filters.interval).toLowerCase()
    : 'day';

  const query = `
    SELECT 
      TO_CHAR(DATE_TRUNC('${interval}', c.created_at), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS period,
      COUNT(*)::INTEGER AS complaints_created,
      COUNT(*) FILTER (WHERE c.status IN ('RESOLVED', 'CLOSED'))::INTEGER AS complaints_resolved,
      COUNT(*) FILTER (WHERE c.status = 'ESCALATED')::INTEGER AS complaints_escalated
    FROM complaints c
    ${whereClause}
    GROUP BY DATE_TRUNC('${interval}', c.created_at)
    ORDER BY DATE_TRUNC('${interval}', c.created_at) ASC;
  `;

  const res = await pool.query(query, values);
  return {
    filters: { ...appliedFilters, interval },
    trends: res.rows,
  };
}

/**
 * Retrieves dedicated SLA compliance analysis.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} SLA analytics.
 */
async function getSlaAnalytics(filters, user) {
  const pool = getPool();
  const { whereClause, values, appliedFilters } = await buildAnalyticsFilterClauses(filters, user, 'c');

  const query = `
    SELECT 
      COUNT(*) FILTER (WHERE c.sla_deadline IS NOT NULL)::INTEGER AS total_sla_tracked,
      COUNT(*) FILTER (
        WHERE c.sla_deadline IS NOT NULL 
          AND c.resolved_at IS NOT NULL 
          AND c.resolved_at <= c.sla_deadline
      )::INTEGER AS sla_met_count,
      COUNT(*) FILTER (
        WHERE c.sla_deadline IS NOT NULL AND (
          (c.status NOT IN ('RESOLVED', 'CLOSED') AND c.sla_deadline < NOW()) OR
          (c.resolved_at IS NOT NULL AND c.resolved_at > c.sla_deadline)
        )
      )::INTEGER AS total_sla_breached,
      COUNT(*) FILTER (
        WHERE c.status NOT IN ('RESOLVED', 'CLOSED') 
          AND c.sla_deadline IS NOT NULL 
          AND c.sla_deadline < NOW()
      )::INTEGER AS active_sla_breaches,
      COUNT(*) FILTER (
        WHERE c.resolved_at IS NOT NULL 
          AND c.sla_deadline IS NOT NULL 
          AND c.resolved_at > c.sla_deadline
      )::INTEGER AS resolved_late_breaches,
      CASE 
        WHEN COUNT(*) FILTER (
          WHERE c.sla_deadline IS NOT NULL AND (c.resolved_at IS NOT NULL OR c.sla_deadline < NOW())
        ) > 0 THEN
          ROUND(
            (COUNT(*) FILTER (
              WHERE c.sla_deadline IS NOT NULL AND c.resolved_at IS NOT NULL AND c.resolved_at <= c.sla_deadline
            )::NUMERIC / 
            COUNT(*) FILTER (
              WHERE c.sla_deadline IS NOT NULL AND (c.resolved_at IS NOT NULL OR c.sla_deadline < NOW())
            )::NUMERIC) * 100.0,
            2
          )::FLOAT
        ELSE 100.0
      END AS sla_compliance_rate_percent
    FROM complaints c
    ${whereClause};
  `;

  const res = await pool.query(query, values);
  return {
    filters: appliedFilters,
    sla: res.rows[0] || {
      total_sla_tracked: 0,
      sla_met_count: 0,
      total_sla_breached: 0,
      active_sla_breaches: 0,
      resolved_late_breaches: 0,
      sla_compliance_rate_percent: 100.0,
    },
  };
}

/**
 * Retrieves comprehensive analytics summary combining KPIs, distributions, and top breakdowns.
 *
 * @param {object} filters - Filter parameters.
 * @param {object} user - Authenticated user context.
 * @returns {Promise<object>} Consolidated summary analytics payload.
 */
async function getConsolidatedAnalytics(filters, user) {
  const [overview, categories, wards, departments, trends] = await Promise.all([
    getAnalyticsOverview(filters, user),
    getCategoryAnalytics(filters, user),
    getWardAnalytics(filters, user),
    getDepartmentAnalytics(filters, user),
    getTrendsAnalytics(filters, user),
  ]);

  return {
    filters: overview.filters,
    kpis: overview.kpis,
    byStatus: overview.byStatus,
    byPriority: overview.byPriority,
    bySeverity: overview.bySeverity,
    byCategory: categories.categories,
    byWard: wards.wards,
    byDepartment: departments.departments,
    trends: trends.trends,
  };
}

module.exports = {
  getAnalyticsOverview,
  getCategoryAnalytics,
  getWardAnalytics,
  getDepartmentAnalytics,
  getOfficerAnalytics,
  getTrendsAnalytics,
  getSlaAnalytics,
  getConsolidatedAnalytics,
  buildAnalyticsFilterClauses,
};
