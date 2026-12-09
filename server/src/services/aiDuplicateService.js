/**
 * SahyogCity Backend — AI Duplicate Detection & Clustering Service
 *
 * Implements Phase 10 Multimodal Near-Duplicate Detection Engine:
 * - 5-Factor Composite Duplicate Scoring (Geographic, Category, Text, Image, Temporal)
 * - Deterministic Proportional Normalization Rule across all missing-modality scenarios
 * - PostGIS spatial pre-filtering (ST_DWithin 200m) with spatial GiST index
 * - Dense Vector Cosine Similarity (Sentence Transformers 384-dim & CLIP 512-dim)
 * - Redis embedding caching and cluster management
 * - Star-topology ($1 \to N$) advisory duplicate linking and audit history
 *
 * Invariants:
 * - Advisory-only: Never automatically rejects, deletes, merges, or mutates complaints
 * - Strict PII sanitization for citizen endpoints
 * - ₹0 cost constraint: Local CPU models, local Redis, PostgreSQL + PostGIS (0 new migrations)
 */

'use strict';

const { getPool } = require('../config/database');
const { getRedisClient } = require('../config/redis');
const aiConfig = require('../config/aiConfig');
const aiClientService = require('./aiClientService');

// Redis Key Namespaces
const KEY_EMB_TEXT_PREFIX = 'sahyogcity:ai:emb:text:';
const KEY_EMB_IMG_PREFIX = 'sahyogcity:ai:emb:img:';
const KEY_CLUSTER_PREFIX = 'sahyogcity:ai:cluster:';
const KEY_LINK_PREFIX = 'sahyogcity:ai:link:';

/**
 * Computes dot product of two unit-normalized Float32 arrays.
 * Because vectors are L2-normalized (||u||=1, ||v||=1), dot product equals cosine similarity.
 *
 * @param {number[]} vecA
 * @param {number[]} vecB
 * @returns {number} Value clamped to [-1.0, 1.0]
 */
function dotProduct(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0.0;
  }
  let sum = 0.0;
  for (let i = 0; i < vecA.length; i++) {
    sum += vecA[i] * vecB[i];
  }
  // Clamp for numerical safety
  return Math.max(-1.0, Math.min(1.0, sum));
}

/**
 * Calculates geographic proximity similarity score (S_geo).
 * Formula: max(0, 1 - (d / maxDistance))
 *
 * @param {number} distanceMeters
 * @param {number} [maxDistance=200.0]
 * @returns {number} Range [0.0, 1.0]
 */
function calculateGeoScore(distanceMeters, maxDistance = aiConfig.MAX_DISTANCE_METERS) {
  if (typeof distanceMeters !== 'number' || isNaN(distanceMeters) || distanceMeters < 0) {
    return 0.0;
  }
  if (distanceMeters >= maxDistance) {
    return 0.0;
  }
  return Math.max(0.0, 1.0 - (distanceMeters / maxDistance));
}

/**
 * Calculates category similarity score (S_cat).
 * 1.0 = Same exact civic category
 * 0.5 = Same department, different category
 * 0.0 = Different departments
 *
 * @param {string} targetCatId
 * @param {string} candidateCatId
 * @param {string} targetDeptId
 * @param {string} candidateDeptId
 * @returns {number} Range [0.0, 1.0]
 */
function calculateCategoryScore(targetCatId, candidateCatId, targetDeptId, candidateDeptId) {
  if (targetCatId && candidateCatId && targetCatId === candidateCatId) {
    return 1.0;
  }
  if (targetDeptId && candidateDeptId && targetDeptId === candidateDeptId) {
    return 0.5;
  }
  return 0.0;
}

/**
 * Calculates temporal relevance score (S_time) with exponential decay.
 * Formula: exp(-deltaHours / halfLifeHours)
 *
 * @param {Date|string} targetCreatedAt
 * @param {Date|string} candidateCreatedAt
 * @param {number} [halfLifeHours=72.0]
 * @returns {number} Range (0.0, 1.0]
 */
