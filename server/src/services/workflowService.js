/**
 * SahyogCity Backend — Authority Workflow Service
 *
 * Implements core lifecycle workflow operations for municipal authorities:
 * - Complaint verification (Department Head / Admin)
 * - Department & Officer assignment/reassignment with workload balancing
 * - SLA resolution deadline calculation from database rules
 * - Officer start-progress lifecycle transition (ASSIGNED -> IN_PROGRESS)
 * - Complaint escalation handling (manual / SLA breach)
 * - Status transition audit trail logging in complaint_status_history
 * - Automated in-app notification dispatch in notifications table
 */

'use strict';

const { getPool } = require('../config/database');
const complaintService = require('./complaintService');
const emitter = require('../realtime/emitter');

function createError(message, statusCode = 400, code = 'WORKFLOW_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

const DEFAULT_SLA_HOURS = {
  LOW: 72,
  MEDIUM: 48,
  HIGH: 24,
  CRITICAL: 12,
};

/**
 * Calculates the SLA resolution deadline for a category and priority based on sla_rules.
 *
 * @param {string|null} categoryId - Civic category UUID.
 * @param {string} priority - Priority level ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL').
 * @param {Date} [baseDate=new Date()] - Starting timestamp.
 * @returns {Promise<Date>} Calculated SLA deadline.
 */
async function calculateSlaDeadline(categoryId, priority, baseDate = new Date()) {
  const pool = getPool();
  let hours = DEFAULT_SLA_HOURS[priority] || 48;

  // 1. Try category-specific SLA rule
  if (categoryId) {
    const catRule = await pool.query(
      'SELECT resolution_time_hours FROM sla_rules WHERE category_id = $1 AND priority = $2 AND is_active = true LIMIT 1;',
      [categoryId, priority]
    );
    if (catRule.rows.length > 0) {
      hours = catRule.rows[0].resolution_time_hours;
      return new Date(baseDate.getTime() + hours * 60 * 60 * 1000);
    }
  }

  // 2. Try global priority SLA rule
  const globalRule = await pool.query(
    'SELECT resolution_time_hours FROM sla_rules WHERE category_id IS NULL AND priority = $1 AND is_active = true LIMIT 1;',
    [priority]
  );
  if (globalRule.rows.length > 0) {
    hours = globalRule.rows[0].resolution_time_hours;
  }

  return new Date(baseDate.getTime() + hours * 60 * 60 * 1000);
}

/**
 * Verifies a complaint, optionally overriding priority, severity, or department.
 * Accessible by Department Head (for own dept) and Admin.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} params
 * @param {string} [params.priority]
 * @param {string} [params.severity]
 * @param {string} [params.departmentId]
 * @param {string} [params.remarks]
 * @returns {Promise<object>} Updated complaint.
 */
async function verifyComplaint(complaintId, user, { priority, severity, departmentId, remarks } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // Lifecycle check: cannot verify resolved or closed complaints
  if (['RESOLVED', 'CLOSED'].includes(complaint.status)) {
    throw createError(
      `Cannot verify a complaint that is already ${complaint.status}.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // Department Head scoping
  if (user.role === 'department_head') {
    const headRes = await pool.query('SELECT department_id FROM officers WHERE user_id = $1;', [user.id]);
    if (headRes.rows.length === 0) {
      throw createError('Department Head profile not found.', 403, 'FORBIDDEN');
    }
    const headDeptId = headRes.rows[0].department_id;
    if (complaint.department_id && complaint.department_id !== headDeptId) {
      throw createError('You cannot verify complaints outside your department.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }
  }

  const finalPriority = priority || complaint.priority;
  const finalSeverity = severity || complaint.severity;
  const finalDeptId = departmentId || complaint.department_id;

  // Validate target department if changed
  if (departmentId && departmentId !== complaint.department_id) {
    const deptCheck = await pool.query('SELECT id, is_active FROM departments WHERE id = $1;', [departmentId]);
    if (deptCheck.rows.length === 0 || !deptCheck.rows[0].is_active) {
      throw createError('Specified department does not exist or is inactive.', 400, 'INVALID_DEPARTMENT');
    }
  }

  const slaDeadline = await calculateSlaDeadline(complaint.category_id, finalPriority);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Update complaint record
    const updateQuery = `
      UPDATE complaints
      SET status = 'VERIFIED',
          priority = $1,
          severity = $2,
          department_id = $3,
          sla_deadline = $4
      WHERE id = $5;
    `;
    await client.query(updateQuery, [finalPriority, finalSeverity, finalDeptId, slaDeadline, complaintId]);

    // Insert status history
    const historyRemarks = remarks || 'Complaint verified by municipal authority.';
    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, $2, $3, 'VERIFIED', $4, $5);
    `, [
      complaintId,
      user.id,
      complaint.status,
      historyRemarks,
      JSON.stringify({ priority: finalPriority, severity: finalSeverity, departmentId: finalDeptId }),
    ]);

    // Send in-app notification to citizen
    const notifRes = await client.query(`
      INSERT INTO notifications (user_id, title, message, type, metadata)
      VALUES ($1, $2, $3, 'COMPLAINT_VERIFIED', $4)
      RETURNING id, user_id, title, message, type, metadata, created_at;
    `, [
      complaint.citizen_id,
      'Complaint Verified',
      `Your complaint "${complaint.title}" has been verified by the municipal authority.`,
      JSON.stringify({ complaintId, status: 'VERIFIED' }),
    ]);
    const citizenNotif = notifRes.rows[0];

    await client.query('COMMIT');

    const updatedComplaint = await complaintService.getComplaintById(complaintId, user);

    // Post-commit failure-isolated realtime emissions
    try {
      if (citizenNotif) {
        emitter.emitNotificationNew(citizenNotif);
      }

      let assignedOfficerUserId = null;
      if (complaint.assigned_officer_id) {
        const offRes = await pool.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
        assignedOfficerUserId = offRes.rows[0]?.user_id || null;
      }

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: finalDeptId,
        assignedOfficerUserId,
        previousStatus: complaint.status,
        newStatus: 'VERIFIED',
        title: complaint.title,
        changedBy: user.id,
        remarks: historyRemarks,
        metadata: { priority: finalPriority, severity: finalSeverity, departmentId: finalDeptId },
      });
    } catch (emitErr) {
      console.error('[workflowService] Realtime broadcast error in verifyComplaint:', emitErr.message);
    }

    return updatedComplaint;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Assigns or reassigns a complaint to a department and/or officer.
 * Handles automatic workload counter increment/decrement.
 * Accessible by Department Head (for own dept) and Admin.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} params
 * @param {string} [params.departmentId] - Target department UUID.
 * @param {string} [params.officerId] - Target officer UUID.
 * @param {string} [params.remarks]
 * @returns {Promise<object>} Updated complaint.
 */
