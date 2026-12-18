/**
 * SahyogCity Backend — User Management Service
 *
 * Implements business logic for:
 * - Admin user listing with pagination, filtering, and full-text search
 * - User profile retrieval (safe fields only)
 * - Controlled user profile and administrative updates
 */

'use strict';

const { getPool } = require('../config/database');
const tokenService = require('./tokenService');
const { invalidateUserSocketSessions } = require('../realtime');
const { AUTHORITY_ROLES } = require('../utils/authorityContext');

function createError(message, statusCode = 400, code = 'USER_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Lists users with pagination and filtering (Admin only).
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=20]
 * @param {string} [params.role]
 * @param {boolean} [params.isActive]
 * @param {string} [params.search]
 * @returns {Promise<object>} Paginated list of users.
 */
async function listUsers({ page = 1, limit = 20, role = null, isActive = null, search = null }) {
  const pool = getPool();
  const conditions = [];
  const values = [];

  if (role) {
    values.push(role);
    conditions.push(`u.role_id = $${values.length}`);
  }

  if (isActive !== null && isActive !== undefined) {
    values.push(isActive);
    conditions.push(`u.is_active = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Get total count
  const countQuery = `
    SELECT COUNT(*)::INTEGER AS total
    FROM users u
    ${whereClause};
  `;
  const countResult = await pool.query(countQuery, values);
  const total = countResult.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / limit) || 1;
  const offset = (page - 1) * limit;

  // Query records
  const queryValues = [...values, limit, offset];
  const usersQuery = `
    SELECT u.id, u.role_id, r.name AS role_name, u.name, u.email, u.phone,
           u.is_active, u.last_login_at, u.created_at, u.updated_at
    FROM users u
    JOIN roles r ON u.role_id = r.id
    ${whereClause}
    ORDER BY u.created_at DESC
    LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length};
  `;

  const usersResult = await pool.query(usersQuery, queryValues);

  return {
    users: usersResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves a single user profile by UUID (Self or Admin).
 *
 * @param {string} id - UUID of the user.
 * @returns {Promise<object>} Safe user profile.
 */
async function getUserById(id) {
  const pool = getPool();

  const query = `
    SELECT u.id, u.role_id, r.name AS role_name, u.name, u.email, u.phone,
           u.is_active, u.last_login_at, u.created_at, u.updated_at,
           o.id AS officer_id, o.department_id, d.name AS department_name,
           o.designation, o.badge_number, o.is_available, o.current_workload
    FROM users u
    JOIN roles r ON u.role_id = r.id
    LEFT JOIN officers o ON o.user_id = u.id
    LEFT JOIN departments d ON o.department_id = d.id
    WHERE u.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('User not found.', 404, 'USER_NOT_FOUND');
  }

  const row = result.rows[0];

  const profile = {
    id: row.id,
    role_id: row.role_id,
    role_name: row.role_name,
    name: row.name,
    email: row.email,
    phone: row.phone,
    is_active: row.is_active,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (row.officer_id) {
    profile.officer = {
      id: row.officer_id,
      department_id: row.department_id,
      department_name: row.department_name,
      designation: row.designation,
      badge_number: row.badge_number,
      is_available: row.is_available,
      current_workload: row.current_workload,
    };
  }

  return profile;
}

/**
 * Updates permitted user profile or administrative fields with strict
 * authority integrity, administrator self/last-admin protection, atomic
 * refresh-token revocation, and realtime session invalidation.
 *
 * @param {string} id - UUID of target user.
 * @param {object} updates - Fields to update.
 * @param {string} callerRole - Role of the requesting user.
 * @param {string|null} [callerId=null] - UUID of the requesting user.
 * @returns {Promise<object>} Updated safe user profile.
 */
async function updateUser(id, updates, callerRole, callerId = null) {
  const pool = getPool();
  const requestedRole = updates.role_id !== undefined ? updates.role_id : updates.role;
  const hasPrivilegedFieldUpdate = requestedRole !== undefined || updates.is_active !== undefined;

  if (hasPrivilegedFieldUpdate && callerRole !== 'admin') {
    throw createError(
      'Only administrators can modify user roles or account activation status.',
      403,
      'FORBIDDEN'
    );
  }

  if (callerId && callerId === id) {
    if (updates.is_active === false) {
      throw createError(
        'Administrators cannot deactivate their own account.',
        403,
        'SELF_DEACTIVATION_FORBIDDEN'
      );
    }

    if (requestedRole !== undefined && requestedRole !== 'admin') {
      throw createError(
        'Administrators cannot demote or change their own role.',
        403,
        'SELF_DEMOTION_FORBIDDEN'
      );
    }
  }

  const client = await pool.connect();
  let shouldRevokeSessions = false;
  let isDeactivating = false;

  try {
    await client.query('BEGIN');

    // Canonical deterministic lock acquisition order across all user rows involved:
    // For privileged updates (role_id or is_active), lock {target user} U {all active admins}
    // in a single query ordered by id ASC so concurrent admin modifications cannot deadlock.
    let existingUser = null;
    let activeAdminIds = [];

    if (hasPrivilegedFieldUpdate) {
      const lockedRes = await client.query(
        `SELECT id, role_id, is_active
         FROM users
         WHERE id = $1 OR (role_id = 'admin' AND is_active = TRUE)
         ORDER BY id ASC
         FOR UPDATE;`,
        [id]
      );
      existingUser = lockedRes.rows.find((row) => row.id === id) || null;
      activeAdminIds = lockedRes.rows
        .filter((row) => row.role_id === 'admin' && row.is_active === true)
        .map((row) => row.id);
    } else {
      const existing = await client.query(
        'SELECT id, role_id, is_active FROM users WHERE id = $1 FOR UPDATE;',
        [id]
      );
      existingUser = existing.rows[0] || null;
    }

    if (!existingUser) {
      throw createError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const nextRole = callerRole === 'admin' && requestedRole !== undefined ? requestedRole : existingUser.role_id;
    const nextIsActive = callerRole === 'admin' && updates.is_active !== undefined ? updates.is_active : existingUser.is_active;
    const isRoleChanging = nextRole !== existingUser.role_id;
    isDeactivating = existingUser.is_active === true && nextIsActive === false;

    // Concurrent-safe last active administrator protection (using already-locked activeAdminIds)
    if (
      existingUser.role_id === 'admin' &&
      existingUser.is_active === true &&
      (isDeactivating || (isRoleChanging && nextRole !== 'admin'))
    ) {
      if (activeAdminIds.length <= 1) {
        throw createError(
          'Cannot deactivate or demote the last active administrator account.',
          409,
          'LAST_ADMIN_PROTECTED'
        );
      }
    }

    // Authority relationship integrity enforcement
    if (isRoleChanging && AUTHORITY_ROLES.includes(nextRole)) {
      const officerRes = await client.query(
        `SELECT o.id, o.department_id, d.is_active AS department_is_active
         FROM officers o
         JOIN departments d ON d.id = o.department_id
         WHERE o.user_id = $1
         FOR UPDATE OF o;`,
        [id]
      );

      if (officerRes.rows.length === 0) {
        throw createError(
          'Cannot assign officer or department_head role without an existing officer and department record.',
          400,
          'AUTHORITY_RELATIONSHIP_REQUIRED'
        );
      }

      if (officerRes.rows[0].department_is_active !== true) {
        throw createError(
          'Cannot assign an authority role while the officer belongs to an inactive department.',
          400,
          'DEPARTMENT_INACTIVE'
        );
      }
    }

    const setClauses = [];
    const values = [];

    // Fields allowed for self-updates
    if (updates.name !== undefined) {
      values.push(updates.name);
      setClauses.push(`name = $${values.length}`);
    }

    if (updates.phone !== undefined) {
      values.push(updates.phone || null);
      setClauses.push(`phone = $${values.length}`);
    }

    // Administrative-only fields
    if (callerRole === 'admin') {
      if (requestedRole !== undefined) {
        values.push(requestedRole);
        setClauses.push(`role_id = $${values.length}`);
      }

      if (updates.is_active !== undefined) {
        values.push(updates.is_active);
        setClauses.push(`is_active = $${values.length}`);
      }
    }

    if (setClauses.length === 0) {
      await client.query('COMMIT');
      return getUserById(id);
    }

    values.push(id);
    const updateQuery = `
      UPDATE users
      SET ${setClauses.join(', ')}
      WHERE id = $${values.length}
      RETURNING id;
    `;

    await client.query(updateQuery, values);

    shouldRevokeSessions = isDeactivating || isRoleChanging;
    if (shouldRevokeSessions) {
      await tokenService.revokeAllUserRefreshTokens(id, client);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (shouldRevokeSessions) {
    invalidateUserSocketSessions(
      id,
      isDeactivating
        ? 'Your account has been deactivated.'
        : 'Your account role has changed. Please reconnect.'
    );
  }

  return getUserById(id);
}

module.exports = {
  listUsers,
  getUserById,
  updateUser,
};
