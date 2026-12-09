/**
 * SahyogCity Backend — Analytics Assistant Service
 *
 * Implements a controlled, natural-language interface for municipal analytics:
 * - Controlled intent classification across verified analytics dimensions
 * - Queries existing PostgreSQL 16 analyticsService (zero new database tables/migrations)
 * - SQL-enforced RBAC and department scoping (Admin global; Dept Head / Officer department-scoped; Citizen forbidden)
 * - Strict rejection of future predictions, forecasting, and administrative decision recommendations
 * - High-precision deterministic natural language synthesis (zero-hallucination baseline)
 * - Optional Gemini formatting layer if GEMINI_API_KEY is configured (fails gracefully if absent)
 */

'use strict';

const analyticsService = require('./analyticsService');

// Keywords triggering explicit prediction rejection
const PREDICTION_PATTERNS = [
  /\bpredict\b/i,
  /\bprediction\b/i,
  /\bforecast\b/i,
  /\bforecasting\b/i,
  /\bnext month\b/i,
  /\bnext year\b/i,
  /\bnext week\b/i,
  /\bfuture\b/i,
  /\btomorrow\b/i,
  /\bupcoming\b/i,
  /\bwill happen\b/i,
  /\bwill have\b/i,
  /\bwill be\b/i,
  /\brecommend budget\b/i,
  /\ballocate budget\b/i,
  /\ballocate funds\b/i,
  /\bfire officer\b/i,
  /\bhire officer\b/i,
];

// Keywords indicating civic analytics intent
const CIVIC_DOMAIN_PATTERNS = [
  /\bcomplaint/i,
  /\bissue/i,
  /\breport/i,
  /\bsla\b/i,
  /\bward\b/i,
  /\bdepartment/i,
  /\bdept/i,
  /\bofficer/i,
  /\bcategory/i,
  /\bcategories/i,
  /\bstatus/i,
  /\bpriority/i,
  /\bseverity/i,
  /\bkpi/i,
  /\btrend/i,
  /\boverview/i,
  /\bsummary/i,
  /\bmetric/i,
  /\bperformance/i,
  /\bresolution/i,
  /\bresolve/i,
  /\bclosed/i,
  /\bactive/i,
  /\bbreach/i,
  /\bhow many/i,
  /\btotal/i,
  /\bcount/i,
  /\bworkload/i,
];

/**
 * Classifies a natural-language query into a structured analytics intent.
 *
 * @param {string} question - The user query string.
 * @returns {string} Intent code.
 */
function classifyIntent(question) {
  const q = question.toLowerCase();

  // 1. Check for prohibited prediction/forecasting
  for (const pattern of PREDICTION_PATTERNS) {
    if (pattern.test(q)) {
      return 'UNSUPPORTED_PREDICTION';
    }
  }

  // 2. Check for civic domain relevance
  const isCivicDomain = CIVIC_DOMAIN_PATTERNS.some((pattern) => pattern.test(q));
  if (!isCivicDomain) {
    return 'OUT_OF_SCOPE';
  }

  // 3. Classify specific analytics intents
  if (/\b(sla|deadline|compliance|breach|breached|target)\b/i.test(q)) {
    return 'SLA_COMPLIANCE';
  }
  if (/\b(officer|officers|staff|worker|workload|roster)\b/i.test(q)) {
    return 'OFFICER_WORKLOAD';
  }
  if (/\b(department|departments|dept|depts)\b/i.test(q)) {
    return 'DEPARTMENT_PERFORMANCE';
  }
  if (/\b(ward|wards|zone|zones|area|geographic)\b/i.test(q)) {
    return 'WARD_DISTRIBUTION';
  }
  if (/\b(category|categories|taxonomy|issue type|problem area)\b/i.test(q)) {
    return 'CATEGORY_DISTRIBUTION';
  }
  if (/\b(trend|trends|over time|monthly|weekly|intake vs resolution)\b/i.test(q)) {
    return 'TIME_TRENDS';
  }
  if (/\b(consolidated|full report|comprehensive|executive summary)\b/i.test(q)) {
    return 'CONSOLIDATED_SUMMARY';
  }
  if (/\b(priority|priorities|severity|critical|high priority|low priority)\b/i.test(q)) {
    return 'PRIORITY_SEVERITY';
  }
  if (/\b(status|in progress|resolved|closed|reopened|verified|assigned|open)\b/i.test(q)) {
    return 'STATUS_DISTRIBUTION';
  }

  // Default to overview KPIs
  return 'OVERVIEW_KPIS';
}