function calculateTimeScore(targetCreatedAt, candidateCreatedAt, halfLifeHours = aiConfig.TIME_HALF_LIFE_HOURS) {
  const t1 = new Date(targetCreatedAt).getTime();
  const t2 = new Date(candidateCreatedAt).getTime();
  if (isNaN(t1) || isNaN(t2)) return 0.5;

  const deltaHours = Math.abs(t1 - t2) / (1000 * 60 * 60);
  return Math.max(0.0, Math.min(1.0, Math.exp(-deltaHours / halfLifeHours)));
}

/**
 * Computes 5-Factor Composite Duplicate Score using the approved
 * Deterministic Proportional Normalization Rule:
 *
 *   w'_i = (m_i * w_i) / W_active
 *   Score_dup = sum(w'_i * S_i)
 *
 * @param {object} params
 * @param {number} params.geoScore - S_geo in [0.0, 1.0]
 * @param {number} params.catScore - S_cat in [0.0, 1.0]
 * @param {number} params.textScore - S_text in [0.0, 1.0]
 * @param {number} params.imgScore - S_img in [0.0, 1.0]
 * @param {number} params.timeScore - S_time in [0.0, 1.0]
 * @param {boolean} [params.hasGeo=true] - m_geo flag
 * @param {boolean} [params.hasText=true] - m_text flag
 * @param {boolean} [params.hasImg=true] - m_img flag
 * @returns {{ compositeScore: number, normalizedWeights: object }}
 */
function calculateCompositeDuplicateScore({
  geoScore = 0.0,
  catScore = 0.0,
  textScore = 0.0,
  imgScore = 0.0,
  timeScore = 0.0,
  hasGeo = true,
  hasText = true,
  hasImg = true,
}) {
  const w = {
    geo: aiConfig.WEIGHT_GEO,
    cat: aiConfig.WEIGHT_CAT,
    text: aiConfig.WEIGHT_TEXT,
    img: aiConfig.WEIGHT_IMG,
    time: aiConfig.WEIGHT_TIME,
  };

  const m = {
    geo: hasGeo ? 1 : 0,
    cat: 1, // Category is mandatory in schema
    text: hasText ? 1 : 0,
    img: hasImg ? 1 : 0,
    time: 1, // Timestamp is mandatory
  };

  const activeWeightSum =
    m.geo * w.geo +
    m.cat * w.cat +
    m.text * w.text +
    m.img * w.img +
    m.time * w.time;

  if (activeWeightSum <= 0) {
    return {
      compositeScore: 0.0,
      normalizedWeights: { geo: 0, cat: 0, text: 0, img: 0, time: 0 },
    };
  }

  const wPrime = {
    geo: (m.geo * w.geo) / activeWeightSum,
    cat: (m.cat * w.cat) / activeWeightSum,
    text: (m.text * w.text) / activeWeightSum,
    img: (m.img * w.img) / activeWeightSum,
    time: (m.time * w.time) / activeWeightSum,
  };

  const clampedGeo = Math.max(0.0, Math.min(1.0, geoScore));
  const clampedCat = Math.max(0.0, Math.min(1.0, catScore));
  const clampedText = Math.max(0.0, Math.min(1.0, textScore));
  const clampedImg = Math.max(0.0, Math.min(1.0, imgScore));
  const clampedTime = Math.max(0.0, Math.min(1.0, timeScore));

  const compositeScore =
    wPrime.geo * clampedGeo +
    wPrime.cat * clampedCat +
    wPrime.text * clampedText +
    wPrime.img * clampedImg +
    wPrime.time * clampedTime;

  return {
    compositeScore: parseFloat(Math.max(0.0, Math.min(1.0, compositeScore)).toFixed(4)),
    normalizedWeights: {
      geo: parseFloat(wPrime.geo.toFixed(4)),
      cat: parseFloat(wPrime.cat.toFixed(4)),
      text: parseFloat(wPrime.text.toFixed(4)),
      img: parseFloat(wPrime.img.toFixed(4)),
      time: parseFloat(wPrime.time.toFixed(4)),
    },
  };
}

/**
 * Classifies composite score into decision bands.
 *
 * @param {number} score
 * @returns {'HIGH_DUPLICATE_LIKELIHOOD'|'POTENTIAL_NEAR_DUPLICATE'|'DISTINCT'}
 */
