/**
 * SahyogCity Frontend — Department Head Dashboard (Phase 12E)
 *
 * Real supervisory & operational home screen for Department Heads:
 * - Real department header (Name, Code)
 * - Real KPI aggregations (Total, Unassigned Queue, Verified, In Progress, Escalated, Resolved, SLA Breached)
 * - Officer Workload Distribution Roster preview
 * - Unassigned & Verification Queue preview with direct Verify and Assign triggers
 * - Navigation shortcuts to full Verification workspace, Officers roster, and Analytics
 *
 * Backed by GET /api/v1/complaints/authority/head-dashboard
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import VerifyComplaintModal from './VerifyComplaintModal';
import AssignOfficerModal from './AssignOfficerModal';
import EscalateComplaintModal from './EscalateComplaintModal';
import ComplaintDetailsModal from './ComplaintDetailsModal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function DeptHeadDashboard({ onNavigate, onSelectComplaint }) {
  const { token, user } = useAuth();

  const [department, setDepartment] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [officers, setOfficers] = useState([]);
  const [unassignedQueue, setUnassignedQueue] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState(null);

  // Modals
  const [verifyingComplaint, setVerifyingComplaint] = useState(null);
  const [assigningComplaint, setAssigningComplaint] = useState(null);
  const [escalatingComplaint, setEscalatingComplaint] = useState(null);
  const [inspectingComplaintId, setInspectingComplaintId] = useState(null);

  const loadHeadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE_URL}/complaints/authority/head-dashboard`, { headers });
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.message || 'Failed to load department head dashboard.');
      }

      const data = json.data || {};
      setDepartment(data.department || null);
      setMetrics(data.metrics || null);
      setOfficers(data.officers || []);
      setUnassignedQueue(data.unassignedQueue || []);
    } catch (err) {
      console.error('[DeptHeadDashboard] Fetch error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadHeadDashboard();
  }, [loadHeadDashboard]);

  return (
    <div style={s.container}>
      {/* ── Department Header Banner ─────────────────────────────────────── */}
      <div style={s.deptBanner}>
        <div style={s.deptLeft}>
          <div style={s.deptIconWrap}>
            <span style={s.deptIcon}>🏢</span>
          </div>
          <div>
            <div style={s.deptNameRow}>
              <h2 style={s.deptName}>{department?.name || 'Municipal Department'}</h2>
              <span style={s.codeBadge}>{department?.code || 'DEPT'}</span>
            </div>
            <p style={s.deptMeta}>
              Supervisory Control Center • Head: <strong>{user?.name || 'Department Head'}</strong>
            </p>
          </div>
        </div>

        <div style={s.deptRight}>
          {/* Unassigned Backlog Pill */}
          <div
            style={{
              ...s.unassignedPill,
              ...((metrics?.unassigned_queue || 0) > 0 ? s.unassignedPillActive : {}),
            }}
          >
            <span style={s.unassignedIcon}>📥</span>
            <span>
              <strong>{loading ? '…' : metrics?.unassigned_queue ?? 0}</strong> Unassigned Issues
            </span>
          </div>

          <button style={s.refreshBtn} onClick={loadHeadDashboard} disabled={loading}>
            <span style={loading ? s.spinner : undefined}>🔄</span> Refresh
          </button>
        </div>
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

      {/* ── KPI Metrics Grid ──────────────────────────────────────────────── */}
      <div style={s.metricsGrid}>
        <div style={s.metricCard}>
          <span style={s.metricLabel}>Total Complaints</span>
          <span style={s.metricValue}>{loading ? '…' : metrics?.total_complaints ?? 0}</span>
          <span style={s.metricSub}>Department-wide</span>
        </div>

        <div style={{ ...s.metricCard, ...((metrics?.unassigned_queue || 0) > 0 ? s.metricCardAlert : {}) }}>
          <span style={s.metricLabel}>Unassigned Queue</span>
          <span style={{ ...s.metricValue, color: (metrics?.unassigned_queue || 0) > 0 ? '#f59e0b' : '#94a3b8' }}>
            {loading ? '…' : metrics?.unassigned_queue ?? 0}
          </span>
          <span style={s.metricSub}>Needs verification / dispatch</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Verified &amp; Pending</span>
          <span style={{ ...s.metricValue, color: '#60a5fa' }}>{loading ? '…' : metrics?.verified ?? 0}</span>
          <span style={s.metricSub}>Ready for officer assignment</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>In Progress</span>
          <span style={{ ...s.metricValue, color: '#38bdf8' }}>{loading ? '…' : metrics?.in_progress ?? 0}</span>
          <span style={s.metricSub}>Active field investigations</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Escalated</span>
          <span style={{ ...s.metricValue, color: '#ef4444' }}>{loading ? '…' : metrics?.escalated ?? 0}</span>
          <span style={s.metricSub}>Priority escalations</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Resolved</span>
          <span style={{ ...s.metricValue, color: '#34d399' }}>{loading ? '…' : metrics?.resolved ?? 0}</span>
          <span style={s.metricSub}>Awaiting citizen review</span>
        </div>

        <div style={{ ...s.metricCard, ...((metrics?.sla_breached || 0) > 0 ? s.metricCardDanger : {}) }}>
          <span style={s.metricLabel}>SLA Breached</span>
          <span style={{ ...s.metricValue, color: (metrics?.sla_breached || 0) > 0 ? '#ef4444' : '#94a3b8' }}>
            {loading ? '…' : metrics?.sla_breached ?? 0}
          </span>
          <span style={s.metricSub}>Past SLA deadline</span>
        </div>
      </div>

      {/* ── Two-Column Operational Layout ──────────────────────────────────── */}
      <div style={s.twoColGrid}>
        {/* Left Column: Unassigned Queue Preview */}
        <div style={s.sectionCard}>
          <div style={s.sectionHeader}>
            <div>
              <h3 style={s.sectionTitle}>📥 Unassigned &amp; Pending Queue</h3>
              <p style={s.sectionSubtitle}>
                Submitted complaints awaiting verification and officer assignment.
              </p>
            </div>
            {onNavigate && (
              <button style={s.actionLink} onClick={() => onNavigate('verification')}>
                Open Dispatch Workspace →
              </button>
            )}
          </div>

          {loading ? (
            <div style={s.loadingBox}>
              <span style={{ fontSize: '1.5rem' }}>🔄</span> Loading unassigned queue…
            </div>
          ) : unassignedQueue.length === 0 ? (
            <div style={s.emptyBox}>
              <span style={{ fontSize: '2rem' }}>✨</span>
              <h4 style={s.emptyTitle}>Queue Is Clear</h4>
              <p style={s.emptyDesc}>All submitted complaints in this department have been dispatched.</p>
            </div>
          ) : (
            <div style={s.queueList}>
              {unassignedQueue.slice(0, 6).map((c) => (
                <div key={c.id} style={s.queueItem}>
                  <div style={s.itemLeft}>
                    <div style={s.itemBadgeRow}>
                      <span style={s.statusBadge(c.status)}>{c.status}</span>
                      <span style={s.priorityBadge(c.priority)}>{c.priority}</span>
                      <span style={s.catTag}>🏷️ {c.category_name || 'Civic'}</span>
                    </div>

                    <h4 style={s.itemTitle}>{c.title}</h4>

                    <div style={s.itemMeta}>
                      <span>Ward: <strong>{c.ward_name || 'Auto'}</strong></span>
                      <span>Citizen: <strong>{c.citizen_name || 'Anonymous'}</strong></span>
                    </div>
                  </div>

                  <div style={s.itemRight}>
                    <button
                      style={s.btnDetails}
                      onClick={() => setInspectingComplaintId(c.id)}
                      aria-label="Inspect details"
                    >
                      🔍
                    </button>

                    {['SUBMITTED', 'AI_PROCESSING', 'VERIFICATION_REQUIRED'].includes(c.status) && (
                      <button
                        style={s.btnVerify}
                        onClick={() => setVerifyingComplaint(c)}
                        aria-label="Verify complaint"
                      >
                        ✅ Verify
                      </button>
                    )}

                    <button
                      style={s.btnAssign}
                      onClick={() => setAssigningComplaint(c)}
                      aria-label="Dispatch officer"
                    >
                      👮 Assign
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Department Officer Workload Roster */}
        <div style={s.sectionCard}>
          <div style={s.sectionHeader}>
            <div>
              <h3 style={s.sectionTitle}>👮 Field Officer Roster</h3>
              <p style={s.sectionSubtitle}>
                Real-time officer availability and active task distribution.
              </p>
            </div>
            {onNavigate && (
              <button style={s.actionLink} onClick={() => onNavigate('officers')}>
                Manage Officers →
              </button>
            )}
          </div>

          {loading ? (
            <div style={s.loadingBox}>
              <span style={{ fontSize: '1.5rem' }}>🔄</span> Loading officer roster…
            </div>
          ) : officers.length === 0 ? (
            <div style={s.emptyBox}>
              <span style={{ fontSize: '2rem' }}>⚠️</span>
              <h4 style={s.emptyTitle}>No Officers Assigned</h4>
              <p style={s.emptyDesc}>No field officers registered under {department?.name || 'this department'}.</p>
            </div>
          ) : (
            <div style={s.rosterList}>
              {officers.map((off) => {
                const isAvail = Boolean(off.is_available);
                return (
                  <div key={off.id} style={s.rosterRow}>
                    <div style={s.rosterLeft}>
                      <div style={s.officerAvatarWrap}>
                        <span>👮</span>
                      </div>
                      <div>
                        <div style={s.officerNameWrap}>
                          <span style={s.officerName}>{off.user_name || 'Officer'}</span>
                          <span style={s.badgePill}>{off.badge_number}</span>
                        </div>
                        <span style={s.officerDesig}>{off.designation || 'Field Inspector'}</span>
                      </div>
                    </div>

                    <div style={s.rosterRight}>
                      <div style={s.workloadChip}>
                        <span style={s.workloadVal}>{off.current_workload ?? off.active_assigned_count ?? 0}</span>
                        <span style={s.workloadLbl}>tasks</span>
                      </div>

                      <div style={isAvail ? s.availDotPill : s.unavailDotPill}>
                        <span style={isAvail ? s.availDot : s.unavailDot} />
                        {isAvail ? 'Available' : 'Unavailable'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Modals ────────────────────────────────────────────────────────── */}

      {/* Verify Modal */}
      {verifyingComplaint && (
        <VerifyComplaintModal
          complaint={verifyingComplaint}
          onClose={() => setVerifyingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" successfully verified.`);
            loadHeadDashboard();
          }}
        />
      )}

      {/* Assign Modal */}
      {assigningComplaint && (
        <AssignOfficerModal
          complaint={assigningComplaint}
          departmentOfficers={officers}
          onClose={() => setAssigningComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" assigned to officer.`);
            loadHeadDashboard();
          }}
        />
      )}

      {/* Escalate Modal */}
      {escalatingComplaint && (
        <EscalateComplaintModal
          complaint={escalatingComplaint}
          onClose={() => setEscalatingComplaint(null)}
          onSuccess={(updated) => {
            setActionSuccessMsg(`Complaint "${updated.title}" escalated.`);
            loadHeadDashboard();
          }}
        />
      )}

      {/* Complaint Inspection Modal */}
      {inspectingComplaintId && (
        <ComplaintDetailsModal
          complaintId={inspectingComplaintId}
          onClose={() => setInspectingComplaintId(null)}
          onRefreshList={loadHeadDashboard}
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
  deptBanner: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '1.5rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '1.25rem',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  },
  deptLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
  },
  deptIconWrap: {
    width: '56px',
    height: '56px',
    borderRadius: '14px',
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    border: '1px solid rgba(99, 102, 241, 0.3)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptIcon: {
    fontSize: '2rem',
  },
  deptNameRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  deptName: {
    margin: 0,
    fontSize: '1.375rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  codeBadge: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    color: '#a5b4fc',
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    fontWeight: 700,
    padding: '0.2rem 0.5rem',
    borderRadius: '6px',
  },
  deptMeta: {
    margin: '0.25rem 0 0',
    fontSize: '0.875rem',
    color: '#94a3b8',
  },
  deptRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
  },
  unassignedPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    color: '#cbd5e1',
    padding: '0.5rem 0.875rem',
    borderRadius: '9999px',
    fontSize: '0.8125rem',
  },
  unassignedPillActive: {
    borderColor: 'rgba(245, 158, 11, 0.4)',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    color: '#f59e0b',
  },
  unassignedIcon: {
    fontSize: '1rem',
  },
  refreshBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    color: '#cbd5e1',
    padding: '0.5rem 0.875rem',
    borderRadius: '8px',
    fontSize: '0.8125rem',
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
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '1rem',
  },
  metricCard: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '12px',
    padding: '1.125rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  metricCardAlert: {
    borderColor: 'rgba(245, 158, 11, 0.4)',
    backgroundColor: 'rgba(245, 158, 11, 0.05)',
  },
  metricCardDanger: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
    backgroundColor: 'rgba(239, 68, 68, 0.05)',
  },
  metricLabel: {
    fontSize: '0.75rem',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: '#94a3b8',
  },
  metricValue: {
    fontSize: '1.75rem',
    fontWeight: 700,
    color: '#f8fafc',
    lineHeight: 1.2,
  },
  metricSub: {
    fontSize: '0.6875rem',
    color: '#64748b',
  },
  twoColGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))',
    gap: '1.5rem',
  },
  sectionCard: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '0.75rem',
    borderBottom: '1px solid #334155',
    paddingBottom: '0.875rem',
  },
  sectionTitle: {
    margin: 0,
    fontSize: '1.0625rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  sectionSubtitle: {
    margin: '0.25rem 0 0',
    fontSize: '0.8125rem',
    color: '#94a3b8',
  },
  actionLink: {
    backgroundColor: 'transparent',
    border: 'none',
    color: '#60a5fa',
    fontSize: '0.8125rem',
    fontWeight: 600,
    cursor: 'pointer',
    padding: '0.25rem 0',
  },
  loadingBox: {
    padding: '2.5rem',
    textAlign: 'center',
    color: '#94a3b8',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
  },
  emptyBox: {
    padding: '2.5rem 1.5rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  emptyTitle: {
    margin: '0.5rem 0 0.25rem',
    fontSize: '1.0625rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  emptyDesc: {
    margin: 0,
    fontSize: '0.8125rem',
    color: '#94a3b8',
  },
  queueList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  queueItem: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '10px',
    padding: '0.875rem 1rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '0.75rem',
  },
  itemLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
    flex: '1',
    minWidth: '220px',
  },
  itemBadgeRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
  },
  statusBadge: (status) => {
    let color = '#94a3b8';
    let bg = 'rgba(148, 163, 184, 0.1)';
    if (status === 'SUBMITTED' || status === 'VERIFICATION_REQUIRED') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.15)'; }
    if (status === 'VERIFIED') { color = '#60a5fa'; bg = 'rgba(59, 130, 246, 0.15)'; }

    return {
      fontSize: '0.625rem',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      padding: '0.1rem 0.4rem',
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
      fontSize: '0.625rem',
      fontWeight: 600,
      padding: '0.1rem 0.35rem',
      borderRadius: '4px',
      backgroundColor: '#1e293b',
      color,
    };
  },
  catTag: {
    fontSize: '0.6875rem',
    color: '#cbd5e1',
  },
  itemTitle: {
    margin: 0,
    fontSize: '0.875rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  itemMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    fontSize: '0.6875rem',
    color: '#94a3b8',
  },
  itemRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
  },
  btnDetails: {
    backgroundColor: 'transparent',
    border: '1px solid #475569',
    color: '#cbd5e1',
    padding: '0.3rem 0.5rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    cursor: 'pointer',
  },
  btnVerify: {
    backgroundColor: '#2563eb',
    border: 'none',
    color: '#ffffff',
    padding: '0.3rem 0.625rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnAssign: {
    backgroundColor: '#059669',
    border: 'none',
    color: '#ffffff',
    padding: '0.3rem 0.625rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  rosterList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.625rem',
  },
  rosterRow: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '10px',
    padding: '0.75rem 1rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rosterLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  officerAvatarWrap: {
    width: '36px',
    height: '36px',
    borderRadius: '8px',
    backgroundColor: '#1e293b',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.25rem',
  },
  officerNameWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  officerName: {
    fontSize: '0.875rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  badgePill: {
    backgroundColor: '#1e293b',
    padding: '0.1rem 0.35rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.6875rem',
    color: '#94a3b8',
  },
  officerDesig: {
    fontSize: '0.6875rem',
    color: '#64748b',
    display: 'block',
  },
  rosterRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  workloadChip: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '0.25rem',
    padding: '0.2rem 0.5rem',
    backgroundColor: '#1e293b',
    borderRadius: '6px',
    border: '1px solid #334155',
  },
  workloadVal: {
    fontSize: '0.8125rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  workloadLbl: {
    fontSize: '0.625rem',
    color: '#64748b',
  },
  availDotPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.6875rem',
    fontWeight: 600,
    color: '#34d399',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    padding: '0.2rem 0.5rem',
    borderRadius: '9999px',
  },
  unavailDotPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.6875rem',
    fontWeight: 600,
    color: '#f87171',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: '0.2rem 0.5rem',
    borderRadius: '9999px',
  },
  availDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#10b981',
  },
  unavailDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#ef4444',
  },
};