/**
 * Deterministically synthesizes natural-language answers strictly from real PostgreSQL metrics.
 *
 * @param {string} intent - The classified intent.
 * @param {object} data - The metrics returned by analyticsService.
 * @param {object} scope - Scoping context.
 * @returns {string} Natural-language answer.
 */
function synthesizeDeterministicAnswer(intent, data, scope) {
  const scopeSuffix = scope.isDepartmentScoped ? ' (within your assigned department)' : '';

  switch (intent) {
    case 'OVERVIEW_KPIS': {
      const kpis = data.kpis || {};
      const total = kpis.totalComplaints ?? kpis.total_complaints ?? 0;
      const active = kpis.activeComplaints ?? kpis.active_complaints ?? 0;
      const resolved = kpis.resolvedComplaints ?? kpis.resolved_complaints ?? 0;
      const closed = kpis.closedComplaints ?? kpis.closed_complaints ?? 0;
      const resRate = kpis.resolutionRatePercent ?? kpis.resolution_rate_percent ?? 0;
      const avgHours = kpis.avgResolutionTimeHours ?? kpis.avg_resolution_time_hours ?? 0;

      return (
        `There are currently ${total} total registered complaints${scopeSuffix}, ` +
        `of which ${active} are active, ${resolved} are resolved, ` +
        `and ${closed} are closed. ` +
        `The municipal resolution rate is ${resRate}%, with an average resolution time of ${avgHours} hours.`
      );
    }

    case 'STATUS_DISTRIBUTION': {
      const kpis = data.kpis || {};
      const total = kpis.totalComplaints ?? kpis.total_complaints ?? 0;
      const active = kpis.activeComplaints ?? kpis.active_complaints ?? 0;
      const resolved = kpis.resolvedComplaints ?? kpis.resolved_complaints ?? 0;
      const closed = kpis.closedComplaints ?? kpis.closed_complaints ?? 0;
      const byStatus = data.byStatus || [];
      const statusDetails = byStatus
        .slice(0, 4)
        .map((s) => `${s.status}: ${s.count}`)
        .join(', ');

      return (
        `Out of ${total} total complaints${scopeSuffix}, there are ` +
        `${active} active, ${resolved} resolved, and ` +
        `${closed} closed complaints. Current status breakdown: ${statusDetails || 'No status distribution available'}.`
      );
    }

    case 'PRIORITY_SEVERITY': {
      const byPriority = data.byPriority || [];
      const bySeverity = data.bySeverity || [];
      const prioStr = byPriority.map((p) => `${p.priority}: ${p.count}`).join(', ');
      const sevStr = bySeverity.map((s) => `${s.severity}: ${s.count}`).join(', ');

      return (
        `Complaints distribution by priority${scopeSuffix}: ${prioStr || 'None'}. ` +
        `Severity distribution: ${sevStr || 'None'}.`
      );
    }

    case 'DEPARTMENT_PERFORMANCE': {
      const depts = data.departments || [];
      if (depts.length === 0) {
        return `No department performance records found${scopeSuffix}.`;
      }
      const topDept = depts[0];
      return (
        `Municipal departments have recorded a total of ${depts.reduce((acc, d) => acc + (d.total_complaints || 0), 0)} complaints. ` +
        `The highest volume department is '${topDept.name || topDept.department_name}' with ${topDept.total_complaints} complaints ` +
        `and a resolution rate of ${topDept.resolution_rate_percent}%.`
      );
    }

    case 'WARD_DISTRIBUTION': {
      const wards = data.wards || [];
      if (wards.length === 0) {
        return `No ward metrics records found${scopeSuffix}.`;
      }
      const topWard = wards[0];
      return (
        `Across ${wards.length} municipal wards${scopeSuffix}, Ward ${topWard.ward_number} (${topWard.ward_name}) ` +
        `has the highest complaint count with ${topWard.total_complaints} total complaints ` +
        `(${topWard.active_complaints} active, ${topWard.resolved_complaints} resolved).`
      );
    }

    case 'CATEGORY_DISTRIBUTION': {
      const categories = data.categories || [];
      if (categories.length === 0) {
        return `No category records found${scopeSuffix}.`;
      }
      const topCat = categories[0];
      return (
        `Complaints span ${categories.length} civic categories${scopeSuffix}. ` +
        `The highest volume category is '${topCat.category_name || topCat.name}' with ${topCat.total_complaints} complaints ` +
        `(${topCat.resolved_complaints} resolved, ${topCat.breached_complaints} SLA breached).`
      );
    }

    case 'SLA_COMPLIANCE': {
      const sla = data.sla || {};
      return (
        `The municipal SLA compliance rate is currently ${sla.sla_compliance_rate_percent ?? 100}%${scopeSuffix}. ` +
        `Out of ${sla.total_sla_tracked ?? 0} SLA-tracked complaints, ${sla.sla_met_count ?? 0} met their resolution target, ` +
        `while ${sla.total_sla_breached ?? 0} breached their SLA (${sla.active_sla_breaches ?? 0} active breaches).`
      );
    }

    case 'OFFICER_WORKLOAD': {
      const officers = data.officers || [];
      const availableCount = officers.filter((o) => o.is_available).length;
      const totalAssigned = officers.reduce((acc, o) => acc + (o.active_assigned_complaints || 0), 0);
      const avgWorkload = officers.length > 0 ? (totalAssigned / officers.length).toFixed(1) : '0.0';

      return (
        `There are ${officers.length} registered officers${scopeSuffix}. ` +
        `${availableCount} officers are currently available for assignment, ` +
        `with an average active workload of ${avgWorkload} complaints per officer.`
      );
    }

    case 'TIME_TRENDS': {
      const trends = data.trends || [];
      const totalSubmitted = trends.reduce((acc, t) => acc + (t.submitted_count || 0), 0);
      const totalResolved = trends.reduce((acc, t) => acc + (t.resolved_count || 0), 0);

      return (
        `Over the analyzed timeline (${trends.length} intervals)${scopeSuffix}, ` +
        `${totalSubmitted} complaints were submitted and ${totalResolved} were resolved.`
      );
    }

    case 'CONSOLIDATED_SUMMARY': {
      const kpis = data.kpis || {};
      const total = kpis.totalComplaints ?? kpis.total_complaints ?? 0;
      const active = kpis.activeComplaints ?? kpis.active_complaints ?? 0;
      const resolved = kpis.resolvedComplaints ?? kpis.resolved_complaints ?? 0;
      const resRate = kpis.resolutionRatePercent ?? kpis.resolution_rate_percent ?? 0;
      const slaRate = kpis.slaComplianceRatePercent ?? kpis.sla_compliance_rate_percent ?? 100;

      return (
        `Consolidated Municipal Report${scopeSuffix}: Total complaints: ${total}, ` +
        `Active: ${active}, Resolved: ${resolved}. ` +
        `Resolution rate: ${resRate}%, SLA compliance: ${slaRate}%.`
      );
    }

    default:
      return `Analytics data retrieved: ${JSON.stringify(data).substring(0, 150)}...`;
  }
}