function classifyDuplicateScore(score) {
  if (score >= aiConfig.HIGH_THRESHOLD) {
    return 'HIGH_DUPLICATE_LIKELIHOOD';
  }
  if (score >= aiConfig.POTENTIAL_THRESHOLD) {
    return 'POTENTIAL_NEAR_DUPLICATE';
  }
  return 'DISTINCT';
}

/**
 * Retrieves text embedding from Redis cache, or generates and caches it.
 *
 * @param {string} complaintId
 * @param {string} textToEmbed
 * @returns {Promise<number[]>} 384-dim Float32 array
 */
async function getOrGenerateTextEmbedding(complaintId, textToEmbed) {
  const redis = await getRedisClient();
  const redisKey = `${KEY_EMB_TEXT_PREFIX}${complaintId}`;

  try {
    const cached = await redis.get(redisKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length === 384) {
        return parsed;
      }
    }
  } catch (_) {
    // Non-blocking cache read error
  }

  if (!textToEmbed || textToEmbed.trim().length === 0) {
    return [];
  }

  const embedding = await aiClientService.generateTextEmbedding({
    text: textToEmbed,
    normalize: true,
  });

  if (Array.isArray(embedding) && embedding.length === 384) {
    try {
      await redis.set(redisKey, JSON.stringify(embedding), {
        EX: aiConfig.EMBEDDING_CACHE_TTL_SECONDS,
      });
    } catch (_) {
      // Non-blocking cache write error
    }
  }

  return embedding;
}

/**
 * Retrieves visual embedding from Redis cache, or generates and caches it.
 *
 * @param {string} complaintId
 * @param {string} mediaId
 * @param {Buffer} imageBuffer
 * @param {string} filename
 * @param {string} mimeType
 * @returns {Promise<number[]>} 512-dim Float32 array
 */
async function getOrGenerateImageEmbedding(complaintId, mediaId, imageBuffer, filename, mimeType) {
  const redis = await getRedisClient();
  const redisKey = `${KEY_EMB_IMG_PREFIX}${complaintId}:${mediaId}`;

  try {
    const cached = await redis.get(redisKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length === 512) {
        return parsed;
      }
    }
  } catch (_) {
    // Non-blocking cache read error
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    return [];
  }

  const embedding = await aiClientService.generateImageEmbedding({
    buffer: imageBuffer,
    filename: filename || 'image.jpg',
    mimeType: mimeType || 'image/jpeg',
    normalize: true,
  });

  if (Array.isArray(embedding) && embedding.length === 512) {
    try {
      await redis.set(redisKey, JSON.stringify(embedding), {
        EX: aiConfig.EMBEDDING_CACHE_TTL_SECONDS,
      });
    } catch (_) {
      // Non-blocking cache write error
    }
  }

  return embedding;
}

/**
 * Finds near-duplicate candidates for a complaint using PostGIS spatial pre-filtering
 * and 5-factor multimodal cross-comparison.
 *
 * @param {object} params
 * @param {string} [params.complaintId=null] - Complaint UUID (if already created; excluded from candidates).
 * @param {number} params.latitude
 * @param {number} params.longitude
 * @param {string} params.categoryId
 * @param {string} [params.departmentId=null]
 * @param {string} params.title
 * @param {string} params.description
 * @param {number[]} [params.textEmbedding=[]] - Pre-computed text embedding vector.
 * @param {Array<number[]>} [params.imageEmbeddings=[]] - Pre-computed visual embedding vectors.
 * @param {Date|string} [params.createdAt=new Date()]
 * @param {number} [params.limit=10] - Max candidates to return.
 * @returns {Promise<Array<object>>} Ranked list of candidate matches with scores and factors.
 */
