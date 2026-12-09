/**
 * SahyogCity Backend — Complaint Service
 *
 * Implements business logic and data-access for civic complaints and status history:
 * - Complaint creation with PostGIS point mapping and auto-ward detection
 * - Access-controlled complaint listing (citizen-scoped, officer/head department-scoped, admin global)
 * - Single complaint lookup with joins and ownership authorization
 * - Audit status history logging and retrieval
 * - Controlled complaint updates with lifecycle state protection
 * - Citizen dashboard aggregation metrics
 *
 * All queries are strictly parameterized for PostgreSQL and SQL injection safe.
 */

'use strict';

const { getPool } = require('../config/database');
const emitter = require('../realtime/emitter');
const aiJobQueueService = require('./aiJobQueueService');

function createError(message, statusCode = 400, code = 'COMPLAINT_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Standard SELECT projection for complaint records with joined details.
 */
const COMPLAINT_SELECT_FIELDS = `
  c.id,
  c.citizen_id,
  u.name AS citizen_name,
  u.email AS citizen_email,
  u.phone AS citizen_phone,
  c.category_id,
  cat.name AS category_name,
  cat.code AS category_code,
  c.ward_id,
  w.name AS ward_name,
  w.ward_number,
  c.department_id,
  d.name AS department_name,
  d.code AS department_code,
  c.assigned_officer_id,
  off_u.name AS assigned_officer_name,
  off.badge_number AS assigned_officer_badge,
  off.designation AS assigned_officer_designation,
  c.title,
  c.description,
  c.address,
  CASE 
    WHEN c.location IS NOT NULL THEN ST_Y(c.location)
    ELSE NULL
  END AS latitude,
  CASE 
    WHEN c.location IS NOT NULL THEN ST_X(c.location)
    ELSE NULL
  END AS longitude,
  c.status,
  c.priority,
  c.severity,
  c.sla_deadline,
  c.resolved_at,
  c.closed_at,
  c.reopened_at,
  c.reopen_count,
  c.created_at,
  c.updated_at
`;

const COMPLAINT_JOINS = `
  FROM complaints c
  JOIN users u ON u.id = c.citizen_id
  LEFT JOIN categories cat ON cat.id = c.category_id
  LEFT JOIN wards w ON w.id = c.ward_id
  LEFT JOIN departments d ON d.id = c.department_id
  LEFT JOIN officers off ON off.id = c.assigned_officer_id
  LEFT JOIN users off_u ON off_u.id = off.user_id
`;

/**
 * Creates a new complaint.
 *
 * @param {string} citizenId - ID of the citizen submitting the complaint.
 * @param {object} data - Complaint payload.
 * @returns {Promise<object>} Created complaint record.
 */
async function createComplaint(citizenId, data) {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Verify citizen exists and is active
    const userRes = await client.query(
      'SELECT id, is_active FROM users WHERE id = $1;',
      [citizenId]
    );
    if (userRes.rows.length === 0) {
      throw createError('Citizen user not found.', 404, 'USER_NOT_FOUND');
    }
    if (!userRes.rows[0].is_active) {
      throw createError('User account is deactivated.', 403, 'ACCOUNT_DEACTIVATED');
    }

    let finalWardId = data.ward_id || null;
    let finalDepartmentId = data.department_id || null;

    // 2. Validate category if provided, and check default department
    if (data.category_id) {
      const catRes = await client.query(
        'SELECT id, department_id, is_active FROM categories WHERE id = $1;',
        [data.category_id]
      );
      if (catRes.rows.length === 0) {
        throw createError('Specified category does not exist.', 404, 'CATEGORY_NOT_FOUND');
      }
      if (!catRes.rows[0].is_active) {
        throw createError('Specified category is inactive.', 400, 'CATEGORY_INACTIVE');
      }
      if (!finalDepartmentId && catRes.rows[0].department_id) {
        finalDepartmentId = catRes.rows[0].department_id;
      }
    }

    // 3. Validate ward if provided, or auto-detect from coordinates using PostGIS
    if (finalWardId) {
      const wardRes = await client.query(
        'SELECT id, is_active FROM wards WHERE id = $1;',
        [finalWardId]
      );
      if (wardRes.rows.length === 0) {
        throw createError('Specified ward does not exist.', 404, 'WARD_NOT_FOUND');
      }
    } else if (data.latitude !== undefined && data.longitude !== undefined) {
      // Auto-detect ward using ST_Covers
      const autoWardRes = await client.query(`
        SELECT id 
        FROM wards 
        WHERE ST_Covers(boundary, ST_SetSRID(ST_MakePoint($1, $2), 4326))
          AND is_active = true
        LIMIT 1;
      `, [data.longitude, data.latitude]);

      if (autoWardRes.rows.length > 0) {
        finalWardId = autoWardRes.rows[0].id;
      }
    }

    // 4. Insert complaint record
    const hasLocation = data.latitude !== undefined && data.longitude !== undefined;
    const insertQuery = `
      INSERT INTO complaints (
        citizen_id,
        category_id,
        ward_id,
        department_id,
        title,
        description,
        location,
        address,
        status,
        priority,
        severity
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        ${hasLocation ? 'ST_SetSRID(ST_MakePoint($7, $8), 4326)' : 'NULL'},
        ${hasLocation ? '$9' : '$7'},
        'SUBMITTED',
        ${hasLocation ? '$10' : '$8'},
        ${hasLocation ? '$11' : '$9'}
      )
      RETURNING id;
    `;

    const insertValues = [
      citizenId,
      data.category_id || null,
      finalWardId,
      finalDepartmentId,
      data.title,
      data.description,
    ];

    if (hasLocation) {
      insertValues.push(data.longitude, data.latitude);
    }
    insertValues.push(data.address || null);
    insertValues.push(data.priority || 'MEDIUM');
    insertValues.push(data.severity || 'MEDIUM');

    const insertRes = await client.query(insertQuery, insertValues);
    const newComplaintId = insertRes.rows[0].id;

    // 5. Insert initial status history record
    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id,
        changed_by,
        from_status,
        to_status,
        remarks,
        metadata
      ) VALUES ($1, $2, NULL, 'SUBMITTED', 'Complaint submitted by citizen', $3);
    `, [newComplaintId, citizenId, JSON.stringify({ source: 'api' })]);

    await client.query('COMMIT');

    // 6. Fetch complete created record
    const createdComplaint = await getComplaintById(newComplaintId, { id: citizenId, role: 'citizen' });

    // 7. Post-commit authorized realtime emission (Failure-isolated)
    try {
      emitter.emitComplaintStatusChange({
        complaintId: newComplaintId,
        citizenId,
        departmentId: finalDepartmentId,
        assignedOfficerUserId: null,
        previousStatus: null,
        newStatus: 'SUBMITTED',
        title: data.title,
        changedBy: citizenId,
        remarks: 'Complaint submitted by citizen',
        metadata: { source: 'api' },
      });
    } catch (emitErr) {
      console.error('[complaintService] Failed to emit realtime status change:', emitErr.message);
    }

    // 8. Post-commit Asynchronous AI Job Enqueue (Non-blocking & failure-isolated)
    try {
      aiJobQueueService.enqueueComplaintAIJob(newComplaintId, citizenId).catch((qErr) => {
        console.error(`[complaintService] Background enqueue AI job failed for complaint ${newComplaintId}:`, qErr.message);
      });
    } catch (qErr) {
      console.error(`[complaintService] Failed to dispatch AI enqueue for complaint ${newComplaintId}:`, qErr.message);
    }

    return createdComplaint;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Lists complaints with role-based scoping and filtering.
 *
 * @param {object} user - Authenticated user context { id, role }.
 * @param {object} query - Query filter parameters.
 * @returns {Promise<object>} Paginated complaints result.
 */
async function listComplaints(user, query = {}) {
  const pool = getPool();
  const {
    page = 1,
    limit = 20,
    status,
    priority,
    severity,
    category_id,
    ward_id,
    department_id,
    search,
    date_from,
    date_to,
  } = query;

  const conditions = [];
  const values = [];

  // 1. Enforce Role-Based Scoping
  if (user.role === 'citizen') {
    values.push(user.id);
    conditions.push(`c.citizen_id = $${values.length}`);
  } else if (user.role === 'officer') {
    // Lookup officer's department and ID
    const offRes = await pool.query(
      'SELECT id, department_id FROM officers WHERE user_id = $1;',
      [user.id]
    );
    if (offRes.rows.length === 0) {
      // Officer record not provisioned yet; return empty
      return {
        total: 0,
        page,
        limit,
        totalPages: 0,
        complaints: [],
      };
    }
    const officer = offRes.rows[0];
    values.push(officer.id, officer.department_id);
    conditions.push(`(c.assigned_officer_id = $${values.length - 1} OR c.department_id = $${values.length})`);
  } else if (user.role === 'department_head') {
    // Lookup head's department
    const headRes = await pool.query(
      'SELECT department_id FROM officers WHERE user_id = $1;',
      [user.id]
    );
    if (headRes.rows.length === 0) {
      return {
        total: 0,
        page,
        limit,
        totalPages: 0,
        complaints: [],
      };
    }
    const departmentId = headRes.rows[0].department_id;
    values.push(departmentId);
    conditions.push(`c.department_id = $${values.length}`);
  }
  // Admin has global scope; no default scoping filter added

  // 2. Query filters
  if (status) {
    values.push(status);
    conditions.push(`c.status = $${values.length}`);
  }

  if (priority) {
    values.push(priority);
    conditions.push(`c.priority = $${values.length}`);
  }

  if (severity) {
    values.push(severity);
    conditions.push(`c.severity = $${values.length}`);
  }

  if (category_id) {
    values.push(category_id);
    conditions.push(`c.category_id = $${values.length}`);
  }

  if (ward_id) {
    values.push(ward_id);
    conditions.push(`c.ward_id = $${values.length}`);
  }

  if (department_id) {
    if (user.role === 'admin') {
      values.push(department_id);
      conditions.push(`c.department_id = $${values.length}`);
    }
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(c.title ILIKE $${values.length} OR c.description ILIKE $${values.length} OR c.address ILIKE $${values.length})`);
  }

  if (date_from) {
    values.push(date_from);
    conditions.push(`c.created_at >= $${values.length}`);
  }

  if (date_to) {
    values.push(date_to);
    conditions.push(`c.created_at <= $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 3. Count total matching rows
  const countQuery = `
    SELECT COUNT(*)::INTEGER AS total
    FROM complaints c
    ${whereClause};
  `;
  const countRes = await pool.query(countQuery, values);
  const total = countRes.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / limit);
  const offset = (page - 1) * limit;

  // 4. Fetch page of results
  values.push(limit, offset);
  const dataQuery = `
    SELECT ${COMPLAINT_SELECT_FIELDS}
    ${COMPLAINT_JOINS}
    ${whereClause}
    ORDER BY c.created_at DESC
    LIMIT $${values.length - 1} OFFSET $${values.length};
  `;

  const dataRes = await pool.query(dataQuery, values);

  return {
    total,
    page,
    limit,
    totalPages,
    complaints: dataRes.rows,
  };
}

/**
 * Retrieves a single complaint by UUID, verifying authorization.
 *
 * @param {string} id - Complaint UUID.
 * @param {object} user - Authenticated user { id, role }.
 * @returns {Promise<object>} Complete complaint record.
 */
async function getComplaintById(id, user) {
  const pool = getPool();

  const query = `
    SELECT ${COMPLAINT_SELECT_FIELDS}
    ${COMPLAINT_JOINS}
    WHERE c.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('Complaint not found.', 404, 'COMPLAINT_NOT_FOUND');
  }

  const complaint = result.rows[0];

  // Enforce Authorization:
  if (user.role === 'admin') {
    return complaint;
  }

  if (user.role === 'citizen') {
    if (complaint.citizen_id !== user.id) {
      throw createError('You do not have permission to view this complaint.', 403, 'FORBIDDEN');
    }
    return complaint;
  }

  if (user.role === 'officer' || user.role === 'department_head') {
    const offRes = await pool.query(
      'SELECT id, department_id FROM officers WHERE user_id = $1;',
      [user.id]
    );

    if (offRes.rows.length === 0) {
      throw createError('Officer profile not found.', 403, 'FORBIDDEN');
    }

    const officer = offRes.rows[0];
    const isAssigned = complaint.assigned_officer_id === officer.id;
    const isSameDept = complaint.department_id && complaint.department_id === officer.department_id;

    if (!isAssigned && !isSameDept) {
      throw createError('You cannot view complaints outside your assigned department.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }

    return complaint;
  }

  throw createError('Unauthorized access.', 403, 'FORBIDDEN');
}

/**
 * Retrieves status transition history for a complaint.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user { id, role }.
 * @returns {Promise<Array>} Chronological list of status transition entries.
 */
async function getComplaintHistory(complaintId, user) {
  // First ensure caller is authorized to view the complaint
  await getComplaintById(complaintId, user);

  const pool = getPool();
  const query = `
    SELECT 
      h.id,
      h.complaint_id,
      h.changed_by,
      u.name AS changed_by_name,
      u.role_id AS changed_by_role,
      h.from_status,
      h.to_status,
      h.remarks,
      h.metadata,
      h.created_at
    FROM complaint_status_history h
    LEFT JOIN users u ON u.id = h.changed_by
    WHERE h.complaint_id = $1
    ORDER BY h.created_at ASC;
  `;

  const result = await pool.query(query, [complaintId]);
  return result.rows;
}

/**
 * Updates a complaint's details (Citizen or Admin).
 * Citizens can only update complaints while in DRAFT or SUBMITTED status.
 *
 * @param {string} id - Complaint UUID.
 * @param {object} user - Authenticated user { id, role }.
 * @param {object} data - Update fields.
 * @returns {Promise<object>} Updated complaint record.
 */
async function updateComplaint(id, user, data) {
  const complaint = await getComplaintById(id, user);

  // If citizen, verify status allows editing
  if (user.role === 'citizen') {
    if (!['DRAFT', 'SUBMITTED', 'VERIFICATION_REQUIRED'].includes(complaint.status)) {
      throw createError(
        `Complaints cannot be edited once under processing (Current status: ${complaint.status}).`,
        400,
        'COMPLAINT_LOCKED'
      );
    }
  } else if (user.role !== 'admin') {
    throw createError('Only the submitting citizen or an administrator can update complaint details.', 403, 'FORBIDDEN');
  }

  const pool = getPool();
  const updates = [];
  const values = [id];

  if (data.title !== undefined) {
    values.push(data.title);
    updates.push(`title = $${values.length}`);
  }

  if (data.description !== undefined) {
    values.push(data.description);
    updates.push(`description = $${values.length}`);
  }

  if (data.category_id !== undefined) {
    values.push(data.category_id || null);
    updates.push(`category_id = $${values.length}`);
  }

  if (data.ward_id !== undefined) {
    values.push(data.ward_id || null);
    updates.push(`ward_id = $${values.length}`);
  }

  if (data.address !== undefined) {
    values.push(data.address || null);
    updates.push(`address = $${values.length}`);
  }

  if (data.priority !== undefined && user.role === 'admin') {
    values.push(data.priority);
    updates.push(`priority = $${values.length}`);
  }

  if (data.severity !== undefined && user.role === 'admin') {
    values.push(data.severity);
    updates.push(`severity = $${values.length}`);
  }

  if (data.latitude !== undefined && data.longitude !== undefined) {
    values.push(data.longitude, data.latitude);
    updates.push(`location = ST_SetSRID(ST_MakePoint($${values.length - 1}, $${values.length}), 4326)`);
  }

  if (updates.length === 0) {
    return complaint;
  }

  const query = `
    UPDATE complaints
    SET ${updates.join(', ')}
    WHERE id = $1;
  `;

  await pool.query(query, values);

  return await getComplaintById(id, user);
}

/**
 * Returns dashboard metrics for an authenticated citizen.
 *
 * @param {string} citizenId - User UUID.
 * @returns {Promise<object>} Summary statistics.
 */
async function getCitizenStats(citizenId) {
  const pool = getPool();

  const query = `
    SELECT 
      COUNT(*)::INTEGER AS total,
      COUNT(*) FILTER (WHERE status NOT IN ('RESOLVED', 'CLOSED'))::INTEGER AS active,
      COUNT(*) FILTER (WHERE status = 'RESOLVED')::INTEGER AS resolved,
      COUNT(*) FILTER (WHERE status = 'CLOSED')::INTEGER AS closed,
      COUNT(*) FILTER (WHERE status = 'SUBMITTED')::INTEGER AS submitted,
      COUNT(*) FILTER (WHERE status = 'IN_PROGRESS')::INTEGER AS in_progress
    FROM complaints
    WHERE citizen_id = $1;
  `;

  const result = await pool.query(query, [citizenId]);
  return result.rows[0] || {
    total: 0,
    active: 0,
    resolved: 0,
    closed: 0,
    submitted: 0,
    in_progress: 0,
  };
}

/**
 * Searches for complaints within a specified radius (in meters) of a GPS coordinate.
 * Uses PostGIS ST_DWithin and ST_Distance on geography representations.
 *
 * @param {object} params
 * @param {number} params.latitude - Center latitude.
 * @param {number} params.longitude - Center longitude.
 * @param {number} [params.radius=1000] - Search radius in meters.
 * @param {number} [params.limit=20] - Maximum records to return.
 * @param {string} [params.categoryId] - Optional category UUID filter.
 * @param {string} [params.status] - Optional status filter.
 * @param {object} params.user - Authenticated caller { id, role }.
 * @returns {Promise<object>} Result containing complaints array, count, and center.
 */
async function findNearbyComplaints({
  latitude,
  longitude,
  radius = 1000,
  limit = 20,
  categoryId = null,
  status = null,
  user,
}) {
  const pool = getPool();
  const conditions = [
    'c.location IS NOT NULL',
    `ST_DWithin(c.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)`,
  ];
  const values = [longitude, latitude, radius];

  if (categoryId) {
    values.push(categoryId);
    conditions.push(`c.category_id = $${values.length}`);
  }

  if (status) {
    values.push(status);
    conditions.push(`c.status = $${values.length}`);
  }

  const callerRole = user?.role || 'citizen';
  const callerId = user?.id || '00000000-0000-0000-0000-000000000000';
  values.push(callerRole, callerId);
  const roleIdx = values.length - 1;
  const idIdx = values.length;

  values.push(limit);
  const limitIdx = values.length;

  const query = `
    SELECT 
      c.id,
      c.title,
      c.description,
      c.category_id,
      cat.name AS category_name,
      cat.code AS category_code,
      c.ward_id,
      w.name AS ward_name,
      w.ward_number,
      c.department_id,
      d.name AS department_name,
      c.status,
      c.priority,
      c.severity,
      ST_Y(c.location) AS latitude,
      ST_X(c.location) AS longitude,
      c.address,
      c.created_at,
      c.updated_at,
      ROUND(ST_Distance(c.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::numeric, 2) AS distance_meters,
      CASE 
        WHEN $${roleIdx} IN ('admin', 'department_head', 'officer') OR c.citizen_id = $${idIdx} THEN u.name 
        ELSE CONCAT(SUBSTRING(u.name FROM 1 FOR 1), '***')
      END AS citizen_name,
      CASE 
        WHEN $${roleIdx} IN ('admin', 'department_head', 'officer') OR c.citizen_id = $${idIdx} THEN u.email 
        ELSE NULL
      END AS citizen_email,
      CASE 
        WHEN $${roleIdx} IN ('admin', 'department_head', 'officer') OR c.citizen_id = $${idIdx} THEN u.phone 
        ELSE NULL
      END AS citizen_phone
    FROM complaints c
    JOIN users u ON u.id = c.citizen_id
    LEFT JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN wards w ON w.id = c.ward_id
    LEFT JOIN departments d ON d.id = c.department_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY distance_meters ASC
    LIMIT $${limitIdx};
  `;

  const result = await pool.query(query, values);

  return {
    center: {
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
    },
    radius_meters: parseFloat(radius),
    count: result.rows.length,
    complaints: result.rows,
  };
}

module.exports = {
  createComplaint,
  listComplaints,
  getComplaintById,
  getComplaintHistory,
  updateComplaint,
  getCitizenStats,
  findNearbyComplaints,
};
