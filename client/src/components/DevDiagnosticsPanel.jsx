/**
 * SahyogCity Frontend — Developer & Demo Diagnostics Panel (Phase 12C)
 *
 * ADMIN-ONLY panel. Accessible via the Admin sidebar under the "Developer" section.
 *
 * Contains relocated development/testing tools:
 *   - System Health Monitor (was in App.jsx)
 *   - Realtime Socket.IO Status Indicator (was in main navigation)
 *
 * VISIBILITY:
 *   - Citizen:         NEVER shown
 *   - Field Officer:   NEVER shown
 *   - Department Head: NEVER shown
 *   - Admin:           Accessible via sidebar Developer section
 *
 * This panel does NOT expose JWT tokens, database credentials, or internal secrets.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import RealtimeStatusIndicator from './RealtimeStatusIndicator';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/* ── Service Health ──────────────────────────────────────────────────────── */
function StatusDot({ label, status }) {
  const isOk =
    status === true ||
    status === 'ok' ||
    status === 'PONG' ||
    (typeof status === 'string' && status.toLowerCase().includes('exists'));
  const isLoading = status === null || status === undefined;

  const color = isLoading ? '#64748b' : isOk ? '#22c55e' : '#ef4444';
  const text = isLoading ? 'Checking…' : isOk ? 'OK' : 'Unavailable';

  return (
    <div style={s.statusRow}>
      <span style={{ ...s.statusDot, background: color }} aria-hidden="true" />
      <span style={s.statusLabel}>{label}</span>
      <span style={{ ...s.statusText, color }}>{text}</span>
    </div>
  );
}