async function findNearDuplicates({
  complaintId = null,
  latitude,
  longitude,
  categoryId,
  departmentId = null,
  title = '',
  description = '',
  textEmbedding = [],
  imageEmbeddings = [],
  createdAt = new Date(),
  limit = aiConfig.CANDIDATE_LIMIT_AUTHORITY,
}) {
  const pool = getPool();
  const hasCoordinates = typeof latitude === 'number' && typeof longitude === 'number' && !isNaN(latitude) && !isNaN(longitude);

  if (!hasCoordinates) {
    return [];
  }

  // 1. PostGIS Spatial Pre-Filter Query
  const candidateQuery = `
    SELECT 
      c.id,
      c.citizen_id,
      c.title,
      c.description,
      c.category_id,
      c.department_id,
      c.status,
      c.created_at,
      cat.name AS category_name,
      d.name AS department_name,
      u.name AS assigned_officer_name,
      ST_Distance(c.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_meters
    FROM complaints c
    LEFT JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN departments d ON d.id = c.department_id
    LEFT JOIN officers off ON off.id = c.assigned_officer_id
    LEFT JOIN users u ON u.id = off.user_id
    WHERE ($3::uuid IS NULL OR c.id != $3::uuid)
      AND c.status IN ('SUBMITTED', 'AI_PROCESSING', 'VERIFICATION_REQUIRED', 'VERIFIED', 'ASSIGNED', 'IN_PROGRESS')
      AND c.created_at >= NOW() - ($4 || ' days')::interval
      AND c.location IS NOT NULL
      AND ST_DWithin(c.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $5)
    ORDER BY distance_meters ASC
    LIMIT $6;
  `;

  const queryValues = [
    longitude,
    latitude,
    complaintId,
    aiConfig.SEARCH_WINDOW_DAYS.toString(),
    aiConfig.MAX_DISTANCE_METERS,
    limit,
  ];

  const candidateRes = await pool.query(candidateQuery, queryValues);
  if (candidateRes.rows.length === 0) {
    return [];
  }

  const results = [];
  const redis = await getRedisClient();

  for (const candidate of candidateRes.rows) {
    const dist = parseFloat(candidate.distance_meters);
    const geoScore = calculateGeoScore(dist, aiConfig.MAX_DISTANCE_METERS);
    const catScore = calculateCategoryScore(categoryId, candidate.category_id, departmentId, candidate.department_id);
    const timeScore = calculateTimeScore(createdAt, candidate.created_at, aiConfig.TIME_HALF_LIFE_HOURS);

    // Fetch candidate text embedding from Redis (or generate)
    let candidateTextEmb = [];
    try {
      const cachedText = await redis.get(`${KEY_EMB_TEXT_PREFIX}${candidate.id}`);
      if (cachedText) {
        candidateTextEmb = JSON.parse(cachedText);
      }
    } catch (_) {}

    if ((!candidateTextEmb || candidateTextEmb.length === 0) && (candidate.title || candidate.description)) {
      try {
        candidateTextEmb = await aiClientService.generateTextEmbedding({
          text: `${candidate.title || ''} ${candidate.description || ''}`,
          normalize: true,
        });
      } catch (_) {
        candidateTextEmb = [];
      }
    }

    // Evaluate Text Similarity
    let textScore = 0.0;
    const hasText = Array.isArray(textEmbedding) && textEmbedding.length === 384 && Array.isArray(candidateTextEmb) && candidateTextEmb.length === 384;
    if (hasText) {
      textScore = Math.max(0.0, dotProduct(textEmbedding, candidateTextEmb));
    }

    // Evaluate Visual Similarity (Max Pairwise Cosine Similarity)
    let imgScore = 0.0;
    let hasImg = false;
    if (Array.isArray(imageEmbeddings) && imageEmbeddings.length > 0) {
      // Fetch candidate image embeddings from complaint_media / Redis
      const mediaRes = await pool.query(
        `SELECT id FROM complaint_media WHERE complaint_id = $1 AND media_type = 'IMAGE';`,
        [candidate.id]
      );
      const candImgEmbs = [];
      for (const m of mediaRes.rows) {
        try {
          const cachedImg = await redis.get(`${KEY_EMB_IMG_PREFIX}${candidate.id}:${m.id}`);
          if (cachedImg) {
            candImgEmbs.push(JSON.parse(cachedImg));
          }
        } catch (_) {}
      }

      if (candImgEmbs.length > 0) {
        hasImg = true;
        let maxPairScore = 0.0;
        for (const targetEmb of imageEmbeddings) {
          for (const candEmb of candImgEmbs) {
            const pairSim = Math.max(0.0, dotProduct(targetEmb, candEmb));
            if (pairSim > maxPairScore) {
              maxPairScore = pairSim;
            }
          }
        }
        imgScore = maxPairScore;
      }
    }

    // Compute composite duplicate score
    const { compositeScore, normalizedWeights } = calculateCompositeDuplicateScore({
      geoScore,
      catScore,
      textScore,
      imgScore,
      timeScore,
      hasGeo: true,
      hasText,
      hasImg,
    });

    const classification = classifyDuplicateScore(compositeScore);

    // Retrieve media thumbnails
    const thumbRes = await pool.query(
      `SELECT id, file_name, mime_type FROM complaint_media WHERE complaint_id = $1 LIMIT 2;`,
      [candidate.id]
    );
    const mediaThumbnails = thumbRes.rows.map((r) => ({
      id: r.id,
      file_name: r.file_name,
      url: `/api/v1/media/${r.id}/stream`,
    }));

    results.push({
      candidate_id: candidate.id,
      title: candidate.title,
      category_name: candidate.category_name,
      department_name: candidate.department_name,
      status: candidate.status,
      assigned_officer_name: candidate.assigned_officer_name || null,
      created_at: candidate.created_at,
      distance_meters: parseFloat(dist.toFixed(1)),
      composite_score: compositeScore,
      classification,
      factors: {
        geo_score: parseFloat(geoScore.toFixed(3)),
        distance_meters: parseFloat(dist.toFixed(1)),
        category_score: parseFloat(catScore.toFixed(3)),
        text_score: parseFloat(textScore.toFixed(3)),
        image_score: parseFloat(imgScore.toFixed(3)),
        time_score: parseFloat(timeScore.toFixed(3)),
        time_diff_hours: parseFloat((Math.abs(new Date(createdAt).getTime() - new Date(candidate.created_at).getTime()) / (1000 * 3600)).toFixed(1)),
      },
      normalized_weights: normalizedWeights,
      media_thumbnails: mediaThumbnails,
    });
  }

  // Sort descending by composite score
  results.sort((a, b) => b.composite_score - a.composite_score);
  return results;
}

