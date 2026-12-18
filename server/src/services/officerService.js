/**
 * SahyogCity Backend — Officer Management Service
 *
 * Implements business logic for:
 * - Officer creation (admin only, transactionally updates user role to 'officer')
 * - Officer listing (department-scoped for staff/heads, municipal-wide for admins)
 * - Officer profile retrieval
 * - Officer status, workload, and availability updates
 */

'use strict';

const { getPool } = require('../config/database');
const tokenService = require('./tokenService');
const { invalidateUserSocketSessions } = require('../realtime');

function createError(message, statusCode = 400, code = 'OFFICER_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Creates a new officer record linked to an existing user and department (Admin only).
 *
 * @param {object} params
 * @param {string} params.userId - UUID of existing user.
 * @param {string} params.departmentId - UUID of department.
 * @param {string} params.designation - Title/designation.
 * @param {string} [params.badgeNumber] - Unique badge number.
 * @param {boolean} [params.isAvailable=true] - Availability flag.
 * @returns {Promise<object>} Created officer record.
 */
async function createOfficer({ userId, departmentId, designation, badgeNumber = null, isAvailable = true }) {
  const pool = getPool();

  // 1. Verify user exists and is eligible for officer appointment
  const userCheck = await pool.query('SELECT id, role_id, is_active FROM users WHERE id = $1;', [userId]);
  if (userCheck.rows.length === 0) {
    throw createError('User not found.', 404, 'USER_NOT_FOUND');
  }
  const user = userCheck.rows[0];

  if (!user.is_active) {
    throw createError('Inactive users cannot be appointed as officers.', 400, 'USER_INACTIVE');
  }

  if (user.role_id === 'admin') {
    throw createError('Administrator accounts cannot be converted into department officers.', 409, 'ADMIN_ROLE_PROTECTED');
  }

  // 2. Verify department exists and is active
  const deptCheck = await pool.query('SELECT id, name, is_active FROM departments WHERE id = $1;', [departmentId]);
  if (deptCheck.rows.length === 0) {
    throw createError('Department not found.', 404, 'DEPARTMENT_NOT_FOUND');
  }
  if (deptCheck.rows[0].is_active !== true) {
    throw createError('Cannot appoint an officer to an inactive department.', 400, 'DEPARTMENT_INACTIVE');
  }

  // 3. Check for existing officer assignment
  const existingOfficer = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [userId]);
  if (existingOfficer.rows.length > 0) {
    throw createError('This user is already registered as an officer.', 409, 'OFFICER_EXISTS');
  }

  // 4. Check badge uniqueness if provided
  if (badgeNumber) {
    const badgeCheck = await pool.query('SELECT id FROM officers WHERE badge_number = $1;', [badgeNumber]);
    if (badgeCheck.rows.length > 0) {
      throw createError('An officer with this badge number already exists.', 409, 'DUPLICATE_BADGE');
    }
  }

  // 5. Execute creation within a transaction obeying users -> officers -> refresh_tokens lock order
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockedUserRes = await client.query(
      'SELECT id, role_id, is_active FROM users WHERE id = $1 FOR UPDATE;',
      [userId]
    );
    if (lockedUserRes.rows.length === 0) {
      throw createError('User not found.', 404, 'USER_NOT_FOUND');
    }
    const lockedUser = lockedUserRes.rows[0];
    if (!lockedUser.is_active) {
      throw createError('Inactive users cannot be appointed as officers.', 400, 'USER_INACTIVE');
    }
    if (lockedUser.role_id === 'admin') {
      throw createError('Administrator accounts cannot be converted into department officers.', 409, 'ADMIN_ROLE_PROTECTED');
    }

    const txExistingOfficer = await client.query('SELECT id FROM officers WHERE user_id = $1;', [userId]);
    if (txExistingOfficer.rows.length > 0) {
      throw createError('This user is already registered as an officer.', 409, 'OFFICER_EXISTS');
    }

    const insertOfficerQuery = `
      INSERT INTO officers (user_id, department_id, designation, badge_number, is_available, current_workload)
      VALUES ($1, $2, $3, $4, $5, 0)
      RETURNING id, user_id, department_id, designation, badge_number, is_available, current_workload, created_at, updated_at;
    `;

    const officerResult = await client.query(insertOfficerQuery, [
      userId,
      departmentId,
      designation.trim(),
      badgeNumber || null,
      isAvailable,
    ]);

    const createdOfficer = officerResult.rows[0];

    // Align user role to 'officer' if previously 'citizen'
    if (lockedUser.role_id === 'citizen') {
      await client.query('UPDATE users SET role_id = $1 WHERE id = $2;', ['officer', userId]);
    }

    // Revoke existing refresh tokens atomically so old citizen/roleless sessions cannot persist
    await tokenService.revokeAllUserRefreshTokens(userId, client);

    await client.query('COMMIT');

    invalidateUserSocketSessions(userId, 'Your account has been appointed as an officer. Please reconnect.');

    return getOfficerById(createdOfficer.id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Lists officers with pagination, availability filter, and department scoping.
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=20]
 * @param {string} [params.departmentId]
 * @param {boolean} [params.isAvailable]
 * @param {string} [params.search]
 * @param {string} params.callerRole
 * @param {string} params.callerUserId
 * @returns {Promise<object>} Paginated officers list.
 */
async function listOfficers({
  page = 1,
  limit = 20,
  departmentId = null,
  isAvailable = null,
  search = null,
  callerRole,
  callerUserId,
}) {
  const pool = getPool();
  let effectiveDepartmentId = departmentId;

  // Non-admins (officers & department heads) are restricted strictly to their own department
  if (callerRole !== 'admin') {
    const callerOfficerResult = await pool.query(
      `SELECT o.department_id, d.is_active AS department_is_active
       FROM officers o
       JOIN departments d ON d.id = o.department_id
       WHERE o.user_id = $1;`,
      [callerUserId]
    );
    if (callerOfficerResult.rows.length === 0) {
      throw createError('No officer profile found for your account.', 403, 'OFFICER_NOT_FOUND');
    }

    if (callerOfficerResult.rows[0].department_is_active !== true) {
      throw createError('Your assigned department is currently inactive.', 403, 'DEPARTMENT_INACTIVE');
    }

    const callerDeptId = callerOfficerResult.rows[0].department_id;

    if (departmentId && departmentId !== callerDeptId) {
      throw createError('You cannot view officers outside your assigned department.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }

    effectiveDepartmentId = callerDeptId;
  }

  const conditions = [];
  const values = [];

  if (effectiveDepartmentId) {
    values.push(effectiveDepartmentId);
    conditions.push(`o.department_id = $${values.length}`);
  }

  if (isAvailable !== null && isAvailable !== undefined) {
    values.push(isAvailable);
    conditions.push(`o.is_available = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(u.name ILIKE $${values.length} OR o.designation ILIKE $${values.length} OR o.badge_number ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Total count
  const countQuery = `
    SELECT COUNT(*)::INTEGER AS total
    FROM officers o
    JOIN users u ON o.user_id = u.id
    ${whereClause};
  `;
  const countResult = await pool.query(countQuery, values);
  const total = countResult.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / limit) || 1;
  const offset = (page - 1) * limit;

  // Records query
  const queryValues = [...values, limit, offset];
  const officersQuery = `
    SELECT o.id, o.user_id, u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
           u.role_id AS user_role, u.is_active AS user_is_active,
           o.department_id, d.name AS department_name, d.code AS department_code,
           o.designation, o.badge_number, o.is_available, o.current_workload,
           o.created_at, o.updated_at
    FROM officers o
    JOIN users u ON o.user_id = u.id
    JOIN departments d ON o.department_id = d.id
    ${whereClause}
    ORDER BY o.created_at DESC
    LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length};
  `;

  const officersResult = await pool.query(officersQuery, queryValues);

  return {
    officers: officersResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves officer details by officer ID with caller-role authorization scoping.
 * - admin: allowed across all departments
 * - department_head: allowed only for officers in the head's own active department
 * - officer: allowed only for the caller's own officer profile
 *
 * @param {string} id - UUID of officer record.
 * @param {object} [options={}] - Optional caller context for access-control enforcement.
 * @param {string|null} [options.callerRole=null]
 * @param {string|null} [options.callerUserId=null]
 * @returns {Promise<object>} Officer details.
 */
async function getOfficerById(id, options = {}) {
  const pool = getPool();
  const { callerRole = null, callerUserId = null } = options;

  let callerDeptId = null;
  if (callerRole && callerRole !== 'admin') {
    if (callerRole !== 'department_head' && callerRole !== 'officer') {
      throw createError('You do not have permission to access officer profiles.', 403, 'FORBIDDEN');
    }

    const callerOfficerResult = await pool.query(
      `SELECT o.department_id, d.is_active AS department_is_active
       FROM officers o
       JOIN departments d ON d.id = o.department_id
       WHERE o.user_id = $1;`,
      [callerUserId]
    );

    if (callerOfficerResult.rows.length === 0) {
      throw createError('No officer profile found for your account.', 403, 'OFFICER_NOT_FOUND');
    }

    if (callerOfficerResult.rows[0].department_is_active !== true) {
      throw createError('Your assigned department is currently inactive.', 403, 'DEPARTMENT_INACTIVE');
    }

    callerDeptId = callerOfficerResult.rows[0].department_id;
  }

  const query = `
    SELECT o.id, o.user_id, u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
           u.role_id AS user_role, u.is_active AS user_is_active,
           o.department_id, d.name AS department_name, d.code AS department_code,
           o.designation, o.badge_number, o.is_available, o.current_workload,
           o.created_at, o.updated_at
    FROM officers o
    JOIN users u ON o.user_id = u.id
    JOIN departments d ON o.department_id = d.id
    WHERE o.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('Officer not found.', 404, 'OFFICER_NOT_FOUND');
  }

  const officer = result.rows[0];

  if (callerRole === 'department_head' && officer.department_id !== callerDeptId) {
    throw createError('You cannot view officers outside your department.', 403, 'DEPARTMENT_ACCESS_DENIED');
  }

  if (callerRole === 'officer' && officer.user_id !== callerUserId) {
    throw createError('Officers can only access their own officer profile.', 403, 'FORBIDDEN');
  }

  return officer;
}

/**
 * Updates officer information (availability, workload, designation, department).
 * Enforces strict authorization and users -> officers -> refresh_tokens lock order.
 *
 * @param {string} id - UUID of target officer.
 * @param {object} updates - Fields to update.
 * @param {string} callerRole - Role of requesting user ('admin' or 'department_head').
 * @param {string} callerUserId - UUID of requesting user.
 * @returns {Promise<object>} Updated officer record.
 */
async function updateOfficer(id, updates, callerRole, callerUserId) {
  const pool = getPool();

  // Non-authoritative lookup to identify target user_id for deterministic lock ordering
  const targetLookup = await pool.query('SELECT id, user_id FROM officers WHERE id = $1;', [id]);
  if (targetLookup.rows.length === 0) {
    throw createError('Officer not found.', 404, 'OFFICER_NOT_FOUND');
  }

  const targetUserId = targetLookup.rows[0].user_id;
  const userIdsToLock = Array.from(
    new Set([targetUserId, callerRole === 'department_head' ? callerUserId : null].filter(Boolean))
  ).sort();

  const client = await pool.connect();
  let isDepartmentChanged = false;

  try {
    await client.query('BEGIN');

    // 1. Lock relevant users rows FIRST in ascending UUID order
    const lockedUsersRes = await client.query(
      'SELECT id, role_id, is_active FROM users WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE;',
      [userIdsToLock]
    );

    const targetUser = lockedUsersRes.rows.find((u) => u.id === targetUserId) || null;
    if (!targetUser) {
      throw createError('Target officer user account not found.', 404, 'USER_NOT_FOUND');
    }

    // 2. Lock target officer row second
    const targetOfficerRes = await client.query(
      `SELECT o.id, o.user_id, o.department_id, o.designation, o.badge_number, o.is_available, o.current_workload
       FROM officers o
       WHERE o.id = $1
       FOR UPDATE;`,
      [id]
    );
    if (targetOfficerRes.rows.length === 0) {
      throw createError('Officer not found.', 404, 'OFFICER_NOT_FOUND');
    }
    const targetOfficer = targetOfficerRes.rows[0];

    // 3. Department Head strict authorization checks (inside transaction)
    if (callerRole === 'department_head') {
      const callerUser = lockedUsersRes.rows.find((u) => u.id === callerUserId) || null;
      if (!callerUser || !callerUser.is_active || callerUser.role_id !== 'department_head') {
        throw createError('Department Head authorization is invalid or inactive.', 403, 'FORBIDDEN');
      }

      const callerOfficerResult = await client.query(
        `SELECT o.department_id, d.is_active AS department_is_active
         FROM officers o
         JOIN departments d ON d.id = o.department_id
         WHERE o.user_id = $1;`,
        [callerUserId]
      );
      if (callerOfficerResult.rows.length === 0) {
        throw createError('No officer profile found for your account.', 403, 'OFFICER_NOT_FOUND');
      }

      if (callerOfficerResult.rows[0].department_is_active !== true) {
        throw createError('Your assigned department is currently inactive.', 403, 'DEPARTMENT_INACTIVE');
      }

      if (targetUserId === callerUserId) {
        throw createError(
          'Department Heads cannot modify their own authority record through officer management.',
          403,
          'FORBIDDEN'
        );
      }

      if (targetUser.role_id !== 'officer') {
        throw createError(
          'Department Heads may only manage accounts holding the active Civic Officer role.',
          403,
          'FORBIDDEN'
        );
      }

      if (targetUser.is_active !== true) {
        throw createError(
          'Department Heads cannot modify inactive officer accounts.',
          403,
          'USER_INACTIVE'
        );
      }

      const callerDeptId = callerOfficerResult.rows[0].department_id;
      if (targetOfficer.department_id !== callerDeptId) {
        throw createError('You cannot modify officers outside your department.', 403, 'DEPARTMENT_ACCESS_DENIED');
      }
    }

    // 4. Check badge number uniqueness if updated
    if (updates.badge_number && updates.badge_number !== targetOfficer.badge_number) {
      const badgeCheck = await client.query('SELECT id FROM officers WHERE badge_number = $1 AND id != $2;', [
        updates.badge_number,
        id,
      ]);
      if (badgeCheck.rows.length > 0) {
        throw createError('An officer with this badge number already exists.', 409, 'DUPLICATE_BADGE');
      }
    }

    // 5. Build dynamic UPDATE
    const setClauses = [];
    const values = [];

    if (updates.designation !== undefined) {
      values.push(updates.designation);
      setClauses.push(`designation = $${values.length}`);
    }

    if (updates.badge_number !== undefined) {
      values.push(updates.badge_number || null);
      setClauses.push(`badge_number = $${values.length}`);
    }

    if (updates.is_available !== undefined) {
      values.push(updates.is_available);
      setClauses.push(`is_available = $${values.length}`);
    }

    if (updates.current_workload !== undefined) {
      values.push(updates.current_workload);
      setClauses.push(`current_workload = $${values.length}`);
    }

    // Only Admin can reassign department
    if (callerRole === 'admin' && updates.department_id !== undefined) {
      const deptCheck = await client.query('SELECT id, is_active FROM departments WHERE id = $1;', [
        updates.department_id,
      ]);
      if (deptCheck.rows.length === 0) {
        throw createError('Target department not found.', 404, 'DEPARTMENT_NOT_FOUND');
      }
      if (deptCheck.rows[0].is_active !== true) {
        throw createError('Cannot transfer an officer to an inactive department.', 400, 'DEPARTMENT_INACTIVE');
      }
      values.push(updates.department_id);
      setClauses.push(`department_id = $${values.length}`);
      isDepartmentChanged = updates.department_id !== targetOfficer.department_id;
    }

    if (setClauses.length === 0) {
      await client.query('COMMIT');
      return getOfficerById(id);
    }

    values.push(id);
    const updateQuery = `
      UPDATE officers
      SET ${setClauses.join(', ')}
      WHERE id = $${values.length}
      RETURNING id;
    `;

    await client.query(updateQuery, values);

    if (isDepartmentChanged) {
      await tokenService.revokeAllUserRefreshTokens(targetOfficer.user_id, client);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (isDepartmentChanged) {
    invalidateUserSocketSessions(
      targetUserId,
      'Your department assignment has changed. Please reconnect.'
    );
  }

  return getOfficerById(id);
}

module.exports = {
  createOfficer,
  listOfficers,
  getOfficerById,
  updateOfficer,
};