function HealthMonitor() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);

  async function fetchHealth() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/health`);
      const data = await res.json();
      setHealth(data);
      setLastChecked(new Date().toLocaleTimeString());
    } catch (err) {
      setError(`Cannot reach backend: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  const overallOk = health?.status === 'ok';

  return (
    <div style={s.section}>
      <div style={s.sectionHeader}>
        <h3 style={s.sectionTitle}>🩺 Service Health</h3>
        <div style={s.sectionActions}>
          {lastChecked && <span style={s.lastChecked}>Checked {lastChecked}</span>}
          <button style={s.refreshBtn} onClick={fetchHealth} disabled={loading} aria-label="Refresh service health">
            {loading ? 'Checking…' : 'Refresh'}
          </button>
        </div>
      </div>

      {loading && !health && <p style={s.muted}>Checking services…</p>}
      {error && <p style={s.errorText}>{error}</p>}

      {health && (
        <>
          <div style={overallOk ? s.overallBadgeOk : s.overallBadgeWarn}>
            {overallOk ? '✅ All services OK' : '⚠️ Some services unavailable'}
          </div>
          <div style={s.serviceList}>
            <StatusDot label="Backend / Express" status={true} />
            <StatusDot
              label="PostgreSQL + PostGIS"
              status={
                health.services?.database?.connected
                  ? health.services.database.postgisVersion || true
                  : false
              }
            />
            <StatusDot
              label="Redis"
              status={health.services?.redis?.connected ? health.services.redis.ping : false}
            />
            <StatusDot label="MinIO" status={health.services?.minio?.connected} />
            <StatusDot label="AI Service (FastAPI)" status={health.services?.aiService?.reachable} />
          </div>
          {health.services?.database?.postgisVersion && (
            <p style={s.detail}>
              PostGIS: <code style={s.code}>{health.services.database.postgisVersion}</code>
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ── RealtimeStatus Section ──────────────────────────────────────────────── */
function RealtimeSection() {
  return (
    <div style={s.section}>
      <h3 style={s.sectionTitle}>📡 Socket.IO Realtime Status</h3>
      <p style={s.sectionDesc}>
        Diagnostic tool for inspecting real-time WebSocket connections and room membership.
      </p>
      <RealtimeStatusIndicator />
    </div>
  );
}

/* ── Main Panel ──────────────────────────────────────────────────────────── */
export default function DevDiagnosticsPanel() {
  const { isAdmin } = useAuth();

  if (!isAdmin) {
    return (
      <div style={s.accessDenied}>
        <span style={s.accessDeniedIcon}>🔒</span>
        <h3 style={s.accessDeniedTitle}>Administrator Access Required</h3>
        <p style={s.accessDeniedText}>
          Developer diagnostics are only available to System Administrators.
        </p>
      </div>
    );
  }

  return (
    <div style={s.root}>
      {/* Warning banner */}
      <div style={s.devBanner}>
        <span style={s.devBannerIcon}>🔧</span>
        <div>
          <strong style={s.devBannerTitle}>Developer &amp; Demo Diagnostics</strong>
          <p style={s.devBannerText}>
            This panel contains development and demonstration tools. Not part of the production user experience.
            System Administrators only.
          </p>
        </div>
      </div>

      {/* Sections */}
      <div style={s.sectionsContainer}>
        <HealthMonitor />
        <RealtimeSection />
      </div>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  devBanner: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.75rem',
    background: '#451a0330',
    border: '1px solid #78350f',
    borderRadius: '0.65rem',
    padding: '0.875rem 1rem',
  },
  devBannerIcon: {
    fontSize: '1.25rem',
    flexShrink: 0,
    marginTop: '0.1rem',
  },
  devBannerTitle: {
    fontSize: '0.875rem',
    fontWeight: 700,
    color: '#fbbf24',
    display: 'block',
    marginBottom: '0.25rem',
  },
  devBannerText: {
    fontSize: '0.8rem',
    margin: 0,
    lineHeight: 1.5,
    color: '#fde68a',
  },
  sectionsContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  section: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    padding: '1.25rem',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.5rem',
    marginBottom: '0.75rem',
  },
  sectionTitle: {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  sectionActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  sectionDesc: {
    fontSize: '0.8rem',
    color: '#64748b',
    margin: '0 0 0.75rem 0',
    lineHeight: 1.5,
  },
  lastChecked: {
    fontSize: '0.75rem',
    color: '#475569',
  },
  refreshBtn: {
    background: '#1d4ed8',
    color: '#fff',
    border: 'none',
    padding: '0.3rem 0.65rem',
    borderRadius: '0.375rem',
    cursor: 'pointer',
    fontSize: '0.775rem',
    fontWeight: 600,
  },
  muted: { color: '#64748b', fontSize: '0.85rem', margin: 0 },
  errorText: { color: '#fca5a5', fontSize: '0.8rem', margin: '0.5rem 0 0 0' },
  detail: { color: '#94a3b8', fontSize: '0.8rem', marginTop: '0.5rem', marginBottom: 0 },
  code: { fontFamily: 'monospace', background: '#0f172a', padding: '0.1rem 0.3rem', borderRadius: '3px', color: '#7dd3fc' },
  overallBadgeOk: {
    display: 'inline-block',
    padding: '0.3rem 0.75rem',
    borderRadius: '0.375rem',
    background: '#14532d',
    color: '#86efac',
    fontSize: '0.8rem',
    fontWeight: 600,
    marginBottom: '0.75rem',
  },
  overallBadgeWarn: {
    display: 'inline-block',
    padding: '0.3rem 0.75rem',
    borderRadius: '0.375rem',
    background: '#431407',
    color: '#fed7aa',
    fontSize: '0.8rem',
    fontWeight: 600,
    marginBottom: '0.75rem',
  },
  serviceList: { display: 'flex', flexDirection: 'column', gap: '0.35rem' },
  statusRow: { display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.3rem 0', borderBottom: '1px solid #0f172a' },
  statusDot: { width: '9px', height: '9px', borderRadius: '50%', flexShrink: 0 },
  statusLabel: { flex: 1, fontSize: '0.85rem', color: '#cbd5e1' },
  statusText: { fontSize: '0.8rem', fontWeight: 600 },
  accessDenied: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: '0.75rem', padding: '3rem 2rem', textAlign: 'center',
    background: '#1e293b', border: '1px solid #334155', borderRadius: '0.75rem',
  },
  accessDeniedIcon: { fontSize: '2.5rem' },
  accessDeniedTitle: { fontSize: '1.1rem', fontWeight: 700, color: '#f1f5f9', margin: 0 },
  accessDeniedText: { fontSize: '0.875rem', color: '#94a3b8', margin: 0 },
};