/**
 * Links a secondary complaint to an active master complaint in a star cluster.
 *
 * @param {string} secondaryComplaintId
 * @param {string} masterComplaintId
 * @param {string} linkReason
 * @param {string} userId - ID of Department Head or Admin performing the link.
 * @returns {Promise<object>}
 */
async function linkDuplicate(secondaryComplaintId, masterComplaintId, linkReason, userId) {
  const pool = getPool();
  const redis = await getRedisClient();

  if (!secondaryComplaintId || !masterComplaintId) {
    throw new Error('Both secondary complaint ID and master complaint ID are required.');
  }

  if (secondaryComplaintId === masterComplaintId) {
    throw new Error('Cannot link a complaint to itself as a duplicate.');
  }

  // 1. Verify secondary complaint exists and is in non-terminal state
  const secRes = await pool.query(
    `SELECT id, status, department_id FROM complaints WHERE id = $1;`,
    [secondaryComplaintId]
  );
  if (secRes.rows.length === 0) {
    throw new Error(`Secondary complaint ${secondaryComplaintId} not found.`);
  }
  const secondary = secRes.rows[0];
  if (['RESOLVED', 'CLOSED', 'REJECTED'].includes(secondary.status)) {
    throw new Error(`Cannot link a complaint that is in terminal status '${secondary.status}'.`);
  }

  // 2. Verify master complaint exists and is active
  const mastRes = await pool.query(
    `SELECT id, status, department_id FROM complaints WHERE id = $1;`,
    [masterComplaintId]
  );
  if (mastRes.rows.length === 0) {
    throw new Error(`Master complaint ${masterComplaintId} not found.`);
  }
  const master = mastRes.rows[0];
  if (['RESOLVED', 'CLOSED', 'REJECTED'].includes(master.status)) {
    throw new Error(`Cannot link to a master complaint in terminal status '${master.status}'.`);
  }

  // 3. Fetch latest AI analysis record for secondary complaint
  const analysisRes = await pool.query(
    `SELECT id, factors FROM complaint_ai_analyses WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;`,
    [secondaryComplaintId]
  );

  let analysisId = null;
  let currentFactors = {};

  if (analysisRes.rows.length > 0) {
    analysisId = analysisRes.rows[0].id;
    currentFactors = analysisRes.rows[0].factors || {};
  }

  // Check if secondary is already linked
  if (currentFactors.duplicate_link && currentFactors.duplicate_link.is_linked) {
    throw new Error(`Complaint is already linked to master complaint #${currentFactors.duplicate_link.master_complaint_id.substring(0, 8)}.`);
  }

  // Check if secondary is already a master of an active cluster
  const isMasterCountRes = await pool.query(
    `SELECT COUNT(*)::int AS count FROM complaint_ai_analyses 
     WHERE factors->'duplicate_link'->>'master_complaint_id' = $1 
       AND (factors->'duplicate_link'->>'is_linked')::boolean = true;`,
    [secondaryComplaintId]
  );
  if (isMasterCountRes.rows[0]?.count > 0) {
    throw new Error('Complaint is currently the master of an active cluster and cannot be linked as a secondary duplicate.');
  }

  // 4. Construct updated link structure
  const nowIso = new Date().toISOString();
  const history = Array.isArray(currentFactors.duplicate_link?.history)
    ? currentFactors.duplicate_link.history
    : [];

  history.push({
    action: 'LINK',
    master_complaint_id: masterComplaintId,
    changed_by: userId,
    timestamp: nowIso,
    reason: linkReason || 'Verified duplicate by authority.',
  });

  const updatedDuplicateLink = {
    is_linked: true,
    master_complaint_id: masterComplaintId,
    linked_by: userId,
    linked_at: nowIso,
    link_reason: linkReason || 'Verified duplicate by authority.',
    history,
  };

  const updatedFactors = {
    ...currentFactors,
    duplicate_link: updatedDuplicateLink,
  };

  if (analysisId) {
    await pool.query(
      `UPDATE complaint_ai_analyses SET factors = $1, updated_at = NOW() WHERE id = $2;`,
      [JSON.stringify(updatedFactors), analysisId]
    );
  } else {
    // Create new analysis record if none existed
    await pool.query(
      `INSERT INTO complaint_ai_analyses (
         complaint_id, job_id, analysis_type, status, factors, is_recommendation
       ) VALUES ($1, $2, 'RECOMMENDATION', 'COMPLETED', $3, true);`,
      [secondaryComplaintId, `manual_link_${Date.now()}`, JSON.stringify(updatedFactors)]
    );
  }

  // 5. Update Redis cluster tracking
  try {
    await redis.sAdd(`${KEY_CLUSTER_PREFIX}${masterComplaintId}`, secondaryComplaintId);
    await redis.set(`${KEY_LINK_PREFIX}${secondaryComplaintId}`, masterComplaintId);
  } catch (_) {}

  return {
    complaint_id: secondaryComplaintId,
    master_complaint_id: masterComplaintId,
    linked_at: nowIso,
    linked_by: userId,
  };
}