/**
 * Optional Gemini formatting layer.
 * Only called if GEMINI_API_KEY is defined in environment.
 * If absent or failing, safely returns null to fallback to deterministic answer.
 *
 * @param {string} question - User query.
 * @param {object} metrics - Structured metrics from PostgreSQL.
 * @returns {Promise<string|null>} Formatted text or null on failure.
 */
async function tryGeminiFormatting(question, metrics) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
    return null;
  }

  try {
    const prompt = `You are the SahyogCity Municipal Analytics Assistant.
Summarize the following verified municipal analytics metrics in 1-2 concise, professional sentences.
CRITICAL INVARIANTS:
1. You MUST ONLY cite numbers and facts present in the provided JSON metrics.
2. NEVER predict future complaints, future problem areas, or recommend political/budget decisions.
3. NEVER invent numbers or dates.

User Question: "${question}"
Metrics JSON: ${JSON.stringify(metrics)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 150 },
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      return null;
    }

    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch (_err) {
    // Fail gracefully without breaking the request
    return null;
  }
}

/**
 * Main query processor for Analytics Assistant.
 *
 * @param {object} body - { question, filters }
 * @param {object} user - Authenticated user context { id, role, department_id }
 * @returns {Promise<object>} Structured response object.
 */
async function processAssistantQuery(body, user) {
  const { question, filters = {} } = body;
  const intent = classifyIntent(question);

  // 1. Handle Unsupported Future Predictions
  if (intent === 'UNSUPPORTED_PREDICTION') {
    return {
      question,
      intent,
      answer:
        'Forecasting and future prediction are not supported. SahyogCity Analytics Assistant operates strictly on verified historical and real-time municipal metrics.',
      metrics: null,
      scope: {
        role: user.role,
        isDepartmentScoped: user.role === 'department_head' || user.role === 'officer',
        filters,
      },
      source: 'analytics',
      llmUsed: false,
    };
  }

  // 2. Handle Out of Scope Queries
  if (intent === 'OUT_OF_SCOPE') {
    return {
      question,
      intent,
      answer:
        'This question is outside the available municipal analytics data. Please ask about complaint volume, status breakdown, department performance, category distribution, ward metrics, SLA compliance, or officer workloads.',
      metrics: null,
      scope: {
        role: user.role,
        isDepartmentScoped: user.role === 'department_head' || user.role === 'officer',
        filters,
      },
      source: 'analytics',
      llmUsed: false,
    };
  }

  // 3. Query PostgreSQL via existing analyticsService
  let metrics = null;
  switch (intent) {
    case 'OVERVIEW_KPIS':
    case 'STATUS_DISTRIBUTION':
    case 'PRIORITY_SEVERITY':
      metrics = await analyticsService.getAnalyticsOverview(filters, user);
      break;

    case 'DEPARTMENT_PERFORMANCE':
      metrics = await analyticsService.getDepartmentAnalytics(filters, user);
      break;

    case 'WARD_DISTRIBUTION':
      metrics = await analyticsService.getWardAnalytics(filters, user);
      break;

    case 'CATEGORY_DISTRIBUTION':
      metrics = await analyticsService.getCategoryAnalytics(filters, user);
      break;

    case 'SLA_COMPLIANCE':
      metrics = await analyticsService.getSlaAnalytics(filters, user);
      break;

    case 'OFFICER_WORKLOAD':
      metrics = await analyticsService.getOfficerAnalytics(filters, user);
      break;

    case 'TIME_TRENDS':
      metrics = await analyticsService.getTrendsAnalytics(filters, user);
      break;

    case 'CONSOLIDATED_SUMMARY':
      metrics = await analyticsService.getConsolidatedAnalytics(filters, user);
      break;

    default:
      metrics = await analyticsService.getAnalyticsOverview(filters, user);
      break;
  }

  const scope = {
    role: user.role,
    isDepartmentScoped: user.role === 'department_head' || user.role === 'officer',
    departmentId: metrics.filters?.departmentId || null,
    filters: metrics.filters || filters,
  };

  // 4. Synthesize Deterministic Answer
  const deterministicAnswer = synthesizeDeterministicAnswer(intent, metrics, scope);

  // 5. Attempt Optional LLM Formatting
  let answer = deterministicAnswer;
  let llmUsed = false;

  const geminiText = await tryGeminiFormatting(question, metrics);
  if (geminiText) {
    answer = geminiText;
    llmUsed = true;
  }

  return {
    question,
    intent,
    answer,
    metrics,
    scope,
    source: 'analytics',
    llmUsed,
  };
}

module.exports = {
  classifyIntent,
  synthesizeDeterministicAnswer,
  processAssistantQuery,
  tryGeminiFormatting,
};
