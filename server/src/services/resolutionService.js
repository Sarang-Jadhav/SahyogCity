/**
 * SahyogCity Backend — Resolution & Citizen Review Service
 *
 * Implements final lifecycle transitions for civic complaints:
 * - Officer resolution submission (IN_PROGRESS -> RESOLVED) with atomic workload decrement
 * - Resolution media evidence uploads to MinIO resolution-media bucket
 * - Resolution details retrieval with officer and media joins
 * - Citizen resolution review & acceptance (RESOLVED -> CLOSED) with satisfaction ratings
 * - Citizen resolution rejection & reopening (RESOLVED -> REOPENED) with mandatory reason and workload re-balancing
 * - Immutable status transition audit logging in complaint_status_history
 * - Automated in-app notification dispatch in notifications table
 */

'use strict';

const crypto = require('crypto');
const path = require('path');
const { getPool } = require('../config/database');
const complaintService = require('./complaintService');
const mediaStorage = require('./mediaStorageService');
const emitter = require('../realtime/emitter');

function createError(message, statusCode = 400, code = 'RESOLUTION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function sanitizeFilename(originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  const base = path.basename(originalName || 'media', ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${base || 'file'}${ext}`;
}

/**
 * Submits resolution details for an assigned complaint and transitions status to RESOLVED.
 * Accessible by Assigned Officer, Department Head (for complaint's department), and Admin.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user { id, role }.
 * @param {object} params
 * @param {string} params.resolutionNotes - Detailed description of resolution.
 * @param {string} [params.actionTaken] - Specific action taken.
 * @returns {Promise<object>} Updated complaint and resolution record.
 */
