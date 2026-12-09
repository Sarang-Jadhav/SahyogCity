/**
 * SahyogCity — Phase 9G Explainable Priority Scoring & Recommendation Engine Verification Suite
 *
 * Verifies rule-based, explainable AI recommendation features:
 * 1. Service Health & Readiness (all models ready on CPU)
 * 2. Deterministic Priority Scoring (Authoritative Option A formula, Scale 1 thresholds, factor breakdown)
 * 3. Priority Scoring Endpoint Aliases (/api/v1/ai/priority/score, /api/v1/priority/score, /api/v1/ai/scoring/priority)
 * 4. 8 Municipal Departments Routing & Multimodal Recommendation (/api/v1/ai/recommend)
 * 5. Recommendation Endpoint Alias (/api/v1/recommend)
 * 6. Input Validations & Error Handling (HTTP 400 with INVALID_INPUT)
 * 7. Advisory AI Invariants (is_recommendation = true, requires_authority_confirmation = true)
 */

const http = require('http');

const AI_HOST = process.env.AI_SERVICE_HOST || 'ai-service';
const AI_PORT = parseInt(process.env.AI_SERVICE_PORT || '8000', 10);

let passedCount = 0;
let failedCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASSED: ${message}`);
    passedCount++;
  } else {
    console.error(`  ❌ FAILED: ${message}`);
    failedCount++;
  }
}

function requestJson(path, options = {}) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: AI_HOST,
      port: AI_PORT,
      path: path,
      method: options.method || 'GET',
      headers: options.headers || {},
      timeout: options.timeout || 30000,
    };

    const req = http.request(reqOptions, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: body });
        }
      });
    });

    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request to ${path} timed out`));
    });

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function postJson(path, payload) {
  const dataString = JSON.stringify(payload);
  return requestJson(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(dataString),
    },
    body: dataString,
  });
}

