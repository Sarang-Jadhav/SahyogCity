/**
 * SahyogCity Frontend — Application Shell (Phase 12E)
 *
 * The authenticated app shell. Composes:
 *   - AppHeader (branding, user pill, notifications, sign out)
 *   - AppSidebar (role-specific navigation)
 *   - Main content area (renders appropriate component per view)
 *
 * Role access:
 *   - Citizen: Dashboard, Report Issue Wizard, My Complaints, Explore Map, Messages
 *   - Officer: Dashboard, Assigned Work, Map, Messages
 *   - Department Head: Dashboard, Verification, Analytics, AI Assistant, Officers, SLA Monitoring, Messages
 *   - Admin: Full grouped administrative console + Dev Diagnostics
 *
 * Backend RBAC remains fully authoritative.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import AppHeader from './AppHeader';
import AppSidebar, { getAllowedViewIds } from './AppSidebar';

/* ── Citizen Components (Phase 12D) ───────────────────────────────────────── */
import CitizenDashboard from './CitizenDashboard';
import ReportIssueWizard from './ReportIssueWizard';
import MyComplaints from './MyComplaints';

/* ── Administrative & Operational Components ─────────────────────────────── */
import AdminWorkspace from './AdminWorkspace';
import AnalyticsDashboard from './AnalyticsDashboard';
import AnalyticsAssistant from './AnalyticsAssistant';
import UserManagement from './UserManagement';
import DepartmentManagement from './DepartmentManagement';
import OfficerManagement from './OfficerManagement';
import CategoryManagement from './CategoryManagement';
import WardManagement from './WardManagement';
import SLARulesManagement from './SLARulesManagement';
import PlatformConfiguration from './PlatformConfiguration';
import PlatformAudit from './PlatformAudit';
/* ── Authority Components (Phase 12E) ─────────────────────────────────── */
import OfficerDashboard from './OfficerDashboard';
import OfficerWorkQueue from './OfficerWorkQueue';
import DeptHeadDashboard from './DeptHeadDashboard';
import VerificationDispatchQueue from './VerificationDispatchQueue';
import LocationPicker from './LocationPicker';
import ComplaintChatPanel from './ComplaintChatPanel';
import DevDiagnosticsPanel from './DevDiagnosticsPanel';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/* ── Default views per role ──────────────────────────────────────────────── */
function getDefaultView(role) {
  if (role === 'citizen') return 'dashboard';
  if (role === 'officer') return 'dashboard';
  if (role === 'department_head') return 'dashboard';
  if (role === 'admin') return 'dashboard';
  return 'dashboard';
}

/* ── Access Denied Card ─────────────────────────────────────────────────── */
function AccessDenied({ viewId, role }) {
  return (
    <div style={sv.accessDenied}>
      <span style={sv.accessDeniedIcon} aria-hidden="true">🔒</span>
      <h2 style={sv.accessDeniedTitle}>Access Restricted</h2>
      <p style={sv.accessDeniedText}>
        The <strong>{viewId}</strong> section is not available for your account role.
        Your role (<strong>{role}</strong>) does not have permission to view this content.
      </p>
      <p style={sv.accessDeniedNote}>
        If you believe this is incorrect, please contact your municipal administrator.
        Backend authorization remains fully in effect.
      </p>
    </div>
  );
}

/* ── Staff Placeholder Card ─────────────────────────────────────────────── */
function StaffPlaceholderView({ icon, title, description, comingIn = 'Phase 12E' }) {
  return (
    <div style={sv.placeholderRoot}>
      <div style={sv.placeholderCard}>
        <div style={sv.placeholderIconWrap}>
          <span style={sv.placeholderIcon} aria-hidden="true">{icon}</span>
        </div>
        <h2 style={sv.placeholderTitle}>{title}</h2>
        <p style={sv.placeholderDesc}>{description}</p>
        <div style={sv.placeholderBadge}>
          <span style={sv.placeholderBadgeDot} aria-hidden="true" />
          Coming in {comingIn}
        </div>
      </div>
    </div>
  );
}

