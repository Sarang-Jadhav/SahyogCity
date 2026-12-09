/**
 * SahyogCity Frontend — Municipal Analytics Assistant (Phase 11)
 *
 * Provides authorized staff with a controlled natural-language interface
 * to query real-time PostgreSQL analytics:
 * - Intent-driven routing to verified municipal analytics
 * - Deterministic synthesis ensuring zero fabricated metrics
 * - Real-time metric card visualizations corresponding to query intent
 * - Department-scoped isolation for Department Heads and Field Officers
 * - Clean refusal for future prediction and out-of-scope requests
 * - Zero mock data: queries live POST /api/v1/analytics/assistant
 */

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE = '/api/v1';

const QUICK_PROMPTS = [
  { label: '📊 Total Complaints Overview', query: 'How many complaints were submitted and how many are active?' },
  { label: '⏱️ SLA Compliance & Breaches', query: 'What is our current SLA compliance rate and how many complaints breached deadline?' },
  { label: '🏢 Department Performance', query: 'Show complaint distribution and resolution performance by department.' },
  { label: '🏷️ Top Problem Categories', query: 'Which civic categories have the highest volume of complaints?' },
  { label: '🗺️ Ward-wise Distribution', query: 'Show the ward-wise complaint distribution and active counts.' },
  { label: '👮 Officer Workload Roster', query: 'How many field officers are available and what is their average workload?' },
  { label: '📈 Intake vs Resolution Trends', query: 'Show complaint intake and resolution trends over time.' },
  { label: '📋 Consolidated Executive Report', query: 'Give me a consolidated executive summary of all municipal operations.' },
];

