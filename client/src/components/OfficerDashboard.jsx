/**
 * SahyogCity Frontend — Field Officer Dashboard (Phase 12E)
 *
 * Real supervisory & operational home screen for Field Officers:
 * - Real officer profile info (Badge, Department, Designation, Availability, Workload)
 * - Real KPI aggregations (Total, Pending, In Progress, Escalated, Resolved, Closed, SLA Breached)
 * - Priority & urgent active assignments preview
 * - Direct triggers to Start Work, Resolve Issue, Escalate, and Inspect Details
 * - Reuses ComplaintDetailsModal, OfficerResolutionModal, and EscalateComplaintModal
 *
 * Backed by GET /api/v1/complaints/authority/officer-dashboard
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import OfficerResolutionModal from './OfficerResolutionModal';
import EscalateComplaintModal from './EscalateComplaintModal';
import ComplaintDetailsModal from './ComplaintDetailsModal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

// SLA helper
function getSlaBadge(slaDeadline, isBreached) {
  if (isBreached || (slaDeadline && new Date(slaDeadline).getTime() < Date.now())) {
    return { text: '⚠️ SLA Breached', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.4)' };
  }
  if (!slaDeadline) {
    return { text: 'Standard SLA', color: '#94a3b8', bg: '#1e293b', border: '#334155' };
  }

  const diffMs = new Date(slaDeadline).getTime() - Date.now();
  const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (diffHrs < 12) {
    return { text: `⏱️ ${diffHrs}h ${diffMins}m left`, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.4)' };
  }

  return { text: `⏱️ ${diffHrs}h left`, color: '#34d399', bg: 'rgba(52, 211, 153, 0.1)', border: 'rgba(52, 211, 153, 0.3)' };
}

export default function OfficerDashboard({ onNavigate, onSelectComplaint }) {
  const { token, user } = useAuth();

  const [officerProfile, setOfficerProfile] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [activeComplaints, setActiveComplaints] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState(null);

  // Modals
  const [resolvingComplaint, setResolvingComplaint] = useState(null);
  const [escalatingComplaint, setEscalatingComplaint] = useState(null);
  const [inspectingComplaintId, setInspectingComplaintId] = useState(null);
  const [startingProgressId, setStartingProgressId] = useState(null);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE_URL}/complaints/authority/officer-dashboard`, { headers });
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.message || 'Failed to load officer dashboard.');
      }

      const data = json.data || {};
      setOfficerProfile(data.officer || null);
      setMetrics(data.metrics || null);
      setActiveComplaints(data.activeComplaints || []);
    } catch (err) {
      console.error('[OfficerDashboard] Error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Action: Start Progress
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
        body: JSON.stringify({ remarks: 'Work started from officer dashboard.' }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Failed to start progress.');
      }

      setActionSuccessMsg(`Work commenced on "${complaint.title}". Status -> IN_PROGRESS.`);
      loadDashboardData();
    } catch (err) {
      console.error('[OfficerDashboard] Start progress error:', err.message);
      setError(err.message);
    } finally {
      setStartingProgressId(null);
    }
  }

  return (
    <div style={s.container}>
      {/* ── Officer Profile Header ────────────────────────────────────────── */}
      <div style={s.profileCard}>
        <div style={s.profileLeft}>
          <div style={s.avatarWrap}>
            <span style={s.avatarIcon}>👮</span>
          </div>
          <div>
            <div style={s.nameRow}>
              <h2 style={s.officerName}>{officerProfile?.user_name || user?.name || 'Field Officer'}</h2>
              <span style={s.badgePill}>{officerProfile?.badge_number || 'OFFICER'}</span>
            </div>
            <p style={s.officerMeta}>
              <strong>{officerProfile?.designation || 'Field Inspector'}</strong> • {officerProfile?.department_name || 'Municipal Operations'}
            </p>
          </div>
        </div>

        <div style={s.profileRight}>
          {/* Availability Status */}
          <div style={officerProfile?.is_available ? s.availBadge : s.unavailBadge}>
            <span style={officerProfile?.is_available ? s.availDot : s.unavailDot} />
            {officerProfile?.is_available ? 'On Duty / Available' : 'On Leave / Unavailable'}
          </div>

          {/* Current Workload */}
          <div style={s.workloadBox}>
            <span style={s.workloadNum}>{officerProfile?.current_workload ?? activeComplaints.length}</span>
            <span style={s.workloadLbl}>Active Workload</span>
          </div>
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
          <span style={s.metricLabel}>Total Assigned</span>
          <span style={s.metricValue}>{loading ? '…' : metrics?.total_assigned ?? 0}</span>
          <span style={s.metricSub}>Lifetime assignments</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Pending Action</span>
          <span style={{ ...s.metricValue, color: '#60a5fa' }}>{loading ? '…' : metrics?.pending ?? 0}</span>
          <span style={s.metricSub}>Assigned &amp; Reopened</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>In Progress</span>
          <span style={{ ...s.metricValue, color: '#f59e0b' }}>{loading ? '…' : metrics?.in_progress ?? 0}</span>
          <span style={s.metricSub}>Active field tasks</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Escalated</span>
          <span style={{ ...s.metricValue, color: '#ef4444' }}>{loading ? '…' : metrics?.escalated ?? 0}</span>
          <span style={s.metricSub}>Supervisory priority</span>
        </div>

        <div style={s.metricCard}>
          <span style={s.metricLabel}>Resolved</span>
          <span style={{ ...s.metricValue, color: '#34d399' }}>{loading ? '…' : metrics?.resolved ?? 0}</span>
          <span style={s.metricSub}>Awaiting citizen review</span>
        </div>

        {/* SLA Breached Alert Card */}
        <div
          style={{
            ...s.metricCard,
            ...((metrics?.sla_breached || 0) > 0 ? s.metricCardAlert : {}),
          }}
        >
          <span style={s.metricLabel}>SLA Breached</span>
          <span
            style={{
              ...s.metricValue,
              color: (metrics?.sla_breached || 0) > 0 ? '#ef4444' : '#94a3b8',
            }}
          >
            {loading ? '…' : metrics?.sla_breached ?? 0}
          </span>
          <span style={s.metricSub}>
            {(metrics?.sla_breached || 0) > 0 ? '⚠️ Immediate action needed' : 'All within deadline'}
          </span>
        </div>
      </div>

      {/* ── Urgent Tasks & Work Queue Preview ──────────────────────────────── */}
      <div style={s.tasksSection}>
        <div style={s.tasksHeader}>
          <div>
            <h3 style={s.sectionTitle}>⚡ Urgent &amp; Priority Tasks</h3>
            <p style={s.sectionSubtitle}>
              Top active assignments sorted by escalation priority and SLA resolution deadlines.
            </p>
          </div>
          {onNavigate && (
            <button style={s.viewAllBtn} onClick={() => onNavigate('assigned')}>
              View Full Work Queue →
            </button>
          )}
        </div>

        {loading ? (
          <div style={s.loadingBox}>
            <span style={{ fontSize: '1.5rem' }}>🔄</span> Loading urgent tasks…
          </div>
        ) : activeComplaints.length === 0 ? (
          <div style={s.emptyBox}>
            <span style={{ fontSize: '2.5rem' }}>🎉</span>
            <h4 style={s.emptyTitle}>All Caught Up!</h4>
            <p style={s.emptyDesc}>No active tasks requiring immediate field action right now.</p>
          </div>
        ) : (
          <div style={s.taskList}>
            {activeComplaints.map((c) => {
              const slaBadge = getSlaBadge(c.sla_deadline, c.is_sla_breached);
              const isAssigned = c.status === 'ASSIGNED' || c.status === 'REOPENED';
              const isInProgress = c.status === 'IN_PROGRESS' || c.status === 'ESCALATED';
              const isStarting = startingProgressId === c.id;

              return (
                <div key={c.id} style={s.taskRow}>
                  {/* Left Column: Title, Category, Location */}
                  <div style={s.taskLeft}>
                    <div style={s.taskBadgeRow}>
                      <span style={s.statusBadge(c.status)}>{c.status}</span>
                      <span style={s.priorityBadge(c.priority)}>{c.priority}</span>
                      <span style={s.categoryTag}>🏷️ {c.category_name || 'Civic'}</span>
                      <span
                        style={{
                          ...s.slaTag,
                          color: slaBadge.color,
                          backgroundColor: slaBadge.bg,
                          borderColor: slaBadge.border,
                        }}
                      >
                        {slaBadge.text}
                      </span>
                    </div>

                    <h4 style={s.taskTitle}>{c.title}</h4>

                    <div style={s.taskMeta}>
                      <span>Ward: <strong>{c.ward_name || 'Assigned'}</strong></span>
                      <span>Citizen: <strong>{c.citizen_name || 'Anonymous'}</strong></span>
                      {c.address && <span>📍 {c.address}</span>}
                    </div>
                  </div>

                  {/* Right Column: Immediate Action Triggers */}
                  <div style={s.taskRight}>
                    <button
                      style={s.btnDetails}
                      onClick={() => {
                        if (onSelectComplaint) onSelectComplaint(c.id);
                        setInspectingComplaintId(c.id);
                      }}
                      aria-label="Inspect details"
                    >
                      🔍 Details
                    </button>

                    <button
                      style={s.btnEscalate}
                      onClick={() => setEscalatingComplaint(c)}
                      aria-label="Escalate task"
                    >
                      ⚠️ Escalate
                    </button>

                    {isAssigned && (
                      <button
                        style={s.btnStart}
                        onClick={() => handleStartProgress(c)}
                        disabled={isStarting}
                        aria-label="Start work"
                      >
                        {isStarting ? 'Starting…' : '▶ Start Work'}
                      </button>
                    )}

                    {isInProgress && (
                      <button
                        style={s.btnResolve}
                        onClick={() => setResolvingComplaint(c)}
                        aria-label="Resolve task"
                      >
                        ✓ Resolve
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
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
            setActionSuccessMsg(`Complaint "${updated.title}" resolved! Workload counter updated.`);
            loadDashboardData();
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
            loadDashboardData();
          }}
        />
      )}

      {/* Complaint Inspection Modal */}
      {inspectingComplaintId && (
        <ComplaintDetailsModal
          complaintId={inspectingComplaintId}
          onClose={() => setInspectingComplaintId(null)}
          onRefreshList={loadDashboardData}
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
  profileCard: {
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
  profileLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
  },
  avatarWrap: {
    width: '56px',
    height: '56px',
    borderRadius: '14px',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    border: '1px solid rgba(59, 130, 246, 0.3)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarIcon: {
    fontSize: '2rem',
  },
  nameRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  officerName: {
    margin: 0,
    fontSize: '1.375rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  badgePill: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    color: '#60a5fa',
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    fontWeight: 600,
    padding: '0.2rem 0.5rem',
    borderRadius: '6px',
  },
  officerMeta: {
    margin: '0.25rem 0 0',
    fontSize: '0.875rem',
    color: '#94a3b8',
  },
  profileRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
  },
  availBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.8125rem',
    fontWeight: 600,
    color: '#34d399',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    border: '1px solid rgba(16, 185, 129, 0.3)',
    padding: '0.375rem 0.75rem',
    borderRadius: '9999px',
  },
  unavailBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.8125rem',
    fontWeight: 600,
    color: '#f87171',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    padding: '0.375rem 0.75rem',
    borderRadius: '9999px',
  },
  availDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#10b981',
  },
  unavailDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#ef4444',
  },
  workloadBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '0.5rem 0.875rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '10px',
  },
  workloadNum: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    lineHeight: 1,
  },
  workloadLbl: {
    fontSize: '0.6875rem',
    color: '#64748b',
    textTransform: 'uppercase',
    marginTop: '0.125rem',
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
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
    borderColor: 'rgba(239, 68, 68, 0.5)',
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
  tasksSection: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  tasksHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  sectionTitle: {
    margin: 0,
    fontSize: '1.125rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  sectionSubtitle: {
    margin: '0.25rem 0 0',
    fontSize: '0.8125rem',
    color: '#94a3b8',
  },
  viewAllBtn: {
    backgroundColor: 'transparent',
    border: '1px solid #3b82f6',
    color: '#60a5fa',
    padding: '0.375rem 0.875rem',
    borderRadius: '6px',
    fontSize: '0.8125rem',
    fontWeight: 600,
    cursor: 'pointer',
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
    fontSize: '1.125rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  emptyDesc: {
    margin: 0,
    fontSize: '0.875rem',
    color: '#94a3b8',
  },
  taskList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.875rem',
  },
  taskRow: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '10px',
    padding: '1rem 1.25rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  taskLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.375rem',
    flex: '1',
    minWidth: '260px',
  },
  taskBadgeRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  statusBadge: (status) => {
    let color = '#94a3b8';
    let bg = 'rgba(148, 163, 184, 0.1)';
    if (status === 'ASSIGNED') { color = '#60a5fa'; bg = 'rgba(59, 130, 246, 0.15)'; }
    if (status === 'IN_PROGRESS') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.15)'; }
    if (status === 'ESCALATED') { color = '#ef4444'; bg = 'rgba(239, 68, 68, 0.15)'; }
    if (status === 'REOPENED') { color = '#a855f7'; bg = 'rgba(168, 85, 247, 0.15)'; }
    if (status === 'RESOLVED') { color = '#34d399'; bg = 'rgba(52, 211, 153, 0.15)'; }

    return {
      fontSize: '0.625rem',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      padding: '0.125rem 0.5rem',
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
      padding: '0.125rem 0.375rem',
      borderRadius: '4px',
      backgroundColor: '#1e293b',
      color,
    };
  },
  categoryTag: {
    fontSize: '0.6875rem',
    color: '#cbd5e1',
  },
  slaTag: {
    fontSize: '0.6875rem',
    fontWeight: 600,
    padding: '0.125rem 0.5rem',
    borderRadius: '9999px',
    border: '1px solid transparent',
  },
  taskTitle: {
    margin: 0,
    fontSize: '0.9375rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  taskMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.875rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  taskRight: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  btnDetails: {
    backgroundColor: 'transparent',
    border: '1px solid #475569',
    color: '#cbd5e1',
    padding: '0.375rem 0.625rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  btnEscalate: {
    backgroundColor: 'transparent',
    border: '1px solid rgba(239, 68, 68, 0.4)',
    color: '#f87171',
    padding: '0.375rem 0.625rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  btnStart: {
    backgroundColor: '#2563eb',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnResolve: {
    backgroundColor: '#059669',
    border: 'none',
    color: '#ffffff',
    padding: '0.375rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
