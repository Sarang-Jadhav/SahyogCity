/**
 * SahyogCity Backend — Category Service
 *
 * Implements data-access and business logic for civic categories:
 * - Listing categories with hierarchical joins and subcategory counts
 * - Single category inspection with linked subcategories and SLA default rules
 * - Category creation (Admin only)
 * - Category updating and status toggle (Admin only)
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'CATEGORY_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Lists categories with optional filtering.
 *
 * @param {object} params
 * @param {string} [params.departmentId]
 * @param {string} [params.parentId]
 * @param {boolean} [params.isActive]
 * @param {string} [params.search]
 * @returns {Promise<Array>} List of category objects.
 */
async function listCategories({ departmentId = null, parentId = null, isActive = null, search = null } = {}) {
  const pool = getPool();
  const conditions = [];
  const values = [];

  if (isActive !== null && isActive !== undefined) {
    values.push(isActive);
    conditions.push(`c.is_active = $${values.length}`);
  }

  if (departmentId) {
    values.push(departmentId);
    conditions.push(`c.department_id = $${values.length}`);
  }

  if (parentId) {
    values.push(parentId);
    conditions.push(`c.parent_id = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(c.name ILIKE $${values.length} OR c.code ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const query = `
    SELECT 
      c.id,
      c.name,
      c.code,
      c.description,
      c.department_id,
      d.name AS department_name,
      d.code AS department_code,
      c.parent_id,
      p.name AS parent_name,
      p.code AS parent_code,
      c.is_active,
      (SELECT COUNT(*)::INTEGER FROM categories sub WHERE sub.parent_id = c.id) AS subcategories_count,
      c.created_at,
      c.updated_at
    FROM categories c
    LEFT JOIN departments d ON d.id = c.department_id
    LEFT JOIN categories p ON p.id = c.parent_id
    ${whereClause}
    ORDER BY c.name ASC;
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Retrieves a single category by UUID, joining linked subcategories and SLA rules.
 *
 * @param {string} id - Category UUID.
 * @returns {Promise<object>} Category object.
 */
async function getCategoryById(id) {
  const pool = getPool();

  const query = `
    SELECT 
      c.id,
      c.name,
      c.code,
      c.description,
      c.department_id,
      d.name AS department_name,
      d.code AS department_code,
      c.parent_id,
      p.name AS parent_name,
      p.code AS parent_code,
      c.is_active,
      (SELECT COUNT(*)::INTEGER FROM categories sub WHERE sub.parent_id = c.id) AS subcategories_count,
      c.created_at,
      c.updated_at
    FROM categories c
    LEFT JOIN departments d ON d.id = c.department_id
    LEFT JOIN categories p ON p.id = c.parent_id
    WHERE c.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  }

  const category = result.rows[0];

  // Fetch subcategories
  const subQuery = `
    SELECT id, name, code, description, is_active, created_at
    FROM categories
    WHERE parent_id = $1
    ORDER BY name ASC;
  `;
  const subResult = await pool.query(subQuery, [id]);
  category.subcategories = subResult.rows;

  // Fetch SLA rules
  const slaQuery = `
    SELECT id, priority, resolution_time_hours, warning_threshold_hours, escalation_hours, is_active
    FROM sla_rules
    WHERE category_id = $1
    ORDER BY priority ASC;
  `;
  const slaResult = await pool.query(slaQuery, [id]);
  category.sla_rules = slaResult.rows;

  return category;
}

/**
 * Creates a new civic category (Admin only).
 *
 * @param {object} params
 * @param {string} params.name - Category display name.
 * @param {string} params.code - Category uppercase code.
 * @param {string} [params.description] - Description of the issue category.
 * @param {string} [params.departmentId] - UUID of assigned municipal department.
 * @param {string} [params.parentId] - UUID of parent category for hierarchy.
 * @param {boolean} [params.isActive=true] - Active flag.
 * @returns {Promise<object>} Created category object.
 */
async function createCategory({ name, code, description = null, departmentId = null, parentId = null, isActive = true }) {
  const pool = getPool();

  // 1. Check duplicate name
  const nameCheck = await pool.query('SELECT id FROM categories WHERE LOWER(name) = LOWER($1);', [name.trim()]);
  if (nameCheck.rows.length > 0) {
    throw createError('A category with this name already exists.', 409, 'CATEGORY_EXISTS');
  }

  // 2. Check duplicate code
  const codeCheck = await pool.query('SELECT id FROM categories WHERE UPPER(code) = UPPER($1);', [code.trim()]);
  if (codeCheck.rows.length > 0) {
    throw createError('A category with this code already exists.', 409, 'DUPLICATE_CODE');
  }

  // 3. Verify department if provided
  if (departmentId) {
    const deptCheck = await pool.query('SELECT id FROM departments WHERE id = $1;', [departmentId]);
    if (deptCheck.rows.length === 0) {
      throw createError('Assigned department not found.', 404, 'DEPARTMENT_NOT_FOUND');
    }
  }

  // 4. Verify parent category if provided
  if (parentId) {
    const parentCheck = await pool.query('SELECT id FROM categories WHERE id = $1;', [parentId]);
    if (parentCheck.rows.length === 0) {
      throw createError('Parent category not found.', 404, 'PARENT_CATEGORY_NOT_FOUND');
    }
  }

  // 5. Insert
  const insertQuery = `
    INSERT INTO categories (name, code, description, department_id, parent_id, is_active)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id;
  `;

  const insertResult = await pool.query(insertQuery, [
    name.trim(),
    code.trim().toUpperCase(),
    description || null,
    departmentId || null,
    parentId || null,
    isActive !== undefined ? isActive : true,
  ]);

  return getCategoryById(insertResult.rows[0].id);
}

/**
 * Updates an existing civic category (Admin only).
 *
 * @param {string} id - Category UUID.
 * @param {object} updates - Fields to update.
 * @returns {Promise<object>} Updated category object.
 */
async function updateCategory(id, updates = {}) {
  const pool = getPool();

  // 1. Verify category exists
  const targetCategory = await getCategoryById(id);

  // 2. Self-parent check
  if (updates.parent_id && updates.parent_id === id) {
    throw createError('A category cannot be its own parent.', 400, 'INVALID_PARENT_CATEGORY');
  }

  // 3. Check duplicate name if changed
  if (updates.name && updates.name.toLowerCase() !== targetCategory.name.toLowerCase()) {
    const nameCheck = await pool.query('SELECT id FROM categories WHERE LOWER(name) = LOWER($1) AND id != $2;', [updates.name.trim(), id]);
    if (nameCheck.rows.length > 0) {
      throw createError('A category with this name already exists.', 409, 'CATEGORY_EXISTS');
    }
  }

  // 4. Check duplicate code if changed
  if (updates.code && updates.code.toUpperCase() !== targetCategory.code.toUpperCase()) {
    const codeCheck = await pool.query('SELECT id FROM categories WHERE UPPER(code) = UPPER($1) AND id != $2;', [updates.code.trim(), id]);
    if (codeCheck.rows.length > 0) {
      throw createError('A category with this code already exists.', 409, 'DUPLICATE_CODE');
    }
  }

  // 5. Check department exists if provided
  if (updates.department_id) {
    const deptCheck = await pool.query('SELECT id FROM departments WHERE id = $1;', [updates.department_id]);
    if (deptCheck.rows.length === 0) {
      throw createError('Target department not found.', 404, 'DEPARTMENT_NOT_FOUND');
    }
  }

  // 6. Check parent category exists if provided
  if (updates.parent_id) {
    const parentCheck = await pool.query('SELECT id FROM categories WHERE id = $1;', [updates.parent_id]);
    if (parentCheck.rows.length === 0) {
      throw createError('Parent category not found.', 404, 'PARENT_CATEGORY_NOT_FOUND');
    }
  }

  // 7. Dynamic UPDATE
  const setClauses = [];
  const values = [];

  if (updates.name !== undefined) {
    values.push(updates.name.trim());
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.code !== undefined) {
    values.push(updates.code.trim().toUpperCase());
    setClauses.push(`code = $${values.length}`);
  }

  if (updates.description !== undefined) {
    values.push(updates.description || null);
    setClauses.push(`description = $${values.length}`);
  }

  if (updates.department_id !== undefined) {
    values.push(updates.department_id || null);
    setClauses.push(`department_id = $${values.length}`);
  }

  if (updates.parent_id !== undefined) {
    values.push(updates.parent_id || null);
    setClauses.push(`parent_id = $${values.length}`);
  }

  if (updates.is_active !== undefined) {
    values.push(updates.is_active);
    setClauses.push(`is_active = $${values.length}`);
  }

  if (setClauses.length === 0) {
    return targetCategory;
  }

  values.push(id);
  const updateQuery = `
    UPDATE categories
    SET ${setClauses.join(', ')}
    WHERE id = $${values.length}
    RETURNING id;
  `;

  await pool.query(updateQuery, values);
  return getCategoryById(id);
}

module.exports = {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
};
