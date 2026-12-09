/**
 * SahyogCity Frontend — Field Officer Assigned Work Queue (Phase 12E)
 *
 * Dedicated task management workspace for Field Officers:
 * - Live task listing automatically scoped to officer's assigned issues
 * - Status filter tabs: ALL, ASSIGNED, IN_PROGRESS, ESCALATED, REOPENED, RESOLVED
 * - Priority filters & search bar
 * - Dynamic SLA resolution countdown timer with visual urgency coding
 * - Actions: "Start Work", "Resolve Issue" (with MinIO evidence), "Escalate", and "Inspect Details"
 * - Reuses ComplaintDetailsModal for deep history, coordinates, and attachments inspection
 *
 * Zero mock data — 100% live PostgreSQL / Express APIs.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import OfficerResolutionModal from './OfficerResolutionModal';
import EscalateComplaintModal from './EscalateComplaintModal';
import ComplaintDetailsModal from './ComplaintDetailsModal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const STATUS_TABS = [
  { id: 'ALL', label: 'All Tasks' },
  { id: 'ASSIGNED', label: 'Assigned' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'ESCALATED', label: 'Escalated' },
  { id: 'REOPENED', label: 'Reopened' },
  { id: 'RESOLVED', label: 'Resolved' },
];

const PRIORITIES = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

// Helper: Calculate SLA remaining time and styling
function getSlaBadgeData(slaDeadline, status) {
  if (['RESOLVED', 'CLOSED'].includes(status)) {
    return { text: 'Completed', color: '#10b981', bg: 'rgba(16, 185, 129, 0.1)', border: 'rgba(16, 185, 129, 0.3)' };
  }

  if (!slaDeadline) {
    return { text: 'Standard SLA', color: '#94a3b8', bg: '#1e293b', border: '#334155' };
  }

  const diffMs = new Date(slaDeadline).getTime() - Date.now();
  if (diffMs <= 0) {
    return { text: '⚠️ SLA Breached', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.4)', isBreached: true };
  }

  const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (diffHrs < 12) {
    return {
      text: `⏱️ ${diffHrs}h ${diffMins}m left`,
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.15)',
      border: 'rgba(245, 158, 11, 0.4)',
      isUrgent: true,
    };
  }

  return {
    text: `⏱️ ${diffHrs}h left`,
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.1)',
    border: 'rgba(52, 211, 153, 0.3)',
  };
}

export default function OfficerWorkQueue({ initialSelectedId = null }) {
  const { token, user } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [activeTab, setActiveTab] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState(null);

  // Modals
  const [resolvingComplaint, setResolvingComplaint] = useState(null);
  const [escalatingComplaint, setEscalatingComplaint] = useState(null);
  const [inspectingComplaintId, setInspectingComplaintId] = useState(initialSelectedId);
  const [startingProgressId, setStartingProgressId] = useState(null);

  // Debounce search query
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Load complaints from backend
  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
      });

      if (activeTab !== 'ALL') {
        params.append('status', activeTab);
      }
      if (priorityFilter !== 'ALL') {
        params.append('priority', priorityFilter);
      }
      if (debouncedSearch.trim()) {
        params.append('search', debouncedSearch.trim());
      }

      const res = await fetch(`${API_BASE_URL}/complaints?${params.toString()}`, { headers });
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.message || 'Failed to load assigned tasks.');
      }

      const data = json.data || {};
      setComplaints(data.complaints || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('[OfficerWorkQueue] Fetch error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, page, activeTab, priorityFilter, debouncedSearch]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // Action: Start Progress (ASSIGNED/REOPENED -> IN_PROGRESS)
  async function handleStartProgress(complaint) {
    setStartingProgressId(complaint.id);
    setError(null);
    setActionSuccessMsg(null);

    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const res = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/start-progress`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ remarks: 'Field work commenced by assigned officer.' }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Could not start progress on complaint.');
      }

      setActionSuccessMsg(`Work commenced on "${complaint.title}". Status -> IN_PROGRESS.`);
      loadTasks();
    } catch (err) {
      console.error('[OfficerWorkQueue] Start progress error:', err.message);
      setError(err.message);
    } finally {
      setStartingProgressId(null);
    }
  }

  return (
    <div style={s.container}>
      {/* View Header */}
      <div style={s.header}>
        <div>
          <h2 style={s.title}>📋 Field Officer Work Queue</h2>
          <p style={s.subtitle}>
            Manage assigned civic tasks, monitor SLA countdowns, and execute field resolutions.
          </p>
        </div>
        <button style={s.refreshBtn} onClick={loadTasks} disabled={loading}>
          <span style={loading ? s.spinner : undefined}>🔄</span> Refresh Queue
        </button>
      </div>

      {/* Success Notification Banner */}
      {actionSuccessMsg && (
        <div style={s.successBanner} role="alert">
          <div style={s.successLeft}>
            <span>✅</span>
            <span>{actionSuccessMsg}</span>
          </div>
          <button style={s.dismissBtn} onClick={() => setActionSuccessMsg(null)}>✕</button>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div style={s.errorBanner} role="alert">
          <span>❌</span>
          <span>{error}</span>
        </div>
      )}

      {/* Filter & Controls Bar */}
      <div style={s.controlsCard}>
        {/* Status Tabs */}
        <div style={s.tabRow} role="tablist">
          {STATUS_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                style={isActive ? { ...s.tabBtn, ...s.tabBtnActive } : s.tabBtn}
                onClick={() => {
                  setActiveTab(tab.id);
                  setPage(1);
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Priority & Search Row */}
        <div style={s.filterRow}>
          {/* Priority Select */}
          <div style={s.filterItem}>
            <label style={s.filterLabel} htmlFor="officer-priority-filter">Priority:</label>
            <select
              id="officer-priority-filter"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              style={s.select}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p === 'ALL' ? 'All Priorities' : p}
                </option>
              ))}
            </select>
          </div>

          {/* Search Input */}
          <div style={s.searchWrap}>
            <span style={s.searchIcon} aria-hidden="true">🔍</span>
            <input
              type="text"
              placeholder="Search by title, location, or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={s.searchInput}
              aria-label="Search assigned tasks"
            />
            {searchQuery && (
              <button style={s.clearSearchBtn} onClick={() => setSearchQuery('')} aria-label="Clear search">
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Task Cards Listing */}
      <div style={s.listContainer}>
        {loading && complaints.length === 0 ? (
          <div style={s.loadingState}>
            <span style={{ fontSize: '2rem' }}>🔄</span>
            <p>Loading your assigned work queue…</p>
          </div>
        ) : complaints.length === 0 ? (
          <div style={s.emptyState}>
            <span style={{ fontSize: '2.5rem' }}>🎉</span>
            <h3 style={s.emptyTitle}>No Tasks Found</h3>
            <p style={s.emptyDesc}>
              {activeTab === 'ALL'
                ? "You currently have no complaints assigned to your queue. Great job keeping the city clean!"
                : `No tasks found matching status "${activeTab}".`}
            </p>
          </div>
        ) : (
          <div style={s.cardGrid}>
            {complaints.map((c) => {
              const slaBadge = getSlaBadgeData(c.sla_deadline, c.status);
              const isAssigned = c.status === 'ASSIGNED' || c.status === 'REOPENED';
              const isInProgress = c.status === 'IN_PROGRESS' || c.status === 'ESCALATED';
              const isStarting = startingProgressId === c.id;

              return (
                <div key={c.id} style={s.taskCard}>
                  {/* Card Top Row: ID, Badges, SLA */}
                  <div style={s.cardHeader}>
                    <div style={s.badgeGroup}>
                      <span style={s.statusBadge(c.status)}>{c.status}</span>
                      <span style={s.priorityBadge(c.priority)}>{c.priority}</span>
                      <span style={s.categoryBadge}>🏷️ {c.category_name || 'General Civic'}</span>
                    </div>

                    {/* SLA Timer Badge */}
                    <div
                      style={{
                        ...s.slaBadge,
                        color: slaBadge.color,
                        backgroundColor: slaBadge.bg,
                        borderColor: slaBadge.border,
                      }}
                      title={c.sla_deadline ? `Deadline: ${new Date(c.sla_deadline).toLocaleString()}` : 'Standard SLA'}
                    >
                      {slaBadge.text}
                    </div>
                  </div>

                  {/* Title & Description */}
                  <h3 style={s.cardTitle}>{c.title}</h3>
                  <p style={s.cardDesc}>{c.description}</p>

                  {/* Metadata Row */}
                  <div style={s.metaGrid}>
                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Ward:</span>
                      <span style={s.metaVal}>{c.ward_name ? `${c.ward_name} (Ward #${c.ward_number || '—'})` : 'Assigned'}</span>
                    </div>

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Citizen:</span>
                      <span style={s.metaVal}>👤 {c.citizen_name || 'Anonymous Citizen'}</span>
                    </div>

                    {c.address && (
                      <div style={s.metaItemFull}>
                        <span style={s.metaLabel}>Address:</span>
                        <span style={s.metaVal}>📍 {c.address}</span>
                      </div>
                    )}

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Reported:</span>
                      <span style={s.metaVal}>{new Date(c.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>

                  {/* Card Actions Footer */}
                  <div style={s.cardFooter}>
                    <div style={s.footerLeft}>
                      <code style={s.idCode}>#{c.id ? c.id.slice(0, 8) : '—'}</code>
                    </div>

                    <div style={s.footerRight}>
                      {/* Inspect Details Trigger */}
                      <button
                        style={s.btnDetails}
                        onClick={() => setInspectingComplaintId(c.id)}
                        aria-label={`View full details for ${c.title}`}
                      >
                        🔍 Details
                      </button>

                      {/* Escalate Trigger (Active items) */}
                      {!['RESOLVED', 'CLOSED'].includes(c.status) && (
                        <button
                          style={s.btnEscalate}
                          onClick={() => setEscalatingComplaint(c)}
                          aria-label={`Escalate ${c.title}`}
                        >
                          ⚠️ Escalate
                        </button>
                      )}

                      {/* Start Work Trigger */}
                      {isAssigned && (
                        <button
                          style={s.btnStart}
                          onClick={() => handleStartProgress(c)}
                          disabled={isStarting}
                          aria-label={`Start progress on ${c.title}`}
                        >
                          {isStarting ? 'Starting…' : '▶ Start Work'}
                        </button>
                      )}

                      {/* Resolve Trigger */}
                      {isInProgress && (
                        <button
                          style={s.btnResolve}
                          onClick={() => setResolvingComplaint(c)}
                          aria-label={`Resolve ${c.title}`}
                        >
                          ✓ Resolve Issue
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div style={s.paginationRow}>
            <button
              style={s.pageBtn}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
            >
              ← Previous
            </button>
            <span style={s.pageText}>
              Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total tasks)
            </span>
            <button
              style={s.pageBtn}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
            >
              Next →
            </button>
          </div>
        )}
      </div>

      {/* ── Modals ────────────────────────────────────────────────────────── */}

      {/* Resolution Modal */}
      {resolvingComplaint && (
        <OfficerResolutionModal
          complaint={resolvingComplaint}
          onClose={() => setResolvingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" successfully resolved. Notification sent to citizen.`);
            loadTasks();
          }}
        />
      )}

      {/* Escalation Modal */}
      {escalatingComplaint && (
        <EscalateComplaintModal
          complaint={escalatingComplaint}
          onClose={() => setEscalatingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" has been escalated.`);
            loadTasks();
          }}
        />
      )}

      {/* Complaint Inspection Modal */}
      {inspectingComplaintId && (
        <ComplaintDetailsModal
          complaintId={inspectingComplaintId}
          onClose={() => setInspectingComplaintId(null)}
          onRefreshList={loadTasks}
        />
      )}
    </div>
  );
}

const s = {
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5rem',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  title: {
    margin: 0,
    fontSize: '1.5rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  subtitle: {
    margin: '0.25rem 0 0',
    fontSize: '0.875rem',
    color: '#94a3b8',
  },
  refreshBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    color: '#cbd5e1',
    padding: '0.5rem 1rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  spinner: {
    animation: 'spin 1s linear infinite',
  },
  successBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.875rem 1.25rem',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    border: '1px solid rgba(16, 185, 129, 0.3)',
    borderRadius: '10px',
    color: '#34d399',
    fontSize: '0.875rem',
  },
  successLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
  },
  dismissBtn: {
    background: 'none',
    border: 'none',
    color: '#34d399',
    cursor: 'pointer',
    fontSize: '1rem',
  },
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    padding: '0.875rem 1.25rem',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    borderRadius: '10px',
    color: '#f87171',
    fontSize: '0.875rem',
  },
  controlsCard: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '12px',
    padding: '1rem 1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  tabRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    borderBottom: '1px solid #334155',
    paddingBottom: '0.75rem',
  },
  tabBtn: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#94a3b8',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.8125rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  tabBtnActive: {
    backgroundColor: '#3b82f6',
    color: '#ffffff',
  },
  filterRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  filterItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  filterLabel: {
    fontSize: '0.8125rem',
    fontWeight: 500,
    color: '#94a3b8',
  },
  select: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.375rem 0.75rem',
    fontSize: '0.8125rem',
    outline: 'none',
  },
  searchWrap: {
    display: 'flex',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '0.375rem 0.75rem',
    flex: '1',
    maxWidth: '400px',
  },
  searchIcon: {
    fontSize: '0.875rem',
    marginRight: '0.5rem',
  },
  searchInput: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#f8fafc',
    fontSize: '0.8125rem',
    width: '100%',
    outline: 'none',
  },
  clearSearchBtn: {
    background: 'none',
    border: 'none',
    color: '#64748b',
    cursor: 'pointer',
    padding: '0 0.25rem',
  },
  listContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  loadingState: {
    padding: '3rem',
    textAlign: 'center',
    color: '#94a3b8',
    backgroundColor: '#1e293b',
    borderRadius: '12px',
    border: '1px solid #334155',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  emptyState: {
    padding: '3.5rem 1.5rem',
    textAlign: 'center',
    backgroundColor: '#1e293b',
    borderRadius: '12px',
    border: '1px solid #334155',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  emptyTitle: {
    margin: '0.75rem 0 0.25rem',
    fontSize: '1.125rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  emptyDesc: {
    margin: 0,
    fontSize: '0.875rem',
    color: '#94a3b8',
    maxWidth: '450px',
  },
  cardGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  taskCard: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '12px',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.875rem',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  },
  cardHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  badgeGroup: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  statusBadge: (status) => {
    let color = '#94a3b8';
    let bg = 'rgba(148, 163, 184, 0.1)';
    let border = '#475569';

    if (status === 'ASSIGNED') { color = '#60a5fa'; bg = 'rgba(59, 130, 246, 0.15)'; border = 'rgba(59, 130, 246, 0.3)'; }
    if (status === 'IN_PROGRESS') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.15)'; border = 'rgba(245, 158, 11, 0.3)'; }
    if (status === 'ESCALATED') { color = '#ef4444'; bg = 'rgba(239, 68, 68, 0.15)'; border = 'rgba(239, 68, 68, 0.3)'; }
    if (status === 'REOPENED') { color = '#a855f7'; bg = 'rgba(168, 85, 247, 0.15)'; border = 'rgba(168, 85, 247, 0.3)'; }
    if (status === 'RESOLVED') { color = '#34d399'; bg = 'rgba(52, 211, 153, 0.15)'; border = 'rgba(52, 211, 153, 0.3)'; }

    return {
      fontSize: '0.6875rem',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      padding: '0.2rem 0.5rem',
      borderRadius: '9999px',
      color,
      backgroundColor: bg,
      border: `1px solid ${border}`,
    };
  },
  priorityBadge: (priority) => {
    let color = '#94a3b8';
    if (priority === 'CRITICAL') color = '#ef4444';
    if (priority === 'HIGH') color = '#f97316';
    if (priority === 'MEDIUM') color = '#eab308';
    if (priority === 'LOW') color = '#10b981';

    return {
      fontSize: '0.6875rem',
      fontWeight: 600,
      padding: '0.2rem 0.5rem',
      borderRadius: '4px',
      backgroundColor: '#0f172a',
      color,
      border: '1px solid #334155',
    };
  },
  categoryBadge: {
    fontSize: '0.6875rem',
    color: '#cbd5e1',
    backgroundColor: '#0f172a',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  slaBadge: {
    fontSize: '0.75rem',
    fontWeight: 600,
    padding: '0.25rem 0.625rem',
    borderRadius: '9999px',
    border: '1px solid transparent',
  },
  cardTitle: {
    margin: 0,
    fontSize: '1.0625rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  cardDesc: {
    margin: 0,
    fontSize: '0.8125rem',
    color: '#94a3b8',
    lineHeight: 1.4,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  metaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '0.5rem',
    backgroundColor: '#0f172a',
    padding: '0.75rem 1rem',
    borderRadius: '8px',
    fontSize: '0.75rem',
  },
  metaItem: {
    display: 'flex',
    gap: '0.375rem',
    alignItems: 'baseline',
  },
  metaItemFull: {
    display: 'flex',
    gap: '0.375rem',
    alignItems: 'baseline',
    gridColumn: '1 / -1',
  },
  metaLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  metaVal: {
    color: '#cbd5e1',
    fontWeight: 500,
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '0.75rem',
    borderTop: '1px solid #334155',
    paddingTop: '0.75rem',
  },
  footerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  idCode: {
    backgroundColor: '#0f172a',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  footerRight: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  btnDetails: {
    backgroundColor: 'transparent',
    border: '1px solid #475569',
    color: '#cbd5e1',
    padding: '0.375rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  btnEscalate: {
    backgroundColor: 'transparent',
    border: '1px solid rgba(239, 68, 68, 0.4)',
    color: '#f87171',
    padding: '0.375rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  btnStart: {
    backgroundColor: '#2563eb',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnResolve: {
    backgroundColor: '#059669',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  paginationRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1rem',
    padding: '1rem 0',
  },
  pageBtn: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    color: '#cbd5e1',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.8125rem',
    cursor: 'pointer',
  },
  pageText: {
    fontSize: '0.8125rem',
    color: '#94a3b8',
  },
};