/* ── Map View Wrapper ─────────────────────────────────────────────────────
   Interactive Citizen Map with live nearby complaints integration.
*/
function MapView({ token }) {
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [searchRadius, setSearchRadius] = useState(2000);
  const [nearbyComplaints, setNearbyComplaints] = useState([]);
  const [loadingNearby, setLoadingNearby] = useState(false);

  // Fetch nearby public complaints whenever center or radius changes
  const fetchNearby = useCallback(async (lat, lng, rad) => {
    if (!lat || !lng) return;
    setLoadingNearby(true);
    try {
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(
        `${API_BASE_URL}/complaints/nearby?latitude=${lat}&longitude=${lng}&radius=${rad}&limit=25`,
        { headers }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.data?.complaints)) {
        setNearbyComplaints(data.data.complaints);
      }
    } catch (err) {
      console.warn('Could not fetch nearby complaints:', err.message);
    } finally {
      setLoadingNearby(false);
    }
  }, [token]);

  const handleLocationChange = (coords) => {
    setSelectedLocation(coords);
    fetchNearby(coords.latitude, coords.longitude, searchRadius);
  };

  const handleRadiusChange = (e) => {
    const newRad = Number(e.target.value);
    setSearchRadius(newRad);
    if (selectedLocation) {
      fetchNearby(selectedLocation.latitude, selectedLocation.longitude, newRad);
    }
  };

  return (
    <div style={sv.mapWrapper}>
      <div style={sv.mapHeader}>
        <div>
          <h2 style={sv.viewTitle}>🗺️ Explore Civic Map</h2>
          <p style={sv.viewSubtitle}>
            Inspect nearby public reports across municipal wards with spatial proximity calculations.
          </p>
        </div>
        <div style={sv.radiusControl}>
          <label style={sv.radiusLabel} htmlFor="search-radius">
            Inspection Radius: {searchRadius >= 1000 ? `${(searchRadius / 1000).toFixed(1)} km` : `${searchRadius}m`}
          </label>
          <input
            id="search-radius"
            type="range"
            min="500"
            max="10000"
            step="250"
            value={searchRadius}
            onChange={handleRadiusChange}
            style={sv.rangeInput}
            aria-label={`Search radius: ${searchRadius} meters`}
          />
          {loadingNearby && <span style={sv.loadingNearbyText}>🔄 Refreshing nearby reports…</span>}
        </div>
      </div>

      <LocationPicker
        initialLat={selectedLocation?.latitude ?? null}
        initialLng={selectedLocation?.longitude ?? null}
        searchRadius={searchRadius}
        nearbyComplaints={nearbyComplaints}
        onLocationChange={handleLocationChange}
        title="📍 Civic Proximity Map"
        subtitle="Click anywhere on the map to inspect coordinates and discover nearby public complaints."
      />
    </div>
  );
}

/* ── Admin Dashboard → AdminWorkspace ───────────────────────────────────── */
function AdminDashboard({ currentUser }) {
  return <AdminWorkspace currentUser={currentUser} />;
}

