/**
 * SahyogCity Backend — Media Service
 *
 * Handles media uploads, metadata persistence in PostgreSQL, MinIO object storage
 * synchronization, access-controlled streaming with byte-range support, and deletion.
 */

'use strict';

const crypto = require('crypto');
const path = require('path');
const { getPool } = require('../config/database');
const config = require('../config');
const mediaStorage = require('./mediaStorageService');
const complaintService = require('./complaintService');

function createError(message, statusCode = 400, code = 'MEDIA_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Sanitizes a filename to prevent path traversal or special character issues.
 *
 * @param {string} originalName
 * @returns {string} Safe filename
 */
function sanitizeFilename(originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  const base = path.basename(originalName || 'media', ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${base || 'file'}${ext}`;
}

/**
 * Uploads a complaint media file to MinIO and registers metadata in PostgreSQL.
 *
 * @param {string} complaintId - Target complaint UUID.
 * @param {object} file - Multer file object.
 * @param {string} detectedMediaType - 'IMAGE' | 'VIDEO' | 'AUDIO'.
 * @param {object} user - Authenticated user { id, role }.
 * @returns {Promise<object>} Created complaint_media record.
 */
async function uploadComplaintMedia(complaintId, file, detectedMediaType, user) {
  if (!file || !file.buffer) {
    throw createError('No file data received for upload.', 400, 'NO_FILE_DATA');
  }

  // 1. Verify complaint exists and user is authorized to attach media
  const complaint = await complaintService.getComplaintById(complaintId, user);

  // If citizen, verify complaint is in editable state
  if (user.role === 'citizen') {
    if (!['DRAFT', 'SUBMITTED'].includes(complaint.status)) {
      throw createError(
        `Media cannot be added to a complaint in status ${complaint.status}.`,
        400,
        'COMPLAINT_LOCKED'
      );
    }
  }

  const pool = getPool();
  const bucketName = config.MINIO_BUCKET_COMPLAINTS || 'complaint-media';
  const fileUuid = crypto.randomUUID();
  const safeFilename = sanitizeFilename(file.originalname);
  const objectName = `complaints/${complaintId}/${fileUuid}_${safeFilename}`;

  // 2. Upload binary to MinIO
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
    }
  );

  // 3. Insert metadata into PostgreSQL
  const query = `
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
      $1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9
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

  const values = [
    complaintId,
    user.id,
    objectName,
    bucketName,
    safeFilename,
    file.mimetype,
    file.size,
    detectedMediaType,
    JSON.stringify({
      originalName: file.originalname,
      uploadedAt: new Date().toISOString(),
    }),
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Retrieves all media metadata records attached to a complaint.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller.
 * @returns {Promise<Array>} List of media metadata items.
 */
async function getComplaintMediaList(complaintId, user) {
  // Enforce access control via getComplaintById
  await complaintService.getComplaintById(complaintId, user);

  const pool = getPool();
  const query = `
    SELECT 
      m.id,
      m.complaint_id,
      m.uploader_id,
      u.name AS uploader_name,
      m.minio_object_name,
      m.bucket_name,
      m.file_name,
      m.mime_type,
      m.file_size,
      m.media_type,
      m.processing_status,
      m.metadata,
      m.created_at,
      m.updated_at
    FROM complaint_media m
    LEFT JOIN users u ON u.id = m.uploader_id
    WHERE m.complaint_id = $1
    ORDER BY m.created_at ASC;
  `;

  const result = await pool.query(query, [complaintId]);
  return result.rows;
}

/**
 * Retrieves a single media record by ID and verifies caller authorization.
 *
 * @param {string} mediaId - Media UUID.
 * @param {object} user - Authenticated caller.
 * @returns {Promise<object>} Media record joined with complaint details.
 */
async function getMediaById(mediaId, user) {
  const pool = getPool();
  const query = `
    SELECT 
      m.id,
      m.complaint_id,
      m.uploader_id,
      m.minio_object_name,
      m.bucket_name,
      m.file_name,
      m.mime_type,
      m.file_size,
      m.media_type,
      m.processing_status,
      m.metadata,
      m.created_at,
      m.updated_at,
      c.citizen_id,
      c.department_id,
      c.assigned_officer_id,
      c.status AS complaint_status
    FROM complaint_media m
    JOIN complaints c ON c.id = m.complaint_id
    WHERE m.id = $1;
  `;

  const result = await pool.query(query, [mediaId]);
  if (result.rows.length === 0) {
    throw createError('Media record not found.', 404, 'MEDIA_NOT_FOUND');
  }

  const media = result.rows[0];

  // Authorization check
  if (user.role === 'admin') {
    return media;
  }

  if (user.role === 'citizen') {
    if (media.citizen_id !== user.id && media.uploader_id !== user.id) {
      throw createError('You do not have permission to access this media.', 403, 'FORBIDDEN');
    }
    return media;
  }

  if (user.role === 'officer' || user.role === 'department_head') {
    const offRes = await pool.query(
      'SELECT id, department_id FROM officers WHERE user_id = $1;',
      [user.id]
    );

    if (offRes.rows.length === 0) {
      throw createError('Officer profile not found.', 403, 'FORBIDDEN');
    }

    const officer = offRes.rows[0];
    const isAssigned = media.assigned_officer_id === officer.id;
    const isSameDept = media.department_id && media.department_id === officer.department_id;

    if (!isAssigned && !isSameDept) {
      throw createError('You cannot access media outside your department.', 403, 'DEPARTMENT_ACCESS_DENIED');
    }

    return media;
  }

  throw createError('Unauthorized access.', 403, 'FORBIDDEN');
}

/**
 * Streams media content with HTTP byte-range support for video and audio playback.
 *
 * @param {string} mediaId - Media UUID.
 * @param {object} user - Authenticated caller.
 * @param {object} req - Express request (inspects Range header).
 * @param {object} res - Express response.
 */
async function streamMedia(mediaId, user, req, res) {
  const media = await getMediaById(mediaId, user);
  const stat = await mediaStorage.statMediaObject(media.bucket_name, media.minio_object_name);
  const totalSize = stat.size;

  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    // Parse Range: bytes=start-end
    const parts = rangeHeader.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

    if (isNaN(start) || isNaN(end) || start >= totalSize || end >= totalSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`);
      return res.end();
    }

    const chunkSize = end - start + 1;
    const stream = await mediaStorage.getMediaStream(
      media.bucket_name,
      media.minio_object_name,
      start,
      chunkSize
    );

    res.status(206);
    res.set({
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': media.mime_type || 'application/octet-stream',
    });

    stream.pipe(res);
  } else {
    // Stream complete file
    const stream = await mediaStorage.getMediaStream(
      media.bucket_name,
      media.minio_object_name
    );

    res.status(200);
    res.set({
      'Content-Length': totalSize,
      'Content-Type': media.mime_type || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
    });

    stream.pipe(res);
  }
}

/**
 * Deletes a media file from MinIO and PostgreSQL.
 *
 * @param {string} mediaId - Media UUID.
 * @param {object} user - Authenticated caller.
 * @returns {Promise<object>} Deletion confirmation.
 */
async function deleteMedia(mediaId, user) {
  const media = await getMediaById(mediaId, user);

  // Authorization: Only uploader or admin can delete
  if (user.role !== 'admin' && media.uploader_id !== user.id) {
    throw createError('Only the uploader or an administrator can delete this media.', 403, 'FORBIDDEN');
  }

  // Citizens can only delete if complaint is DRAFT or SUBMITTED
  if (user.role === 'citizen' && !['DRAFT', 'SUBMITTED'].includes(media.complaint_status)) {
    throw createError(
      `Cannot delete media when complaint is in status ${media.complaint_status}.`,
      400,
      'COMPLAINT_LOCKED'
    );
  }

  // Delete from MinIO
  await mediaStorage.deleteMediaObject(media.bucket_name, media.minio_object_name);

  // Delete metadata row from PostgreSQL
  const pool = getPool();
  await pool.query('DELETE FROM complaint_media WHERE id = $1;', [mediaId]);

  return { message: 'Media deleted successfully.' };
}

/**
 * Cleans up temporary AI working files from MinIO.
 *
 * @param {number} [maxAgeMinutes=60] - Age threshold.
 * @returns {Promise<number>} Count of deleted items.
 */
async function cleanupTempMedia(maxAgeMinutes = 60) {
  return await mediaStorage.cleanTemporaryAiFiles(maxAgeMinutes);
}

module.exports = {
  uploadComplaintMedia,
  getComplaintMediaList,
  getMediaById,
  streamMedia,
  deleteMedia,
  cleanupTempMedia,
  sanitizeFilename,
};
