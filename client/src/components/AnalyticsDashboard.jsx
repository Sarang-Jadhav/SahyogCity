import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/**
 * AnalyticsDashboard — Phase 11 Analytics Foundation
 *
 * Displays municipal KPI metrics, SLA compliance, resolution times,
 * citizen ratings, and multi-dimensional distributions.
 */
export default function AnalyticsDashboard() {
  const { token: authSessionToken } = useAuth();
  const [data, setData] = useState(null);
  const [categoriesData, setCategoriesData] = useState([]);
  const [wardsData, setWardsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter state
  const [role, setRole] = useState('admin');
  const [priority, setPriority] = useState('');
  const [severity, setSeverity] = useState('');
  const [dateRange, setDateRange] = useState('all');

  async function fetchAnalytics(authToken = authSessionToken) {
    setLoading(true);
    setError(null);

    const activeToken = authToken || authSessionToken || localStorage.getItem('accessToken') || localStorage.getItem('token');

    if (!activeToken) {
      setError('Please log in with an authorized staff account (Officer, Department Head, Admin) to view municipal analytics.');
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams();
      if (priority) params.append('priority', priority);
      if (severity) params.append('severity', severity);

      if (dateRange === '7d') {
        const d = new Date(Date.now() - 7 * 24 * 3600 * 1000);
        params.append('startDate', d.toISOString());
      } else if (dateRange === '30d') {
        const d = new Date(Date.now() - 30 * 24 * 3600 * 1000);
        params.append('startDate', d.toISOString());
      }

      const queryString = params.toString() ? `?${params.toString()}` : '';

      const [overviewRes, catRes, wardRes] = await Promise.all([
        fetch(`${API_BASE_URL}/analytics/overview${queryString}`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
        fetch(`${API_BASE_URL}/analytics/categories${queryString}`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
        fetch(`${API_BASE_URL}/analytics/wards${queryString}`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        }),
      ]);

      const [overviewJson, catJson, wardJson] = await Promise.all([
        overviewRes.json(),
        catRes.json(),
        wardRes.json(),
      ]);

      if (overviewJson.status === 'success') {
        setData(overviewJson.data);
      } else {
        setError(overviewJson.message || 'Failed to load analytics.');
      }

      if (catJson.status === 'success') {
        setCategoriesData(catJson.data?.categories || []);
      }
      if (wardJson.status === 'success') {
        setWardsData(wardJson.data?.wards || []);
      }
    } catch (err) {
      setError(`Analytics error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAnalytics();
  }, [priority, severity, dateRange, role]);

  const kpis = data?.kpis || {};

  return (
    <div style={styles.container}>
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>📊 Municipal Analytics &amp; KPI Engine</h2>
          <p style={styles.subtitle}>
            Real-time server-side aggregation of municipal civic complaints, SLA performance, and spatial metrics.
          </p>
        </div>
        <button style={styles.refreshBtn} onClick={() => fetchAnalytics()} disabled={loading}>
          {loading ? 'Refreshing…' : '🔄 Refresh Metrics'}
        </button>
      </div>

      {/* Filter Bar */}
      <div style={styles.filterBar}>
        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Time Range:</label>
          <select
            style={styles.select}
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
          >
            <option value="all">All Time</option>
            <option value="30d">Last 30 Days</option>
            <option value="7d">Last 7 Days</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Priority:</label>
          <select
            style={styles.select}
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Severity:</label>
          <select
            style={styles.select}
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>
      </div>

      {error && <div style={styles.errorBox}>{error}</div>}

      {loading && !data && <div style={styles.loadingBox}>Calculating analytics aggregations…</div>}

      {data && (
        <>
          {/* KPI Cards Grid */}
          <div style={styles.kpiGrid}>
            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>Total Complaints</span>
              <span style={styles.kpiValue}>{kpis.totalComplaints ?? 0}</span>
              <span style={styles.kpiSub}>Municipal intake volume</span>
            </div>

            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>Active Issues</span>
              <span style={{ ...styles.kpiValue, color: '#f59e0b' }}>
                {kpis.activeComplaints ?? 0}
              </span>
              <span style={styles.kpiSub}>In-progress &amp; unverified</span>
            </div>

            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>Resolved &amp; Closed</span>
              <span style={{ ...styles.kpiValue, color: '#10b981' }}>
                {(kpis.resolvedComplaints ?? 0) + (kpis.closedComplaints ?? 0)}
              </span>
              <span style={styles.kpiSub}>
                {kpis.resolutionRatePercent ?? 0}% resolution rate
              </span>
            </div>

            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>SLA Compliance</span>
              <span
                style={{
                  ...styles.kpiValue,
                  color: (kpis.slaComplianceRatePercent ?? 100) >= 80 ? '#10b981' : '#ef4444',
                }}
              >
                {kpis.slaComplianceRatePercent ?? 100}%
              </span>
              <span style={styles.kpiSub}>
                {kpis.activeSlaBreaches ?? 0} active breaches
              </span>
            </div>

            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>Avg Resolution Time</span>
              <span style={{ ...styles.kpiValue, color: '#38bdf8' }}>
                {kpis.avgResolutionTimeHours ?? 0} <span style={styles.unit}>hrs</span>
              </span>
              <span style={styles.kpiSub}>From submission to resolution</span>
            </div>

            <div style={styles.kpiCard}>
              <span style={styles.kpiLabel}>Citizen Rating</span>
              <span style={{ ...styles.kpiValue, color: '#facc15' }}>
                ⭐ {kpis.avgCitizenRating ? Number(kpis.avgCitizenRating).toFixed(1) : 'N/A'}
              </span>
              <span style={styles.kpiSub}>
                {kpis.totalCitizenReviews ?? 0} verified reviews
              </span>
            </div>
          </div>

          {/* Breakdown Section */}
          <div style={styles.breakdownGrid}>
            {/* Status Breakdown */}
            <div style={styles.sectionCard}>
              <h3 style={styles.sectionTitle}>Status Distribution</h3>
              {data.byStatus?.length > 0 ? (
                <div style={styles.list}>
                  {data.byStatus.map((item) => (
                    <div key={item.status} style={styles.barRow}>
                      <span style={styles.barLabel}>{item.status}</span>
                      <div style={styles.barTrack}>
                        <div
                          style={{
                            ...styles.barFill,
                            width: `${item.percentage}%`,
                            background: getStatusColor(item.status),
                          }}
                        />
                      </div>
                      <span style={styles.barVal}>
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={styles.muted}>No data available for this selection.</p>
              )}
            </div>

            {/* Category Breakdown */}
            <div style={styles.sectionCard}>
              <h3 style={styles.sectionTitle}>Top Categories</h3>
              {categoriesData.length > 0 ? (
                <div style={styles.list}>
                  {categoriesData.slice(0, 5).map((cat) => (
                    <div key={cat.category_id || cat.category_name} style={styles.barRow}>
                      <span style={styles.barLabel}>{cat.category_name}</span>
                      <div style={styles.barTrack}>
                        <div
                          style={{
                            ...styles.barFill,
                            width: `${cat.percentage}%`,
                            background: '#0284c7',
                          }}
                        />
                      </div>
                      <span style={styles.barVal}>
                        {cat.total_complaints} ({cat.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={styles.muted}>No category data available.</p>
              )}
            </div>
          </div>

          {/* Wards Distribution */}
          {wardsData.length > 0 && (
            <div style={styles.sectionCard}>
              <h3 style={styles.sectionTitle}>Geographic Ward Distribution</h3>
              <div style={styles.wardGrid}>
                {wardsData.map((ward) => (
                  <div key={ward.ward_id || ward.ward_name} style={styles.wardBadge}>
                    <span style={styles.wardName}>
                      {ward.ward_name} {ward.ward_number ? `(#${ward.ward_number})` : ''}
                    </span>
                    <span style={styles.wardCount}>{ward.total_complaints} issues</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function getStatusColor(status) {
  switch (status) {
    case 'RESOLVED':
    case 'CLOSED':
      return '#10b981';
    case 'IN_PROGRESS':
    case 'ASSIGNED':
      return '#3b82f6';
    case 'ESCALATED':
      return '#ef4444';
    case 'REOPENED':
      return '#f97316';
    default:
      return '#64748b';
  }
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  title: {
    margin: 0,
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  subtitle: {
    margin: '0.25rem 0 0 0',
    fontSize: '0.875rem',
    color: '#94a3b8',
  },
  refreshBtn: {
    background: '#1d4ed8',
    color: '#ffffff',
    border: 'none',
    padding: '0.5rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  filterBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '1rem',
    background: '#0f172a',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    border: '1px solid #334155',
  },
  filterGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  filterLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#94a3b8',
  },
  select: {
    background: '#1e293b',
    border: '1px solid #475569',
    color: '#f8fafc',
    padding: '0.35rem 0.65rem',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
    gap: '1rem',
  },
  kpiCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  kpiLabel: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  kpiValue: {
    fontSize: '1.5rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  unit: {
    fontSize: '0.9rem',
    fontWeight: 500,
    color: '#94a3b8',
  },
  kpiSub: {
    fontSize: '0.75rem',
    color: '#64748b',
    marginTop: '0.25rem',
  },
  breakdownGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    gap: '1rem',
  },
  sectionCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '1rem',
  },
  sectionTitle: {
    margin: '0 0 0.75rem 0',
    fontSize: '0.95rem',
    fontWeight: 600,
    color: '#e2e8f0',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.65rem',
  },
  barRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    fontSize: '0.8rem',
  },
  barLabel: {
    width: '100px',
    color: '#cbd5e1',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  barTrack: {
    flex: 1,
    height: '8px',
    background: '#1e293b',
    borderRadius: '4px',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: '4px',
    transition: 'width 0.3s ease',
  },
  barVal: {
    width: '75px',
    textAlign: 'right',
    color: '#94a3b8',
    fontFamily: 'monospace',
  },
  wardGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  wardBadge: {
    background: '#1e293b',
    border: '1px solid #334155',
    padding: '0.35rem 0.65rem',
    borderRadius: '0.375rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.8rem',
  },
  wardName: {
    color: '#f8fafc',
    fontWeight: 500,
  },
  wardCount: {
    color: '#38bdf8',
    fontWeight: 600,
    fontFamily: 'monospace',
  },
  errorBox: {
    background: '#450a0a',
    border: '1px solid #991b1b',
    color: '#fca5a5',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
  },
  loadingBox: {
    padding: '2rem',
    textAlign: 'center',
    color: '#94a3b8',
    fontSize: '0.9rem',
  },
  muted: {
    color: '#64748b',
    fontSize: '0.85rem',
  },
};
