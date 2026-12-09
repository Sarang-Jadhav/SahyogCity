/**
 * SahyogCity Backend — Configuration
 *
 * Centralises all environment variable access.
 * All configuration is loaded from process.env (populated from .env via Docker Compose).
 * No secrets are hardcoded here.
 */

'use strict';

require('./env');

const config = {
  // Runtime
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT, 10) || 3000,

  // PostgreSQL
  DATABASE_URL: process.env.DATABASE_URL,

  // Redis
  REDIS_URL: process.env.REDIS_URL || 'redis://redis:6379',

  // MinIO
  MINIO_ENDPOINT: process.env.MINIO_ENDPOINT || 'minio',
  MINIO_PORT: parseInt(process.env.MINIO_PORT, 10) || 9000,
  MINIO_USE_SSL: process.env.MINIO_USE_SSL === 'true',
  MINIO_ACCESS_KEY: process.env.MINIO_ACCESS_KEY,
  MINIO_SECRET_KEY: process.env.MINIO_SECRET_KEY,
  MINIO_BUCKET_COMPLAINT_MEDIA: process.env.MINIO_BUCKET_COMPLAINT_MEDIA || 'complaint-media',
  MINIO_BUCKET_RESOLUTION_MEDIA: process.env.MINIO_BUCKET_RESOLUTION_MEDIA || 'resolution-media',
  MINIO_BUCKET_AI_TEMP: process.env.MINIO_BUCKET_AI_TEMP || 'ai-temp',

  // AI Service
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://ai-service:8000',

  // CORS
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',

  // Authentication & Security (Phase 3A)
  // Secrets MUST be supplied via environment variables; no insecure fallbacks are permitted.
  JWT_SECRET: typeof process.env.JWT_SECRET === 'string' ? process.env.JWT_SECRET.trim() : '',
  JWT_REFRESH_SECRET: typeof process.env.JWT_REFRESH_SECRET === 'string' ? process.env.JWT_REFRESH_SECRET.trim() : '',
  JWT_ACCESS_EXPIRY: process.env.JWT_ACCESS_EXPIRY || '15m',
  JWT_REFRESH_EXPIRY: process.env.JWT_REFRESH_EXPIRY || '7d',
  BCRYPT_SALT_ROUNDS: parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12,
};

const MIN_JWT_SECRET_LENGTH = 32;

const KNOWN_INSECURE_SECRETS = new Set([
  'dev_jwt_access_secret_sahyogcity_2026_not_for_prod',
  'dev_jwt_refresh_secret_sahyogcity_2026_not_for_prod',
  'change_this_jwt_secret_in_production',
  'change_this_refresh_secret_in_production',
  'change_this_jwt_secret_in_production_use_64_random_bytes',
  'change_this_refresh_secret_in_production_use_64_random_bytes',
  'secret',
  'jwt_secret',
  'jwt_refresh_secret',
  'password',
  'default',
  'test',
  '123456',
]);

const INSECURE_SECRET_PREFIXES = [
  'change_this',
  'changeme',
  'dev_jwt_',
  'replace_with',
  'your_',
  'placeholder',
  '<generate',
  '<replace',
];

/**
 * Validates that a JWT signing secret is present, non-placeholder, and meets minimum length.
 *
 * @param {string} name - Environment variable name.
 * @param {string} value - Secret value to validate.
 * @returns {string} Trimmed valid secret.
 */
function assertValidJwtSecret(name, value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      `[Security] ${name} environment variable is required and cannot be empty. ` +
      'Generate a strong secret with: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
    );
  }

  const trimmed = value.trim();
  const normalized = trimmed.toLowerCase();

  if (
    KNOWN_INSECURE_SECRETS.has(normalized) ||
    INSECURE_SECRET_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  ) {
    throw new Error(
      `[Security] ${name} uses a known placeholder or insecure default value. ` +
      'Replace it in your local .env with a unique random value generated via: ' +
      'node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
    );
  }

  if (trimmed.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `[Security] ${name} is too short (${trimmed.length} chars; minimum ${MIN_JWT_SECRET_LENGTH} chars required). ` +
      'Generate a strong secret with: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
    );
  }

  return trimmed;
}

/**
 * Validates all security-critical JWT settings at startup and prior to token operations.
 */
function validateSecurityConfig() {
  const rawAccess = typeof process.env.JWT_SECRET === 'string' && process.env.JWT_SECRET.trim().length > 0
    ? process.env.JWT_SECRET.trim()
    : config.JWT_SECRET;
  const rawRefresh = typeof process.env.JWT_REFRESH_SECRET === 'string' && process.env.JWT_REFRESH_SECRET.trim().length > 0
    ? process.env.JWT_REFRESH_SECRET.trim()
    : config.JWT_REFRESH_SECRET;

  const accessSecret = assertValidJwtSecret('JWT_SECRET', rawAccess);
  const refreshSecret = assertValidJwtSecret('JWT_REFRESH_SECRET', rawRefresh);

  if (accessSecret === refreshSecret) {
    throw new Error(
      '[Security] JWT_SECRET and JWT_REFRESH_SECRET must be distinct values. ' +
      'Generate two separate 64-byte secrets in your local .env file.'
    );
  }

  config.JWT_SECRET = accessSecret;
  config.JWT_REFRESH_SECRET = refreshSecret;
}

Object.defineProperty(config, 'validateSecurityConfig', {
  value: validateSecurityConfig,
  enumerable: false,
  configurable: false,
  writable: false,
});

module.exports = config;
