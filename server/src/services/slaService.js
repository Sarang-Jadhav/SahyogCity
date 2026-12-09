/**
 * SahyogCity Backend — SLA Rules Management Service
 *
 * Implements data-access and business logic for configurable SLA resolution policies:
 * - SLA rules listing with joined category and department metadata
 * - SLA rule details retrieval with linked category taxonomy context
 * - Administrative creation of category-specific and global default SLA rules (Admin only)
 * - Administrative updates, threshold adjustments, and active status toggles (Admin only)
 * - Strict enforcement of database constraints and unique combinations
 */

'use strict';

const { getPool } = require('../config/database');

function createError(message, statusCode = 400, code = 'SLA_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Lists SLA rules with joined category and department metadata.
 *
 * @param {object} params
 * @param {string} [params.categoryId] - Category UUID, or 'global'/'null' for global defaults.
 * @param {string} [params.priority] - Filter by priority ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL').
 * @param {boolean} [params.isActive] - Filter by active status.
 * @param {string} [params.search] - Search keyword across category name, code, or department name.
 * @returns {Promise<Array>} List of SLA rule objects.
 */
async function listSlaRules({ categoryId = null, priority = null, isActive = null, search = null } = {}) {
  const pool = getPool();
  const conditions = [];
  const values = [];

  if (categoryId) {
    if (categoryId === 'global' || categoryId === 'null') {
      conditions.push('sr.category_id IS NULL');
    } else {
      values.push(categoryId);
      conditions.push(`sr.category_id = $${values.length}`);
    }
  }

  if (priority) {
    values.push(priority.toUpperCase());
    conditions.push(`sr.priority = $${values.length}`);
  }

  if (isActive !== null && isActive !== undefined) {
    values.push(isActive);
    conditions.push(`sr.is_active = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(
      c.name ILIKE $${values.length} OR 
      c.code ILIKE $${values.length} OR 
      d.name ILIKE $${values.length} OR 
      sr.priority ILIKE $${values.length}
    )`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const query = `
    SELECT 
      sr.id,
      sr.category_id,
      c.name AS category_name,
      c.code AS category_code,
      c.department_id,
      d.name AS department_name,
      d.code AS department_code,
      sr.priority,
      sr.resolution_time_hours,
      sr.warning_threshold_hours,
      sr.escalation_hours,
      sr.is_active,
      sr.created_at,
      sr.updated_at
    FROM sla_rules sr
    LEFT JOIN categories c ON c.id = sr.category_id
    LEFT JOIN departments d ON d.id = c.department_id
    ${whereClause}
    ORDER BY 
      CASE WHEN sr.category_id IS NULL THEN 0 ELSE 1 END,
      c.name ASC,
      CASE sr.priority
        WHEN 'CRITICAL' THEN 1
        WHEN 'HIGH' THEN 2
        WHEN 'MEDIUM' THEN 3
        WHEN 'LOW' THEN 4
        ELSE 5
      END ASC;
  `;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Retrieves a single SLA rule by UUID with joined category and department information.
 *
 * @param {string} id - SLA rule UUID.
 * @returns {Promise<object>} SLA rule record.
 */
async function getSlaRuleById(id) {
  const pool = getPool();

  const query = `
    SELECT 
      sr.id,
      sr.category_id,
      c.name AS category_name,
      c.code AS category_code,
      c.department_id,
      d.name AS department_name,
      d.code AS department_code,
      sr.priority,
      sr.resolution_time_hours,
      sr.warning_threshold_hours,
      sr.escalation_hours,
      sr.is_active,
      sr.created_at,
      sr.updated_at
    FROM sla_rules sr
    LEFT JOIN categories c ON c.id = sr.category_id
    LEFT JOIN departments d ON d.id = c.department_id
    WHERE sr.id = $1;
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    throw createError('SLA rule not found.', 404, 'SLA_RULE_NOT_FOUND');
  }

  return result.rows[0];
}

/**
 * Creates a new SLA rule (Admin only).
 *
 * @param {object} params
 * @param {string|null} [params.categoryId] - Optional category UUID.
 * @param {string} params.priority - Priority level ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL').
 * @param {number} params.resolutionTimeHours - Resolution target duration.
 * @param {number} [params.warningThresholdHours] - Warning threshold.
 * @param {number} [params.escalationHours] - Escalation trigger duration.
 * @param {boolean} [params.isActive=true] - Active flag.
 * @returns {Promise<object>} Created SLA rule.
 */
async function createSlaRule({
  categoryId = null,
  priority,
  resolutionTimeHours,
  warningThresholdHours = null,
  escalationHours = null,
  isActive = true,
}) {
  const pool = getPool();

  // 1. Verify category exists if categoryId is provided
  if (categoryId) {
    const catCheck = await pool.query('SELECT id FROM categories WHERE id = $1;', [categoryId]);
    if (catCheck.rows.length === 0) {
      throw createError('Associated category not found.', 404, 'CATEGORY_NOT_FOUND');
    }
  }

  // 2. Validate hierarchy constraints
  const resHours = parseInt(resolutionTimeHours, 10);
  if (isNaN(resHours) || resHours <= 0) {
    throw createError('Resolution time hours must be a positive integer.', 400, 'INVALID_RESOLUTION_TIME');
  }

  const warnHours = warningThresholdHours ? parseInt(warningThresholdHours, 10) : null;
  if (warnHours !== null && (warnHours <= 0 || warnHours > resHours)) {
    throw createError('Warning threshold must be > 0 and <= resolution time hours.', 400, 'INVALID_WARNING_THRESHOLD');
  }

  const escHours = escalationHours ? parseInt(escalationHours, 10) : null;
  if (escHours !== null && escHours < resHours) {
    throw createError('Escalation hours must be >= resolution time hours.', 400, 'INVALID_ESCALATION_THRESHOLD');
  }

  // 3. Check duplicate (category_id, priority)
  if (categoryId) {
    const dupCheck = await pool.query(
      'SELECT id FROM sla_rules WHERE category_id = $1 AND priority = $2;',
      [categoryId, priority.toUpperCase()]
    );
    if (dupCheck.rows.length > 0) {
      throw createError('An SLA rule for this category and priority already exists.', 409, 'DUPLICATE_SLA_RULE');
    }
  } else {
    const globalDupCheck = await pool.query(
      'SELECT id FROM sla_rules WHERE category_id IS NULL AND priority = $1;',
      [priority.toUpperCase()]
    );
    if (globalDupCheck.rows.length > 0) {
      throw createError('A global SLA rule for this priority already exists.', 409, 'DUPLICATE_SLA_RULE');
    }
  }

  // 4. Insert rule
  const insertQuery = `
    INSERT INTO sla_rules (
      category_id,
      priority,
      resolution_time_hours,
      warning_threshold_hours,
      escalation_hours,
      is_active
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id;
  `;

  const values = [
    categoryId || null,
    priority.toUpperCase(),
    resHours,
    warnHours,
    escHours,
    isActive !== undefined ? isActive : true,
  ];

  const insertResult = await pool.query(insertQuery, values);
  return getSlaRuleById(insertResult.rows[0].id);
}

/**
 * Updates an existing SLA rule (Admin only).
 *
 * @param {string} id - SLA rule UUID.
 * @param {object} updates - Fields to update.
 * @returns {Promise<object>} Updated SLA rule.
 */
async function updateSlaRule(id, updates = {}) {
  const pool = getPool();

  // 1. Verify rule exists
  const existingRule = await getSlaRuleById(id);

  // 2. Determine target values for constraint validation
  const targetCategoryId = updates.category_id !== undefined ? updates.category_id : existingRule.category_id;
  const targetPriority = updates.priority !== undefined ? updates.priority.toUpperCase() : existingRule.priority;
  const targetResHours = updates.resolution_time_hours !== undefined ? parseInt(updates.resolution_time_hours, 10) : existingRule.resolution_time_hours;
  const targetWarnHours = updates.warning_threshold_hours !== undefined
    ? (updates.warning_threshold_hours !== null ? parseInt(updates.warning_threshold_hours, 10) : null)
    : existingRule.warning_threshold_hours;
  const targetEscHours = updates.escalation_hours !== undefined
    ? (updates.escalation_hours !== null ? parseInt(updates.escalation_hours, 10) : null)
    : existingRule.escalation_hours;

  // 3. Validate category if changed and not null
  if (updates.category_id !== undefined && updates.category_id !== null) {
    const catCheck = await pool.query('SELECT id FROM categories WHERE id = $1;', [updates.category_id]);
    if (catCheck.rows.length === 0) {
      throw createError('Associated category not found.', 404, 'CATEGORY_NOT_FOUND');
    }
  }

  // 4. Validate constraints on merged target values
  if (targetResHours <= 0) {
    throw createError('Resolution time hours must be a positive integer.', 400, 'INVALID_RESOLUTION_TIME');
  }

  if (targetWarnHours !== null && (targetWarnHours <= 0 || targetWarnHours > targetResHours)) {
    throw createError('Warning threshold must be > 0 and <= resolution time hours.', 400, 'INVALID_WARNING_THRESHOLD');
  }

  if (targetEscHours !== null && targetEscHours < targetResHours) {
    throw createError('Escalation hours must be >= resolution time hours.', 400, 'INVALID_ESCALATION_THRESHOLD');
  }

  // 5. Check duplicate uniqueness if category or priority changed
  const categoryChanged = updates.category_id !== undefined && updates.category_id !== existingRule.category_id;
  const priorityChanged = updates.priority !== undefined && updates.priority.toUpperCase() !== existingRule.priority;

  if (categoryChanged || priorityChanged) {
    if (targetCategoryId) {
      const dupCheck = await pool.query(
        'SELECT id FROM sla_rules WHERE category_id = $1 AND priority = $2 AND id != $3;',
        [targetCategoryId, targetPriority, id]
      );
      if (dupCheck.rows.length > 0) {
        throw createError('An SLA rule for this category and priority already exists.', 409, 'DUPLICATE_SLA_RULE');
      }
    } else {
      const globalDupCheck = await pool.query(
        'SELECT id FROM sla_rules WHERE category_id IS NULL AND priority = $1 AND id != $2;',
        [targetPriority, id]
      );
      if (globalDupCheck.rows.length > 0) {
        throw createError('A global SLA rule for this priority already exists.', 409, 'DUPLICATE_SLA_RULE');
      }
    }
  }

  // 6. Dynamic UPDATE
  const setClauses = [];
  const values = [];

  if (updates.category_id !== undefined) {
    values.push(updates.category_id || null);
    setClauses.push(`category_id = $${values.length}`);
  }

  if (updates.priority !== undefined) {
    values.push(updates.priority.toUpperCase());
    setClauses.push(`priority = $${values.length}`);
  }

  if (updates.resolution_time_hours !== undefined) {
    values.push(targetResHours);
    setClauses.push(`resolution_time_hours = $${values.length}`);
  }

  if (updates.warning_threshold_hours !== undefined) {
    values.push(targetWarnHours);
    setClauses.push(`warning_threshold_hours = $${values.length}`);
  }

  if (updates.escalation_hours !== undefined) {
    values.push(targetEscHours);
    setClauses.push(`escalation_hours = $${values.length}`);
  }

  if (updates.is_active !== undefined) {
    values.push(updates.is_active);
    setClauses.push(`is_active = $${values.length}`);
  }

  if (setClauses.length === 0) {
    return existingRule;
  }

  values.push(id);
  const updateQuery = `
    UPDATE sla_rules
    SET ${setClauses.join(', ')}
    WHERE id = $${values.length}
    RETURNING id;
  `;

  await pool.query(updateQuery, values);
  return getSlaRuleById(id);
}

module.exports = {
  listSlaRules,
  getSlaRuleById,
  createSlaRule,
  updateSlaRule,
};
