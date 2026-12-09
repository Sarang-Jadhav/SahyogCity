/**
 * SahyogCity Frontend — Verification & Dispatch Workspace (Phase 12E)
 *
 * Primary operations workspace for Department Heads and System Administrators:
 * - Unassigned complaints triage and verification queue
 * - Live assignment and workload-balanced dispatch to available department officers
 * - Reassignment controls for active / escalated complaints
 * - Status filter tabs: Unassigned, Verified, Assigned, In Progress, Escalated, Resolved, All
 * - Integrated VerifyComplaintModal, AssignOfficerModal, EscalateComplaintModal, and ComplaintDetailsModal
 *
 * Zero mock data — 100% live PostgreSQL / Express APIs.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import VerifyComplaintModal from './VerifyComplaintModal';
import AssignOfficerModal from './AssignOfficerModal';
import EscalateComplaintModal from './EscalateComplaintModal';
import ComplaintDetailsModal from './ComplaintDetailsModal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const QUEUE_TABS = [
  { id: 'UNASSIGNED', label: '📥 Unassigned / Pending' },
  { id: 'VERIFIED', label: '✅ Verified' },
  { id: 'ASSIGNED', label: '👮 Assigned' },
  { id: 'IN_PROGRESS', label: '⚡ In Progress' },
  { id: 'ESCALATED', label: '⚠️ Escalated' },
  { id: 'RESOLVED', label: '✓ Resolved' },
  { id: 'ALL', label: 'All Department Issues' },
];

const PRIORITIES = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export default function VerificationDispatchQueue({ initialSelectedId = null }) {
  const { token, user } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [departmentOfficers, setDepartmentOfficers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [activeTab, setActiveTab] = useState('UNASSIGNED');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState(null);

  // Modals
  const [verifyingComplaint, setVerifyingComplaint] = useState(null);
  const [assigningComplaint, setAssigningComplaint] = useState(null);
  const [escalatingComplaint, setEscalatingComplaint] = useState(null);
  const [inspectingComplaintId, setInspectingComplaintId] = useState(initialSelectedId);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Load department officers roster for fast modal handoff
  const loadOfficers = useCallback(async () => {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE_URL}/officers`, { headers });
      const json = await res.json();
      if (res.ok && Array.isArray(json.data?.officers)) {
        setDepartmentOfficers(json.data.officers);
      }
    } catch (err) {
      console.warn('[VerificationDispatchQueue] Officers load error:', err.message);
    }
  }, [token]);

  // Load complaints based on active queue tab and filters
  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
      });

      if (activeTab === 'UNASSIGNED') {
        // Backend listComplaints supports single status. For unassigned queue, query SUBMITTED or VERIFIED
        // We query without status to get department list, and filter unassigned or query VERIFICATION_REQUIRED/SUBMITTED
        // To be completely compliant with backend query params:
      } else if (activeTab !== 'ALL') {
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
        throw new Error(json.message || 'Failed to load department complaint queue.');
      }

      const data = json.data || {};
      let list = data.complaints || [];

      // If UNASSIGNED tab is selected, filter complaints that have no assigned officer or are awaiting verification
      if (activeTab === 'UNASSIGNED') {
        list = list.filter((c) => !c.assigned_officer_id && !['RESOLVED', 'CLOSED'].includes(c.status));
      }

      setComplaints(list);
      setTotal(activeTab === 'UNASSIGNED' ? list.length : data.total || list.length);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('[VerificationDispatchQueue] Load error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, page, activeTab, priorityFilter, debouncedSearch]);

  useEffect(() => {
    loadQueue();
    loadOfficers();
  }, [loadQueue, loadOfficers]);

  return (
    <div style={s.container}>
      {/* Header */}
      <div style={s.header}>
        <div>
          <h2 style={s.title}>✅ Complaint Verification &amp; Dispatch</h2>
          <p style={s.subtitle}>
            Review submitted civic reports, confirm priority &amp; severity, and assign available field officers.
          </p>
        </div>
        <button style={s.refreshBtn} onClick={() => { loadQueue(); loadOfficers(); }} disabled={loading}>
          <span style={loading ? s.spinner : undefined}>🔄</span> Refresh Workspace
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

      {/* Filter & Controls Card */}
      <div style={s.controlsCard}>
        {/* Queue Tabs */}
        <div style={s.tabRow} role="tablist">
          {QUEUE_TABS.map((tab) => {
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

        {/* Filters */}
        <div style={s.filterRow}>
          <div style={s.filterItem}>
            <label style={s.filterLabel} htmlFor="dispatch-priority-filter">Priority:</label>
            <select
              id="dispatch-priority-filter"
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

          <div style={s.searchWrap}>
            <span style={s.searchIcon} aria-hidden="true">🔍</span>
            <input
              type="text"
              placeholder="Search by title, location, or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={s.searchInput}
              aria-label="Search complaints"
            />
            {searchQuery && (
              <button style={s.clearSearchBtn} onClick={() => setSearchQuery('')} aria-label="Clear search">
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Queue Listing */}
      <div style={s.listContainer}>
        {loading && complaints.length === 0 ? (
          <div style={s.loadingState}>
            <span style={{ fontSize: '2rem' }}>🔄</span>
            <p>Loading complaints queue…</p>
          </div>
        ) : complaints.length === 0 ? (
          <div style={s.emptyState}>
            <span style={{ fontSize: '2.5rem' }}>✨</span>
            <h3 style={s.emptyTitle}>Queue Is Clear</h3>
            <p style={s.emptyDesc}>
              {activeTab === 'UNASSIGNED'
                ? 'No unassigned complaints currently waiting for verification or dispatch.'
                : `No complaints found under "${activeTab}".`}
            </p>
          </div>
        ) : (
          <div style={s.cardGrid}>
            {complaints.map((c) => {
              const isUnverified = ['SUBMITTED', 'AI_PROCESSING', 'VERIFICATION_REQUIRED'].includes(c.status);
              const isUnassigned = !c.assigned_officer_id && !['RESOLVED', 'CLOSED'].includes(c.status);
              const hasOfficer = Boolean(c.assigned_officer_id);

              return (
                <div key={c.id} style={s.taskCard}>
                  {/* Top Bar */}
                  <div style={s.cardHeader}>
                    <div style={s.badgeGroup}>
                      <span style={s.statusBadge(c.status)}>{c.status}</span>
                      <span style={s.priorityBadge(c.priority)}>{c.priority}</span>
                      <span style={s.categoryBadge}>🏷️ {c.category_name || 'Civic'}</span>
                      {c.department_name && (
                        <span style={s.deptBadge}>🏢 {c.department_name}</span>
                      )}
                    </div>

                    {c.sla_deadline && (
                      <span style={s.slaBadge}>
                        ⏱️ Target: {new Date(c.sla_deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({new Date(c.sla_deadline).toLocaleDateString()})
                      </span>
                    )}
                  </div>

                  {/* Title & Description */}
                  <h3 style={s.cardTitle}>{c.title}</h3>
                  <p style={s.cardDesc}>{c.description}</p>

                  {/* Metadata Row */}
                  <div style={s.metaGrid}>
                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Ward:</span>
                      <span style={s.metaVal}>{c.ward_name ? `${c.ward_name} (Ward #${c.ward_number || '—'})` : 'Auto-Routing'}</span>
                    </div>

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Citizen:</span>
                      <span style={s.metaVal}>👤 {c.citizen_name || 'Anonymous Citizen'}</span>
                    </div>

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Assigned Officer:</span>
                      <span style={s.metaVal}>
                        {c.assigned_officer_name ? (
                          <strong style={{ color: '#60a5fa' }}>
                            👮 {c.assigned_officer_name} ({c.assigned_officer_badge || 'OFFICER'})
                          </strong>
                        ) : (
                          <em style={{ color: '#f59e0b' }}>⚠️ Unassigned</em>
                        )}
                      </span>
                    </div>

                    {c.address && (
                      <div style={s.metaItemFull}>
                        <span style={s.metaLabel}>Address:</span>
                        <span style={s.metaVal}>📍 {c.address}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions Footer */}
                  <div style={s.cardFooter}>
                    <div style={s.footerLeft}>
                      <code style={s.idCode}>#{c.id ? c.id.slice(0, 8) : '—'}</code>
                      <span style={s.dateText}>Filed: {new Date(c.created_at).toLocaleDateString()}</span>
                    </div>

                    <div style={s.footerRight}>
                      {/* Details Modal Trigger */}
                      <button
                        style={s.btnDetails}
                        onClick={() => setInspectingComplaintId(c.id)}
                        aria-label={`Inspect ${c.title}`}
                      >
                        🔍 Details
                      </button>

                      {/* Escalate Trigger */}
                      {!['RESOLVED', 'CLOSED'].includes(c.status) && (
                        <button
                          style={s.btnEscalate}
                          onClick={() => setEscalatingComplaint(c)}
                          aria-label={`Escalate ${c.title}`}
                        >
                          ⚠️ Escalate
                        </button>
                      )}

                      {/* Verify Action Trigger */}
                      {isUnverified && (
                        <button
                          style={s.btnVerify}
                          onClick={() => setVerifyingComplaint(c)}
                          aria-label={`Verify ${c.title}`}
                        >
                          ✅ Verify Complaint
                        </button>
                      )}

                      {/* Assign / Reassign Action Trigger */}
                      {isUnassigned ? (
                        <button
                          style={s.btnAssign}
                          onClick={() => setAssigningComplaint(c)}
                          aria-label={`Assign ${c.title} to officer`}
                        >
                          👮 Dispatch Officer
                        </button>
                      ) : hasOfficer && !['RESOLVED', 'CLOSED'].includes(c.status) ? (
                        <button
                          style={s.btnReassign}
                          onClick={() => setAssigningComplaint(c)}
                          aria-label={`Reassign officer for ${c.title}`}
                        >
                          🔄 Reassign
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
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
              Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} complaints)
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

      {/* Verify Complaint Modal */}
      {verifyingComplaint && (
        <VerifyComplaintModal
          complaint={verifyingComplaint}
          onClose={() => setVerifyingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" verified! Status -> VERIFIED.`);
            loadQueue();
          }}
        />
      )}

      {/* Assign / Reassign Officer Modal */}
      {assigningComplaint && (
        <AssignOfficerModal
          complaint={assigningComplaint}
          departmentOfficers={departmentOfficers}
          onClose={() => setAssigningComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" assigned to officer. Status -> ASSIGNED.`);
            loadQueue();
            loadOfficers();
          }}
        />
      )}

      {/* Escalation Modal */}
      {escalatingComplaint && (
        <EscalateComplaintModal
          complaint={escalatingComplaint}
          onClose={() => setEscalatingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" escalated.`);
            loadQueue();
          }}
        />
      )}

      {/* Complaint Inspection Modal */}
      {inspectingComplaintId && (
        <ComplaintDetailsModal
          complaintId={inspectingComplaintId}
          onClose={() => setInspectingComplaintId(null)}
          onRefreshList={() => { loadQueue(); loadOfficers(); }}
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
    if (status === 'SUBMITTED' || status === 'VERIFICATION_REQUIRED') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.15)'; }
    if (status === 'VERIFIED') { color = '#60a5fa'; bg = 'rgba(59, 130, 246, 0.15)'; }
    if (status === 'ASSIGNED') { color = '#38bdf8'; bg = 'rgba(56, 189, 248, 0.15)'; }
    if (status === 'IN_PROGRESS') { color = '#fbbf24'; bg = 'rgba(251, 191, 36, 0.15)'; }
    if (status === 'ESCALATED') { color = '#ef4444'; bg = 'rgba(239, 68, 68, 0.15)'; }
    if (status === 'RESOLVED') { color = '#34d399'; bg = 'rgba(52, 211, 153, 0.15)'; }

    return {
      fontSize: '0.6875rem',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      padding: '0.2rem 0.5rem',
      borderRadius: '9999px',
      color,
      backgroundColor: bg,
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
    };
  },
  categoryBadge: {
    fontSize: '0.6875rem',
    color: '#cbd5e1',
    backgroundColor: '#0f172a',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
  },
  deptBadge: {
    fontSize: '0.6875rem',
    color: '#a78bfa',
    backgroundColor: 'rgba(167, 139, 250, 0.1)',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
  },
  slaBadge: {
    fontSize: '0.75rem',
    color: '#94a3b8',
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
    gap: '0.75rem',
  },
  idCode: {
    backgroundColor: '#0f172a',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  dateText: {
    fontSize: '0.75rem',
    color: '#64748b',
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
  btnVerify: {
    backgroundColor: '#2563eb',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnAssign: {
    backgroundColor: '#059669',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnReassign: {
    backgroundColor: '#475569',
    border: 'none',
    color: '#f8fafc',
    padding: '0.375rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 500,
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