/* ── View Renderer ──────────────────────────────────────────────────────── */
function renderView(activeView, role, currentUser, onNavigate, onSelectComplaint, selectedComplaintId, token) {
  const allowed = getAllowedViewIds(role);
  if (!allowed.includes(activeView)) {
    return <AccessDenied viewId={activeView} role={role} />;
  }

  switch (activeView) {
    /* ── Dashboard Views per Role (Phase 12D / 12E) ──────── */
    case 'dashboard':
      if (role === 'citizen') {
        return (
          <CitizenDashboard
            onNavigate={onNavigate}
            onSelectComplaint={onSelectComplaint}
          />
        );
      }
      if (role === 'officer') {
        return (
          <OfficerDashboard
            onNavigate={onNavigate}
            onSelectComplaint={onSelectComplaint}
          />
        );
      }
      if (role === 'department_head') {
        return (
          <DeptHeadDashboard
            onNavigate={onNavigate}
            onSelectComplaint={onSelectComplaint}
          />
        );
      }
      if (role === 'admin') return <AdminDashboard currentUser={currentUser} />;
      return <AccessDenied viewId={activeView} role={role} />;

    case 'report':
      return (
        <ReportIssueWizard
          onNavigate={onNavigate}
          onComplaintCreated={(comp) => {
            // Optional callback
          }}
        />
      );

    case 'my-complaints':
      return (
        <MyComplaints
          onNavigate={onNavigate}
          initialSelectedId={selectedComplaintId}
        />
      );

    case 'map':
      return <MapView token={token} />;

    case 'messages':
      return (
        <ComplaintChatPanel
          initialComplaintId={selectedComplaintId}
          onNavigate={onNavigate}
        />
      );

    /* ── Officer Views (Phase 12E) ─────────────────────── */
    case 'assigned':
      return <OfficerWorkQueue initialSelectedId={selectedComplaintId} />;

    /* ── Department Head Views (Phase 12E) ──────────────── */
    case 'verification':
      return <VerificationDispatchQueue initialSelectedId={selectedComplaintId} />;

    case 'sla':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>⏱️ SLA Monitoring &amp; Rules</h2>
          <p style={sv.viewSubtitle}>Monitor and manage service level agreement targets.</p>
          <SLARulesManagement currentUser={currentUser} />
        </div>
      );

    /* ── Shared Staff & Admin Views ──────────────────────── */
    case 'analytics':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>📈 Municipal Analytics</h2>
          <p style={sv.viewSubtitle}>Real-time KPI aggregations and performance insights.</p>
          <AnalyticsDashboard />
        </div>
      );

    case 'assistant':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>🤖 Analytics AI Assistant</h2>
          <p style={sv.viewSubtitle}>Ask questions about municipal performance data in natural language.</p>
          <AnalyticsAssistant currentUser={currentUser} />
        </div>
      );

    case 'officers':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>👮 Officer Management</h2>
          <p style={sv.viewSubtitle}>Field officer roster, workload tracking, and availability management.</p>
          <OfficerManagement currentUser={currentUser} />
        </div>
      );

    /* ── Admin-Only Views ────────────────────────────────── */
    case 'operations':
      return <VerificationDispatchQueue initialSelectedId={selectedComplaintId} />;

    case 'users':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>👥 User Management</h2>
          <p style={sv.viewSubtitle}>Administer municipal user accounts, roles, and activation status.</p>
          <UserManagement currentUser={currentUser} />
        </div>
      );

    case 'departments':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>🏢 Department Management</h2>
          <p style={sv.viewSubtitle}>Configure and maintain municipal department records.</p>
          <DepartmentManagement currentUser={currentUser} />
        </div>
      );

    case 'categories':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>🏷️ Category &amp; Taxonomy Management</h2>
          <p style={sv.viewSubtitle}>Manage civic complaint categories and department routing.</p>
          <CategoryManagement currentUser={currentUser} />
        </div>
      );

    case 'wards':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>🗺️ Ward Management</h2>
          <p style={sv.viewSubtitle}>Geographic ward boundaries, PostGIS geometry, and routing rules.</p>
          <WardManagement currentUser={currentUser} />
        </div>
      );

    case 'config':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>⚙️ Platform Configuration</h2>
          <p style={sv.viewSubtitle}>Inspect active runtime environment and infrastructure parameters.</p>
          <PlatformConfiguration currentUser={currentUser} />
        </div>
      );

    case 'audit':
      return (
        <div style={sv.simpleView}>
          <h2 style={sv.viewTitle}>📋 Platform Audit &amp; Activity</h2>
          <p style={sv.viewSubtitle}>Multi-source activity stream across complaint lifecycle events.</p>
          <PlatformAudit currentUser={currentUser} />
        </div>
      );

    case 'dev-diagnostics':
      return (
        <div style={sv.simpleView}>
          <DevDiagnosticsPanel />
        </div>
      );

    default:
      return <AccessDenied viewId={activeView} role={role} />;
  }
}

