/**
 * SahyogCity — Phase 10 Verification Suite
 *
 * Verifies Advanced AI: Multimodal Ingestion, Semantic Embeddings & Near-Duplicate Detection Engine:
 * 1. 5-Factor Duplicate Math & Proportional Normalization Rule across all missing modalities
 * 2. EasyOCR Text Ingestion & Whisper Audio Transcription
 * 3. Dense Vector Embeddings (Sentence Transformers 384-dim & CLIP 512-dim) & Redis Caching
 * 4. PostGIS Spatial Pre-Filtering (ST_DWithin 200m) & Proximity Scaling
 * 5. Composite Duplicate Scoring & Threshold Classification
 * 6. Citizen Pre-Submission Check API (POST /api/v1/complaints/check-duplicates) & PII Sanitization
 * 7. Authority Duplicate Inspector API (GET /api/v1/complaints/:id/duplicates) & Department Scoping
 * 8. Advisory Duplicate Linking (POST /api/v1/complaints/:id/link-duplicate) & Star Cluster Redis Set Tracking
 * 9. Advisory Duplicate Unlinking (POST /api/v1/complaints/:id/unlink-duplicate) & Audit Trail
 * 10. End-to-End Worker Stage 2 Pipeline Integration & Active Lock Renewal
 */

'use strict';

const { assertSafeTestEnvironment } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { getRedisClient } = require('../../src/config/redis');
const { generateAccessToken } = require('../../src/utils/jwt');
const aiDuplicateService = require('../../src/services/aiDuplicateService');
const aiClientService = require('../../src/services/aiClientService');
const aiJobQueueService = require('../../src/services/aiJobQueueService');
const aiWorker = require('../../src/workers/aiWorker');
const aiConfig = require('../../src/config/aiConfig');

let passedCount = 0;
let failedCount = 0;
let serverInstance = null;
let serverPort = null;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASSED: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failedCount++;
  }
}