/**
 * Unlinks a secondary complaint from its master cluster.
 *
 * @param {string} secondaryComplaintId
 * @param {string} unlinkReason
 * @param {string} userId
 * @returns {Promise<object>}
 */
async function unlinkDuplicate(secondaryComplaintId, unlinkReason, userId) {
  const pool = getPool();
  const redis = await getRedisClient();

  const analysisRes = await pool.query(
    `SELECT id, factors FROM complaint_ai_analyses WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;`,
    [secondaryComplaintId]
  );

  if (analysisRes.rows.length === 0) {
    throw new Error(`No AI analysis record found for complaint ${secondaryComplaintId}.`);
  }

  const analysis = analysisRes.rows[0];
  const currentFactors = analysis.factors || {};

  if (!currentFactors.duplicate_link || !currentFactors.duplicate_link.is_linked) {
    throw new Error(`Complaint ${secondaryComplaintId} is not currently linked as a duplicate.`);
  }

  const masterComplaintId = currentFactors.duplicate_link.master_complaint_id;
  const nowIso = new Date().toISOString();
  const history = Array.isArray(currentFactors.duplicate_link.history)
    ? currentFactors.duplicate_link.history
    : [];

  history.push({
    action: 'UNLINK',
    master_complaint_id: masterComplaintId,
    changed_by: userId,
    timestamp: nowIso,
    reason: unlinkReason || 'Unlinked by authority.',
  });

  const updatedDuplicateLink = {
    is_linked: false,
    master_complaint_id: null,
    unlinked_by: userId,
    unlinked_at: nowIso,
    history,
  };

  const updatedFactors = {
    ...currentFactors,
    duplicate_link: updatedDuplicateLink,
  };

  await pool.query(
    `UPDATE complaint_ai_analyses SET factors = $1, updated_at = NOW() WHERE id = $2;`,
    [JSON.stringify(updatedFactors), analysis.id]
  );

  // Update Redis cluster tracking
  try {
    if (masterComplaintId) {
      await redis.sRem(`${KEY_CLUSTER_PREFIX}${masterComplaintId}`, secondaryComplaintId);
    }
    await redis.del(`${KEY_LINK_PREFIX}${secondaryComplaintId}`);
  } catch (_) {}

  return {
    complaint_id: secondaryComplaintId,
    unlinked_at: nowIso,
    unlinked_by: userId,
  };
}