async function assignComplaint(complaintId, user, { departmentId, officerId, remarks } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // Lifecycle check: cannot assign resolved or closed complaints
  if (['RESOLVED', 'CLOSED'].includes(complaint.status)) {
    throw createError(
      `Cannot assign a complaint that is already ${complaint.status}.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  let targetDeptId = departmentId || complaint.department_id;

  // Department Head scoping
  if (user.role === 'department_head') {
    const headRes = await pool.query('SELECT department_id FROM officers WHERE user_id = $1;', [user.id]);
    if (headRes.rows.length === 0) {
      throw createError('Department Head profile not found.', 403, 'FORBIDDEN');
    }
    const headDeptId = headRes.rows[0].department_id;
    if (targetDeptId && targetDeptId !== headDeptId) {
      throw createError('You cannot assign complaints to other departments.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }
    targetDeptId = headDeptId;
  }

  if (!targetDeptId) {
    throw createError('A department must be assigned to the complaint.', 400, 'DEPARTMENT_REQUIRED');
  }

  let targetOfficer = null;
  if (officerId) {
    const offRes = await pool.query(
      'SELECT id, user_id, department_id, is_available, current_workload FROM officers WHERE id = $1;',
      [officerId]
    );
    if (offRes.rows.length === 0) {
      throw createError('Specified officer not found.', 404, 'OFFICER_NOT_FOUND');
    }
    targetOfficer = offRes.rows[0];

    if (targetOfficer.department_id !== targetDeptId) {
      throw createError('Officer does not belong to the target department.', 400, 'OFFICER_DEPARTMENT_MISMATCH');
    }

    if (!targetOfficer.is_available) {
      throw createError('Specified officer is currently unavailable for assignments.', 400, 'OFFICER_UNAVAILABLE');
    }
  }

  const slaDeadline = await calculateSlaDeadline(complaint.category_id, complaint.priority);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Workload balancing: If reassigning from existing officer, decrement old officer's workload
    if (complaint.assigned_officer_id && complaint.assigned_officer_id !== officerId) {
      await client.query(
        'UPDATE officers SET current_workload = GREATEST(0, current_workload - 1) WHERE id = $1;',
        [complaint.assigned_officer_id]
      );
    }

    // 2. Increment new officer's workload if assigning
    if (targetOfficer && complaint.assigned_officer_id !== officerId) {
      await client.query(
        'UPDATE officers SET current_workload = current_workload + 1 WHERE id = $1;',
        [targetOfficer.id]
      );
    }

    // 3. Update complaint record
    await client.query(`
      UPDATE complaints
      SET department_id = $1,
          assigned_officer_id = $2,
          status = 'ASSIGNED',
          sla_deadline = $3
      WHERE id = $4;
    `, [targetDeptId, officerId || complaint.assigned_officer_id || null, slaDeadline, complaintId]);

    // 4. Record status history
    const historyRemarks = remarks || (officerId ? 'Assigned to field officer.' : 'Assigned to department.');
    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, $2, $3, 'ASSIGNED', $4, $5);
    `, [
      complaintId,
      user.id,
      complaint.status,
      historyRemarks,
      JSON.stringify({ departmentId: targetDeptId, officerId: officerId || null }),
    ]);

    // 5. Notifications
    let officerNotif = null;
    if (targetOfficer) {
      const offNotifRes = await client.query(`
        INSERT INTO notifications (user_id, title, message, type, metadata)
        VALUES ($1, $2, $3, 'COMPLAINT_ASSIGNED', $4)
        RETURNING id, user_id, title, message, type, metadata, created_at;
      `, [
        targetOfficer.user_id,
        'New Complaint Assigned',
        `You have been assigned to handle civic complaint: "${complaint.title}".`,
        JSON.stringify({ complaintId, role: 'officer' }),
      ]);
      officerNotif = offNotifRes.rows[0];
    }

    const citNotifRes = await client.query(`
      INSERT INTO notifications (user_id, title, message, type, metadata)
      VALUES ($1, $2, $3, 'COMPLAINT_ASSIGNED', $4)
      RETURNING id, user_id, title, message, type, metadata, created_at;
    `, [
      complaint.citizen_id,
      'Complaint Assigned',
      `Your complaint "${complaint.title}" has been assigned for resolution.`,
      JSON.stringify({ complaintId, status: 'ASSIGNED' }),
    ]);
    const citizenNotif = citNotifRes.rows[0];

    // Lookup previous officer user id if reassigning
    let prevOfficerUserId = null;
    if (complaint.assigned_officer_id && complaint.assigned_officer_id !== (targetOfficer ? targetOfficer.id : officerId)) {
      const prevOffRes = await client.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
      prevOfficerUserId = prevOffRes.rows[0]?.user_id || null;
    }

    await client.query('COMMIT');

    const updatedComplaint = await complaintService.getComplaintById(complaintId, user);

    // Post-commit failure-isolated realtime emissions
    try {
      if (officerNotif) emitter.emitNotificationNew(officerNotif);
      if (citizenNotif) emitter.emitNotificationNew(citizenNotif);

      emitter.emitComplaintAssignment({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: targetDeptId,
        officerId: targetOfficer ? targetOfficer.id : (officerId || complaint.assigned_officer_id || null),
        officerUserId: targetOfficer?.user_id || null,
        previousOfficerId: complaint.assigned_officer_id || null,
        previousOfficerUserId: prevOfficerUserId,
        title: complaint.title,
        isReassignment: Boolean(complaint.assigned_officer_id && complaint.assigned_officer_id !== (targetOfficer ? targetOfficer.id : officerId)),
        assignedBy: user.id,
      });

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: targetDeptId,
        assignedOfficerUserId: targetOfficer?.user_id || null,
        previousStatus: complaint.status,
        newStatus: 'ASSIGNED',
        title: complaint.title,
        changedBy: user.id,
        remarks: historyRemarks,
        metadata: { departmentId: targetDeptId, officerId: officerId || null },
      });
    } catch (emitErr) {
      console.error('[workflowService] Realtime broadcast error in assignComplaint:', emitErr.message);
    }

    return updatedComplaint;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Transitions an assigned complaint into IN_PROGRESS status.
 * Accessible by Assigned Officer, Department Head, and Admin.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} params
 * @param {string} [params.remarks]
 * @returns {Promise<object>} Updated complaint.
 */
