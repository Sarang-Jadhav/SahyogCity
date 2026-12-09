/**
 * SahyogCity Backend — MinIO Client
 *
 * Creates a MinIO client for S3-compatible object storage.
 * MinIO stores media binaries (images, videos, audio, resolution evidence).
 * PostgreSQL stores only the metadata and object references.
 *
 * Security rule: MinIO credentials must NEVER be exposed to the browser/frontend.
 *
 * Phase 1: establishes the client foundation and health check only.
 * Phase 5 will implement the actual media upload workflow.
 */

'use strict';

const Minio = require('minio');
const config = require('./index');

let minioClient = null;

/**
 * Get the shared MinIO client instance.
 */
function getMinioClient() {
  if (!minioClient) {
    if (!config.MINIO_ACCESS_KEY || !config.MINIO_SECRET_KEY) {
      throw new Error('MINIO_ACCESS_KEY and MINIO_SECRET_KEY must be set in environment.');
    }
    minioClient = new Minio.Client({
      endPoint: config.MINIO_ENDPOINT,
      port: config.MINIO_PORT,
      useSSL: config.MINIO_USE_SSL,
      accessKey: config.MINIO_ACCESS_KEY,
      secretKey: config.MINIO_SECRET_KEY,
    });
  }
  return minioClient;
}

/**
 * Test the MinIO connection by checking if required buckets exist.
 * Returns an object describing the connection state.
 */
async function checkMinioHealth() {
  const result = {
    connected: false,
    buckets: {},
    error: null,
  };

  try {
    const client = getMinioClient();

    const requiredBuckets = [
      config.MINIO_BUCKET_COMPLAINT_MEDIA,
      config.MINIO_BUCKET_RESOLUTION_MEDIA,
      config.MINIO_BUCKET_AI_TEMP,
    ];

    for (const bucket of requiredBuckets) {
      try {
        const exists = await client.bucketExists(bucket);
        result.buckets[bucket] = exists ? 'exists' : 'missing';
      } catch (bucketErr) {
        result.buckets[bucket] = `error: ${bucketErr.message}`;
      }
    }

    result.connected = true;
  } catch (err) {
    result.error = err.message;
  }

  return result;
}

module.exports = { getMinioClient, checkMinioHealth };