/**
 * Retrieves full duplicate candidates and cluster membership for a complaint.
 *
 * @param {string} complaintId
 * @returns {Promise<object>}
 */
async function getComplaintDuplicates(complaintId) {
  const pool = getPool();

  const compRes = await pool.query(
    `SELECT c.id, c.title, c.category_id, c.department_id, c.location,
            CASE WHEN c.location IS NOT NULL THEN ST_Y(c.location) ELSE NULL END AS latitude,
            CASE WHEN c.location IS NOT NULL THEN ST_X(c.location) ELSE NULL END AS longitude,
            c.created_at
     FROM complaints c WHERE c.id = $1;`,
    [complaintId]
  );

  if (compRes.rows.length === 0) {
    throw new Error(`Complaint ${complaintId} not found.`);
  }
  const complaint = compRes.rows[0];

  // Retrieve stored candidates from latest AI analysis
  const analysisRes = await pool.query(
    `SELECT factors FROM complaint_ai_analyses WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;`,
    [complaintId]
  );

  const factors = analysisRes.rows[0]?.factors || {};
  let candidates = factors.duplicate_candidates || [];

  // If no candidates stored yet, query on-demand
  if (candidates.length === 0 && complaint.latitude && complaint.longitude) {
    candidates = await findNearDuplicates({
      complaintId,
      latitude: complaint.latitude,
      longitude: complaint.longitude,
      categoryId: complaint.category_id,
      departmentId: complaint.department_id,
      title: complaint.title,
      createdAt: complaint.created_at,
    });
  }

  // Retrieve cluster members if this complaint is a master
  const clusterMembersRes = await pool.query(
    `SELECT c.id, c.title, c.status, c.created_at, cat.name AS category_name
     FROM complaints c
     JOIN complaint_ai_analyses a ON a.complaint_id = c.id
     LEFT JOIN categories cat ON cat.id = c.category_id
     WHERE a.factors->'duplicate_link'->>'master_complaint_id' = $1
       AND (a.factors->'duplicate_link'->>'is_linked')::boolean = true
     ORDER BY c.created_at DESC;`,
    [complaintId]
  );

  return {
    complaint_id: complaintId,
    duplicate_link: factors.duplicate_link || { is_linked: false },
    is_master: clusterMembersRes.rows.length > 0,
    cluster_member_count: clusterMembersRes.rows.length,
    cluster_members: clusterMembersRes.rows,
    total_candidates: candidates.length,
    candidates,
  };
}

module.exports = {
  dotProduct,
  calculateGeoScore,
  calculateCategoryScore,
  calculateTimeScore,
  calculateCompositeDuplicateScore,
  classifyDuplicateScore,
  getOrGenerateTextEmbedding,
  getOrGenerateImageEmbedding,
  findNearDuplicates,
  linkDuplicate,
  unlinkDuplicate,
  getComplaintDuplicates,
};
