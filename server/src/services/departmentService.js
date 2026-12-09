/**
 * SahyogCity Backend — Department Management Service
 *
 * Implements business logic and data access for municipal departments:
 * - List departments with filtering, search, pagination, and linked officer/category counts
 * - Get single department details with associated categories and officer statistics
 * - Create new municipal department (Admin only)
 * - Update existing municipal department (Admin only)
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'DEPARTMENT_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Lists departments with optional filtering, search, and pagination.
 *
 * @param {object} params
 * @param {boolean} [params.isActive]
 * @param {string} [params.search]
 * @param {number} [params.page]
 * @param {number} [params.limit]
 * @returns {Promise<object>} List of departments and pagination metadata.
 */
async function listDepartments({ isActive = null, search = null, page = null, limit = null } = {}) {
  const pool = getPool();
  const conditions = [];
  const values = [];

  if (isActive !== null && isActive !== undefined) {
    values.push(isActive);
    conditions.push(`d.is_active = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(d.name ILIKE $${values.length} OR d.code ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Calculate total count
  const countQuery = `
    SELECT COUNT(*)::INTEGER AS total
    FROM departments d
    ${whereClause};
  `;
  const countResult = await pool.query(countQuery, values);
  const total = countResult.rows[0]?.total || 0;

  // Pagination bounds
  const usePagination = page !== null && limit !== null;
  const pageNum = usePagination ? parseInt(page, 10) : 1;
  const limitNum = usePagination ? parseInt(limit, 10) : total || 50;
  const offset = (pageNum - 1) * limitNum;
  const totalPages = Math.ceil(total / limitNum) || 1;

  let query = `
    SELECT 
      d.id,
      d.name,
      d.code,
      d.description,
      d.contact_email,
      d.contact_phone,
      d.is_active,
      d.created_at,
      d.updated_at,
      COUNT(DISTINCT o.id)::INTEGER AS officer_count,
      COUNT(DISTINCT c.id)::INTEGER AS category_count
    FROM departments d
    LEFT JOIN officers o ON o.department_id = d.id
    LEFT JOIN categories c ON c.department_id = d.id
    ${whereClause}
    GROUP BY d.id
    ORDER BY d.name ASC
  `;

  const queryValues = [...values];
  if (usePagination) {
    queryValues.push(limitNum, offset);
    query += ` LIMIT $${queryValues.length - 1} OFFSET $${queryValues.length}`;
  }

  const result = await pool.query(query, queryValues);

  return {
    departments: result.rows,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages,
    },
  };
}

/**
 * Retrieves a single department by UUID along with linked categories and officer count.
 *
 * @param {string} id - Department UUID.
 * @returns {Promise<object>} Department details object.
 */
async function getDepartmentById(id) {
  const pool = getPool();

  const query = `
    SELECT 
      d.id,
      d.name,
      d.code,
      d.description,
      d.contact_email,
      d.contact_phone,
      d.is_active,
      d.created_at,
      d.updated_at,
      COUNT(DISTINCT o.id)::INTEGER AS officer_count,
      COUNT(DISTINCT c.id)::INTEGER AS category_count
    FROM departments d
    LEFT JOIN officers o ON o.department_id = d.id
    LEFT JOIN categories c ON c.department_id = d.id
    WHERE d.id = $1
    GROUP BY d.id;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('Department not found.', 404, 'DEPARTMENT_NOT_FOUND');
  }

  const department = result.rows[0];

  // Fetch associated categories
  const categoriesQuery = `
    SELECT id, name, code, description, is_active
    FROM categories
    WHERE department_id = $1
    ORDER BY name ASC;
  `;
  const catResult = await pool.query(categoriesQuery, [id]);
  department.categories = catResult.rows;

  return department;
}

/**
 * Creates a new municipal department (Admin only).
 *
 * @param {object} departmentData
 * @returns {Promise<object>} Created department object.
 */
async function createDepartment({
  name,
  code,
  description = null,
  contact_email = null,
  contact_phone = null,
  is_active = true,
}) {
  const pool = getPool();

  // Check for duplicate name
  const existingName = await pool.query(
    'SELECT id FROM departments WHERE LOWER(name) = LOWER($1);',
    [name]
  );
  if (existingName.rows.length > 0) {
    throw createError('A department with this name already exists.', 409, 'DEPARTMENT_EXISTS');
  }

  // Check for duplicate code
  const existingCode = await pool.query(
    'SELECT id FROM departments WHERE UPPER(code) = UPPER($1);',
    [code]
  );
  if (existingCode.rows.length > 0) {
    throw createError('A department with this code already exists.', 409, 'DUPLICATE_CODE');
  }

  const insertQuery = `
    INSERT INTO departments (
      name,
      code,
      description,
      contact_email,
      contact_phone,
      is_active
    ) VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id, name, code, description, contact_email, contact_phone, is_active, created_at, updated_at;
  `;

  const result = await pool.query(insertQuery, [
    name,
    code,
    description,
    contact_email,
    contact_phone,
    is_active,
  ]);

  return result.rows[0];
}

/**
 * Updates an existing municipal department (Admin only).
 *
 * @param {string} id - Department UUID.
 * @param {object} updates - Fields to update.
 * @returns {Promise<object>} Updated department object.
 */
async function updateDepartment(id, updates) {
  const pool = getPool();

  // Verify department exists
  const existing = await pool.query('SELECT id, name, code FROM departments WHERE id = $1;', [id]);
  if (existing.rows.length === 0) {
    throw createError('Department not found.', 404, 'DEPARTMENT_NOT_FOUND');
  }

  // Check for duplicate name collision
  if (updates.name) {
    const dupName = await pool.query(
      'SELECT id FROM departments WHERE LOWER(name) = LOWER($1) AND id != $2;',
      [updates.name, id]
    );
    if (dupName.rows.length > 0) {
      throw createError('A department with this name already exists.', 409, 'DEPARTMENT_EXISTS');
    }
  }

  // Check for duplicate code collision
  if (updates.code) {
    const dupCode = await pool.query(
      'SELECT id FROM departments WHERE UPPER(code) = UPPER($1) AND id != $2;',
      [updates.code, id]
    );
    if (dupCode.rows.length > 0) {
      throw createError('A department with this code already exists.', 409, 'DUPLICATE_CODE');
    }
  }

  const setClauses = [];
  const values = [];

  if (updates.name !== undefined) {
    values.push(updates.name);
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.code !== undefined) {
    values.push(updates.code);
    setClauses.push(`code = $${values.length}`);
  }

  if (updates.description !== undefined) {
    values.push(updates.description);
    setClauses.push(`description = $${values.length}`);
  }

  if (updates.contact_email !== undefined) {
    values.push(updates.contact_email);
    setClauses.push(`contact_email = $${values.length}`);
  }

  if (updates.contact_phone !== undefined) {
    values.push(updates.contact_phone);
    setClauses.push(`contact_phone = $${values.length}`);
  }

  if (updates.is_active !== undefined) {
    values.push(updates.is_active);
    setClauses.push(`is_active = $${values.length}`);
  }

  if (setClauses.length === 0) {
    return getDepartmentById(id);
  }

  values.push(id);
  const updateQuery = `
    UPDATE departments
    SET ${setClauses.join(', ')}
    WHERE id = $${values.length}
    RETURNING id, name, code, description, contact_email, contact_phone, is_active, created_at, updated_at;
  `;

  const result = await pool.query(updateQuery, values);
  return result.rows[0];
}

module.exports = {
  listDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
};
