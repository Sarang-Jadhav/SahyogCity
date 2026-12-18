/**
 * SahyogCity Backend — Authoritative Database Auth & Authority Context Helper
 *
 * Resolves live user status, role, and department assignment directly from PostgreSQL
 * so HTTP middleware, token refresh, RBAC guards, and Socket.IO share a single
 * authoritative source of truth.
 */

'use strict';

const { getPool } = require('../config/database');

const AUTHORITY_ROLES = ['officer', 'department_head'];

function mapLiveAuthUserRow(row) {
  if (!row) {
    return null;
  }

  const isAuthorityRole = AUTHORITY_ROLES.includes(row.role_id);

  let officerId = null;
  let departmentId = null;
  let designation = null;
  let badgeNumber = null;
  let isAvailable = false;
  let authorityValid = true;
  let authorityErrorCode = null;
  let authorityErrorMessage = null;

  if (isAuthorityRole) {
    if (!row.officer_id || !row.officer_department_id) {
      authorityValid = false;
      authorityErrorCode = 'OFFICER_NOT_FOUND';
      authorityErrorMessage =
        'No officer record found for this authority account. Please contact an administrator.';
    } else if (row.department_is_active !== true) {
      authorityValid = false;
      authorityErrorCode = 'DEPARTMENT_INACTIVE';
      authorityErrorMessage =
        'Your assigned department is currently inactive. Please contact an administrator.';
    } else {
      officerId = row.officer_id;
      departmentId = row.officer_department_id;
      designation = row.designation;
      badgeNumber = row.badge_number;
      isAvailable = Boolean(row.is_available);
    }
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role_id,
    role_id: row.role_id,
    is_active: row.is_active,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    officer_id: officerId,
    department_id: departmentId,
    designation,
    badge_number: badgeNumber,
    is_available: isAvailable,
    authority_valid: authorityValid,
    authority_error_code: authorityErrorCode,
    authority_error_message: authorityErrorMessage,
  };
}

/**
 * Loads live user state and active authority relationship from PostgreSQL.
 * Preserved historical officer rows on demoted (citizen/admin) accounts do not
 * grant officer or department claims.
 *
 * @param {string} userId - UUID of the user.
 * @param {object|null} [db=null] - Optional pg Pool/Client.
 * @returns {Promise<object|null>} Live auth user context or null if user does not exist.
 */
async function loadLiveAuthUser(userId, db = null) {
  if (!userId) {
    return null;
  }

  const queryable = db || getPool();

  const query = `
    SELECT
      u.id,
      u.name,
      u.email,
      u.phone,
      u.role_id,
      u.is_active,
      u.last_login_at,
      u.created_at,
      u.updated_at,
      o.id AS officer_id,
      o.department_id AS officer_department_id,
      o.designation,
      o.badge_number,
      o.is_available,
      d.is_active AS department_is_active
    FROM users u
    LEFT JOIN officers o ON o.user_id = u.id
    LEFT JOIN departments d ON d.id = o.department_id
    WHERE u.id = $1;
  `;

  const result = await queryable.query(query, [userId]);
  if (result.rows.length === 0) {
    return null;
  }

  return mapLiveAuthUserRow(result.rows[0]);
}

/**
 * Loads live user and authority states for multiple user UUIDs in a single query.
 * Used by Socket.IO protected broadcast authorization to avoid N+1 per-socket DB queries.
 *
 * @param {string[]} userIds - Distinct UUIDs of connected socket users.
 * @param {object|null} [db=null] - Optional pg Pool/Client.
 * @returns {Promise<Map<string, object>>} Map keyed by user UUID.
 */
async function loadLiveAuthUsersBatch(userIds, db = null) {
  const resultMap = new Map();
  if (!Array.isArray(userIds) || userIds.length === 0) {
    return resultMap;
  }

  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return resultMap;
  }

  const queryable = db || getPool();

  const query = `
    SELECT
      u.id,
      u.name,
      u.email,
      u.phone,
      u.role_id,
      u.is_active,
      u.last_login_at,
      u.created_at,
      u.updated_at,
      o.id AS officer_id,
      o.department_id AS officer_department_id,
      o.designation,
      o.badge_number,
      o.is_available,
      d.is_active AS department_is_active
    FROM users u
    LEFT JOIN officers o ON o.user_id = u.id
    LEFT JOIN departments d ON d.id = o.department_id
    WHERE u.id = ANY($1::uuid[]);
  `;

  const result = await queryable.query(query, [uniqueIds]);
  for (const row of result.rows) {
    const mapped = mapLiveAuthUserRow(row);
    if (mapped) {
      resultMap.set(mapped.id, mapped);
    }
  }

  return resultMap;
}

module.exports = {
  AUTHORITY_ROLES,
  loadLiveAuthUser,
  loadLiveAuthUsersBatch,
};
