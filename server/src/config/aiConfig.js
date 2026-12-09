/**
 * SahyogCity Backend — AI & Duplicate Detection Configuration
 *
 * Centralizes duplicate detection weights, thresholds, spatial radii, and rate limits.
 * All values are configurable via environment variables with approved defaults.
 */

'use strict';

require('./env');

const aiConfig = {
  // Approved 5-Factor Duplicate Scoring Defaults
  WEIGHT_GEO: parseFloat(process.env.AI_DUP_WEIGHT_GEO || '0.30'),
  WEIGHT_CAT: parseFloat(process.env.AI_DUP_WEIGHT_CAT || '0.15'),
  WEIGHT_TEXT: parseFloat(process.env.AI_DUP_WEIGHT_TEXT || '0.25'),
  WEIGHT_IMG: parseFloat(process.env.AI_DUP_WEIGHT_IMG || '0.20'),
  WEIGHT_TIME: parseFloat(process.env.AI_DUP_WEIGHT_TIME || '0.10'),

  // Spatial & Temporal Constraints
  MAX_DISTANCE_METERS: parseFloat(process.env.AI_DUP_MAX_DISTANCE_METERS || '200.0'),
  TIME_HALF_LIFE_HOURS: parseFloat(process.env.AI_DUP_TIME_HALF_LIFE_HOURS || '72.0'),
  SEARCH_WINDOW_DAYS: parseInt(process.env.AI_DUP_SEARCH_WINDOW_DAYS || '14', 10),

  // Decision Thresholds
  HIGH_THRESHOLD: parseFloat(process.env.AI_DUP_HIGH_THRESHOLD || '0.80'),
  POTENTIAL_THRESHOLD: parseFloat(process.env.AI_DUP_POTENTIAL_THRESHOLD || '0.60'),

  // Candidate Pool Limits
  CANDIDATE_LIMIT_AUTHORITY: parseInt(process.env.AI_DUP_CANDIDATE_LIMIT || '10', 10),
  CANDIDATE_LIMIT_CITIZEN: parseInt(process.env.AI_DUP_PRE_SUBMISSION_LIMIT || '5', 10),

  // Rate Limiting
  RATE_LIMIT_PER_MINUTE: parseInt(process.env.AI_DUP_RATE_LIMIT_PER_MINUTE || '20', 10),

  // Redis Embedding Cache TTL
  EMBEDDING_CACHE_TTL_SECONDS: parseInt(process.env.AI_EMBEDDING_CACHE_TTL_SECONDS || '604800', 10), // 7 days
};

module.exports = aiConfig;