/* ── Main AppShell Component ─────────────────────────────────────────────── */
export default function AppShell() {
  const { user, role, token } = useAuth();
  const [activeView, setActiveView] = useState(() => getDefaultView(role));
  const [selectedComplaintId, setSelectedComplaintId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  // Track window width for responsive layout
  useEffect(() => {
    function handleResize() {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) setSidebarOpen(false);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Reset view if role changes
  useEffect(() => {
    setActiveView(getDefaultView(role));
    setSelectedComplaintId(null);
    setSidebarOpen(false);
  }, [role]);

  const scopeLabel = (() => {
    if (role === 'admin') return 'City-Wide (All Departments & Wards)';
    if (role === 'department_head') return 'Department Scoped';
    if (role === 'officer') return 'Department Field Scoped';
    return 'Public Citizen Scope';
  })();

  const currentUser = {
    role: role || 'citizen',
    name: user?.name || user?.email || 'Authenticated User',
    email: user?.email,
    department: role === 'department_head' || role === 'officer' ? 'Sanitation & Solid Waste' : null,
    badgeNumber: role === 'officer' ? 'OFF-SAN-01' : role === 'department_head' ? 'HEAD-SAN-01' : null,
    scopeLabel,
  };

  function handleNavigate(viewId) {
    setActiveView(viewId);
    setSelectedComplaintId(null);
    if (isMobile) setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectComplaint(id) {
    setSelectedComplaintId(id);
    setActiveView('my-complaints');
  }

  function toggleSidebar() {
    setSidebarOpen((prev) => !prev);
  }

  return (
    <div style={sh.root}>
      {/* ── Header (sticky top) ─────────────────────────────── */}
      <AppHeader
        onMenuToggle={toggleSidebar}
        isMobileMenuOpen={sidebarOpen}
      />

      {/* ── Body: sidebar + content ─────────────────────────── */}
      <div style={sh.body}>
        {/* Mobile overlay backdrop */}
        {isMobile && sidebarOpen && (
          <div
            style={sh.backdrop}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Escape' && setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <div
          style={
            isMobile
              ? {
                  ...sh.sidebarWrapper,
                  ...sh.sidebarMobile,
                  ...(sidebarOpen ? sh.sidebarMobileOpen : sh.sidebarMobileClosed),
                }
              : { ...sh.sidebarWrapper }
          }
        >
          <AppSidebar
            activeView={activeView}
            onNavigate={handleNavigate}
            isOpen={true}
            onClose={() => setSidebarOpen(false)}
          />
        </div>

        {/* Main content */}
        <main
          style={sh.content}
          role="main"
          id="main-content"
          aria-label="Main content"
        >
          {renderView(
            activeView,
            role,
            currentUser,
            handleNavigate,
            handleSelectComplaint,
            selectedComplaintId,
            token
          )}
        </main>
      </div>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer style={sh.footer} role="contentinfo">
        <span style={sh.footerText}>
          SahyogCity &nbsp;|&nbsp; ₹0 cost infrastructure &nbsp;|&nbsp; All services run locally in Docker
        </span>
      </footer>
    </div>
  );
}

// ─── Shell layout styles ──────────────────────────────────────────────────────
const sh = {
  root: {
    fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
    minHeight: '100vh',
    background: '#0f172a',
    color: '#e2e8f0',
    display: 'flex',
    flexDirection: 'column',
  },
  body: {
    flex: 1,
    display: 'flex',
    position: 'relative',
    minHeight: 0,
    overflow: 'hidden',
  },
  sidebarWrapper: {
    flexShrink: 0,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
  },
  sidebarMobile: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: '100%',
    zIndex: 80,
    transition: 'transform 0.25s ease',
  },
  sidebarMobileOpen: {
    transform: 'translateX(0)',
  },
  sidebarMobileClosed: {
    transform: 'translateX(-100%)',
  },
  backdrop: {
    position: 'absolute',
    inset: 0,
    background: 'rgba(0,0,0,0.55)',
    zIndex: 70,
    cursor: 'pointer',
  },
  content: {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
    padding: '1.5rem',
    minWidth: 0,
  },
  footer: {
    background: '#1e293b',
    borderTop: '1px solid #334155',
    padding: '0.75rem 1.5rem',
    textAlign: 'center',
    flexShrink: 0,
  },
  footerText: {
    fontSize: '0.775rem',
    color: '#475569',
  },
};

// ─── View-level styles ────────────────────────────────────────────────────────
const sv = {
  simpleView: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  viewTitle: {
    fontSize: '1.35rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 0.1rem 0',
  },
  viewSubtitle: {
    fontSize: '0.875rem',
    color: '#64748b',
    margin: '0 0 0.75rem 0',
    lineHeight: 1.5,
  },
  mapWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  mapHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: '0.75rem',
  },
  radiusControl: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '0.25rem',
    background: '#1e293b',
    border: '1px solid #334155',
    padding: '0.5rem 0.75rem',
    borderRadius: '0.5rem',
  },
  radiusLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#38bdf8',
  },
  rangeInput: {
    cursor: 'pointer',
    accentColor: '#38bdf8',
  },
  loadingNearbyText: {
    fontSize: '0.75rem',
    color: '#38bdf8',
  },
  /* Placeholder */
  placeholderRoot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    padding: '2rem',
  },
  placeholderCard: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: '1rem',
    maxWidth: '460px',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '1rem',
    padding: '2.5rem 2rem',
  },
  placeholderIconWrap: {
    width: '72px',
    height: '72px',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderIcon: {
    fontSize: '2rem',
  },
  placeholderTitle: {
    fontSize: '1.35rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  placeholderDesc: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    lineHeight: 1.65,
    margin: 0,
  },
  placeholderBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    fontSize: '0.775rem',
    fontWeight: 600,
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.35rem 0.75rem',
    borderRadius: '9999px',
  },
  placeholderBadgeDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: '#38bdf8',
    flexShrink: 0,
  },
  /* Access denied */
  accessDenied: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '50vh',
    textAlign: 'center',
    gap: '0.75rem',
    padding: '2rem',
  },
  accessDeniedIcon: { fontSize: '3rem' },
  accessDeniedTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#fca5a5',
    margin: 0,
  },
  accessDeniedText: {
    fontSize: '0.875rem',
    color: '#cbd5e1',
    maxWidth: '500px',
    lineHeight: 1.65,
    margin: 0,
  },
  accessDeniedNote: {
    fontSize: '0.8rem',
    color: '#64748b',
    maxWidth: '480px',
    lineHeight: 1.55,
    margin: 0,
  },
};
