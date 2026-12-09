/**
 * SahyogCity Frontend — Citizen Dashboard (Phase 12D)
 *
 * Real citizen home screen connected to live backend APIs:
 * - Greeting with citizen's authenticated profile from AuthContext
 * - Live complaint statistics from GET /api/v1/complaints/stats
 * - Recent complaints activity from GET /api/v1/complaints?limit=5
 * - Primary "Report an Issue" call-to-action
 * - Quick shortcuts to Explore Map, My Complaints, and Messages
 * - Clean Loading, Empty, and Error states
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function CitizenDashboard({ onNavigate, onSelectComplaint }) {
  const { user, token } = useAuth();
  const [stats, setStats] = useState(null);
  const [recentComplaints, setRecentComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch stats and recent complaints
  async function loadDashboardData() {
    setLoading(true);
    setError(null);
    try {
      const headers = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      // 1. Fetch Citizen Stats
      const statsRes = await fetch(`${API_BASE_URL}/complaints/stats`, { headers });
      const statsJson = await statsRes.json();
      if (!statsRes.ok) {
        throw new Error(statsJson.message || 'Failed to fetch complaint statistics.');
      }
      setStats(statsJson.data?.stats || null);

      // 2. Fetch Recent Complaints
      const compRes = await fetch(`${API_BASE_URL}/complaints?limit=5`, { headers });
      const compJson = await compRes.json();
      if (!compRes.ok) {
        throw new Error(compJson.message || 'Failed to fetch recent complaints.');
      }
      setRecentComplaints(compJson.data?.complaints || []);
    } catch (err) {
      console.error('[CitizenDashboard] Load failed:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboardData();
  }, [token]);

  const displayName = user?.name || user?.email?.split('@')[0] || 'Citizen';

  return (
    <div style={styles.container}>
      {/* ── Welcome Hero Banner ────────────────────────────────── */}
      <section style={styles.heroCard}>
        <div style={styles.heroContent}>
          <div style={styles.heroBadge}>🏛️ SahyogCity Citizen Portal</div>
          <h2 style={styles.heroTitle}>Welcome back, {displayName}!</h2>
          <p style={styles.heroSubtitle}>
            Report local civic concerns, track municipal resolution progress, and help build a cleaner, smarter city.
          </p>
        </div>
        <div style={styles.heroAction}>
          <button
            style={styles.primaryReportBtn}
            onClick={() => onNavigate && onNavigate('report')}
            aria-label="Report a new civic issue"
          >
            📢 Report New Issue
          </button>
        </div>
      </section>

      {/* ── Error Banner ────────────────────────────────────────── */}
      {error && (
        <div style={styles.errorCard}>
          <div>
            <strong>Unable to load dashboard data:</strong> {error}
          </div>
          <button style={styles.retryBtn} onClick={loadDashboardData}>
            🔄 Retry
          </button>
        </div>
      )}

      {/* ── Summary Statistics Cards ────────────────────────────── */}
      <section style={styles.statsSection}>
        <div style={styles.statsGrid}>
          {/* Card 1: Total */}
          <div style={styles.statCard}>
            <div style={styles.statHeader}>
              <span style={styles.statIcon}>📋</span>
              <span style={styles.statLabel}>Total Reported</span>
            </div>
            <div style={styles.statValue}>{loading ? '…' : stats?.total ?? 0}</div>
            <div style={styles.statMuted}>All civic issues submitted by you</div>
          </div>

          {/* Card 2: Active */}
          <div style={styles.statCard}>
            <div style={styles.statHeader}>
              <span style={styles.statIcon}>⚡</span>
              <span style={styles.statLabel}>Under Action</span>
            </div>
            <div style={{ ...styles.statValue, color: '#38bdf8' }}>
              {loading ? '…' : stats?.active ?? 0}
            </div>
            <div style={styles.statMuted}>Verified, assigned, or in progress</div>
          </div>

          {/* Card 3: Resolved */}
          <div style={styles.statCard}>
            <div style={styles.statHeader}>
              <span style={styles.statIcon}>✅</span>
              <span style={styles.statLabel}>Resolved</span>
            </div>
            <div style={{ ...styles.statValue, color: '#4ade80' }}>
              {loading ? '…' : stats?.resolved ?? 0}
            </div>
            <div style={styles.statMuted}>Work completed by field officers</div>
          </div>

          {/* Card 4: Closed */}
          <div style={styles.statCard}>
            <div style={styles.statHeader}>
              <span style={styles.statIcon}>🎉</span>
              <span style={styles.statLabel}>Closed</span>
            </div>
            <div style={{ ...styles.statValue, color: '#94a3b8' }}>
              {loading ? '…' : stats?.closed ?? 0}
            </div>
            <div style={styles.statMuted}>Reviewed &amp; accepted by you</div>
          </div>
        </div>
      </section>

      {/* ── Quick Shortcuts ────────────────────────────────────── */}
      <section style={styles.shortcutsSection}>
        <div style={styles.shortcutsGrid}>
          <button
            style={styles.shortcutCard}
            onClick={() => onNavigate && onNavigate('report')}
          >
            <span style={styles.shortcutIcon}>📝</span>
            <div>
              <div style={styles.shortcutTitle}>File a Complaint</div>
              <div style={styles.shortcutDesc}>Describe problem, pin location, attach media</div>
            </div>
          </button>

          <button
            style={styles.shortcutCard}
            onClick={() => onNavigate && onNavigate('map')}
          >
            <span style={styles.shortcutIcon}>🗺️</span>
            <div>
              <div style={styles.shortcutTitle}>Explore Civic Map</div>
              <div style={styles.shortcutDesc}>View nearby public reports &amp; ward issues</div>
            </div>
          </button>

          <button
            style={styles.shortcutCard}
            onClick={() => onNavigate && onNavigate('my-complaints')}
          >
            <span style={styles.shortcutIcon}>📁</span>
            <div>
              <div style={styles.shortcutTitle}>Track My Complaints</div>
              <div style={styles.shortcutDesc}>Full history, status timeline &amp; officer notes</div>
            </div>
          </button>
        </div>
      </section>

      {/* ── Recent Complaints Section ──────────────────────────── */}
      <section style={styles.recentSection}>
        <div style={styles.sectionHeader}>
          <div>
            <h3 style={styles.sectionTitle}>Recent Activity</h3>
            <p style={styles.sectionSubtitle}>Your latest submitted issues and their current progress</p>
          </div>
          {recentComplaints.length > 0 && (
            <button
              style={styles.viewAllBtn}
              onClick={() => onNavigate && onNavigate('my-complaints')}
            >
              View All Complaints ({stats?.total || recentComplaints.length}) →
            </button>
          )}
        </div>

        {loading ? (
          <div style={styles.loadingBox}>
            <span style={styles.loadingSpinner}>🔄</span>
            <span>Loading recent activity…</span>
          </div>
        ) : recentComplaints.length === 0 ? (
          <div style={styles.emptyCard}>
            <span style={styles.emptyIcon}>📭</span>
            <h4 style={styles.emptyTitle}>You haven't reported any civic issues yet</h4>
            <p style={styles.emptyDesc}>
              Spot an overflowing garbage bin, a broken street light, or a drainage blockage? Submit your report now to notify municipal authorities.
            </p>
            <button
              style={styles.primaryReportBtn}
              onClick={() => onNavigate && onNavigate('report')}
            >
              📢 Report Your First Issue
            </button>
          </div>
        ) : (
          <div style={styles.complaintList}>
            {recentComplaints.map((comp) => (
              <div key={comp.id} style={styles.complaintCard}>
                <div style={styles.cardTopRow}>
                  <div style={styles.cardCategoryBadge}>
                    🏷️ {comp.category_name || 'General Civic Issue'}
                  </div>
                  <span style={styles.statusBadge(comp.status)}>{formatStatusLabel(comp.status)}</span>
                </div>

                <h4 style={styles.complaintTitle}>{comp.title}</h4>
                <p style={styles.complaintDesc}>
                  {comp.description.length > 130
                    ? `${comp.description.slice(0, 130)}…`
                    : comp.description}
                </p>

                <div style={styles.cardFooter}>
                  <div style={styles.metaInfo}>
                    {comp.ward_name && (
                      <span style={styles.metaItem}>📍 {comp.ward_name}</span>
                    )}
                    {comp.created_at && (
                      <span style={styles.metaItem}>
                        🕒 {new Date(comp.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    )}
                  </div>

                  <button
                    style={styles.viewDetailsBtn}
                    onClick={() => {
                      if (onSelectComplaint) {
                        onSelectComplaint(comp.id);
                      } else if (onNavigate) {
                        onNavigate('my-complaints');
                      }
                    }}
                    aria-label={`View details for complaint ${comp.title}`}
                  >
                    View Details →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ─── Status Badge Styler & Citizen-Friendly Labels ─────────────────────────────
function formatStatusLabel(status) {
  const labels = {
    DRAFT: 'Draft',
    SUBMITTED: 'Submitted',
    AI_PROCESSING: 'AI Review in Progress',
    VERIFICATION_REQUIRED: 'Pending Authority Verification',
    VERIFIED: 'Verified by Authority',
    ASSIGNED: 'Officer Assigned',
    IN_PROGRESS: 'Work In Progress',
    RESOLVED: 'Resolved (Needs Review)',
    CITIZEN_REVIEW: 'Citizen Review Requested',
    CLOSED: 'Resolved & Closed',
    REOPENED: 'Reopened by Citizen',
    ESCALATED: 'Escalated',
  };
  return labels[status] || status;
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5rem',
    maxWidth: '1100px',
    margin: '0 auto',
  },
  heroCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    border: '1px solid #334155',
    borderRadius: '1rem',
    padding: '1.75rem 2rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1.25rem',
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
  },
  heroContent: {
    flex: 1,
    minWidth: '260px',
  },
  heroBadge: {
    display: 'inline-block',
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#38bdf8',
    background: '#0369a120',
    border: '1px solid #0284c740',
    padding: '0.2rem 0.6rem',
    borderRadius: '9999px',
    marginBottom: '0.5rem',
    letterSpacing: '0.04em',
  },
  heroTitle: {
    fontSize: '1.5rem',
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 0.4rem 0',
    letterSpacing: '-0.02em',
  },
  heroSubtitle: {
    fontSize: '0.9rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.5,
    maxWidth: '560px',
  },
  heroAction: {
    flexShrink: 0,
  },
  primaryReportBtn: {
    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.75rem 1.4rem',
    fontSize: '0.925rem',
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 4px 10px rgba(37, 99, 235, 0.3)',
    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
  },
  errorCard: {
    background: '#450a0a',
    border: '1px solid #7f1d1d',
    color: '#fca5a5',
    padding: '0.85rem 1.25rem',
    borderRadius: '0.5rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '1rem',
    fontSize: '0.875rem',
  },
  retryBtn: {
    background: '#7f1d1d',
    color: '#fef2f2',
    border: 'none',
    padding: '0.35rem 0.75rem',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  statsSection: {},
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '1rem',
  },
  statCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem',
  },
  statHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  statIcon: {
    fontSize: '1.1rem',
  },
  statLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  statValue: {
    fontSize: '1.85rem',
    fontWeight: 800,
    color: '#f8fafc',
    letterSpacing: '-0.02em',
  },
  statMuted: {
    fontSize: '0.75rem',
    color: '#64748b',
    lineHeight: 1.3,
  },
  shortcutsSection: {},
  shortcutsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: '1rem',
  },
  shortcutCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1rem 1.25rem',
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'border-color 0.15s, background 0.15s',
  },
  shortcutIcon: {
    fontSize: '1.75rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    width: '48px',
    height: '48px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  shortcutTitle: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#f1f5f9',
    marginBottom: '0.15rem',
  },
  shortcutDesc: {
    fontSize: '0.775rem',
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  recentSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  sectionTitle: {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  sectionSubtitle: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    margin: '0.2rem 0 0 0',
  },
  viewAllBtn: {
    background: 'transparent',
    color: '#38bdf8',
    border: 'none',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
    padding: '0.2rem 0.4rem',
  },
  loadingBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.75rem',
    padding: '3rem',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    color: '#94a3b8',
    fontSize: '0.9rem',
  },
  loadingSpinner: {
    fontSize: '1.25rem',
  },
  emptyCard: {
    background: '#1e293b',
    border: '1px dashed #334155',
    borderRadius: '0.75rem',
    padding: '3rem 2rem',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: '0.75rem',
  },
  emptyIcon: {
    fontSize: '2.5rem',
  },
  emptyTitle: {
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  emptyDesc: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    maxWidth: '460px',
    lineHeight: 1.5,
    margin: 0,
  },
  complaintList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  complaintCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.15rem 1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    transition: 'border-color 0.15s',
  },
  cardTopRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  cardCategoryBadge: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  statusBadge: (status) => {
    let bg = '#1e293b';
    let text = '#cbd5e1';
    let border = '#334155';

    if (status === 'RESOLVED' || status === 'CITIZEN_REVIEW') {
      bg = '#064e3b';
      text = '#a7f3d0';
      border = '#047857';
    } else if (status === 'CLOSED') {
      bg = '#14532d';
      text = '#86efac';
      border = '#15803d';
    } else if (status === 'IN_PROGRESS' || status === 'ASSIGNED') {
      bg = '#1e3a8a';
      text = '#bfdbfe';
      border = '#2563eb';
    } else if (status === 'REOPENED' || status === 'ESCALATED') {
      bg = '#450a0a';
      text = '#fca5a5';
      border = '#dc2626';
    } else if (status === 'SUBMITTED' || status === 'AI_PROCESSING' || status === 'VERIFICATION_REQUIRED') {
      bg = '#451a03';
      text = '#fde68a';
      border = '#d97706';
    }

    return {
      display: 'inline-block',
      padding: '0.2rem 0.55rem',
      borderRadius: '9999px',
      fontSize: '0.725rem',
      fontWeight: 700,
      background: bg,
      color: text,
      border: `1px solid ${border}`,
    };
  },
  complaintTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  complaintDesc: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    lineHeight: 1.5,
    margin: 0,
  },
  cardFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
    marginTop: '0.25rem',
    paddingTop: '0.5rem',
    borderTop: '1px solid #1e293b',
  },
  metaInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.85rem',
    flexWrap: 'wrap',
  },
  metaItem: {
    fontSize: '0.75rem',
    color: '#64748b',
  },
  viewDetailsBtn: {
    background: '#0f172a',
    color: '#38bdf8',
    border: '1px solid #334155',
    padding: '0.35rem 0.75rem',
    borderRadius: '0.375rem',
    fontSize: '0.775rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
};