async function resolveComplaint(complaintId, user, { resolutionNotes, actionTaken } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // 1. Authorization checks
  let officerRecordId = null;

  if (user.role === 'officer') {
    const offRes = await pool.query('SELECT id, department_id FROM officers WHERE user_id = $1;', [user.id]);
    if (offRes.rows.length === 0 || complaint.assigned_officer_id !== offRes.rows[0].id) {
      throw createError('You are not the assigned officer for this complaint.', 403, 'NOT_ASSIGNED_OFFICER');
    }
    officerRecordId = offRes.rows[0].id;
  } else if (user.role === 'department_head') {
    const headRes = await pool.query('SELECT id, department_id FROM officers WHERE user_id = $1;', [user.id]);
    if (headRes.rows.length === 0) {
      throw createError('Department Head profile not found.', 403, 'FORBIDDEN');
    }
    if (complaint.department_id && complaint.department_id !== headRes.rows[0].department_id) {
      throw createError('You cannot resolve complaints outside your department.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }
    officerRecordId = complaint.assigned_officer_id || headRes.rows[0].id;
  } else if (user.role === 'admin') {
    // If complaint has assigned officer, use it; otherwise find or fallback to admin's officer or complaint assigned officer
    officerRecordId = complaint.assigned_officer_id;
    if (!officerRecordId) {
      const adminOffRes = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [user.id]);
      if (adminOffRes.rows.length > 0) {
        officerRecordId = adminOffRes.rows[0].id;
      } else {
        // Find any active officer in department or first available officer
        const anyOff = await pool.query('SELECT id FROM officers WHERE is_available = true LIMIT 1;');
        if (anyOff.rows.length > 0) {
          officerRecordId = anyOff.rows[0].id;
        } else {
          const firstOff = await pool.query('SELECT id FROM officers LIMIT 1;');
          officerRecordId = firstOff.rows[0]?.id;
        }
      }
    }
  } else {
    throw createError('Citizens are not authorized to resolve complaints.', 403, 'FORBIDDEN');
  }

  // 2. Lifecycle check: Complaint must be in IN_PROGRESS or ESCALATED
  if (!['IN_PROGRESS', 'ESCALATED'].includes(complaint.status)) {
    throw createError(
      `Cannot resolve a complaint that is in ${complaint.status} status. It must be IN_PROGRESS or ESCALATED.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  if (!resolutionNotes || typeof resolutionNotes !== 'string' || resolutionNotes.trim().length === 0) {
    throw createError('Resolution notes are required.', 400, 'VALIDATION_ERROR');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Insert complaint_resolutions record
    const resInsertQuery = `
      INSERT INTO complaint_resolutions (
        complaint_id, officer_id, resolution_notes, action_taken, resolved_at
      ) VALUES ($1, $2, $3, $4, NOW())
      RETURNING id, complaint_id, officer_id, resolution_notes, action_taken, resolved_at, created_at;
    `;
    const resolutionRes = await client.query(resInsertQuery, [
      complaintId,
      officerRecordId,
      resolutionNotes.trim(),
      actionTaken ? actionTaken.trim() : null,
    ]);
    const resolution = resolutionRes.rows[0];

    // 4. Update complaints record
    await client.query(`
      UPDATE complaints
      SET status = 'RESOLVED',
          resolved_at = NOW()
      WHERE id = $1;
    `, [complaintId]);

    // 5. Decrement assigned officer workload
    if (complaint.assigned_officer_id) {
      await client.query(
        'UPDATE officers SET current_workload = GREATEST(0, current_workload - 1) WHERE id = $1;',
        [complaint.assigned_officer_id]
      );
    }

    // 6. Record status history
    await client.query(`
      INSERT INTO complaint_status_history (
        complaint_id, changed_by, from_status, to_status, remarks, metadata
      ) VALUES ($1, $2, $3, 'RESOLVED', $4, $5);
    `, [
      complaintId,
      user.id,
      complaint.status,
      resolutionNotes.trim(),
      JSON.stringify({ resolutionId: resolution.id, actionTaken: actionTaken || null }),
    ]);

    // 7. Send notification to citizen
    const citNotifRes = await client.query(`
      INSERT INTO notifications (user_id, title, message, type, metadata)
      VALUES ($1, $2, $3, 'COMPLAINT_RESOLVED', $4)
      RETURNING id, user_id, title, message, type, metadata, created_at;
    `, [
      complaint.citizen_id,
      'Complaint Resolved — Review Requested',
      `Your complaint "${complaint.title}" has been resolved by field authorities. Please inspect the resolution and submit your review.`,
      JSON.stringify({ complaintId, resolutionId: resolution.id, status: 'RESOLVED' }),
    ]);
    const citizenNotif = citNotifRes.rows[0];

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
      if (citizenNotif) {
        emitter.emitNotificationNew(citizenNotif);
      }

      emitter.emitComplaintResolution({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId: assignedOfficerUserId || user.id,
        resolutionId: resolution.id,
        resolutionNotes: resolutionNotes.trim(),
        actionTaken: actionTaken ? actionTaken.trim() : null,
        resolvedBy: user.id,
      });

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId: assignedOfficerUserId || user.id,
        previousStatus: complaint.status,
        newStatus: 'RESOLVED',
        title: complaint.title,
        changedBy: user.id,
        remarks: resolutionNotes.trim(),
        metadata: { resolutionId: resolution.id, actionTaken: actionTaken || null },
      });
    } catch (emitErr) {
      console.error('[resolutionService] Realtime broadcast error in resolveComplaint:', emitErr.message);
    }

    return {
      complaint: updatedComplaint,
      resolution,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Uploads resolution media evidence (photo/video) to MinIO's resolution-media bucket.
 *
 * @param {string} complaintId - Target complaint UUID.
 * @param {object} file - Multer file object.
 * @param {string} detectedMediaType - 'IMAGE' | 'VIDEO' | 'AUDIO'.
 * @param {object} user - Authenticated caller { id, role }.
 * @returns {Promise<object>} Created media metadata record.
 */
async function uploadResolutionEvidence(complaintId, file, detectedMediaType, user) {
  if (!file || !file.buffer) {
    throw createError('No file data received for resolution upload.', 400, 'NO_FILE_DATA');
  }

  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // Authorization check
  if (user.role === 'officer') {
    const offRes = await pool.query('SELECT id FROM officers WHERE user_id = $1;', [user.id]);
    if (offRes.rows.length === 0 || complaint.assigned_officer_id !== offRes.rows[0].id) {
      throw createError('You are not authorized to upload resolution evidence for this complaint.', 403, 'NOT_ASSIGNED_OFFICER');
    }
  } else if (user.role === 'citizen') {
    throw createError('Citizens cannot upload officer resolution evidence.', 403, 'FORBIDDEN');
  }

  // Lifecycle check: allow during IN_PROGRESS, ESCALATED, or RESOLVED
  if (!['IN_PROGRESS', 'ESCALATED', 'RESOLVED'].includes(complaint.status)) {
    throw createError(
      `Resolution evidence cannot be uploaded for a complaint with status ${complaint.status}.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  const bucketName = 'resolution-media';
  const fileUuid = crypto.randomUUID();
  const safeFilename = sanitizeFilename(file.originalname);
  const objectName = `resolutions/${complaintId}/${fileUuid}_${safeFilename}`;

  // 1. Upload to MinIO
  await mediaStorage.putMediaObject(
    bucketName,
    objectName,
    file.buffer,
    file.size,
    {
      'Content-Type': file.mimetype,
      'x-amz-meta-complaint-id': complaintId,
      'x-amz-meta-uploader-id': user.id,
      'x-amz-meta-media-type': detectedMediaType,
      'x-amz-meta-is-resolution': 'true',
    }
  );

  // 2. Insert metadata into PostgreSQL
  const insertQuery = `
    INSERT INTO complaint_media (
      complaint_id,
      uploader_id,
      minio_object_name,
      bucket_name,
      file_name,
      mime_type,
      file_size,
      media_type,
      processing_status,
      metadata
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, 'PROCESSED', $9
    )
    RETURNING 
      id,
      complaint_id,
      uploader_id,
      minio_object_name,
      bucket_name,
      file_name,
      mime_type,
      file_size,
      media_type,
      processing_status,
      metadata,
      created_at,
      updated_at;
  `;

  const metaRes = await pool.query(insertQuery, [
    complaintId,
    user.id,
    objectName,
    bucketName,
    safeFilename,
    file.mimetype,
    file.size,
    detectedMediaType,
    JSON.stringify({ is_resolution_evidence: true, originalName: file.originalname }),
  ]);

  return metaRes.rows[0];
}

/**
 * Retrieves resolution details and attached resolution evidence for a complaint.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user.
 * @returns {Promise<object>} Resolution details and evidence attachments.
 */
async function getComplaintResolution(complaintId, user) {
  const pool = getPool();
  await complaintService.getComplaintById(complaintId, user); // RBAC guard

  const resQuery = `
    SELECT 
      cr.id,
      cr.complaint_id,
      cr.officer_id,
      o.badge_number AS officer_badge_number,
      o.designation AS officer_designation,
      u.name AS officer_name,
      u.email AS officer_email,
      cr.resolution_notes,
      cr.action_taken,
      cr.resolved_at,
      cr.created_at
    FROM complaint_resolutions cr
    JOIN officers o ON o.id = cr.officer_id
    JOIN users u ON u.id = o.user_id
    WHERE cr.complaint_id = $1
    ORDER BY cr.created_at DESC
    LIMIT 1;
  `;
  const resolutionRes = await pool.query(resQuery, [complaintId]);

  const evidenceQuery = `
    SELECT 
      id,
      complaint_id,
      uploader_id,
      minio_object_name,
      bucket_name,
      file_name,
      mime_type,
      file_size,
      media_type,
      processing_status,
      metadata,
      created_at
    FROM complaint_media
    WHERE complaint_id = $1
      AND (bucket_name = 'resolution-media' OR metadata->>'is_resolution_evidence' = 'true')
    ORDER BY created_at ASC;
  `;
  const evidenceRes = await pool.query(evidenceQuery, [complaintId]);

  return {
    resolution: resolutionRes.rows[0] || null,
    evidenceMedia: evidenceRes.rows,
  };
}

/**
 * Submits citizen review for a resolved complaint:
 * - If isSatisfied = true: transitions status to CLOSED, records rating and feedback, sets closed_at.
 * - If isSatisfied = false: transitions status to REOPENED, records mandatory rejection reason, increments reopen_count, re-balances officer workload, and dispatches urgent alerts.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} params
 * @param {boolean} params.isSatisfied - Whether citizen accepts resolution.
 * @param {number} [params.rating] - 1 to 5 star rating.
 * @param {string} [params.feedback] - Citizen feedback text.
 * @param {string} [params.rejectionReason] - Mandatory reason if rejecting.
 * @returns {Promise<object>} Updated complaint and review record.
 */
async function submitCitizenReview(complaintId, user, { isSatisfied, rating, feedback, rejectionReason } = {}) {
  const pool = getPool();
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // 1. Authorization check: Only complaint creator or admin can submit citizen review
  if (user.role !== 'admin' && complaint.citizen_id !== user.id) {
    throw createError('You do not have permission to submit a review for another citizen\'s complaint.', 403, 'FORBIDDEN');
  }

  // 2. Lifecycle check: Complaint must be in RESOLVED or CITIZEN_REVIEW status
  if (!['RESOLVED', 'CITIZEN_REVIEW'].includes(complaint.status)) {
    throw createError(
      `Cannot review a complaint with status ${complaint.status}. It must be in RESOLVED status.`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // 3. Validation
  if (typeof isSatisfied !== 'boolean') {
    throw createError('is_satisfied must be a boolean (true or false).', 400, 'VALIDATION_ERROR');
  }

  if (!isSatisfied) {
    if (!rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length === 0) {
      throw createError('Rejection reason is required when rejecting a resolution.', 400, 'VALIDATION_ERROR');
    }
  }

  if (rating !== undefined && rating !== null) {
    const numRating = parseInt(rating, 10);
    if (isNaN(numRating) || numRating < 1 || numRating > 5) {
      throw createError('Rating must be an integer between 1 and 5.', 400, 'VALIDATION_ERROR');
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get latest resolution ID
    const resIdQuery = 'SELECT id FROM complaint_resolutions WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;';
    const resIdRes = await client.query(resIdQuery, [complaintId]);
    const resolutionId = resIdRes.rows[0]?.id || null;

    // 4. Insert citizen_reviews record
    const insertReviewQuery = `
      INSERT INTO citizen_reviews (
        complaint_id,
        citizen_id,
        resolution_id,
        is_satisfied,
        rating,
        feedback,
        rejection_reason,
        reviewed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      RETURNING id, complaint_id, citizen_id, resolution_id, is_satisfied, rating, feedback, rejection_reason, reviewed_at, created_at;
    `;
    const reviewRes = await client.query(insertReviewQuery, [
      complaintId,
      complaint.citizen_id,
      resolutionId,
      isSatisfied,
      rating ? parseInt(rating, 10) : null,
      feedback ? feedback.trim() : null,
      !isSatisfied ? rejectionReason.trim() : null,
    ]);
    const review = reviewRes.rows[0];

    const generatedNotifs = [];

    if (isSatisfied) {
      // ──────── ACCEPT PATH: Transition to CLOSED ────────
      await client.query(`
        UPDATE complaints
        SET status = 'CLOSED',
            closed_at = NOW()
        WHERE id = $1;
      `, [complaintId]);

      // Status history
      const historyRemarks = feedback ? `Resolution accepted by citizen: ${feedback.trim()}` : 'Resolution accepted by citizen. Complaint closed.';
      await client.query(`
        INSERT INTO complaint_status_history (
          complaint_id, changed_by, from_status, to_status, remarks, metadata
        ) VALUES ($1, $2, $3, 'CLOSED', $4, $5);
      `, [
        complaintId,
        user.id,
        complaint.status,
        historyRemarks,
        JSON.stringify({ reviewId: review.id, rating: review.rating, isSatisfied: true }),
      ]);

      // Notify assigned officer if present
      if (complaint.assigned_officer_id) {
        const offUserRes = await client.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
        if (offUserRes.rows.length > 0) {
          const notifRes = await client.query(`
            INSERT INTO notifications (user_id, title, message, type, metadata)
            VALUES ($1, $2, $3, 'COMPLAINT_CLOSED', $4)
            RETURNING id, user_id, title, message, type, metadata, created_at;
          `, [
            offUserRes.rows[0].user_id,
            'Complaint Closed',
            `Citizen accepted resolution for complaint "${complaint.title}". Case successfully closed.`,
            JSON.stringify({ complaintId, reviewId: review.id, rating: review.rating }),
          ]);
          if (notifRes.rows[0]) generatedNotifs.push(notifRes.rows[0]);
        }
      }
    } else {
      // ──────── REJECT PATH: Transition to REOPENED ────────
      const cleanReason = rejectionReason.trim();

      await client.query(`
        UPDATE complaints
        SET status = 'REOPENED',
            reopened_at = NOW(),
            reopen_count = reopen_count + 1
        WHERE id = $1;
      `, [complaintId]);

      // Re-increment officer workload
      if (complaint.assigned_officer_id) {
        await client.query(
          'UPDATE officers SET current_workload = current_workload + 1 WHERE id = $1;',
          [complaint.assigned_officer_id]
        );
      }

      // Status history
      const historyRemarks = `Resolution rejected by citizen: ${cleanReason}`;
      await client.query(`
        INSERT INTO complaint_status_history (
          complaint_id, changed_by, from_status, to_status, remarks, metadata
        ) VALUES ($1, $2, $3, 'REOPENED', $4, $5);
      `, [
        complaintId,
        user.id,
        complaint.status,
        historyRemarks,
        JSON.stringify({ reviewId: review.id, rejectionReason: cleanReason, isSatisfied: false }),
      ]);

      // Notify assigned officer
      if (complaint.assigned_officer_id) {
        const offUserRes = await client.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
        if (offUserRes.rows.length > 0) {
          const notifRes = await client.query(`
            INSERT INTO notifications (user_id, title, message, type, metadata)
            VALUES ($1, $2, $3, 'COMPLAINT_REOPENED', $4)
            RETURNING id, user_id, title, message, type, metadata, created_at;
          `, [
            offUserRes.rows[0].user_id,
            'Complaint Reopened by Citizen',
            `Citizen rejected resolution for complaint "${complaint.title}": ${cleanReason}`,
            JSON.stringify({ complaintId, reviewId: review.id, reason: cleanReason }),
          ]);
          if (notifRes.rows[0]) generatedNotifs.push(notifRes.rows[0]);
        }
      }

      // Notify Department Head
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
            VALUES ($1, $2, $3, 'COMPLAINT_REOPENED', $4)
            RETURNING id, user_id, title, message, type, metadata, created_at;
          `, [
            head.id,
            'Complaint Reopened',
            `Citizen rejected resolution for complaint "${complaint.title}" in your department: ${cleanReason}`,
            JSON.stringify({ complaintId, reviewId: review.id, reason: cleanReason }),
          ]);
          if (notifRes.rows[0]) generatedNotifs.push(notifRes.rows[0]);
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
      for (const gn of generatedNotifs) {
        emitter.emitNotificationNew(gn);
      }

      const reviewOutcomeRemarks = isSatisfied
        ? (feedback ? `Resolution accepted by citizen: ${feedback.trim()}` : 'Resolution accepted by citizen. Complaint closed.')
        : `Resolution rejected by citizen: ${rejectionReason.trim()}`;

      emitter.emitComplaintReviewOutcome({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId,
        isSatisfied,
        rating: review.rating,
        feedback: review.feedback,
        rejectionReason: review.rejection_reason,
        reopenCount: isSatisfied ? complaint.reopen_count : (complaint.reopen_count + 1),
        reviewedBy: user.id,
      });

      emitter.emitComplaintStatusChange({
        complaintId,
        citizenId: complaint.citizen_id,
        departmentId: complaint.department_id,
        assignedOfficerUserId,
        previousStatus: complaint.status,
        newStatus: isSatisfied ? 'CLOSED' : 'REOPENED',
        title: complaint.title,
        changedBy: user.id,
        remarks: reviewOutcomeRemarks,
        metadata: { reviewId: review.id, isSatisfied, rating: review.rating },
      });
    } catch (emitErr) {
      console.error('[resolutionService] Realtime broadcast error in submitCitizenReview:', emitErr.message);
    }

    return {
      complaint: updatedComplaint,
      review,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Retrieves citizen review history for a complaint.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user.
 * @returns {Promise<Array>} Array of review records.
 */
async function getComplaintReviews(complaintId, user) {
  const pool = getPool();
  await complaintService.getComplaintById(complaintId, user); // Access check

  const query = `
    SELECT 
      cr.id,
      cr.complaint_id,
      cr.citizen_id,
      u.name AS citizen_name,
      cr.resolution_id,
      cr.is_satisfied,
      cr.rating,
      cr.feedback,
      cr.rejection_reason,
      cr.reviewed_at,
      cr.created_at
    FROM citizen_reviews cr
    JOIN users u ON u.id = cr.citizen_id
    WHERE cr.complaint_id = $1
    ORDER BY cr.created_at DESC;
  `;
  const result = await pool.query(query, [complaintId]);
  return result.rows;
}

module.exports = {
  resolveComplaint,
  uploadResolutionEvidence,
  getComplaintResolution,
  submitCitizenReview,
  getComplaintReviews,
};
