/**
 * SahyogCity Backend — Role-Based Access Control (RBAC) & Authorization Middleware
 *
 * Implements granular, server-side authorization:
 * - requireRole: Enforces allowed user roles
 * - requireDepartment: Enforces department-scoped authority for municipal officers and heads
 * - requireSelfOrRole: Enforces ownership or elevated role authorization
 *
 * Security: Clear separation between authentication (identity) and authorization (permission).
 * Strict ₹0 architecture with PostgreSQL backing.
 */

'use strict';

const { getPool } = require('../config/database');
const { AUTHORITY_ROLES } = require('../utils/authorityContext');

/**
 * Standard 403 Forbidden response helper.
 */
function sendForbidden(res, message = 'You do not have permission to access this resource.', error = 'FORBIDDEN') {
  return res.status(403).json({
    status: 'error',
    error,
    message,
  });
}

/**
 * Standard 401 Unauthorized response helper.
 */
function sendUnauthorized(res, message = 'Authentication required.') {
  return res.status(401).json({
    status: 'error',
    error: 'UNAUTHORIZED',
    message,
  });
}

/**
 * Middleware: Enforces that the authenticated user possesses one of the allowed roles.
 *
 * @param {string|string[]} roles - A single role name or array of allowed roles.
 * @returns {Function} Express middleware function.
 */
function requireRole(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];

  return (req, res, next) => {
    // 1. Authentication check
    if (!req.user || !req.user.role) {
      return sendUnauthorized(res, 'Authentication required to access this resource.');
    }

    // 2. Role authorization check
    if (!allowed.includes(req.user.role)) {
      return sendForbidden(
        res,
        `Access denied. Requires one of the following roles: [${allowed.join(', ')}].`,
        'FORBIDDEN'
      );
    }

    // 3. Enforce valid authority relationship for officer and department_head accounts
    if (AUTHORITY_ROLES.includes(req.user.role) && req.user.authority_valid === false) {
      return sendForbidden(
        res,
        req.user.authority_error_message ||
          'No active officer or department assignment found for this authority account.',
        req.user.authority_error_code || 'OFFICER_NOT_FOUND'
      );
    }

    next();
  };
}

/**
 * Middleware: Enforces department-scoped access for officers and department heads.
 * - Administrators have municipal-wide bypass (global access).
 * - Department Heads and Officers are restricted strictly to their assigned department.
 * - Citizens are forbidden.
 *
 * @param {string|Function} [departmentIdResolver='departmentId'] - Field name in req.params/req.body/req.query or resolver function.
 * @returns {Function} Express middleware function.
 */
function requireDepartment(departmentIdResolver = 'departmentId') {
  return async (req, res, next) => {
    // 1. Authentication check
    if (!req.user || !req.user.role) {
      return sendUnauthorized(res, 'Authentication required for department operations.');
    }

    // 2. Admins have cross-department municipal authority
    if (req.user.role === 'admin') {
      return next();
    }

    // 3. Citizens have no department staff authority
    if (req.user.role === 'citizen') {
      return sendForbidden(
        res,
        'Citizens do not have access to department authority operations.',
        'FORBIDDEN'
      );
    }

    // 4. Resolve target department ID
    let targetDepartmentId = null;
    if (typeof departmentIdResolver === 'function') {
      targetDepartmentId = departmentIdResolver(req);
    } else if (typeof departmentIdResolver === 'string') {
      targetDepartmentId =
        req.params?.[departmentIdResolver] ||
        req.body?.[departmentIdResolver] ||
        req.query?.[departmentIdResolver] ||
        req.params?.departmentId ||
        req.params?.id ||
        null;
    }

    // 5. Look up officer record in PostgreSQL
    try {
      const pool = getPool();
      const query = `
        SELECT o.id, o.department_id, o.designation, o.badge_number, o.is_available,
               d.is_active AS department_is_active
        FROM officers o
        JOIN departments d ON d.id = o.department_id
        WHERE o.user_id = $1;
      `;
      const result = await pool.query(query, [req.user.id]);

      if (result.rows.length === 0) {
        return sendForbidden(
          res,
          'No officer record found for this account. Please contact an administrator.',
          'OFFICER_NOT_FOUND'
        );
      }

      const officer = result.rows[0];
      if (officer.department_is_active !== true) {
        return sendForbidden(
          res,
          'Your assigned department is currently inactive. Please contact an administrator.',
          'DEPARTMENT_INACTIVE'
        );
      }
      req.officer = {
        id: officer.id,
        departmentId: officer.department_id,
        designation: officer.designation,
        badgeNumber: officer.badge_number,
        isAvailable: officer.is_available,
      };

      // 6. Check department scoping if a specific target department is requested
      if (targetDepartmentId && targetDepartmentId !== officer.department_id) {
        return sendForbidden(
          res,
          'You do not have permission to access or manage another municipal department.',
          'DEPARTMENT_ACCESS_DENIED'
        );
      }

      next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Middleware: Enforces that the requester is either accessing their own resource (self)
 * or possesses an elevated administrative/supervisory role.
 *
 * @param {string|string[]} [allowedElevatedRoles=['admin']] - Roles permitted to bypass self-ownership.
 * @param {string|Function} [userIdResolver='userId'] - Field name in req.params/req.body/req.query or resolver function.
 * @returns {Function} Express middleware function.
 */
function requireSelfOrRole(allowedElevatedRoles = ['admin'], userIdResolver = 'userId') {
  const elevatedRoles = Array.isArray(allowedElevatedRoles) ? allowedElevatedRoles : [allowedElevatedRoles];

  return (req, res, next) => {
    // 1. Authentication check
    if (!req.user || !req.user.id) {
      return sendUnauthorized(res, 'Authentication required.');
    }

    // 2. Resolve target user ID
    let targetUserId = null;
    if (typeof userIdResolver === 'function') {
      targetUserId = userIdResolver(req);
    } else if (typeof userIdResolver === 'string') {
      targetUserId =
        req.params?.[userIdResolver] ||
        req.body?.[userIdResolver] ||
        req.query?.[userIdResolver] ||
        req.params?.userId ||
        req.params?.id ||
        null;
    }

    // 3. Self-ownership check
    if (targetUserId && req.user.id === targetUserId) {
      return next();
    }

    // 4. Elevated role check
    if (elevatedRoles.includes(req.user.role)) {
      return next();
    }

    // 5. Denied
    return sendForbidden(
      res,
      'You are not authorized to access or modify another user\'s resources.',
      'FORBIDDEN'
    );
  };
}

// Convenience shortcuts
const requireAdmin = requireRole('admin');
const requireDepartmentHead = requireRole(['department_head', 'admin']);
const requireOfficer = requireRole(['officer', 'department_head', 'admin']);
const requireCitizen = requireRole('citizen');
const requireStaff = requireRole(['officer', 'department_head', 'admin']);

module.exports = {
  requireRole,
  requireDepartment,
  requireSelfOrRole,
  requireAdmin,
  requireDepartmentHead,
  requireOfficer,
  requireCitizen,
  requireStaff,
};
