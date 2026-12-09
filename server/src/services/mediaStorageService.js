/**
 * SahyogCity Backend — MinIO Media Storage Service
 *
 * Direct interface with MinIO object storage client for binary file operations:
 * - Streaming upload to private buckets (complaint-media, resolution-media, ai-temp)
 * - Byte-range streaming retrieval for media playback
 * - Object deletion
 * - Temporary AI workspace file cleanup
 *
 * Security: MinIO credentials never leave the backend.
 */

'use strict';

const { getMinioClient } = require('../config/minio');
const config = require('../config');

/**
 * Uploads a file buffer or stream to a designated MinIO bucket.
 *
 * @param {string} bucketName - Target bucket name.
 * @param {string} objectName - Unique path/name in bucket.
 * @param {Buffer|ReadableStream} fileBuffer - File binary data.
 * @param {number} size - File size in bytes.
 * @param {object} [metaData={}] - S3 metadata headers (e.g., Content-Type).
 * @returns {Promise<object>} Upload confirmation result.
 */
async function putMediaObject(bucketName, objectName, fileBuffer, size, metaData = {}) {
  const minio = getMinioClient();

  // Ensure target bucket exists
  const exists = await minio.bucketExists(bucketName);
  if (!exists) {
    await minio.makeBucket(bucketName, 'us-east-1');
  }

  const sanitizedMeta = {
    'Content-Type': metaData['Content-Type'] || 'application/octet-stream',
    ...metaData,
  };

  const uploadResult = await minio.putObject(bucketName, objectName, fileBuffer, size, sanitizedMeta);
  return uploadResult;
}

/**
 * Retrieves a readable stream for a stored object from MinIO.
 * Supports partial content byte ranges (for audio/video streaming).
 *
 * @param {string} bucketName - Target bucket name.
 * @param {string} objectName - Object path in bucket.
 * @param {number} [offset] - Start byte offset.
 * @param {number} [length] - Number of bytes to read.
 * @returns {Promise<ReadableStream>} Object content stream.
 */
async function getMediaStream(bucketName, objectName, offset = null, length = null) {
  const minio = getMinioClient();

  if (offset !== null && length !== null) {
    return await minio.getPartialObject(bucketName, objectName, offset, length);
  }

  return await minio.getObject(bucketName, objectName);
}

/**
 * Retrieves metadata and status of an object in MinIO.
 *
 * @param {string} bucketName - Target bucket name.
 * @param {string} objectName - Object path in bucket.
 * @returns {Promise<object>} Object stat details (size, lastModified, metaData, etag).
 */
async function statMediaObject(bucketName, objectName) {
  const minio = getMinioClient();
  return await minio.statObject(bucketName, objectName);
}

/**
 * Deletes an object from MinIO.
 *
 * @param {string} bucketName - Target bucket name.
 * @param {string} objectName - Object path in bucket.
 * @returns {Promise<void>}
 */
async function deleteMediaObject(bucketName, objectName) {
  const minio = getMinioClient();
  try {
    await minio.removeObject(bucketName, objectName);
  } catch (err) {
    if (err.code !== 'NoSuchKey') {
      throw err;
    }
  }
}

/**
 * Cleans up temporary AI working files from the ai-temp bucket older than maxAgeMinutes.
 *
 * @param {number} [maxAgeMinutes=60] - Age threshold in minutes.
 * @returns {Promise<number>} Number of deleted objects.
 */
async function cleanTemporaryAiFiles(maxAgeMinutes = 60) {
  const minio = getMinioClient();
  const bucketName = config.MINIO_BUCKET_AI_TEMP;

  const exists = await minio.bucketExists(bucketName);
  if (!exists) {
    return 0;
  }

  const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
  const objectsToDelete = [];

  const stream = minio.listObjectsV2(bucketName, '', true);

  await new Promise((resolve, reject) => {
    stream.on('data', (obj) => {
      if (obj.lastModified && new Date(obj.lastModified) < cutoff) {
        objectsToDelete.push(obj.name);
      }
    });
    stream.on('error', reject);
    stream.on('end', resolve);
  });

  if (objectsToDelete.length > 0) {
    await minio.removeObjects(bucketName, objectsToDelete);
  }

  return objectsToDelete.length;
}

module.exports = {
  putMediaObject,
  getMediaStream,
  statMediaObject,
  deleteMediaObject,
  cleanTemporaryAiFiles,
};
