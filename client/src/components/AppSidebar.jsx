/**
 * SahyogCity Frontend — App Sidebar (Phase 12C)
 *
 * Role-specific navigation sidebar.
 * Each authenticated role sees only the navigation items relevant to their context.
 *
 * Role configurations:
 *   citizen       — Dashboard, Report Issue, My Complaints, Map, Messages
 *   officer       — Dashboard, Assigned Work, Map, Messages
 *   department_head — Dashboard, Verification, Analytics, AI Assistant, Officers, SLA Monitoring, Messages
 *   admin         — Grouped: Primary / Management / System / Developer (Dev Diagnostics)
 *
 * IMPORTANT:
 *   - Citizen, Officer, Department Head: NEVER see Developer Diagnostics or admin-only modules
 *   - Admin: Dev Diagnostics accessible under a collapsible Developer section (not prominent)
 *   - No role-switching control is present
 */

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

/* ── Navigation Configurations ───────────────────────────────────────────── */

const CITIZEN_NAV = [
  { id: 'dashboard',     label: 'Dashboard',       icon: '🏠', group: null },
  { id: 'report',        label: 'Report Issue',     icon: '📋', group: null },
  { id: 'my-complaints', label: 'My Complaints',    icon: '📁', group: null },
  { id: 'map',           label: 'Explore Map',      icon: '🗺️', group: null },
  { id: 'messages',      label: 'Messages',         icon: '💬', group: null },
];

const OFFICER_NAV = [
  { id: 'dashboard', label: 'Dashboard',      icon: '🏠', group: null },
  { id: 'assigned',  label: 'Assigned Work',  icon: '📋', group: null },
  { id: 'map',       label: 'Map',            icon: '🗺️', group: null },
  { id: 'messages',  label: 'Messages',       icon: '💬', group: null },
];

const DEPT_HEAD_NAV = [
  { id: 'dashboard',    label: 'Dashboard',      icon: '🏠', group: null },
  { id: 'verification', label: 'Verification',   icon: '✅', group: null },
  { id: 'analytics',   label: 'Analytics',       icon: '📈', group: null },
  { id: 'assistant',   label: 'AI Assistant',    icon: '🤖', group: null },
  { id: 'officers',    label: 'Officers',        icon: '👮', group: null },
  { id: 'sla',         label: 'SLA Monitoring',  icon: '⏱️', group: null },
  { id: 'messages',    label: 'Messages',        icon: '💬', group: null },
];

const ADMIN_NAV_GROUPS = [
  {
    id: 'primary',
    label: 'Primary',
    collapsible: false,
    items: [
      { id: 'dashboard',    label: 'Dashboard',    icon: '🏠' },
      { id: 'analytics',   label: 'Analytics',    icon: '📈' },
      { id: 'assistant',   label: 'AI Assistant', icon: '🤖' },
      { id: 'operations',  label: 'Operations',   icon: '✅' },
    ],
  },
  {
    id: 'management',
    label: 'Management',
    collapsible: false,
    items: [
      { id: 'users',       label: 'Users',        icon: '👥' },
      { id: 'departments', label: 'Departments',  icon: '🏢' },
      { id: 'officers',    label: 'Officers',     icon: '👮' },
      { id: 'categories',  label: 'Categories',   icon: '🏷️' },
      { id: 'wards',       label: 'Wards',        icon: '🗺️' },
      { id: 'sla',         label: 'SLA Rules',    icon: '⏱️' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    collapsible: false,
    items: [
      { id: 'config', label: 'Configuration', icon: '⚙️' },
      { id: 'audit',  label: 'Audit',         icon: '📋' },
    ],
  },
  {
    id: 'developer',
    label: 'Developer',
    collapsible: true,
    defaultCollapsed: true,
    items: [
      { id: 'dev-diagnostics', label: 'Dev Diagnostics', icon: '🔧' },
    ],
  },
];

/* ── Helper: flat nav items per role ─────────────────────────────────────── */
function getAllowedViewIds(role) {
  if (role === 'citizen') return CITIZEN_NAV.map((i) => i.id);
  if (role === 'officer') return OFFICER_NAV.map((i) => i.id);
  if (role === 'department_head') return DEPT_HEAD_NAV.map((i) => i.id);
  if (role === 'admin') {
    return ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id));
  }
  return [];
}

