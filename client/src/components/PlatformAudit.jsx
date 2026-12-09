/**
 * SahyogCity Frontend — Platform Audit & Activity Inspector (Phase 11)
 *
 * Operational transparency and multi-source activity viewer derived from real PostgreSQL tables:
 * - complaint_status_history, complaint_resolutions, citizen_reviews, complaint_ai_analyses, notifications
 * - Displays source-qualified composite event IDs (<SOURCE>:<UUID>)
 * - SQL-level department scoping for Department Heads
 * - Parameterized text search, date filtering, pagination, and KPI summary
 * - Single-event detailed inspection modal
 * - Zero mock data: Fetches directly from GET /api/v1/audit and /api/v1/audit/summary
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE = '/api/v1';

export default function PlatformAudit({ currentUser }) {
  const { token: authSessionToken } = useAuth();
  const [events, setEvents] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter & Pagination State
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortOrder, setSortOrder] = useState('DESC');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [scopeInfo, setScopeInfo] = useState({ isDepartmentScoped: false, departmentId: null });

  // Detail Modal State
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // 1. Fetch Summary KPIs
  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const token = authSessionToken || localStorage.getItem('token') || localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/audit/summary`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (res.ok) {
        const json = await res.json();
        if (json.status === 'success' && json.data) {
          setSummary(json.data);
        }
      }
    } catch (err) {
      console.error('[PlatformAudit] Failed to load audit summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  // 2. Fetch Paginated Audit Logs
  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('accessToken');
      const queryParams = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sort: sortOrder,
        ...(sourceFilter !== 'ALL' ? { source: sourceFilter } : {}),
        ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
        ...(fromDate ? { from_date: fromDate } : {}),
        ...(toDate ? { to_date: toDate } : {}),
      });

      const res = await fetch(`${API_BASE}/audit?${queryParams.toString()}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        if (res.status === 403) {
          throw new Error('Access Denied: Platform Audit requires Administrator or Department Head privileges.');
        }
        if (res.status === 401) {
          throw new Error('Authentication required. Please log in.');
        }
        throw new Error(`Failed to load audit events (HTTP ${res.status})`);
      }

      const json = await res.json();
      if (json.status === 'success' && json.data) {
        setEvents(json.data.events || []);
        setPagination(json.data.pagination || { total: 0, totalPages: 1 });
        setScopeInfo(json.data.scope || { isDepartmentScoped: false });
      } else {
        throw new Error(json.message || 'Invalid response format');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, limit, sourceFilter, searchTerm, fromDate, toDate, sortOrder]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Handle Detail Lookup
  const handleInspectDetail = async (compoundId) => {
    setDetailLoading(true);
    setDetailError(null);
    setSelectedEvent(null);
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('accessToken');
      const res = await fetch(`${API_BASE}/audit/events/${encodeURIComponent(compoundId)}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        throw new Error(`Failed to fetch event detail (HTTP ${res.status})`);
      }

      const json = await res.json();
      if (json.status === 'success' && json.data) {
        setSelectedEvent(json.data);
      } else {
        throw new Error(json.message || 'Event not found');
      }
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApplySearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleResetFilters = () => {
    setSourceFilter('ALL');
    setSearchTerm('');
    setFromDate('');
    setToDate('');
    setSortOrder('DESC');
    setPage(1);
  };

  return (
    <div style={styles.container}>
      {/* Header Bar */}
      <div style={styles.header}>
        <div style={styles.headerText}>
          <div style={styles.titleRow}>
            <h2 style={styles.title}>📋 Platform Audit &amp; Activity Inspector</h2>
            <span style={styles.scopeBadge(scopeInfo.isDepartmentScoped)}>
              {scopeInfo.isDepartmentScoped ? '🔒 Department-Scoped Audit' : '🌐 Municipal-Wide Audit'}
            </span>
          </div>
          <p style={styles.subtitle}>
            Immutable activity stream compiled across complaint status transitions, officer resolutions, citizen satisfaction reviews, AI processing jobs, and notification alerts.
          </p>
        </div>
        <div style={styles.headerActions}>
          <button style={styles.refreshBtn} onClick={() => { fetchSummary(); fetchLogs(); }} disabled={loading}>
            {loading ? '🔄 Refreshing...' : '🔄 Refresh Activity'}
          </button>
        </div>
      </div>

      {/* Scope Notice for Department Heads */}
      {scopeInfo.isDepartmentScoped && (
        <div style={styles.scopeNotice}>
          <span style={styles.scopeNoticeIcon}>🏢</span>
          <p style={styles.scopeNoticeText}>
            <strong>Department Scoping Active:</strong> You are logged in with Department Head privileges. Activity records are filtered at the database level strictly to complaints, officers, and notifications associated with your department.
          </p>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div style={styles.summaryGrid}>
        <div style={styles.summaryCard}>
          <span style={styles.summaryIcon}>📈</span>
          <div style={styles.summaryContent}>
            <span style={styles.summaryLabel}>Total Activity Events</span>
            <span style={styles.summaryValue}>
              {summaryLoading ? '...' : summary?.totalActivities?.toLocaleString() || pagination.total}
            </span>
          </div>
        </div>

        <div style={styles.summaryCard}>
          <span style={styles.summaryIcon}>⚡</span>
          <div style={styles.summaryContent}>
            <span style={styles.summaryLabel}>Past 24 Hours</span>
            <span style={styles.recentValue}>
              {summaryLoading ? '...' : summary?.activitiesLast24h || 0}
            </span>
          </div>
        </div>

        <div style={styles.summaryCard}>
          <span style={styles.summaryIcon}>📅</span>
          <div style={styles.summaryContent}>
            <span style={styles.summaryLabel}>Past 7 Days</span>
            <span style={styles.summaryValue}>
              {summaryLoading ? '...' : summary?.activitiesLast7d || 0}
            </span>
          </div>
        </div>

        <div style={styles.summaryCard}>
          <span style={styles.summaryIcon}>🗄️</span>
          <div style={styles.summaryContent}>
            <span style={styles.summaryLabel}>Primary Tables</span>
            <span style={styles.sourceCountValue}>5 PostgreSQL Sources</span>
          </div>
        </div>
      </div>

      {/* Source Distribution Badges */}
      {summary?.sourceDistribution && (
        <div style={styles.distributionBar}>
          <span style={styles.distLabel}>Source Distribution:</span>
          <span style={styles.distBadge('STATUS_HISTORY')}>
            Status Transitions: <strong>{summary.sourceDistribution.STATUS_HISTORY || 0}</strong>
          </span>
          <span style={styles.distBadge('RESOLUTION')}>
            Officer Resolutions: <strong>{summary.sourceDistribution.RESOLUTION || 0}</strong>
          </span>
          <span style={styles.distBadge('CITIZEN_REVIEW')}>
            Citizen Reviews: <strong>{summary.sourceDistribution.CITIZEN_REVIEW || 0}</strong>
          </span>
          <span style={styles.distBadge('AI_ANALYSIS')}>
            AI Analyses: <strong>{summary.sourceDistribution.AI_ANALYSIS || 0}</strong>
          </span>
          <span style={styles.distBadge('NOTIFICATION')}>
            Notifications: <strong>{summary.sourceDistribution.NOTIFICATION || 0}</strong>
          </span>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div style={styles.filterCard}>
        <form onSubmit={handleApplySearch} style={styles.filterForm}>
          {/* Source Filter */}
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Source Table</label>
            <select
              value={sourceFilter}
              onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }}
              style={styles.select}
            >
              <option value="ALL">All 5 PostgreSQL Tables</option>
              <option value="STATUS_HISTORY">complaint_status_history</option>
              <option value="RESOLUTION">complaint_resolutions</option>
              <option value="CITIZEN_REVIEW">citizen_reviews</option>
              <option value="AI_ANALYSIS">complaint_ai_analyses</option>
              <option value="NOTIFICATION">notifications</option>
            </select>
          </div>

          {/* Search Input */}
          <div style={styles.filterGroupGrow}>
            <label style={styles.filterLabel}>Search Verified Columns</label>
            <div style={styles.searchBox}>
              <span style={styles.searchIcon}>🔍</span>
              <input
                type="text"
                placeholder="Search actor name, email, remarks, complaint title..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={styles.searchInput}
              />
              {searchTerm && (
                <button type="button" style={styles.clearBtn} onClick={() => setSearchTerm('')}>
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Date Filters */}
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              style={styles.dateInput}
            />
          </div>

          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              style={styles.dateInput}
            />
          </div>

          {/* Sort Order */}
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Sort Order</label>
            <select
              value={sortOrder}
              onChange={(e) => { setSortOrder(e.target.value); setPage(1); }}
              style={styles.select}
            >
              <option value="DESC">Newest First (DESC)</option>
              <option value="ASC">Oldest First (ASC)</option>
            </select>
          </div>

          {/* Limit */}
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Per Page</label>
            <select
              value={limit}
              onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}
              style={styles.select}
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>

          {/* Action Buttons */}
          <div style={styles.filterActions}>
            <button type="submit" style={styles.searchBtn}>
              Filter
            </button>
            <button type="button" style={styles.resetFilterBtn} onClick={handleResetFilters}>
              Reset
            </button>
          </div>
        </form>
      </div>

      {/* Loading State */}
      {loading && (
        <div style={styles.statusBox}>
          <div style={styles.spinner}>📋</div>
          <p style={styles.statusText}>Querying PostgreSQL activity stream...</p>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div style={styles.errorBox}>
          <span style={styles.errorIcon}>⚠️</span>
          <div>
            <h4 style={styles.errorTitle}>Error Loading Activity Logs</h4>
            <p style={styles.errorMessage}>{error}</p>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && events.length === 0 && (
        <div style={styles.emptyBox}>
          <span style={styles.emptyIcon}>🔍</span>
          <h4 style={styles.emptyTitle}>No Activity Records Found</h4>
          <p style={styles.emptyText}>
            No events matched the selected filter criteria. Try expanding your date range or clearing the search query.
          </p>
          <button style={styles.resetBtn} onClick={handleResetFilters}>
            Clear All Filters
          </button>
        </div>
      )}

      {/* Activity Table */}
      {!loading && !error && events.length > 0 && (
        <div style={styles.tableCard}>
          <div style={styles.tableHeaderInfo}>
            <span style={styles.tableCount}>
              Showing <strong>{events.length}</strong> of <strong>{pagination.total}</strong> total activity records (Page {page} of {pagination.totalPages})
            </span>
          </div>

          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Timestamp</th>
                  <th style={styles.th}>Source Table</th>
                  <th style={styles.th}>Activity &amp; Action</th>
                  <th style={styles.th}>Actor / User</th>
                  <th style={styles.th}>Related Entity</th>
                  <th style={styles.th}>Source-Qualified ID</th>
                  <th style={styles.th}>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {events.map((evt) => (
                  <tr key={evt.compound_id} style={styles.tr}>
                    <td style={styles.tdTimestamp}>
                      <div style={styles.timeMain}>
                        {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </div>
                      <div style={styles.timeDate}>
                        {new Date(evt.timestamp).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })}
                      </div>
                    </td>
                    <td style={styles.tdSource}>
                      <span style={styles.sourceTag(evt.source)}>
                        {evt.source_table}
                      </span>
                    </td>
                    <td style={styles.tdActivity}>
                      <span style={styles.activityBadge(evt.source)}>
                        {evt.activity_type}
                      </span>
                    </td>
                    <td style={styles.tdActor}>
                      <div style={styles.actorName}>{evt.actor.name || 'Automated System'}</div>
                      {evt.actor.email && <div style={styles.actorEmail}>{evt.actor.email}</div>}
                      {evt.actor.role && (
                        <span style={styles.actorRoleBadge(evt.actor.role)}>
                          {evt.actor.role}
                        </span>
                      )}
                    </td>
                    <td style={styles.tdEntity}>
                      <div style={styles.entityTitle}>{evt.related_entity.title || 'Civic Item'}</div>
                      <div style={styles.entityMeta}>
                        <span style={styles.entityTypeBadge}>{evt.related_entity.type}</span>
                        {evt.department.name && (
                          <span style={styles.deptBadge}>{evt.department.name}</span>
                        )}
                      </div>
                    </td>
                    <td style={styles.tdCompoundId}>
                      <code style={styles.compoundIdCode}>{evt.compound_id}</code>
                    </td>
                    <td style={styles.tdAction}>
                      <button
                        style={styles.inspectBtn}
                        onClick={() => handleInspectDetail(evt.compound_id)}
                      >
                        Inspect →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div style={styles.paginationRow}>
            <button
              style={styles.pageBtn}
              disabled={page <= 1}
              onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
            >
              ← Previous
            </button>
            <span style={styles.pageInfo}>
              Page <strong>{page}</strong> of <strong>{pagination.totalPages}</strong>
            </span>
            <button
              style={styles.pageBtn}
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((prev) => Math.min(prev + 1, pagination.totalPages))}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* Detail Inspection Modal */}
      {(selectedEvent || detailLoading || detailError) && (
        <div style={styles.modalOverlay} onClick={() => setSelectedEvent(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={styles.modalTitleRow}>
                <span style={styles.modalIcon}>🔍</span>
                <h3 style={styles.modalTitle}>Event Detail Inspection</h3>
              </div>
              <button style={styles.closeBtn} onClick={() => { setSelectedEvent(null); setDetailError(null); }}>
                ✕
              </button>
            </div>

            {detailLoading && (
              <div style={styles.modalStatusBox}>
                <div style={styles.spinner}>⚙️</div>
                <p>Loading event payload...</p>
              </div>
            )}

            {detailError && (
              <div style={styles.modalErrorBox}>
                <p style={styles.errorMessage}>{detailError}</p>
              </div>
            )}

            {selectedEvent && (
              <div style={styles.modalBody}>
                {/* ID & Source Metadata */}
                <div style={styles.detailMetaGrid}>
                  <div style={styles.metaItem}>
                    <span style={styles.metaItemLabel}>Compound Event ID:</span>
                    <code style={styles.metaItemValueCode}>{selectedEvent.compound_id}</code>
                  </div>
                  <div style={styles.metaItem}>
                    <span style={styles.metaItemLabel}>Source Table:</span>
                    <span style={styles.sourceTag(selectedEvent.source)}>{selectedEvent.source_table}</span>
                  </div>
                  <div style={styles.metaItem}>
                    <span style={styles.metaItemLabel}>Timestamp (UTC):</span>
                    <span style={styles.metaItemValue}>{new Date(selectedEvent.timestamp).toUTCString()}</span>
                  </div>
                  <div style={styles.metaItem}>
                    <span style={styles.metaItemLabel}>Activity Type:</span>
                    <span style={styles.activityBadge(selectedEvent.source)}>{selectedEvent.activity_type}</span>
                  </div>
                </div>

                {/* Actor Info */}
                <div style={styles.detailSection}>
                  <h4 style={styles.detailSectionTitle}>👤 Actor &amp; Initiator</h4>
                  <div style={styles.detailSectionContent}>
                    <p style={styles.detailField}>
                      <strong>Name:</strong> {selectedEvent.actor.name}
                    </p>
                    {selectedEvent.actor.email && (
                      <p style={styles.detailField}>
                        <strong>Email:</strong> {selectedEvent.actor.email}
                      </p>
                    )}
                    {selectedEvent.actor.role && (
                      <p style={styles.detailField}>
                        <strong>Role:</strong> {selectedEvent.actor.role}
                      </p>
                    )}
                    {selectedEvent.actor.id && (
                      <p style={styles.detailField}>
                        <strong>Actor UUID:</strong> <code>{selectedEvent.actor.id}</code>
                      </p>
                    )}
                  </div>
                </div>

                {/* Related Entity */}
                {selectedEvent.related_entity && (
                  <div style={styles.detailSection}>
                    <h4 style={styles.detailSectionTitle}>🏷️ Related Entity</h4>
                    <div style={styles.detailSectionContent}>
                      <p style={styles.detailField}>
                        <strong>Type:</strong> {selectedEvent.related_entity.type}
                      </p>
                      <p style={styles.detailField}>
                        <strong>Title:</strong> {selectedEvent.related_entity.title || 'N/A'}
                      </p>
                      {selectedEvent.related_entity.id && (
                        <p style={styles.detailField}>
                          <strong>Entity UUID:</strong> <code>{selectedEvent.related_entity.id}</code>
                        </p>
                      )}
                      {selectedEvent.related_entity.status && (
                        <p style={styles.detailField}>
                          <strong>Current Status:</strong> {selectedEvent.related_entity.status}
                        </p>
                      )}
                      {selectedEvent.department.name && (
                        <p style={styles.detailField}>
                          <strong>Department:</strong> {selectedEvent.department.name}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Raw Details JSON */}
                <div style={styles.detailSection}>
                  <h4 style={styles.detailSectionTitle}>📦 Event Payload &amp; Context Details</h4>
                  <pre style={styles.jsonViewer}>
                    {JSON.stringify(selectedEvent.details, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline Styles ────────────────────────────────────────────────────────────
const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: '1rem',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem 1.5rem',
  },
  headerText: {
    flex: 1,
    minWidth: '280px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    marginBottom: '0.35rem',
  },
  title: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  scopeBadge: (isScoped) => ({
    fontSize: '0.75rem',
    fontWeight: 700,
    color: isScoped ? '#bbf7d0' : '#bfdbfe',
    background: isScoped ? '#14532d' : '#1e3a8a',
    padding: '0.2rem 0.65rem',
    borderRadius: '9999px',
  }),
  subtitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.5,
  },
  headerActions: {
    display: 'flex',
    gap: '0.5rem',
  },
  refreshBtn: {
    padding: '0.5rem 1rem',
    background: '#0f172a',
    border: '1px solid #3b82f6',
    borderRadius: '0.375rem',
    color: '#60a5fa',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  scopeNotice: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    background: '#064e3b',
    border: '1px solid #059669',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
  },
  scopeNoticeIcon: {
    fontSize: '1.25rem',
  },
  scopeNoticeText: {
    margin: 0,
    fontSize: '0.825rem',
    color: '#d1fae5',
    lineHeight: 1.4,
  },
  summaryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '1rem',
  },
  summaryCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    padding: '1rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.85rem',
  },
  summaryIcon: {
    fontSize: '1.75rem',
  },
  summaryContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  summaryLabel: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.025em',
  },
  summaryValue: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  recentValue: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#38bdf8',
  },
  sourceCountValue: {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#a78bfa',
  },
  distributionBar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.65rem 1rem',
  },
  distLabel: {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    marginRight: '0.25rem',
  },
  distBadge: (source) => {
    let color = '#93c5fd';
    let bg = '#1e3a8a';
    if (source === 'RESOLUTION') { color = '#6ee7b7'; bg = '#064e3b'; }
    else if (source === 'CITIZEN_REVIEW') { color = '#c084fc'; bg = '#581c87'; }
    else if (source === 'AI_ANALYSIS') { color = '#fde047'; bg = '#713f12'; }
    else if (source === 'NOTIFICATION') { color = '#67e8f9'; bg = '#164e63'; }
    return {
      fontSize: '0.725rem',
      padding: '0.2rem 0.5rem',
      borderRadius: '4px',
      color,
      background: bg,
    };
  },
  filterCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    padding: '1rem',
  },
  filterForm: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    alignItems: 'flex-end',
  },
  filterGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  filterGroupGrow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
    flex: 1,
    minWidth: '240px',
  },
  filterLabel: {
    fontSize: '0.725rem',
    color: '#94a3b8',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  select: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.65rem',
    color: '#f8fafc',
    fontSize: '0.8rem',
    outline: 'none',
  },
  searchBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.65rem',
  },
  searchIcon: {
    color: '#64748b',
    fontSize: '0.85rem',
  },
  searchInput: {
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: '#f1f5f9',
    fontSize: '0.8rem',
    width: '100%',
  },
  clearBtn: {
    background: 'transparent',
    border: 'none',
    color: '#64748b',
    cursor: 'pointer',
    fontSize: '0.75rem',
    padding: 0,
  },
  dateInput: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.65rem',
    color: '#f8fafc',
    fontSize: '0.8rem',
    outline: 'none',
  },
  filterActions: {
    display: 'flex',
    gap: '0.4rem',
  },
  searchBtn: {
    padding: '0.45rem 1rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  resetFilterBtn: {
    padding: '0.45rem 0.85rem',
    background: '#334155',
    color: '#f1f5f9',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  statusBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '3rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  spinner: {
    fontSize: '2rem',
  },
  statusText: {
    color: '#94a3b8',
    fontSize: '0.9rem',
    margin: 0,
  },
  errorBox: {
    background: '#450a0a',
    border: '1px solid #ef4444',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
  },
  errorIcon: {
    fontSize: '2rem',
  },
  errorTitle: {
    margin: '0 0 0.25rem 0',
    fontSize: '1rem',
    color: '#fca5a5',
  },
  errorMessage: {
    margin: 0,
    fontSize: '0.85rem',
    color: '#fecaca',
  },
  emptyBox: {
    background: '#1e293b',
    border: '1px dashed #475569',
    borderRadius: '0.75rem',
    padding: '2.5rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  emptyIcon: {
    fontSize: '2rem',
  },
  emptyTitle: {
    margin: 0,
    fontSize: '1.1rem',
    color: '#f1f5f9',
  },
  emptyText: {
    margin: 0,
    fontSize: '0.85rem',
    color: '#94a3b8',
  },
  resetBtn: {
    padding: '0.4rem 0.85rem',
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  tableCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    overflow: 'hidden',
  },
  tableHeaderInfo: {
    padding: '0.75rem 1.25rem',
    background: '#0f172a',
    borderBottom: '1px solid #334155',
  },
  tableCount: {
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  tableWrapper: {
    overflowX: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
  },
  th: {
    padding: '0.75rem 1rem',
    fontSize: '0.725rem',
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.025em',
    borderBottom: '1px solid #334155',
    background: '#1e293b',
  },
  tr: {
    borderBottom: '1px solid #334155',
  },
  tdTimestamp: {
    padding: '0.75rem 1rem',
    minWidth: '110px',
  },
  timeMain: {
    fontSize: '0.825rem',
    fontWeight: 600,
    color: '#f1f5f9',
  },
  timeDate: {
    fontSize: '0.725rem',
    color: '#64748b',
  },
  tdSource: {
    padding: '0.75rem 1rem',
    minWidth: '150px',
  },
  sourceTag: (source) => {
    let color = '#93c5fd';
    let bg = '#1e3a8a';
    if (source === 'RESOLUTION') { color = '#6ee7b7'; bg = '#064e3b'; }
    else if (source === 'CITIZEN_REVIEW') { color = '#c084fc'; bg = '#581c87'; }
    else if (source === 'AI_ANALYSIS') { color = '#fde047'; bg = '#713f12'; }
    else if (source === 'NOTIFICATION') { color = '#67e8f9'; bg = '#164e63'; }
    return {
      fontSize: '0.7rem',
      fontWeight: 700,
      padding: '0.15rem 0.45rem',
      borderRadius: '4px',
      color,
      background: bg,
      fontFamily: 'monospace',
    };
  },
  tdActivity: {
    padding: '0.75rem 1rem',
    minWidth: '180px',
  },
  activityBadge: (source) => ({
    fontSize: '0.775rem',
    fontWeight: 600,
    color: '#f8fafc',
    background: '#0f172a',
    border: '1px solid #334155',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
    display: 'inline-block',
  }),
  tdActor: {
    padding: '0.75rem 1rem',
    minWidth: '160px',
  },
  actorName: {
    fontSize: '0.825rem',
    fontWeight: 600,
    color: '#f1f5f9',
  },
  actorEmail: {
    fontSize: '0.725rem',
    color: '#94a3b8',
  },
  actorRoleBadge: (role) => ({
    fontSize: '0.675rem',
    fontWeight: 600,
    color: role === 'admin' ? '#e9d5ff' : role === 'department_head' ? '#bbf7d0' : role === 'officer' ? '#bfdbfe' : '#cbd5e1',
    background: '#334155',
    padding: '0.05rem 0.35rem',
    borderRadius: '4px',
    display: 'inline-block',
    marginTop: '0.15rem',
  }),
  tdEntity: {
    padding: '0.75rem 1rem',
    minWidth: '180px',
  },
  entityTitle: {
    fontSize: '0.825rem',
    fontWeight: 600,
    color: '#f8fafc',
    marginBottom: '0.2rem',
  },
  entityMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
  },
  entityTypeBadge: {
    fontSize: '0.675rem',
    color: '#94a3b8',
    background: '#0f172a',
    padding: '0.05rem 0.3rem',
    borderRadius: '3px',
  },
  deptBadge: {
    fontSize: '0.675rem',
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.05rem 0.35rem',
    borderRadius: '3px',
  },
  tdCompoundId: {
    padding: '0.75rem 1rem',
    minWidth: '180px',
  },
  compoundIdCode: {
    fontSize: '0.7rem',
    color: '#64748b',
    background: '#0f172a',
    padding: '0.15rem 0.35rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    wordBreak: 'break-all',
  },
  tdAction: {
    padding: '0.75rem 1rem',
    minWidth: '90px',
  },
  inspectBtn: {
    padding: '0.35rem 0.65rem',
    background: '#1e293b',
    border: '1px solid #3b82f6',
    borderRadius: '0.375rem',
    color: '#60a5fa',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  paginationRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.75rem 1.25rem',
    background: '#0f172a',
    borderTop: '1px solid #334155',
  },
  pageBtn: {
    padding: '0.35rem 0.85rem',
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#f8fafc',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  pageInfo: {
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0, 0, 0, 0.75)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
    padding: '1rem',
  },
  modalContent: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    width: '100%',
    maxWidth: '680px',
    maxHeight: '90vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1.25rem',
    background: '#0f172a',
    borderBottom: '1px solid #334155',
  },
  modalTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  modalIcon: {
    fontSize: '1.25rem',
  },
  modalTitle: {
    margin: 0,
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.25rem',
    cursor: 'pointer',
  },
  modalStatusBox: {
    padding: '2.5rem',
    textAlign: 'center',
    color: '#94a3b8',
  },
  modalErrorBox: {
    padding: '1.5rem',
    background: '#450a0a',
    color: '#fca5a5',
  },
  modalBody: {
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  detailMetaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '0.75rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem',
  },
  metaItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  metaItemLabel: {
    fontSize: '0.7rem',
    color: '#94a3b8',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  metaItemValue: {
    fontSize: '0.8rem',
    color: '#f1f5f9',
    fontWeight: 600,
  },
  metaItemValueCode: {
    fontSize: '0.75rem',
    color: '#38bdf8',
    fontFamily: 'monospace',
    wordBreak: 'break-all',
  },
  detailSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem',
  },
  detailSectionTitle: {
    margin: '0 0 0.5rem 0',
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  detailSectionContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  detailField: {
    margin: 0,
    fontSize: '0.8rem',
    color: '#cbd5e1',
  },
  jsonViewer: {
    background: '#020617',
    border: '1px solid #1e293b',
    borderRadius: '0.375rem',
    padding: '0.75rem',
    color: '#38bdf8',
    fontSize: '0.75rem',
    fontFamily: 'monospace',
    overflowX: 'auto',
    maxHeight: '220px',
    margin: 0,
  },
};