async function startProgress(complaintId, user, { remarks } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // Officers can only start progress on complaints assigned to them
  if (user.role === 'officer') {
    const offRes = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [user.id]);
    if (offRes.rows.length === 0 || complaint.assigned_officer_id !== offRes.rows[0].id) {
      throw createError('You are not assigned to work on this complaint.', 403, 'NOT_ASSIGNED_OFFICER');
    }
  }

  if (!['ASSIGNED', 'REOPENED', 'ESCALATED'].includes(complaint.status)) {
    throw createError(
      `Cannot start progress on a complaint with status ${complaint.status}.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      "UPDATE complaints SET status = 'IN_PROGRESS' WHERE id = $1;",
      [complaintId]
    );

    const historyRemarks = remarks || 'Field work initiated on complaint.';
    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, $2, $3, 'IN_PROGRESS', $4, $5);
    `, [
      complaintId,
      user.id,
      complaint.status,
      historyRemarks,
      JSON.stringify({ startedBy: user.id }),
    ]);

    const citNotifRes = await client.query(`
      INSERT INTO notifications (user_id, title, message, type, metadata)
      VALUES ($1, $2, $3, 'COMPLAINT_IN_PROGRESS', $4)
      RETURNING id, user_id, title, message, type, metadata, created_at;
    `, [
      complaint.citizen_id,
      'Work In Progress',
      `Field work has commenced on your complaint: "${complaint.title}".`,
      JSON.stringify({ complaintId, status: 'IN_PROGRESS' }),
    ]);
    const citizenNotif = citNotifRes.rows[0];

    await client.query('COMMIT');

    const updatedComplaint = await complaintService.getComplaintById(complaintId, user);

    // Post-commit failure-isolated realtime emissions
    try {
      if (citizenNotif) {
        emitter.emitNotificationNew(citizenNotif);
      }

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId: user.id,
        previousStatus: complaint.status,
        newStatus: 'IN_PROGRESS',
        title: complaint.title,
        changedBy: user.id,
        remarks: historyRemarks,
        metadata: { startedBy: user.id },
      });
    } catch (emitErr) {
      console.error('[workflowService] Realtime broadcast error in startProgress:', emitErr.message);
    }

    return updatedComplaint;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Escalates a complaint due to SLA breach or supervisory priority.
 * Accessible by Officer, Department Head, and Admin.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} params
 * @param {string} [params.reason] - Escalation reason.
 * @param {string} [params.remarks]
 * @returns {Promise<object>} Updated complaint.
 */
