/**
 * SahyogCity Backend — Ward Management Service
 *
 * Implements PostGIS spatial queries and data-access logic for municipal wards:
 * - Ward listing with centroid and GeoJSON boundary extraction
 * - Ward details inspection with area calculation and assigned routing rules
 * - Administrative ward creation with MultiPolygon boundary ingestion (Admin only)
 * - Administrative ward updates and active status toggles (Admin only)
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'WARD_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Lists geographic wards with PostGIS boundary GeoJSON, centroids, and complaint stats.
 *
 * @param {object} params
 * @param {boolean} [params.isActive]
 * @param {string} [params.search]
 * @returns {Promise<Array>} List of ward objects.
 */
async function listWards({ isActive = null, search = null } = {}) {
  const pool = getPool();
  const conditions = [];
  const values = [];

  if (isActive !== null && isActive !== undefined) {
    values.push(isActive);
    conditions.push(`w.is_active = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(w.name ILIKE $${values.length} OR w.ward_number ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const query = `
    SELECT 
      w.id,
      w.ward_number,
      w.name,
      w.description,
      w.is_active,
      ST_AsGeoJSON(w.boundary)::json AS geojson,
      ST_AsGeoJSON(ST_Centroid(w.boundary))::json AS centroid,
      ROUND((ST_Area(w.boundary::geography) / 1000000.0)::numeric, 2) AS area_sqkm,
      (SELECT COUNT(*)::INTEGER FROM complaints c WHERE c.ward_id = w.id) AS complaint_count,
      (SELECT COUNT(*)::INTEGER FROM complaints c WHERE c.ward_id = w.id AND c.status NOT IN ('RESOLVED', 'CLOSED')) AS active_complaints_count,
      w.created_at,
      w.updated_at
    FROM wards w
    ${whereClause}
    ORDER BY w.ward_number ASC;
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Retrieves a single ward by UUID with full PostGIS geometry and associated routing rules.
 *
 * @param {string} id - Ward UUID.
 * @returns {Promise<object>} Ward object.
 */
async function getWardById(id) {
  const pool = getPool();

  const query = `
    SELECT 
      w.id,
      w.ward_number,
      w.name,
      w.description,
      w.is_active,
      ST_AsGeoJSON(w.boundary)::json AS geojson,
      ST_AsGeoJSON(ST_Centroid(w.boundary))::json AS centroid,
      ROUND((ST_Area(w.boundary::geography) / 1000000.0)::numeric, 2) AS area_sqkm,
      (SELECT COUNT(*)::INTEGER FROM complaints c WHERE c.ward_id = w.id) AS complaint_count,
      (SELECT COUNT(*)::INTEGER FROM complaints c WHERE c.ward_id = w.id AND c.status NOT IN ('RESOLVED', 'CLOSED')) AS active_complaints_count,
      w.created_at,
      w.updated_at
    FROM wards w
    WHERE w.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('Ward not found.', 404, 'WARD_NOT_FOUND');
  }

  const ward = result.rows[0];

  // Fetch associated routing rules
  const rulesQuery = `
    SELECT 
      ar.id,
      ar.priority,
      ar.is_active,
      c.id AS category_id,
      c.name AS category_name,
      c.code AS category_code,
      d.id AS department_id,
      d.name AS department_name,
      d.code AS department_code
    FROM assignment_rules ar
    JOIN departments d ON d.id = ar.department_id
    LEFT JOIN categories c ON c.id = ar.category_id
    WHERE ar.ward_id = $1
    ORDER BY ar.priority DESC;
  `;
  const rulesResult = await pool.query(rulesQuery, [id]);
  ward.assignment_rules = rulesResult.rows;

  return ward;
}

/**
 * Creates a new geographic ward with optional PostGIS boundary (Admin only).
 *
 * @param {object} params
 * @param {string} params.name - Ward display name.
 * @param {string} params.wardNumber - Unique ward identifier (e.g. WARD-12).
 * @param {string} [params.description] - Description of the geographic area.
 * @param {boolean} [params.isActive=true] - Active flag.
 * @param {object} [params.boundary] - GeoJSON geometry (Polygon or MultiPolygon).
 * @returns {Promise<object>} Created ward object.
 */
async function createWard({ name, wardNumber, description = null, isActive = true, boundary = null }) {
  const pool = getPool();

  // 1. Check duplicate ward_number
  const numberCheck = await pool.query('SELECT id FROM wards WHERE UPPER(ward_number) = UPPER($1);', [wardNumber.trim()]);
  if (numberCheck.rows.length > 0) {
    throw createError('A ward with this ward number already exists.', 409, 'DUPLICATE_WARD_NUMBER');
  }

  // 2. Check duplicate name
  const nameCheck = await pool.query('SELECT id FROM wards WHERE LOWER(name) = LOWER($1);', [name.trim()]);
  if (nameCheck.rows.length > 0) {
    throw createError('A ward with this name already exists.', 409, 'WARD_EXISTS');
  }

  // 3. Insert
  let insertQuery;
  let values;

  if (boundary) {
    const geojsonStr = typeof boundary === 'string' ? boundary : JSON.stringify(boundary);
    insertQuery = `
      INSERT INTO wards (name, ward_number, description, is_active, boundary)
      VALUES ($1, $2, $3, $4, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($5), 4326)))
      RETURNING id;
    `;
    values = [name.trim(), wardNumber.trim().toUpperCase(), description || null, isActive !== undefined ? isActive : true, geojsonStr];
  } else {
    insertQuery = `
      INSERT INTO wards (name, ward_number, description, is_active)
      VALUES ($1, $2, $3, $4)
      RETURNING id;
    `;
    values = [name.trim(), wardNumber.trim().toUpperCase(), description || null, isActive !== undefined ? isActive : true];
  }

  const insertResult = await pool.query(insertQuery, values);
  return getWardById(insertResult.rows[0].id);
}

/**
 * Updates an existing geographic ward (Admin only).
 *
 * @param {string} id - Ward UUID.
 * @param {object} updates - Fields to update.
 * @returns {Promise<object>} Updated ward object.
 */
async function updateWard(id, updates = {}) {
  const pool = getPool();

  // 1. Verify ward exists
  const targetWard = await getWardById(id);

  // 2. Check duplicate ward_number if changed
  if (updates.ward_number && updates.ward_number.toUpperCase() !== targetWard.ward_number.toUpperCase()) {
    const numberCheck = await pool.query('SELECT id FROM wards WHERE UPPER(ward_number) = UPPER($1) AND id != $2;', [updates.ward_number.trim(), id]);
    if (numberCheck.rows.length > 0) {
      throw createError('A ward with this ward number already exists.', 409, 'DUPLICATE_WARD_NUMBER');
    }
  }

  // 3. Check duplicate name if changed
  if (updates.name && updates.name.toLowerCase() !== targetWard.name.toLowerCase()) {
    const nameCheck = await pool.query('SELECT id FROM wards WHERE LOWER(name) = LOWER($1) AND id != $2;', [updates.name.trim(), id]);
    if (nameCheck.rows.length > 0) {
      throw createError('A ward with this name already exists.', 409, 'WARD_EXISTS');
    }
  }

  // 4. Dynamic UPDATE
  const setClauses = [];
  const values = [];

  if (updates.name !== undefined) {
    values.push(updates.name.trim());
    setClauses.push(`name = $${values.length}`);
  }

  if (updates.ward_number !== undefined) {
    values.push(updates.ward_number.trim().toUpperCase());
    setClauses.push(`ward_number = $${values.length}`);
  }

  if (updates.description !== undefined) {
    values.push(updates.description || null);
    setClauses.push(`description = $${values.length}`);
  }

  if (updates.is_active !== undefined) {
    values.push(updates.is_active);
    setClauses.push(`is_active = $${values.length}`);
  }

  if (updates.boundary !== undefined) {
    if (updates.boundary === null) {
      setClauses.push('boundary = NULL');
    } else {
      const geojsonStr = typeof updates.boundary === 'string' ? updates.boundary : JSON.stringify(updates.boundary);
      values.push(geojsonStr);
      setClauses.push(`boundary = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($${values.length}), 4326))`);
    }
  }

  if (setClauses.length === 0) {
    return targetWard;
  }

  values.push(id);
  const updateQuery = `
    UPDATE wards
    SET ${setClauses.join(', ')}
    WHERE id = $${values.length}
    RETURNING id;
  `;

  await pool.query(updateQuery, values);
  return getWardById(id);
}

module.exports = {
  listWards,
  getWardById,
  createWard,
  updateWard,
};