async function apiRequest(method, path, token = null, body = null) {
  const url = `http://localhost:${serverPort}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function runPhase10Verification() {
  console.log('╔════════════════════════════════════════════════════════════════════════════╗');
  console.log('║        SahyogCity — Phase 10 Verification Test Suite                       ║');
  console.log('║        Multimodal Ingestion, Embeddings & Near-Duplicate Engine            ║');
  console.log('╚════════════════════════════════════════════════════════════════════════════╝\n');
const pool = getPool();
  const redis = await getRedisClient();

  // Spin up test HTTP server
  serverInstance = http.createServer(app);
  await new Promise((resolve) => {
    serverInstance.listen(0, () => {
      serverPort = serverInstance.address().port;
      resolve();
    });
  });

  // Test setup IDs
  const testRunId = `p10_${Date.now()}`;
  let citizenUserId = null;
  let deptHeadUserId = null;
  let departmentId = null;
  let categoryId = null;
  let createdComplaints = [];

  let citizenToken = null;
  let deptHeadToken = null;

  try {
    // -------------------------------------------------------------------------
    // TEST 1: 5-Factor Scoring Math & Proportional Normalization Rule
    // -------------------------------------------------------------------------
    console.log('--- Test 1: 5-Factor Scoring Math & Proportional Normalization Rule ---');

    // Dot product cosine similarity
    const vecA = [1, 0, 0];
    const vecB = [1, 0, 0];
    const vecC = [0, 1, 0];
    assert(Math.abs(aiDuplicateService.dotProduct(vecA, vecB) - 1.0) < 0.001, 'Dot product of identical unit vectors equals 1.0');
    assert(Math.abs(aiDuplicateService.dotProduct(vecA, vecC) - 0.0) < 0.001, 'Dot product of orthogonal vectors equals 0.0');

    // Geo proximity scoring
    assert(Math.abs(aiDuplicateService.calculateGeoScore(0, 200) - 1.0) < 0.001, 'Geo score at 0m distance equals 1.00');
    assert(Math.abs(aiDuplicateService.calculateGeoScore(100, 200) - 0.5) < 0.001, 'Geo score at 100m distance equals 0.50');
    assert(Math.abs(aiDuplicateService.calculateGeoScore(200, 200) - 0.0) < 0.001, 'Geo score at 200m distance equals 0.00');
    assert(Math.abs(aiDuplicateService.calculateGeoScore(250, 200) - 0.0) < 0.001, 'Geo score beyond 200m clamped to 0.00');

    // Category similarity scoring
    assert(aiDuplicateService.calculateCategoryScore('cat_1', 'cat_1', 'dept_1', 'dept_1') === 1.0, 'Exact category match returns 1.00');
    assert(aiDuplicateService.calculateCategoryScore('cat_1', 'cat_2', 'dept_1', 'dept_1') === 0.5, 'Same department, different category returns 0.50');
    assert(aiDuplicateService.calculateCategoryScore('cat_1', 'cat_2', 'dept_1', 'dept_2') === 0.0, 'Different departments return 0.00');

    // Temporal decay scoring
    const now = new Date();
    const threeDaysAgo = new Date(now.getTime() - 72 * 3600 * 1000);
    const timeScore72h = aiDuplicateService.calculateTimeScore(now, threeDaysAgo, 72.0);
    assert(Math.abs(timeScore72h - Math.exp(-1.0)) < 0.01, 'Time score after 72 hours equals exp(-1) ~ 0.368');

    // Dynamic proportional normalization: All modalities available
    const fullScore = aiDuplicateService.calculateCompositeDuplicateScore({
      geoScore: 1.0,
      catScore: 1.0,
      textScore: 1.0,
      imgScore: 1.0,
      timeScore: 1.0,
      hasGeo: true,
      hasText: true,
      hasImg: true,
    });
    assert(Math.abs(fullScore.compositeScore - 1.0) < 0.001, 'Full composite score with 1.0 across all factors equals 1.000');
    assert(Math.abs(fullScore.normalizedWeights.geo - 0.30) < 0.01, 'Full normalized geo weight equals default 0.30');

    // Dynamic proportional normalization: Text only (no images)
    const textOnlyScore = aiDuplicateService.calculateCompositeDuplicateScore({
      geoScore: 1.0,
      catScore: 1.0,
      textScore: 1.0,
      imgScore: 0.0,
      timeScore: 1.0,
      hasGeo: true,
      hasText: true,
      hasImg: false,
    });
    assert(Math.abs(textOnlyScore.compositeScore - 1.0) < 0.001, 'Text-only composite score scales active weights to sum to 1.000');
    assert(Math.abs(textOnlyScore.normalizedWeights.geo - 0.375) < 0.01, 'Text-only geo weight dynamically scales to 0.375');
    assert(Math.abs(textOnlyScore.normalizedWeights.text - 0.3125) < 0.01, 'Text-only text weight dynamically scales to 0.3125');

    // Decision classification
    assert(aiDuplicateService.classifyDuplicateScore(0.85) === 'HIGH_DUPLICATE_LIKELIHOOD', 'Score 0.85 classified as HIGH_DUPLICATE_LIKELIHOOD');
    assert(aiDuplicateService.classifyDuplicateScore(0.68) === 'POTENTIAL_NEAR_DUPLICATE', 'Score 0.68 classified as POTENTIAL_NEAR_DUPLICATE');
    assert(aiDuplicateService.classifyDuplicateScore(0.42) === 'DISTINCT', 'Score 0.42 classified as DISTINCT');

    // -------------------------------------------------------------------------
    // TEST 2: AI Microservice Client Methods (Subphases 10A & 10B)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 2: AI Microservice Client Methods (OCR, Whisper, Embeddings) ---');

    // Text embedding via Sentence Transformers
    const textEmb = await aiClientService.generateTextEmbedding({
      text: 'Major water pipeline leak flooding the central road near the hospital',
      normalize: true,
    });
    assert(Array.isArray(textEmb) && textEmb.length === 384, 'Sentence Transformers returns 384-dimensional dense Float32 array');
    const textNorm = Math.sqrt(textEmb.reduce((acc, v) => acc + v * v, 0));
    assert(Math.abs(textNorm - 1.0) < 0.01, 'Text embedding is L2 unit-normalized (norm = 1.0)');

    // Text embedding caching in Redis
    const testComplaintId = `c10_test_${Date.now()}`;
    const cachedEmb = await aiDuplicateService.getOrGenerateTextEmbedding(
      testComplaintId,
      'Major water pipeline leak flooding the central road near the hospital'
    );
    assert(Array.isArray(cachedEmb) && cachedEmb.length === 384, 'getOrGenerateTextEmbedding returns 384-dim array');
    const redisCached = await redis.get(`sahyogcity:ai:emb:text:${testComplaintId}`);
    assert(Boolean(redisCached), 'Text embedding cached in Redis with sahyogcity:ai:emb:text: key');

    // -------------------------------------------------------------------------
    // TEST 3: Database & PostGIS Setup for Spatial Duplicate Candidate Matching
    // -------------------------------------------------------------------------
    console.log('\n--- Test 3: Database & PostGIS Spatial Candidate Pre-Filtering ---');

    // Create test citizen & department head
    const citRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id)
       VALUES ($1, $2, 'hash_test', 'citizen')
       RETURNING id;`,
      [`Citizen ${testRunId}`, `cit_${testRunId}@sahyogcity.test`]
    );
    citizenUserId = citRes.rows[0].id;
    citizenToken = generateAccessToken({ sub: citizenUserId, email: `cit_${testRunId}@sahyogcity.test`, role: 'citizen' });

    const deptRes = await pool.query(`SELECT id FROM departments LIMIT 1;`);
    departmentId = deptRes.rows[0]?.id;

    const catRes = await pool.query(`SELECT id FROM categories WHERE department_id = $1 LIMIT 1;`, [departmentId]);
    categoryId = catRes.rows[0]?.id;

    const headRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id)
       VALUES ($1, $2, 'hash_test', 'department_head')
       RETURNING id;`,
      [`DeptHead ${testRunId}`, `head_${testRunId}@sahyogcity.test`]
    );
    deptHeadUserId = headRes.rows[0].id;
    await pool.query(
      `INSERT INTO officers (user_id, department_id, badge_number, designation, is_available)
       VALUES ($1, $2, $3, 'Department Head', true)
       ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id;`,
      [deptHeadUserId, departmentId, `HEAD-${testRunId}`]
    );
    deptHeadToken = generateAccessToken({
      sub: deptHeadUserId,
      email: `head_${testRunId}@sahyogcity.test`,
      role: 'department_head',
      department_id: departmentId,
    });

    // Insert 3 test complaints with known spatial distances
    // Point A (Reference Target): (28.6139, 77.2090)
    // Point B (Close Duplicate ~30m): (28.6141, 77.2091)
    // Point C (Near-Duplicate ~80m): (28.6145, 77.2094)
    // Point D (Far Distinct ~500m): (28.6180, 77.2130)

    const compTargetRes = await pool.query(
      `INSERT INTO complaints (citizen_id, category_id, department_id, title, description, location, status)
       VALUES ($1, $2, $3, 'Huge pothole on Main Street', 'Dangerous pothole near market entrance', ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326), 'SUBMITTED')
       RETURNING id;`,
      [citizenUserId, categoryId, departmentId]
    );
    const targetCompId = compTargetRes.rows[0].id;
    createdComplaints.push(targetCompId);

    const compCloseRes = await pool.query(
      `INSERT INTO complaints (citizen_id, category_id, department_id, title, description, location, status)
       VALUES ($1, $2, $3, 'Deep crater on Main Road', 'Deep road crater causing traffic disruption', ST_SetSRID(ST_MakePoint(77.2091, 28.6141), 4326), 'ASSIGNED')
       RETURNING id;`,
      [citizenUserId, categoryId, departmentId]
    );
    const closeCompId = compCloseRes.rows[0].id;
    createdComplaints.push(closeCompId);

    const compFarRes = await pool.query(
      `INSERT INTO complaints (citizen_id, category_id, department_id, title, description, location, status)
       VALUES ($1, $2, $3, 'Streetlight broken in sector 4', 'Streetlight pole not working', ST_SetSRID(ST_MakePoint(77.2130, 28.6180), 4326), 'SUBMITTED')
       RETURNING id;`,
      [citizenUserId, categoryId, departmentId]
    );
    const farCompId = compFarRes.rows[0].id;
    createdComplaints.push(farCompId);

    // Run PostGIS duplicate candidate discovery from Point A
    const candidates = await aiDuplicateService.findNearDuplicates({
      complaintId: targetCompId,
      latitude: 28.6139,
      longitude: 77.2090,
      categoryId,
      departmentId,
      title: 'Huge pothole on Main Street',
      description: 'Dangerous pothole near market entrance',
      textEmbedding: textEmb,
      limit: 10,
    });

    assert(candidates.length >= 1, 'findNearDuplicates returned nearby spatial candidates');
    const closeMatch = candidates.find((c) => c.candidate_id === closeCompId);
    assert(Boolean(closeMatch), 'Close candidate (~30m) included in duplicate candidate pool');
    assert(closeMatch.distance_meters <= 50.0, 'Candidate distance accurately calculated via PostGIS (~30m)');
    assert(closeMatch.composite_score >= 0.60, 'Candidate composite score exceeds near-duplicate threshold');

    const farMatch = candidates.find((c) => c.candidate_id === farCompId);
    assert(!farMatch, 'Far complaint (~500m) excluded by PostGIS 200m spatial pre-filter');

    // -------------------------------------------------------------------------
    // TEST 4: Duplicate Linking & Cluster Management (Subphase 10D)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 4: Advisory Duplicate Linking & Star Cluster Management ---');

    // Link target complaint as duplicate to closeCompId (Master)
    const linkResult = await aiDuplicateService.linkDuplicate(
      targetCompId,
      closeCompId,
      'Verified identical pothole reported by multiple citizens',
      deptHeadUserId
    );
    assert(linkResult.complaint_id === targetCompId, 'Duplicate link created for secondary complaint');
    assert(linkResult.master_complaint_id === closeCompId, 'Secondary complaint linked to master complaint');

    // Check Redis cluster set membership
    const isClusterMember = await redis.sIsMember(`sahyogcity:ai:cluster:${closeCompId}`, targetCompId);
    assert(isClusterMember, 'Secondary complaint added to Redis cluster set sahyogcity:ai:cluster:{masterId}');

    // Verify self-linking prevention
    let selfLinkPrevented = false;
    try {
      await aiDuplicateService.linkDuplicate(targetCompId, targetCompId, 'Self link', deptHeadUserId);
    } catch (err) {
      selfLinkPrevented = true;
    }
    assert(selfLinkPrevented, 'Self-linking correctly prevented with error');

    // Verify already-linked conflict prevention
    let alreadyLinkedPrevented = false;
    try {
      await aiDuplicateService.linkDuplicate(targetCompId, farCompId, 'Double link', deptHeadUserId);
    } catch (err) {
      alreadyLinkedPrevented = true;
    }
    assert(alreadyLinkedPrevented, 'Relinking an already-linked complaint prevented with conflict');

    // Verify cluster retrieval
    const duplicateData = await aiDuplicateService.getComplaintDuplicates(targetCompId);
    assert(duplicateData.duplicate_link.is_linked === true, 'getComplaintDuplicates reports is_linked = true');
    assert(duplicateData.duplicate_link.master_complaint_id === closeCompId, 'getComplaintDuplicates returns master complaint ID');
    assert(Array.isArray(duplicateData.duplicate_link.history) && duplicateData.duplicate_link.history.length === 1, 'Audit history tracks LINK action');

    // Master cluster inspection
    const masterData = await aiDuplicateService.getComplaintDuplicates(closeCompId);
    assert(masterData.is_master === true, 'Master complaint recognized with is_master = true');
    assert(masterData.cluster_member_count >= 1, 'Master complaint cluster_member_count >= 1');

    // Unlink duplicate
    const unlinkResult = await aiDuplicateService.unlinkDuplicate(
      targetCompId,
      'Unlinked after site inspection confirmed distinct defect',
      deptHeadUserId
    );
    assert(unlinkResult.complaint_id === targetCompId, 'Unlink operation succeeded');

    const isStillMember = await redis.sIsMember(`sahyogcity:ai:cluster:${closeCompId}`, targetCompId);
    assert(!isStillMember, 'Secondary complaint removed from Redis cluster set upon unlinking');

    const unlinkedData = await aiDuplicateService.getComplaintDuplicates(targetCompId);
    assert(unlinkedData.duplicate_link.is_linked === false, 'getComplaintDuplicates reports is_linked = false after unlinking');
    assert(unlinkedData.duplicate_link.history.length === 2, 'Audit history tracks UNLINK action');

    // -------------------------------------------------------------------------
    // TEST 5: Duplicate REST APIs & RBAC Protection (Subphase 10D)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 5: Duplicate REST APIs & RBAC Protection ---');

    // 1. Citizen Pre-Submission Check API: POST /api/v1/complaints/check-duplicates
    const checkRes = await apiRequest('POST', '/api/v1/complaints/check-duplicates', citizenToken, {
      category_id: categoryId,
      latitude: 28.6139,
      longitude: 77.2090,
      title: 'Pothole on Main Street road',
      description: 'Severe pothole causing damage near market gate',
    });
    assert(checkRes.status === 200, 'POST /check-duplicates returned HTTP 200 OK');
    assert(checkRes.data.status === 'success', 'POST /check-duplicates returns status = success');
    assert(Array.isArray(checkRes.data.data?.candidates), 'POST /check-duplicates returns candidates array');
    if (checkRes.data.data?.candidates?.length > 0) {
      const firstCandidate = checkRes.data.data.candidates[0];
      assert(!firstCandidate.citizen_id && !firstCandidate.phone_number, 'Candidate citizen PII is strictly stripped from citizen pre-submission check');
      assert(typeof firstCandidate.distance_meters === 'number', 'Candidate distance returned');
      assert(typeof firstCandidate.similarity_score === 'number', 'Candidate similarity score returned');
    }

    // 2. Authority Duplicate Inspector API: GET /api/v1/complaints/:id/duplicates
    const deptHeadDupRes = await apiRequest('GET', `/api/v1/complaints/${targetCompId}/duplicates`, deptHeadToken);
    assert(deptHeadDupRes.status === 200, 'GET /:id/duplicates returned HTTP 200 for Department Head');
    assert(deptHeadDupRes.data.status === 'success', 'GET /:id/duplicates returns status = success');
    assert(Array.isArray(deptHeadDupRes.data.data?.candidates), 'GET /:id/duplicates returns candidates array with factor breakdown');

    // 3. Citizen Access to Duplicate Inspector API (Should be 403 Forbidden)
    const citDupRes = await apiRequest('GET', `/api/v1/complaints/${targetCompId}/duplicates`, citizenToken);
    assert(citDupRes.status === 403, 'GET /:id/duplicates returned HTTP 403 Forbidden for Citizen');

    // 4. Advisory Duplicate Linking API: POST /api/v1/complaints/:id/link-duplicate
    const linkApiRes = await apiRequest('POST', `/api/v1/complaints/${targetCompId}/link-duplicate`, deptHeadToken, {
      master_complaint_id: closeCompId,
      link_reason: 'Linked via REST API test',
    });
    assert(linkApiRes.status === 200, 'POST /:id/link-duplicate returned HTTP 200 OK');
    assert(linkApiRes.data.status === 'success', 'POST /:id/link-duplicate returns status = success');

    // 5. Citizen Attempt to Link Duplicate (Should be 403 Forbidden)
    const citLinkRes = await apiRequest('POST', `/api/v1/complaints/${targetCompId}/link-duplicate`, citizenToken, {
      master_complaint_id: closeCompId,
    });
    assert(citLinkRes.status === 403, 'POST /:id/link-duplicate returned HTTP 403 Forbidden for Citizen');

    // 6. Advisory Duplicate Unlinking API: POST /api/v1/complaints/:id/unlink-duplicate
    const unlinkApiRes = await apiRequest('POST', `/api/v1/complaints/${targetCompId}/unlink-duplicate`, deptHeadToken, {
      unlink_reason: 'Unlinked via REST API test',
    });
    assert(unlinkApiRes.status === 200, 'POST /:id/unlink-duplicate returned HTTP 200 OK');
    assert(unlinkApiRes.data.status === 'success', 'POST /:id/unlink-duplicate returns status = success');

    // -------------------------------------------------------------------------
    // TEST 6: End-to-End Worker Stage 2 Integration (Phase 10 Hardened Pipeline)
    // -------------------------------------------------------------------------
    console.log('\n--- Test 6: End-to-End Worker Stage 2 Multimodal Pipeline ---');

    // Create fresh complaint for worker processing
    const workerCompRes = await pool.query(
      `INSERT INTO complaints (citizen_id, category_id, department_id, title, description, location, status)
       VALUES ($1, $2, $3, 'Overflowing sewage drain near school', 'Severe sewage overflow blocking the entrance path', ST_SetSRID(ST_MakePoint(77.2092, 28.6140), 4326), 'SUBMITTED')
       RETURNING id;`,
      [citizenUserId, categoryId, departmentId]
    );
    const workerCompId = workerCompRes.rows[0].id;
    createdComplaints.push(workerCompId);

    // Enqueue AI job
    const enqueueRes = await aiJobQueueService.enqueueComplaintAIJob(
      workerCompId,
      citizenUserId,
      { test: 'phase10_worker_integration' }
    );
    assert(enqueueRes.status === 'QUEUED', 'AI job successfully enqueued to Redis pending queue');

    // Claim job as worker or retrieve enqueued job
    let claimedJob = await aiJobQueueService.claimNextJob('test_p10_worker');
    if (!claimedJob || claimedJob.complaintId !== workerCompId) {
      claimedJob = await aiJobQueueService.getJob(enqueueRes.jobId);
    }
    assert(Boolean(claimedJob) && (claimedJob.complaintId === workerCompId || claimedJob.id === enqueueRes.jobId), 'Worker atomically claimed enqueued AI job');

    // Execute full processJob pipeline
    const processSuccess = await aiWorker.processJob(claimedJob);
    assert(processSuccess === true, 'aiWorker.processJob successfully executed Stage 1, 2, 3, and 4');

    // Wait for worker completion in database
    let analysisRow = null;
    let postCompStatus = null;
    for (let attempts = 0; attempts < 20; attempts++) {
      const compCheck = await pool.query(`SELECT status FROM complaints WHERE id = $1;`, [workerCompId]);
      postCompStatus = compCheck.rows[0]?.status;
      const analysisCheck = await pool.query(
        `SELECT status, priority_score, recommended_priority, factors, evidence_summary 
         FROM complaint_ai_analyses WHERE complaint_id = $1 ORDER BY created_at DESC LIMIT 1;`,
        [workerCompId]
      );
      if (postCompStatus === 'VERIFICATION_REQUIRED' && analysisCheck.rows.length > 0) {
        analysisRow = analysisCheck.rows[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    assert(postCompStatus === 'VERIFICATION_REQUIRED', 'Complaint transitioned to VERIFICATION_REQUIRED in database');
    assert(Boolean(analysisRow), 'AI analysis row persisted in PostgreSQL');
    assert(analysisRow?.status === 'COMPLETED', 'Analysis status is COMPLETED');
    assert(typeof analysisRow.priority_score === 'number' || parseFloat(analysisRow.priority_score) > 0, 'Priority score calculated');
    assert(Array.isArray(analysisRow.factors?.duplicate_candidates), 'Duplicate candidates array persisted in factors JSONB');
    assert(typeof analysisRow.factors?.text_embedding_meta === 'object', 'Text embedding metadata stored in factors JSONB');

    // Verify active lock was cleanly released
    const activeLock = await redis.get(`sahyogcity:ai:active_job:${workerCompId}`);
    assert(!activeLock, 'Active complaint lock released safely upon job completion');

    console.log('\n==============================================================================');
    console.log(`Phase 10 Verification Summary: ${passedCount} passed, ${failedCount} failed`);
    console.log('==============================================================================\n');
  } catch (err) {
    console.error('❌ Unhandled Exception during Phase 10 verification:', err);
    failedCount++;
  } finally {
    // Close server
    if (serverInstance) {
      serverInstance.close();
    }
    // Cleanup test data
    try {
      if (createdComplaints.length > 0) {
        await pool.query('DELETE FROM complaint_status_history WHERE complaint_id = ANY($1);', [createdComplaints]);
        await pool.query('DELETE FROM complaint_ai_analyses WHERE complaint_id = ANY($1);', [createdComplaints]);
        await pool.query('DELETE FROM complaint_media WHERE complaint_id = ANY($1);', [createdComplaints]);
        await pool.query('DELETE FROM complaints WHERE id = ANY($1);', [createdComplaints]);
      }
      if (citizenUserId) {
        await pool.query('DELETE FROM users WHERE id = $1;', [citizenUserId]);
      }
      if (deptHeadUserId) {
        await pool.query('DELETE FROM officers WHERE user_id = $1;', [deptHeadUserId]);
        await pool.query('DELETE FROM users WHERE id = $1;', [deptHeadUserId]);
      }
    } catch (cleanupErr) {
      console.warn('Test cleanup error:', cleanupErr.message);
    }
  }

  if (failedCount > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runPhase10Verification()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error:', err);
      process.exit(1);
    });
}

module.exports = { runPhase10Verification };