export { getAllowedViewIds };

/* ── Sidebar Component ───────────────────────────────────────────────────── */
export default function AppSidebar({ activeView, onNavigate, isOpen, onClose }) {
  const { role } = useAuth();
  const [collapsedGroups, setCollapsedGroups] = useState({ developer: true });

  function toggleGroup(groupId) {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  function handleNavClick(viewId) {
    onNavigate(viewId);
    if (onClose) onClose(); // auto-close on mobile
  }

  /* ── Render: Flat nav (citizen / officer / dept_head) ─────────────────── */
  function renderFlatNav(items) {
    return (
      <ul style={s.navList} role="list">
        {items.map((item) => {
          const isActive = activeView === item.id;
          return (
            <li key={item.id} style={s.navItem}>
              <button
                style={isActive ? { ...s.navBtn, ...s.navBtnActive } : s.navBtn}
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
              >
                <span style={s.navIcon} aria-hidden="true">{item.icon}</span>
                <span style={s.navLabel}>{item.label}</span>
                {isActive && <span style={s.activeBar} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  /* ── Render: Grouped admin nav ──────────────────────────────────────────── */
  function renderAdminNav() {
    return (
      <div style={s.adminNav}>
        {ADMIN_NAV_GROUPS.map((group) => {
          const isCollapsed = collapsedGroups[group.id] ?? group.defaultCollapsed ?? false;
          return (
            <div key={group.id} style={s.navGroup}>
              {/* Group header */}
              {group.collapsible ? (
                <button
                  style={s.groupHeaderBtn}
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isCollapsed}
                  aria-label={`${group.label} section — ${isCollapsed ? 'collapsed' : 'expanded'}`}
                >
                  <span style={s.groupLabelText}>{group.label}</span>
                  <span style={s.groupChevron} aria-hidden="true">
                    {isCollapsed ? '▸' : '▾'}
                  </span>
                  {group.id === 'developer' && (
                    <span style={s.devBadge}>Demo</span>
                  )}
                </button>
              ) : (
                <div style={s.groupHeader}>
                  <span style={s.groupLabelText}>{group.label}</span>
                </div>
              )}

              {/* Group items */}
              {(!group.collapsible || !isCollapsed) && (
                <ul style={s.navList} role="list">
                  {group.items.map((item) => {
                    const isActive = activeView === item.id;
                    return (
                      <li key={item.id} style={s.navItem}>
                        <button
                          style={isActive ? { ...s.navBtn, ...s.navBtnActive } : s.navBtn}
                          onClick={() => handleNavClick(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          aria-label={item.label}
                        >
                          <span style={s.navIcon} aria-hidden="true">{item.icon}</span>
                          <span style={s.navLabel}>{item.label}</span>
                          {isActive && <span style={s.activeBar} aria-hidden="true" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  /* ── Render: Role label in sidebar footer ────────────────────────────── */
  function renderRoleInfo() {
    const labels = {
      admin: { label: 'System Administrator', color: '#e9d5ff' },
      department_head: { label: 'Department Head', color: '#bbf7d0' },
      officer: { label: 'Field Officer', color: '#bfdbfe' },
      citizen: { label: 'Citizen', color: '#cbd5e1' },
    };
    const info = labels[role] || labels.citizen;
    return (
      <div style={s.sidebarFooter}>
        <div style={s.footerRoleLabel}>
          <span style={s.footerRoleDot} aria-hidden="true" />
          <span style={{ ...s.footerRoleText, color: info.color }}>{info.label}</span>
        </div>
        <span style={s.footerAppVersion}>SahyogCity v12C</span>
      </div>
    );
  }

  return (
    <nav
      style={{ ...s.sidebar, ...(isOpen ? s.sidebarOpen : s.sidebarClosed) }}
      aria-label="Primary navigation"
      role="navigation"
    >
      {/* Mobile close button */}
      <div style={s.sidebarTopRow}>
        <span style={s.sidebarTitle}>Navigation</span>
        <button
          style={s.closeBtn}
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          ✕
        </button>
      </div>

      {/* Nav content */}
      <div style={s.navContent}>
        {role === 'citizen' && renderFlatNav(CITIZEN_NAV)}
        {role === 'officer' && renderFlatNav(OFFICER_NAV)}
        {role === 'department_head' && renderFlatNav(DEPT_HEAD_NAV)}
        {role === 'admin' && renderAdminNav()}
      </div>

      {renderRoleInfo()}
    </nav>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = {
  sidebar: {
    display: 'flex',
    flexDirection: 'column',
    width: '220px',
    minWidth: '220px',
    background: '#1e293b',
    borderRight: '1px solid #334155',
    height: '100%',
    overflowY: 'auto',
    overflowX: 'hidden',
    transition: 'transform 0.25s ease',
    flexShrink: 0,
    zIndex: 50,
  },
  sidebarOpen: {
    transform: 'translateX(0)',
  },
  sidebarClosed: {
    transform: 'translateX(0)',
  },
  sidebarTopRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.75rem 1rem',
    borderBottom: '1px solid #334155',
    background: '#0f172a',
    flexShrink: 0,
  },
  sidebarTitle: {
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.1em',
  },
  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    fontSize: '0.9rem',
    padding: '0.2rem 0.4rem',
    borderRadius: '0.25rem',
    lineHeight: 1,
    fontWeight: 700,
  },
  navContent: {
    flex: 1,
    padding: '0.5rem 0',
    overflowY: 'auto',
  },
  navList: {
    listStyle: 'none',
    margin: 0,
    padding: '0 0.5rem',
  },
  navItem: {
    margin: '1px 0',
  },
  navBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    width: '100%',
    padding: '0.5rem 0.6rem',
    background: 'transparent',
    border: 'none',
    borderRadius: '0.4rem',
    cursor: 'pointer',
    color: '#94a3b8',
    fontSize: '0.85rem',
    fontWeight: 500,
    textAlign: 'left',
    transition: 'background 0.12s, color 0.12s',
    position: 'relative',
  },
  navBtnActive: {
    background: '#1d4ed820',
    color: '#e2e8f0',
    fontWeight: 700,
    borderLeft: '3px solid #3b82f6',
    paddingLeft: 'calc(0.6rem - 3px)',
  },
  navIcon: {
    fontSize: '0.95rem',
    flexShrink: 0,
    width: '20px',
    textAlign: 'center',
  },
  navLabel: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  activeBar: {
    display: 'none', // handled by border-left
  },
  /* Admin grouped nav */
  adminNav: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  navGroup: {
    display: 'flex',
    flexDirection: 'column',
  },
  groupHeader: {
    padding: '0.65rem 1rem 0.35rem 1rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupHeaderBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    width: '100%',
    padding: '0.6rem 1rem 0.3rem 1rem',
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    textAlign: 'left',
  },
  groupLabelText: {
    flex: 1,
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  groupChevron: {
    fontSize: '0.7rem',
    color: '#475569',
  },
  devBadge: {
    fontSize: '0.6rem',
    fontWeight: 700,
    color: '#fbbf24',
    background: '#451a03',
    padding: '0.1rem 0.35rem',
    borderRadius: '4px',
    letterSpacing: '0.04em',
  },
  sidebarFooter: {
    borderTop: '1px solid #334155',
    padding: '0.65rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
    background: '#0f172a',
    flexShrink: 0,
  },
  footerRoleLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
  },
  footerRoleDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: '#22c55e',
    flexShrink: 0,
  },
  footerRoleText: {
    fontSize: '0.75rem',
    fontWeight: 600,
  },
  footerAppVersion: {
    fontSize: '0.65rem',
    color: '#334155',
    fontFamily: 'monospace',
  },
};
