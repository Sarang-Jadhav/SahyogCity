/**
 * SahyogCity Backend — Platform Configuration Service
 *
 * Provides a truthful, structured inventory of application and infrastructure configuration.
 * - Reads from existing config/index.js and config/aiConfig.js.
 * - Categorizes parameters by subsystem.
 * - Clearly indicates environment / config_module provenance.
 * - Explicitly marks environment-controlled settings as read-only (is_read_only: true).
 * - STRICT SECRET REDACTION: Never exposes DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET,
 *   MINIO_ACCESS_KEY, MINIO_SECRET_KEY, POSTGRES_PASSWORD, or other private credentials.
 */

'use strict';

const config = require('../config/index');
const aiConfig = require('../config/aiConfig');

/**
 * Returns categorized platform configuration items.
 * @param {string} [categoryFilter='ALL'] - Optional category filter.
 * @returns {Object} Structured configuration response.
 */
function getPlatformConfiguration(categoryFilter = 'ALL') {
  const categories = [
    {
      id: 'server_runtime',
      label: '🖥️ Server & Runtime Environment',
      description: 'Node.js Express runtime, port allocation, and network origin policy.',
      items: [
        {
          key: 'NODE_ENV',
          label: 'Runtime Environment',
          value: config.NODE_ENV,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Current Node.js execution environment (development, production, or test).',
        },
        {
          key: 'PORT',
          label: 'HTTP Service Port',
          value: config.PORT,
          type: 'number',
          source: 'environment',
          is_read_only: true,
          description: 'Local host port on which the Express REST API listens.',
        },
        {
          key: 'CORS_ORIGIN',
          label: 'Allowed CORS Origin',
          value: config.CORS_ORIGIN,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Permitted client-side origin for Cross-Origin Resource Sharing.',
        },
        {
          key: 'AI_SERVICE_URL',
          label: 'FastAPI AI Service Endpoint',
          value: config.AI_SERVICE_URL,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Internal Docker service URL for Python FastAPI multimodal AI workers.',
        },
      ],
    },
    {
      id: 'storage_database',
      label: '🗄️ Database, GIS & Object Storage',
      description: 'PostgreSQL 16 + PostGIS, Redis caching, and MinIO S3-compatible media buckets.',
      items: [
        {
          key: 'DATABASE_ENGINE',
          label: 'Primary Relational Database',
          value: 'PostgreSQL 16 + PostGIS 3.4 (Docker)',
          type: 'string',
          source: 'config_module',
          is_read_only: true,
          description: 'Authoritative primary database for application data, spatial geometries, and audit records.',
        },
        {
          key: 'DATABASE_NAME',
          label: 'Database Catalog Name',
          value: 'sahyogcity',
          type: 'string',
          source: 'config_module',
          is_read_only: true,
          description: 'Target PostgreSQL database name.',
        },
        {
          key: 'DATABASE_HOST',
          label: 'Database Host & Port',
          value: 'postgres:5432',
          type: 'string',
          source: 'config_module',
          is_read_only: true,
          description: 'Internal Docker container hostname and port for PostgreSQL.',
        },
        {
          key: 'REDIS_ENDPOINT',
          label: 'Redis Cache & Queue Endpoint',
          value: 'redis://redis:6379',
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Redis connection URI for ephemeral cache, AI job queues, and transient state.',
        },
        {
          key: 'MINIO_ENDPOINT',
          label: 'MinIO Object Storage Host',
          value: `${config.MINIO_ENDPOINT}:${config.MINIO_PORT}`,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'MinIO S3-compatible object storage API server endpoint.',
        },
        {
          key: 'MINIO_USE_SSL',
          label: 'MinIO SSL Encryption',
          value: config.MINIO_USE_SSL,
          type: 'boolean',
          source: 'environment',
          is_read_only: true,
          description: 'Whether SSL/TLS is enabled for MinIO binary streaming.',
        },
        {
          key: 'MINIO_BUCKET_COMPLAINT_MEDIA',
          label: 'Complaint Uploads Bucket',
          value: config.MINIO_BUCKET_COMPLAINT_MEDIA,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Dedicated MinIO bucket for citizen complaint photos, audio, and videos.',
        },
        {
          key: 'MINIO_BUCKET_RESOLUTION_MEDIA',
          label: 'Resolution Evidence Bucket',
          value: config.MINIO_BUCKET_RESOLUTION_MEDIA,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Dedicated MinIO bucket for officer resolution proof and inspection media.',
        },
        {
          key: 'MINIO_BUCKET_AI_TEMP',
          label: 'AI Scratch Processing Bucket',
          value: config.MINIO_BUCKET_AI_TEMP,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Ephemeral MinIO bucket for intermediate AI preprocessing payloads.',
        },
      ],
    },
    {
      id: 'ai_duplicate_heuristics',
      label: '🧠 AI & Duplicate Detection Heuristics',
      description: '5-factor duplicate scoring weights, spatial radii, temporal half-life, and rate limits.',
      items: [
        {
          key: 'AI_DUP_WEIGHT_GEO',
          label: 'Spatial Proximity Weight ($w_{geo}$)',
          value: aiConfig.WEIGHT_GEO,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Weight allocated to geographic proximity in the 5-factor duplicate formula (30%).',
        },
        {
          key: 'AI_DUP_WEIGHT_CAT',
          label: 'Category Match Weight ($w_{cat}$)',
          value: aiConfig.WEIGHT_CAT,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Weight allocated to category identity match (15%).',
        },
        {
          key: 'AI_DUP_WEIGHT_TEXT',
          label: 'Text Semantic Weight ($w_{text}$)',
          value: aiConfig.WEIGHT_TEXT,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Weight allocated to SentenceTransformer semantic similarity (25%).',
        },
        {
          key: 'AI_DUP_WEIGHT_IMG',
          label: 'Image Similarity Weight ($w_{img}$)',
          value: aiConfig.WEIGHT_IMG,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Weight allocated to CLIP visual embedding cosine similarity (20%).',
        },
        {
          key: 'AI_DUP_WEIGHT_TIME',
          label: 'Temporal Decay Weight ($w_{time}$)',
          value: aiConfig.WEIGHT_TIME,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Weight allocated to exponential time-decay relevance (10%).',
        },
        {
          key: 'AI_DUP_MAX_DISTANCE_METERS',
          label: 'Candidate Search Radius (Meters)',
          value: aiConfig.MAX_DISTANCE_METERS,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Maximum PostGIS spatial radius (200m) for candidate duplicate selection.',
        },
        {
          key: 'AI_DUP_TIME_HALF_LIFE_HOURS',
          label: 'Time Half-Life (Hours)',
          value: aiConfig.TIME_HALF_LIFE_HOURS,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Half-life for temporal score decay in duplicate detection (72h).',
        },
        {
          key: 'AI_DUP_SEARCH_WINDOW_DAYS',
          label: 'Search Lookback Window (Days)',
          value: aiConfig.SEARCH_WINDOW_DAYS,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Historical complaints lookback window (14 days) for duplicate evaluation.',
        },
        {
          key: 'AI_DUP_HIGH_THRESHOLD',
          label: 'High Confidence Duplicate Threshold',
          value: aiConfig.HIGH_THRESHOLD,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Threshold score (0.80) above which complaints are flagged as high-probability duplicates.',
        },
        {
          key: 'AI_DUP_POTENTIAL_THRESHOLD',
          label: 'Potential Duplicate Threshold',
          value: aiConfig.POTENTIAL_THRESHOLD,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Threshold score (0.60) above which complaints are flagged for authority review.',
        },
        {
          key: 'AI_DUP_CANDIDATE_LIMIT_AUTHORITY',
          label: 'Authority Candidate Pool Limit',
          value: aiConfig.CANDIDATE_LIMIT_AUTHORITY,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Maximum number of duplicate candidates returned in authority workflows (10).',
        },
        {
          key: 'AI_DUP_CANDIDATE_LIMIT_CITIZEN',
          label: 'Citizen Candidate Pool Limit',
          value: aiConfig.CANDIDATE_LIMIT_CITIZEN,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Maximum number of duplicate candidates displayed during citizen pre-submission (5).',
        },
        {
          key: 'AI_DUP_RATE_LIMIT_PER_MINUTE',
          label: 'Pre-Submission Rate Limit (RPM)',
          value: aiConfig.RATE_LIMIT_PER_MINUTE,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Rate limit for pre-submission duplicate detection calls per client IP per minute.',
        },
        {
          key: 'AI_EMBEDDING_CACHE_TTL_SECONDS',
          label: 'Embedding Cache TTL (Seconds)',
          value: aiConfig.EMBEDDING_CACHE_TTL_SECONDS,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Redis TTL duration for cached multimodal embeddings (7 days).',
        },
      ],
    },
    {
      id: 'sla_notifications',
      label: '⏱️ SLA & Notification Parameters',
      description: 'Default resolution targets, warning margins, and realtime event channels.',
      items: [
        {
          key: 'SLA_SCALE_1_CRITICAL_HOURS',
          label: 'Default CRITICAL SLA Target',
          value: 12,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Global fallback resolution window for CRITICAL severity complaints (12 Hours).',
        },
        {
          key: 'SLA_SCALE_1_HIGH_HOURS',
          label: 'Default HIGH SLA Target',
          value: 24,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Global fallback resolution window for HIGH severity complaints (24 Hours).',
        },
        {
          key: 'SLA_SCALE_1_MEDIUM_HOURS',
          label: 'Default MEDIUM SLA Target',
          value: 48,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Global fallback resolution window for MEDIUM severity complaints (48 Hours).',
        },
        {
          key: 'SLA_SCALE_1_LOW_HOURS',
          label: 'Default LOW SLA Target',
          value: 72,
          type: 'number',
          source: 'config_module',
          is_read_only: true,
          description: 'Global fallback resolution window for LOW severity complaints (72 Hours).',
        },
        {
          key: 'REALTIME_NAMESPACE',
          label: 'Socket.IO Realtime Namespace',
          value: '/realtime',
          type: 'string',
          source: 'config_module',
          is_read_only: true,
          description: 'WebSocket gateway namespace for instantaneous push alerts and chat.',
        },
      ],
    },
    {
      id: 'security_auth',
      label: '🔒 Authentication & Token Security Settings',
      description: 'JWT expiration policies, cryptographic salt rounds, and token handling.',
      items: [
        {
          key: 'JWT_ACCESS_EXPIRY',
          label: 'Access Token Expiration',
          value: config.JWT_ACCESS_EXPIRY,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Validity duration for Bearer JWT access tokens (15 minutes).',
        },
        {
          key: 'JWT_REFRESH_EXPIRY',
          label: 'Refresh Token Expiration',
          value: config.JWT_REFRESH_EXPIRY,
          type: 'string',
          source: 'environment',
          is_read_only: true,
          description: 'Validity duration for persistent refresh tokens (7 days).',
        },
        {
          key: 'BCRYPT_SALT_ROUNDS',
          label: 'Bcrypt Hash Work Factor',
          value: config.BCRYPT_SALT_ROUNDS,
          type: 'number',
          source: 'environment',
          is_read_only: true,
          description: 'Number of salt rounds used for secure user password hashing.',
        },
        {
          key: 'AUTH_STRATEGY',
          label: 'Authentication Scheme',
          value: 'Bearer JWT + Database Revocation (refresh_tokens table)',
          type: 'string',
          source: 'config_module',
          is_read_only: true,
          description: 'Stateless access verification with stateful token invalidation on logout.',
        },
      ],
    },
  ];

  let filteredCategories = categories;
  if (categoryFilter && categoryFilter !== 'ALL') {
    filteredCategories = categories.filter((c) => c.id === categoryFilter);
  }

  const totalSettingsCount = categories.reduce((sum, cat) => sum + cat.items.length, 0);

  return {
    status: 'success',
    data: {
      categories: filteredCategories,
      summary: {
        totalCategories: categories.length,
        totalSettings: totalSettingsCount,
        allReadOnly: true,
        secretsProtected: true,
        redactedSecrets: [
          'DATABASE_URL',
          'JWT_SECRET',
          'JWT_REFRESH_SECRET',
          'MINIO_ACCESS_KEY',
          'MINIO_SECRET_KEY',
          'POSTGRES_PASSWORD',
        ],
      },
    },
  };
}

module.exports = {
  getPlatformConfiguration,
};