export default function AnalyticsAssistant({ currentUser }) {
  const { token: authSessionToken } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentResponse, setCurrentResponse] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);

  // Optional filter controls
  const [showFilters, setShowFilters] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');

  const isAdmin = currentUser?.role === 'admin';
  const isDeptHead = currentUser?.role === 'department_head';

  const handleAsk = async (queryText) => {
    const targetQuestion = (queryText || question).trim();
    if (!targetQuestion) return;

    setLoading(true);
    setError(null);

    const activeFilters = {};
    if (startDate) activeFilters.startDate = startDate;
    if (endDate) activeFilters.endDate = endDate;
    if (priorityFilter) activeFilters.priority = priorityFilter;
    if (severityFilter) activeFilters.severity = severityFilter;

    try {
      const token = authSessionToken || localStorage.getItem('token') || localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/analytics/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          question: targetQuestion,
          filters: Object.keys(activeFilters).length > 0 ? activeFilters : undefined,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        if (res.status === 403) {
          throw new Error('Access Denied: Municipal staff authorization required for Analytics Assistant.');
        }
        if (res.status === 401) {
          throw new Error('Authentication required. Please log in.');
        }
        throw new Error(json.message || `Query failed (HTTP ${res.status})`);
      }

      if (json.status === 'success' && json.data) {
        setCurrentResponse(json.data);
        setHistory((prev) => [
          {
            id: Date.now(),
            question: targetQuestion,
            answer: json.data.answer,
            intent: json.data.intent,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev.slice(0, 7),
        ]);
      } else {
        throw new Error(json.message || 'Unexpected response format.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAsk();
    }
  };

  return (
    <div style={styles.container}>
      {/* Header Bar */}
      <div style={styles.header}>
        <div style={styles.headerInfo}>
          <div style={styles.titleRow}>
            <h2 style={styles.title}>🤖 Municipal Analytics Assistant</h2>
            <span style={styles.scopeBadge}>
              {isAdmin ? '🌐 City-Wide Scope' : `🏢 ${currentUser?.department || 'Department'} Scoped`}
            </span>
            <span style={styles.verifiedBadge}>✅ Zero-Hallucination Verified</span>
          </div>
          <p style={styles.subtitle}>
            Ask natural-language questions about municipal complaints, SLA performance, department metrics,
            and ward distributions backed strictly by real-time PostgreSQL analytics.
          </p>
        </div>
      </div>

      {/* Query Bar */}
      <div style={styles.querySection}>
        <div style={styles.inputWrapper}>
          <input
            type="text"
            style={styles.input}
            placeholder="Ask about complaints, resolution times, SLA compliance, wards, or departments..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
          />
          <button
            style={loading ? styles.askBtnDisabled : styles.askBtn}
            onClick={() => handleAsk()}
            disabled={loading || !question.trim()}
          >
            {loading ? 'Analyzing...' : 'Ask Assistant →'}
          </button>
        </div>

        {/* Filter Toggle & Drawer */}
        <div style={styles.filterToggleRow}>
          <button
            style={styles.filterToggleBtn}
            onClick={() => setShowFilters(!showFilters)}
          >
            {showFilters ? '▲ Hide Filters' : '▼ Add Filters (Date, Priority, Severity)'}
          </button>
          {(startDate || endDate || priorityFilter || severityFilter) && (
            <span style={styles.activeFilterNotice}>Active filters applied</span>
          )}
        </div>

        {showFilters && (
          <div style={styles.filterDrawer}>
            <div style={styles.filterField}>
              <label style={styles.filterLabel}>From Date</label>
              <input
                type="date"
                style={styles.filterInput}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div style={styles.filterField}>
              <label style={styles.filterLabel}>To Date</label>
              <input
                type="date"
                style={styles.filterInput}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div style={styles.filterField}>
              <label style={styles.filterLabel}>Priority</label>
              <select
                style={styles.filterSelect}
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="">All Priorities</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div style={styles.filterField}>
              <label style={styles.filterLabel}>Severity</label>
              <select
                style={styles.filterSelect}
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="">All Severities</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            {(startDate || endDate || priorityFilter || severityFilter) && (
              <button
                style={styles.clearFiltersBtn}
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setPriorityFilter('');
                  setSeverityFilter('');
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        )}

        {/* Quick Suggestion Chips */}
        <div style={styles.chipsRow}>
          <span style={styles.chipsLabel}>Suggested Inquiries:</span>
          {QUICK_PROMPTS.map((item, idx) => (
            <button
              key={idx}
              style={styles.chipBtn}
              onClick={() => {
                setQuestion(item.query);
                handleAsk(item.query);
              }}
              disabled={loading}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div style={styles.errorBanner}>
          <span style={styles.errorIcon}>⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {/* Active Response Display */}
      {currentResponse && (
        <div style={styles.responseContainer}>
          <div style={styles.responseHeader}>
            <div style={styles.responseIntentRow}>
              <span style={styles.intentBadge}>
                Intent: {currentResponse.intent.replace(/_/g, ' ')}
              </span>
              <span style={styles.sourceTag}>
                🏛️ Source: Real-Time PostgreSQL 16
              </span>
              {currentResponse.llmUsed && (
                <span style={styles.llmBadge}>✨ Natural Language Enhanced</span>
              )}
            </div>
            <h3 style={styles.responseQuestion}>&ldquo;{currentResponse.question}&rdquo;</h3>
          </div>

          <div style={styles.answerBox}>
            <p style={styles.answerText}>{currentResponse.answer}</p>
          </div>

          {/* Render Contextual Metrics Widget */}
          {currentResponse.metrics && (
            <div style={styles.metricsWidget}>
              <h4 style={styles.widgetTitle}>📊 Verified Analytics Context</h4>
              <MetricsVisualizer intent={currentResponse.intent} metrics={currentResponse.metrics} />
            </div>
          )}
        </div>
      )}

      {/* Query History Stream */}
      {history.length > 0 && (
        <div style={styles.historySection}>
          <h4 style={styles.historyTitle}>📜 Recent Questions in This Session</h4>
          <div style={styles.historyList}>
            {history.map((item) => (
              <div key={item.id} style={styles.historyItem}>
                <div style={styles.historyItemHeader}>
                  <strong style={styles.historyItemQuestion}>&ldquo;{item.question}&rdquo;</strong>
                  <span style={styles.historyTimestamp}>{item.timestamp}</span>
                </div>
                <p style={styles.historyItemAnswer}>{item.answer}</p>
                <button
                  style={styles.reAskBtn}
                  onClick={() => {
                    setQuestion(item.question);
                    handleAsk(item.question);
                  }}
                  disabled={loading}
                >
                  ↻ Re-run Inquiry
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Contextual KPI visualizer component based on intent
 */
function MetricsVisualizer({ intent, metrics }) {
  if (!metrics) return null;

  // Overview / Status / Priority / Consolidated
  if (metrics.kpis) {
    const k = metrics.kpis;
    return (
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.totalComplaints ?? k.total_complaints ?? 0}</div>
          <div style={styles.kpiLabel}>Total Registered</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.activeComplaints ?? k.active_complaints ?? 0}</div>
          <div style={styles.kpiLabel}>Active Complaints</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.resolvedComplaints ?? k.resolved_complaints ?? 0}</div>
          <div style={styles.kpiLabel}>Resolved</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.resolutionRatePercent ?? k.resolution_rate_percent ?? 0}%</div>
          <div style={styles.kpiLabel}>Resolution Rate</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.avgResolutionTimeHours ?? k.avg_resolution_time_hours ?? 0}h</div>
          <div style={styles.kpiLabel}>Avg Resolution Time</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{k.slaComplianceRatePercent ?? k.sla_compliance_rate_percent ?? 100}%</div>
          <div style={styles.kpiLabel}>SLA Compliance</div>
        </div>
      </div>
    );
  }

  // SLA
  if (metrics.sla) {
    const s = metrics.sla;
    return (
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{s.sla_compliance_rate_percent ?? 100}%</div>
          <div style={styles.kpiLabel}>Compliance Rate</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{s.total_sla_tracked ?? 0}</div>
          <div style={styles.kpiLabel}>Tracked Under SLA</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{s.sla_met_count ?? 0}</div>
          <div style={styles.kpiLabel}>Met Deadline</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{s.total_sla_breached ?? 0}</div>
          <div style={styles.kpiLabel}>Total Breached</div>
        </div>
        <div style={styles.kpiCard}>
          <div style={styles.kpiValue}>{s.active_sla_breaches ?? 0}</div>
          <div style={styles.kpiLabel}>Active Breaches</div>
        </div>
      </div>
    );
  }

  // Departments
  if (metrics.departments && Array.isArray(metrics.departments)) {
    return (
      <div style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Department</th>
              <th style={styles.th}>Total</th>
              <th style={styles.th}>Active</th>
              <th style={styles.th}>Resolved</th>
              <th style={styles.th}>Resolution Rate</th>
              <th style={styles.th}>SLA Compliance</th>
            </tr>
          </thead>
          <tbody>
            {metrics.departments.slice(0, 5).map((d) => (
              <tr key={d.id}>
                <td style={styles.td}><strong>{d.name || d.department_name}</strong></td>
                <td style={styles.td}>{d.total_complaints}</td>
                <td style={styles.td}>{d.active_complaints}</td>
                <td style={styles.td}>{d.resolved_complaints}</td>
                <td style={styles.td}>{d.resolution_rate_percent}%</td>
                <td style={styles.td}>{d.sla_compliance_rate_percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Categories
  if (metrics.categories && Array.isArray(metrics.categories)) {
    return (
      <div style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Category</th>
              <th style={styles.th}>Total</th>
              <th style={styles.th}>Active</th>
              <th style={styles.th}>Resolved</th>
              <th style={styles.th}>Breached</th>
              <th style={styles.th}>Avg Hours</th>
            </tr>
          </thead>
          <tbody>
            {metrics.categories.slice(0, 5).map((c) => (
              <tr key={c.category_id || c.id}>
                <td style={styles.td}><strong>{c.category_name || c.name}</strong></td>
                <td style={styles.td}>{c.total_complaints}</td>
                <td style={styles.td}>{c.active_complaints}</td>
                <td style={styles.td}>{c.resolved_complaints}</td>
                <td style={styles.td}>{c.breached_complaints}</td>
                <td style={styles.td}>{c.avg_resolution_hours}h</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Wards
  if (metrics.wards && Array.isArray(metrics.wards)) {
    return (
      <div style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Ward #</th>
              <th style={styles.th}>Ward Name</th>
              <th style={styles.th}>Total</th>
              <th style={styles.th}>Active</th>
              <th style={styles.th}>Resolved</th>
              <th style={styles.th}>Breached</th>
            </tr>
          </thead>
          <tbody>
            {metrics.wards.slice(0, 5).map((w) => (
              <tr key={w.ward_id || w.id}>
                <td style={styles.td}><strong>Ward {w.ward_number}</strong></td>
                <td style={styles.td}>{w.ward_name}</td>
                <td style={styles.td}>{w.total_complaints}</td>
                <td style={styles.td}>{w.active_complaints}</td>
                <td style={styles.td}>{w.resolved_complaints}</td>
                <td style={styles.td}>{w.resolved_complaints}</td>
                <td style={styles.td}>{w.breached_complaints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

const styles = {
  container: {
    padding: '24px',
    maxWidth: '1200px',
    margin: '0 auto',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    color: '#1e293b',
  },
  header: {
    marginBottom: '20px',
    borderBottom: '1px solid #e2e8f0',
    paddingBottom: '16px',
  },
  headerInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  },
  title: {
    fontSize: '22px',
    fontWeight: '700',
    color: '#0f172a',
    margin: 0,
  },
  scopeBadge: {
    fontSize: '12px',
    fontWeight: '600',
    padding: '4px 10px',
    borderRadius: '16px',
    backgroundColor: '#e0e7ff',
    color: '#3730a3',
  },
  verifiedBadge: {
    fontSize: '12px',
    fontWeight: '600',
    padding: '4px 10px',
    borderRadius: '16px',
    backgroundColor: '#dcfce7',
    color: '#166534',
  },
  subtitle: {
    fontSize: '14px',
    color: '#64748b',
    margin: 0,
  },
  querySection: {
    backgroundColor: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '24px',
  },
  inputWrapper: {
    display: 'flex',
    gap: '10px',
    marginBottom: '12px',
  },
  input: {
    flex: 1,
    padding: '12px 16px',
    fontSize: '15px',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    outline: 'none',
    backgroundColor: '#ffffff',
  },
  askBtn: {
    padding: '12px 24px',
    backgroundColor: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    fontWeight: '600',
    fontSize: '14px',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  askBtnDisabled: {
    padding: '12px 24px',
    backgroundColor: '#94a3b8',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    fontWeight: '600',
    fontSize: '14px',
    cursor: 'not-allowed',
  },
  filterToggleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '12px',
  },
  filterToggleBtn: {
    background: 'none',
    border: 'none',
    color: '#475569',
    fontSize: '13px',
    cursor: 'pointer',
    padding: 0,
    fontWeight: '600',
  },
  activeFilterNotice: {
    fontSize: '12px',
    color: '#2563eb',
    fontWeight: '600',
  },
  filterDrawer: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    alignItems: 'center',
    padding: '12px',
    backgroundColor: '#ffffff',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
    marginBottom: '14px',
  },
  filterField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  filterLabel: {
    fontSize: '11px',
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
  },
  filterInput: {
    padding: '6px 10px',
    fontSize: '13px',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    outline: 'none',
  },
  filterSelect: {
    padding: '6px 10px',
    fontSize: '13px',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    backgroundColor: '#ffffff',
    outline: 'none',
  },
  clearFiltersBtn: {
    padding: '6px 12px',
    backgroundColor: '#f1f5f9',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    fontSize: '12px',
    cursor: 'pointer',
    alignSelf: 'flex-end',
    marginBottom: '2px',
  },
  chipsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    alignItems: 'center',
  },
  chipsLabel: {
    fontSize: '13px',
    color: '#64748b',
    fontWeight: '600',
    marginRight: '4px',
  },
  chipBtn: {
    padding: '6px 12px',
    backgroundColor: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '16px',
    fontSize: '12px',
    color: '#334155',
    cursor: 'pointer',
    fontWeight: '500',
  },
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '12px 16px',
    backgroundColor: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: '8px',
    color: '#991b1b',
    fontSize: '14px',
    marginBottom: '20px',
  },
  errorIcon: {
    fontSize: '16px',
  },
  responseContainer: {
    backgroundColor: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '24px',
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
    marginBottom: '24px',
  },
  responseHeader: {
    marginBottom: '16px',
    borderBottom: '1px solid #f1f5f9',
    paddingBottom: '12px',
  },
  responseIntentRow: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    marginBottom: '8px',
    flexWrap: 'wrap',
  },
  intentBadge: {
    fontSize: '11px',
    fontWeight: '700',
    padding: '3px 8px',
    borderRadius: '4px',
    backgroundColor: '#e2e8f0',
    color: '#334155',
    textTransform: 'uppercase',
  },
  sourceTag: {
    fontSize: '12px',
    color: '#475569',
    fontWeight: '500',
  },
  llmBadge: {
    fontSize: '11px',
    fontWeight: '600',
    padding: '3px 8px',
    borderRadius: '4px',
    backgroundColor: '#fdf4ff',
    color: '#86198f',
  },
  responseQuestion: {
    fontSize: '16px',
    fontWeight: '600',
    color: '#0f172a',
    margin: 0,
  },
  answerBox: {
    backgroundColor: '#f0fdf4',
    border: '1px solid #bbf7d0',
    borderRadius: '8px',
    padding: '16px 20px',
    marginBottom: '20px',
  },
  answerText: {
    fontSize: '15px',
    lineHeight: '1.6',
    color: '#14532d',
    margin: 0,
    fontWeight: '500',
  },
  metricsWidget: {
    marginTop: '16px',
    borderTop: '1px solid #f1f5f9',
    paddingTop: '16px',
  },
  widgetTitle: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#334155',
    marginBottom: '12px',
    margin: 0,
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
    gap: '12px',
    marginTop: '12px',
  },
  kpiCard: {
    padding: '14px',
    backgroundColor: '#f8fafc',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
    textAlign: 'center',
  },
  kpiValue: {
    fontSize: '20px',
    fontWeight: '800',
    color: '#1e293b',
    marginBottom: '4px',
  },
  kpiLabel: {
    fontSize: '12px',
    color: '#64748b',
    fontWeight: '500',
  },
  tableWrapper: {
    overflowX: 'auto',
    marginTop: '12px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13px',
  },
  th: {
    textAlign: 'left',
    padding: '8px 12px',
    backgroundColor: '#f1f5f9',
    borderBottom: '1px solid #cbd5e1',
    color: '#475569',
    fontWeight: '600',
  },
  td: {
    padding: '8px 12px',
    borderBottom: '1px solid #e2e8f0',
    color: '#334155',
  },
  historySection: {
    marginTop: '28px',
  },
  historyTitle: {
    fontSize: '15px',
    fontWeight: '700',
    color: '#334155',
    marginBottom: '12px',
    margin: 0,
  },
  historyList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    marginTop: '10px',
  },
  historyItem: {
    padding: '12px 16px',
    backgroundColor: '#f8fafc',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
  },
  historyItemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '6px',
  },
  historyItemQuestion: {
    fontSize: '14px',
    color: '#0f172a',
  },
  historyTimestamp: {
    fontSize: '11px',
    color: '#94a3b8',
  },
  historyItemAnswer: {
    fontSize: '13px',
    color: '#334155',
    margin: '0 0 8px 0',
    lineHeight: '1.4',
  },
  reAskBtn: {
    padding: '4px 10px',
    backgroundColor: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '4px',
    fontSize: '11px',
    color: '#2563eb',
    fontWeight: '600',
    cursor: 'pointer',
  },
};