async function runVerification() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  SahyogCity — Phase 9G Priority & Recommendations Suite      ');
  console.log('═══════════════════════════════════════════════════════════════\n');

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // 1. Service Health & Readiness
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/7] Verifying AI Service Readiness...');
    const readyRes = await requestJson('/ready');
    assert(readyRes.status === 200, 'GET /ready returns HTTP 200 OK.');
    assert(readyRes.data.status === 'ready', 'Readiness status is "ready".');
    assert(readyRes.data.service_ready === true, 'Service ready flag is true.');

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Deterministic Priority Scoring (Option A Formula & Scale 1)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/7] Verifying Deterministic Priority Scoring Formula & Scale 1 Tiers...');

    // Test Case 2A: Baseline Severity (LOW=20 -> LOW tier, SLA 72h)
    const scoreLowRes = await postJson('/api/v1/ai/priority/score', {
      severity: 'LOW',
      cluster_count: 0,
    });
    assert(scoreLowRes.status === 200, 'POST /api/v1/ai/priority/score (LOW) returns HTTP 200.');
    assert(scoreLowRes.data.status === 'success', 'Response status is "success".');
    assert(scoreLowRes.data.is_recommendation === true, 'is_recommendation is true.');
    assert(scoreLowRes.data.requires_authority_confirmation === true, 'requires_authority_confirmation is true.');
    assert(scoreLowRes.data.data.total_score === 20, 'Baseline LOW score is exactly 20.0 points.');
    assert(scoreLowRes.data.data.recommended_priority === 'LOW', '20.0 pts maps to LOW tier (0-29).');
    assert(scoreLowRes.data.data.sla_baseline_hours === 72, 'LOW priority maps to 72h SLA baseline.');

    // Test Case 2B: Baseline Severity (MEDIUM=40, HIGH=70, CRITICAL=90)
    const scoreMedRes = await postJson('/api/v1/ai/priority/score', { severity: 'MEDIUM' });
    assert(scoreMedRes.data.data.total_score === 40 && scoreMedRes.data.data.recommended_priority === 'MEDIUM', 'MEDIUM severity base score = 40.0 (MEDIUM tier, SLA 48h).');

    const scoreHighRes = await postJson('/api/v1/ai/priority/score', { severity: 'HIGH' });
    assert(scoreHighRes.data.data.total_score === 70 && scoreHighRes.data.data.recommended_priority === 'HIGH', 'HIGH severity base score = 70.0 (HIGH tier, SLA 24h).');

    const scoreCritRes = await postJson('/api/v1/ai/priority/score', { severity: 'CRITICAL' });
    assert(scoreCritRes.data.data.total_score === 90 && scoreCritRes.data.data.recommended_priority === 'CRITICAL', 'CRITICAL severity base score = 90.0 (CRITICAL tier, SLA 12h).');

    // Test Case 2C: Full Combination of Additive Bonuses
    // Base HIGH (70) + Sewage (+10) + Evidence (+5) + Hospital (+5) + Cluster 3 (+3) = 93.0 -> CRITICAL
    const fullScoreRes = await postJson('/api/v1/ai/priority/score', {
      severity: 'HIGH',
      category_name: 'Sewage',
      text: 'Acute sewage leakage overflowing near city hospital emergency gate. Dangerous stench and health risk.',
      cluster_count: 3,
      is_sensitive_zone: true,
      has_strong_evidence: true,
    });
    assert(fullScoreRes.status === 200, 'POST /api/v1/ai/priority/score (additive bonuses) returns HTTP 200.');
    assert(fullScoreRes.data.data.total_score === 93, 'Calculated score is exactly 93.0 (70 + 10 + 5 + 5 + 3).');
    assert(fullScoreRes.data.data.recommended_priority === 'CRITICAL', '93.0 points correctly maps to CRITICAL tier (80-100).');
    assert(Array.isArray(fullScoreRes.data.data.factors) && fullScoreRes.data.data.factors.length === 5, 'Returns itemized breakdown of all 5 scoring factors.');
    assert(Array.isArray(fullScoreRes.data.data.explanations) && fullScoreRes.data.data.explanations.length >= 5, 'Returns comprehensive human-readable explanations.');

    // Test Case 2D: Capping at 100.0
    const cappedScoreRes = await postJson('/api/v1/ai/priority/score', {
      severity: 'CRITICAL', // 90
      category_name: 'Sparking Wire', // +10
      text: 'Urgent critical sparking live wire near hospital.', // +5 ev, +5 ctx
      cluster_count: 8, // +5 cluster
      is_sensitive_zone: true,
      has_strong_evidence: true,
    });
    assert(cappedScoreRes.data.data.total_score === 100, 'Calculated score (90 + 10 + 5 + 5 + 5 = 115) is capped at 100.0.');

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Priority Scoring Route Aliases
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/7] Verifying Priority Scoring Route Aliases...');
    const alias1 = await postJson('/api/v1/priority/score', { severity: 'MEDIUM' });
    assert(alias1.status === 200 && alias1.data.data.total_score === 40, 'Alias /api/v1/priority/score works correctly.');

    const alias2 = await postJson('/api/v1/ai/scoring/priority', { severity: 'LOW' });
    assert(alias2.status === 200 && alias2.data.data.total_score === 20, 'Alias /api/v1/ai/scoring/priority works correctly.');

    // ─────────────────────────────────────────────────────────────────────────
    // 4. Municipal Department Routing (8 Departments)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/7] Verifying Municipal Department Routing Across All 8 Departments...');

    const deptTestCases = [
      { dept: 'DEPT_ROADS', name: 'Roads', cat: 'Pothole', text: 'Large asphalt crater on main avenue' },
      { dept: 'DEPT_SANITATION', name: 'Sanitation', cat: 'Garbage Overflow', text: 'Stinking rotting waste dumped on roadside' },
      { dept: 'DEPT_WATER', name: 'Water Supply', cat: 'Pipeline Burst', text: 'Clean drinking water gushing from broken pipe' },
      { dept: 'DEPT_ELECTRICITY', name: 'Electricity / Street Lights', cat: 'Street Light', text: 'Streetlight pole broken and dark street' },
      { dept: 'DEPT_TRAFFIC', name: 'Traffic', cat: 'Illegal Parking', text: 'Cars parked illegally blocking intersection' },
      { dept: 'DEPT_PUBLIC_SAFETY', name: 'Public Safety', cat: 'Animal Issue', text: 'Aggressive dog pack attacking people' },
      { dept: 'DEPT_ENVIRONMENT', name: 'Environment', cat: 'Industrial Pollution', text: 'Chemical smoke emitted from factory' },
      { dept: 'DEPT_PARKS', name: 'Parks & Gardens', cat: 'Tree Hazard', text: 'Fallen tree branch on public garden walkway' },
    ];

    for (const tc of deptTestCases) {
      const res = await postJson('/api/v1/ai/recommend', {
        title: tc.cat,
        description: tc.text,
        category_name: tc.cat,
      });
      assert(
        res.status === 200 && res.data.data.department.code === tc.dept,
        `Routing test for ${tc.name}: correctly mapped to ${tc.dept} (confidence: ${res.data.data.department.confidence}).`
      );
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. Full Multimodal Recommendation & Endpoint Alias
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/7] Verifying Full Multimodal Recommendation & Alias...');

    const fullRecPayload = {
      title: 'Severe water logging near Metro station',
      description: 'Dangerous flood of water blocking access to the metro station entrance.',
      category_name: 'Water Leakage',
      citizen_severity: 'HIGH',
      location: { latitude: 28.6139, longitude: 77.2090, address: 'Metro Station Gate 2' },
      cluster_count: 5,
      is_sensitive_zone: true,
      extracted_ocr_text: 'METRO STATION CAUTION WATER LOGGED',
      detected_objects: [{ class_name: 'car', confidence: 0.92, box: [10, 10, 100, 100] }],
    };

    const fullRecRes = await postJson('/api/v1/ai/recommend', fullRecPayload);
    assert(fullRecRes.status === 200, 'POST /api/v1/ai/recommend returns HTTP 200.');
    assert(fullRecRes.data.status === 'success', 'Response status is "success".');
    assert(fullRecRes.data.is_recommendation === true, 'is_recommendation is true.');
    assert(fullRecRes.data.requires_authority_confirmation === true, 'requires_authority_confirmation is true.');

    const data = fullRecRes.data.data;
    assert(data.department.code === 'DEPT_WATER', 'Department routed to DEPT_WATER.');
    assert(data.category.recommended_category === 'Water Leakage', 'Category recommended as Water Leakage.');
    assert(data.priority.recommended_priority === 'CRITICAL' || data.priority.recommended_priority === 'HIGH', 'Priority evaluated as HIGH or CRITICAL.');
    assert(data.evidence_summary.has_image_evidence === true, 'Evidence summary records image/OCR evidence.');
    assert(fullRecRes.data.timing_ms && fullRecRes.data.timing_ms.total_ms >= 0, 'Timing metrics provided.');

    // Test Alias /api/v1/recommend
    const recAliasRes = await postJson('/api/v1/recommend', {
      title: 'Pothole on street',
      description: 'Small road hole.',
      category_name: 'Pothole',
      citizen_severity: 'LOW',
    });
    assert(recAliasRes.status === 200 && recAliasRes.data.data.department.code === 'DEPT_ROADS', 'Alias /api/v1/recommend works identically.');

    // ─────────────────────────────────────────────────────────────────────────
    // 6. Input Validations & Error Handling
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/7] Verifying Input Validations & Error Responses...');

    // Invalid severity
    const badSevRes = await postJson('/api/v1/ai/priority/score', { severity: 'EXTREME_DANGER' });
    assert(badSevRes.status === 400, 'Invalid severity returns HTTP 400.');
    assert(badSevRes.data.error === 'INVALID_INPUT', 'Error code is "INVALID_INPUT".');

    // Negative cluster count
    const negClusterRes = await postJson('/api/v1/ai/priority/score', { severity: 'LOW', cluster_count: -3 });
    assert(negClusterRes.status === 400 || negClusterRes.status === 422, 'Negative cluster count returns HTTP 400 or 422.');
    assert(negClusterRes.data.status === 'error', 'Error status returned for negative cluster count.');

    // Missing severity
    const missingSevRes = await postJson('/api/v1/ai/priority/score', {});
    assert(missingSevRes.status === 400 || missingSevRes.status === 422, 'Missing required severity returns HTTP 400 or 422.');

    // ─────────────────────────────────────────────────────────────────────────
    // 7. Architectural Invariants
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [7/7] Verifying Architectural Invariants...');
    assert(typeof fullRecRes.data.data.priority.total_score === 'number', 'Priority score is deterministic numeric value.');
    assert(fullRecRes.data.is_recommendation === true, 'Invariant: AI outputs are strictly advisory (is_recommendation = true).');
    assert(fullRecRes.data.requires_authority_confirmation === true, 'Invariant: Authority confirmation required (requires_authority_confirmation = true).');

    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(`    Phase 9G Results: ${passedCount} Passed, ${failedCount} Failed    `);
    console.log('═══════════════════════════════════════════════════════════════\n');

    if (failedCount > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`\n❌ Verification suite encountered an unexpected error: ${err.message}`);
    process.exit(1);
  }
}

runVerification();