async function escalateComplaint(complaintId, user, { reason, remarks } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  if (['RESOLVED', 'CLOSED'].includes(complaint.status)) {
    throw createError(
      `Cannot escalate a complaint that is already ${complaint.status}.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
    throw createError('Escalation reason is required.', 400, 'VALIDATION_ERROR');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      "UPDATE complaints SET status = 'ESCALATED' WHERE id = $1;",
      [complaintId]
    );

    const escalationReason = reason.trim();
    const historyRemarks = remarks || `Complaint escalated: ${escalationReason}`;

    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, $2, $3, 'ESCALATED', $4, $5);
    `, [
      complaintId,
      user.id,
      complaint.status,
      historyRemarks,
      JSON.stringify({ reason: escalationReason, escalatedBy: user.id }),
    ]);

    const generatedHeadNotifs = [];

    // Notify Department Head if assigned
    if (complaint.department_id) {
      const headRes = await client.query(`
        SELECT u.id 
        FROM users u 
        JOIN officers o ON o.user_id = u.id 
        WHERE u.role_id = 'department_head' AND o.department_id = $1;
      `, [complaint.department_id]);

      for (const head of headRes.rows) {
        const notifRes = await client.query(`
          INSERT INTO notifications (user_id, title, message, type, metadata)
          VALUES ($1, $2, $3, 'COMPLAINT_ESCALATED', $4)
          RETURNING id, user_id, title, message, type, metadata, created_at;
        `, [
          head.id,
          'Complaint Escalated',
          `Complaint "${complaint.title}" has been escalated: ${escalationReason}`,
          JSON.stringify({ complaintId, reason: escalationReason }),
        ]);
        if (notifRes.rows[0]) {
          generatedHeadNotifs.push(notifRes.rows[0]);
        }
      }
    }

    // Lookup assigned officer user id if present
    let assignedOfficerUserId = null;
    if (complaint.assigned_officer_id) {
      const offRes = await client.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
      assignedOfficerUserId = offRes.rows[0]?.user_id || null;
    }

    await client.query('COMMIT');

    const updatedComplaint = await complaintService.getComplaintById(complaintId, user);

    // Post-commit failure-isolated realtime emissions
    try {
      for (const hn of generatedHeadNotifs) {
        emitter.emitNotificationNew(hn);
      }

      emitter.emitComplaintEscalation({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId,
        title: complaint.title,
        reason: escalationReason,
        escalatedBy: user.id,
      });

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId,
        previousStatus: complaint.status,
        newStatus: 'ESCALATED',
        title: complaint.title,
        changedBy: user.id,
        remarks: historyRemarks,
        metadata: { reason: escalationReason },
      });
    } catch (emitErr) {
      console.error('[workflowService] Realtime broadcast error in escalateComplaint:', emitErr.message);
    }

    return updatedComplaint;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  verifyComplaint,
  assignComplaint,
  startProgress,
  escalateComplaint,
  calculateSlaDeadline,
};
