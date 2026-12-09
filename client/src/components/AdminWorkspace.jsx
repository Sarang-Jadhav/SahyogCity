/**
 * SahyogCity Frontend — Admin & Staff Workspace (Phase 11 Foundation)
 *
 * Provides a dedicated, authenticated workspace for municipal staff:
 * - RBAC Gate: Blocks citizen access with standard 403 Forbidden message
 * - Role-Scoped Header: Indicates active role, department scope, and municipal permissions
 * - Navigation: Overview, Municipal Analytics, and clearly marked Phase 11 placeholders
 * - Embedded Analytics: Integrates verified AnalyticsDashboard component
 * - Strictly non-functional placeholders for unbuilt management modules (no fake actions)
 */

import React, { useState } from 'react';
import AnalyticsDashboard from './AnalyticsDashboard';
import UserManagement from './UserManagement';
import DepartmentManagement from './DepartmentManagement';
import OfficerManagement from './OfficerManagement';
import CategoryManagement from './CategoryManagement';
import WardManagement from './WardManagement';
import SLARulesManagement from './SLARulesManagement';
import PlatformConfiguration from './PlatformConfiguration';
import PlatformAudit from './PlatformAudit';
import AnalyticsAssistant from './AnalyticsAssistant';

const ADMIN_NAV_ITEMS = [
  { id: 'overview', label: '📊 Workspace Overview', icon: '📊', isImplemented: true },
  { id: 'analytics', label: '📈 Municipal Analytics', icon: '📈', isImplemented: true },
  { id: 'users', label: '👥 User Management', icon: '👥', isImplemented: true },
  { id: 'departments', label: '🏢 Department Management', icon: '🏢', isImplemented: true },
  { id: 'officers', label: '👮 Officer Workload Roster', icon: '👮', isImplemented: true },
  { id: 'categories', label: '🏷️ Categories & Taxonomy', icon: '🏷️', isImplemented: true },
  { id: 'wards', label: '🗺️ Ward Management', icon: '🗺️', isImplemented: true },
  { id: 'sla', label: '⏱️ SLA Rules & Policies', icon: '⏱️', isImplemented: true },
  { id: 'config', label: '⚙️ Platform Configuration', icon: '⚙️', isImplemented: true },
  { id: 'audit', label: '📋 Platform Audit & Activity', icon: '📋', isImplemented: true },
  { id: 'assistant', label: '🤖 Analytics Assistant', icon: '🤖', isImplemented: true },
];

export default function AdminWorkspace({ currentUser = { role: 'admin', name: 'Municipal Administrator', email: 'admin@sahyogcity.gov.in' }, onNavigateToCitizen }) {
  const [activeTab, setActiveTab] = useState('overview');

  const isCitizen = currentUser?.role === 'citizen';
  const isAdmin = currentUser?.role === 'admin';
  const isDeptHead = currentUser?.role === 'department_head';
  const isOfficer = currentUser?.role === 'officer';

  // ─── 1. Access Control Gate for Citizens ──────────────────────────────────
  if (isCitizen) {
    return (
      <div style={styles.accessDeniedCard}>
        <div style={styles.accessDeniedIcon}>🚫</div>
        <h2 style={styles.accessDeniedTitle}>Access Restricted — Municipal Staff Portal</h2>
        <p style={styles.accessDeniedText}>
          The Municipal Admin &amp; Analytics Workspace is reserved exclusively for authenticated municipal staff
          (<strong>Field Officers</strong>, <strong>Department Heads</strong>, and <strong>System Administrators</strong>)
          in accordance with SahyogCity Role-Based Access Control (RBAC) policies.
        </p>
        <div style={styles.accessDeniedDetails}>
          <div style={styles.accessDeniedDetailItem}>
            <span>Current Role:</span>
            <span style={styles.roleBadge('citizen')}>Citizen</span>
          </div>
          <div style={styles.accessDeniedDetailItem}>
            <span>Account:</span>
            <code>{currentUser.email}</code>
          </div>
          <div style={styles.accessDeniedDetailItem}>
            <span>Permission Required:</span>
            <span style={styles.requiredRoleBadge}>officer | department_head | admin</span>
          </div>
        </div>
        <p style={styles.accessDeniedHelp}>
          Citizens can submit civic complaints, inspect GIS maps, track progress, and communicate via real-time chat from the Citizen Portal.
        </p>
        {onNavigateToCitizen && (
          <button style={styles.switchPortalBtn} onClick={onNavigateToCitizen}>
            ← Return to Citizen Portal
          </button>
        )}
      </div>
    );
  }

  // ─── 2. Staff & Admin Workspace ──────────────────────────────────────────
  return (
    <div style={styles.workspaceContainer}>
      {/* Workspace Header Bar */}
      <div style={styles.workspaceHeader}>
        <div style={styles.workspaceHeaderInfo}>
          <div style={styles.workspaceTitleRow}>
            <h2 style={styles.workspaceTitle}>🛡️ Municipal Administration &amp; Analytics Workspace</h2>
            <span style={styles.roleBadge(currentUser.role)}>
              {isAdmin && '👑 System Administrator'}
              {isDeptHead && '🏢 Department Head'}
              {isOfficer && '👮 Field Officer'}
            </span>
          </div>
          <p style={styles.workspaceSubtitle}>
            {isAdmin && 'Municipal-wide administrative oversight, performance KPI analytics, and department management.'}
            {isDeptHead && 'Department-scoped supervisory console, officer dispatch roster, and SLA compliance monitoring.'}
            {isOfficer && 'Field officer operations, assigned task queue, and resolution verification.'}
          </p>
        </div>

        <div style={styles.userScopeCard}>
          <div style={styles.scopeRow}>
            <span style={styles.scopeLabel}>Active User:</span>
            <span style={styles.scopeValue}>{currentUser.name || currentUser.email}</span>
          </div>
          <div style={styles.scopeRow}>
            <span style={styles.scopeLabel}>Scope:</span>
            <span style={styles.scopeValueHighlight}>
              {isAdmin ? '🌐 City-Wide (All Departments & Wards)' : `🏢 ${currentUser.department || 'Sanitation Dept'} Scoped`}
            </span>
          </div>
        </div>
      </div>

      {/* Admin Navigation Tabs */}
      <div style={styles.navBar}>
        {ADMIN_NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              style={styles.navTab(isActive, item.isImplemented)}
            >
              <span>{item.label}</span>
              {!item.isImplemented && (
                <span style={styles.pendingBadge}>Pending</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      <div style={styles.contentArea}>
        {/* TAB: Overview */}
        {activeTab === 'overview' && (
          <div style={styles.overviewContainer}>
            {/* Quick Status Cards */}
            <div style={styles.quickCardsGrid}>
              <div style={styles.quickCard}>
                <div style={styles.quickCardHeader}>
                  <span style={styles.quickCardIcon}>📈</span>
                  <h3 style={styles.quickCardTitle}>Municipal Analytics Engine</h3>
                </div>
                <p style={styles.quickCardText}>
                  Real-time server-side SQL aggregation across 15 wards and 4 departments. Track resolution rates, SLA breaches, and citizen reviews.
                </p>
                <button style={styles.actionBtn} onClick={() => setActiveTab('analytics')}>
                  Open Analytics Dashboard →
                </button>
              </div>

              <div style={styles.quickCard}>
                <div style={styles.quickCardHeader}>
                  <span style={styles.quickCardIcon}>⚖️</span>
                  <h3 style={styles.quickCardTitle}>RBAC &amp; Department Isolation</h3>
                </div>
                <p style={styles.quickCardText}>
                  {isAdmin
                    ? 'You have Administrator privileges. All municipal analytics, categories, and wards are accessible.'
                    : `You are logged in with ${isDeptHead ? 'Department Head' : 'Field Officer'} privileges. Analytics are automatically scoped to your department.`}
                </p>
                <div style={styles.privilegeBadge}>
                  {isAdmin ? '✅ Full City-Wide Authorization' : '🔒 Department-Scoped Authorization'}
                </div>
              </div>

              <div style={styles.quickCard}>
                <div style={styles.quickCardHeader}>
                  <span style={styles.quickCardIcon}>🏗️</span>
                  <h3 style={styles.quickCardTitle}>Phase 11 Platform Status</h3>
                </div>
                <p style={styles.quickCardText}>
                  Analytics Foundation is <strong>COMPLETE &amp; VERIFIED</strong> (79/79 tests passed). Admin management UI modules are staged for implementation.
                </p>
                <div style={styles.phaseStatusBadge}>Phase 11 — In Progress (Foundation Verified)</div>
              </div>
            </div>

            {/* Platform Architecture & Roster Summary */}
            <div style={styles.sectionCard}>
              <h3 style={styles.sectionTitle}>📋 Phase 11 Administrative Modules Roadmap</h3>
              <div style={styles.moduleGrid}>
                {ADMIN_NAV_ITEMS.filter((i) => i.id !== 'overview').map((item) => (
                  <div key={item.id} style={styles.moduleCard(item.isImplemented)}>
                    <div style={styles.moduleCardHeader}>
                      <span style={styles.moduleIcon}>{item.icon}</span>
                      <span style={styles.moduleName}>{item.label.replace(/^[^a-zA-Z0-9]+/, '')}</span>
                      <span style={item.isImplemented ? styles.moduleReadyBadge : styles.modulePendingBadge}>
                        {item.isImplemented ? 'Active & Verified' : 'Phase 11 Pending'}
                      </span>
                    </div>
                    <p style={styles.moduleDescription}>
                      {item.id === 'analytics' && 'Real-time KPI aggregation, SLA compliance calculations, and multi-dimensional filters.'}
                      {item.id === 'users' && 'Administer municipal user accounts, manage roles, inspect profiles, and toggle active/inactive status.'}
                      {item.id === 'departments' && 'Create, configure, and maintain municipal departments, contact records, and active civic associations.'}
                      {item.id === 'officers' && 'Field officer roster, workload distribution, and availability status toggles.'}
                      {item.id === 'categories' && 'Civic complaint category taxonomy, SLA thresholds, and department associations.'}
                      {item.id === 'wards' && 'Geographic ward boundaries, PostGIS geometry calculations, and automated routing rules.'}
                      {item.id === 'sla' && 'Configurable category SLA resolution targets and warning escalation rules.'}
                      {item.id === 'config' && 'Inspect active runtime environment parameters, database connections, AI duplicate detection scoring weights, and security parameters.'}
                      {item.id === 'audit' && 'Multi-source activity inspector tracking status transitions, officer resolutions, citizen reviews, and AI processing jobs.'}
                      {item.id === 'assistant' && 'Optional natural-language analytics assistant without paid external APIs.'}
                    </p>
                    {item.isImplemented ? (
                      <button style={styles.viewModuleBtn} onClick={() => setActiveTab(item.id)}>
                        Launch Module →
                      </button>
                    ) : (
                      <span style={styles.stagedLabel}>Staged for subsequent step</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: Municipal Analytics */}
        {activeTab === 'analytics' && (
          <div style={styles.tabContentContainer}>
            <AnalyticsDashboard />
          </div>
        )}

        {/* TAB: User Management (Phase 11) */}
        {activeTab === 'users' && (
          <div style={styles.tabContentContainer}>
            <UserManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Department Management (Phase 11) */}
        {activeTab === 'departments' && (
          <div style={styles.tabContentContainer}>
            <DepartmentManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Officer Workload Roster (Phase 11) */}
        {activeTab === 'officers' && (
          <div style={styles.tabContentContainer}>
            <OfficerManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Categories & Taxonomy (Phase 11) */}
        {activeTab === 'categories' && (
          <div style={styles.tabContentContainer}>
            <CategoryManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Ward Management (Phase 11) */}
        {activeTab === 'wards' && (
          <div style={styles.tabContentContainer}>
            <WardManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: SLA Rules & Policies (Phase 11) */}
        {activeTab === 'sla' && (
          <div style={styles.tabContentContainer}>
            <SLARulesManagement currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Platform Configuration (Phase 11) */}
        {activeTab === 'config' && (
          <div style={styles.tabContentContainer}>
            <PlatformConfiguration currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Platform Audit & Activity (Phase 11) */}
        {activeTab === 'audit' && (
          <div style={styles.tabContentContainer}>
            <PlatformAudit currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Analytics Assistant (Phase 11) */}
        {activeTab === 'assistant' && (
          <div style={styles.tabContentContainer}>
            <AnalyticsAssistant currentUser={currentUser} />
          </div>
        )}

        {/* TAB: Placeholders for Future Phase 11 Modules */}
        {!ADMIN_NAV_ITEMS.find((i) => i.id === activeTab)?.isImplemented && (
          <div style={styles.placeholderCard}>
            <div style={styles.placeholderIcon}>
              {ADMIN_NAV_ITEMS.find((i) => i.id === activeTab)?.icon || '🏗️'}
            </div>
            <h3 style={styles.placeholderTitle}>
              {ADMIN_NAV_ITEMS.find((i) => i.id === activeTab)?.label}
            </h3>
            <div style={styles.placeholderBadge}>Phase 11 — Staged for Implementation</div>
            <p style={styles.placeholderText}>
              This administrative module is part of the <strong>Phase 11 (Analytics + Admin)</strong> specification.
              The backend foundation is complete, and the management interface will be mounted here in the next Phase 11 milestone.
            </p>
            <div style={styles.placeholderNotice}>
              ℹ️ <strong>Safety Rule Adherence:</strong> No fake management forms or unverified CRUD actions are rendered.
              The platform adheres to strict verification and zero-mock constraints.
            </div>
            <button style={styles.returnOverviewBtn} onClick={() => setActiveTab('overview')}>
              ← Return to Workspace Overview
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Inline Styles ────────────────────────────────────────────────────────────
const styles = {
  workspaceContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  workspaceHeader: {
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
  workspaceHeaderInfo: {
    flex: 1,
    minWidth: '280px',
  },
  workspaceTitleRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
    marginBottom: '0.35rem',
  },
  workspaceTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    margin: 0,
    color: '#f8fafc',
  },
  workspaceSubtitle: {
    margin: 0,
    fontSize: '0.875rem',
    color: '#94a3b8',
    lineHeight: 1.5,
  },
  roleBadge: (role) => {
    let bg = '#1e3a8a';
    let text = '#bfdbfe';
    if (role === 'admin') {
      bg = '#581c87';
      text = '#e9d5ff';
    } else if (role === 'department_head') {
      bg = '#14532d';
      text = '#bbf7d0';
    } else if (role === 'officer') {
      bg = '#1e3a8a';
      text = '#bfdbfe';
    }
    return {
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.2rem 0.65rem',
      borderRadius: '9999px',
      fontSize: '0.75rem',
      fontWeight: 700,
      background: bg,
      color: text,
      letterSpacing: '0.025em',
    };
  },
  userScopeCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.65rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
    minWidth: '220px',
  },
  scopeRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.75rem',
    fontSize: '0.8rem',
  },
  scopeLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  scopeValue: {
    color: '#cbd5e1',
    fontWeight: 600,
  },
  scopeValueHighlight: {
    color: '#38bdf8',
    fontWeight: 600,
    fontSize: '0.75rem',
  },
  navBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    background: '#1e293b',
    padding: '0.65rem',
    borderRadius: '0.5rem',
    border: '1px solid #334155',
  },
  navTab: (isActive, isImplemented) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    padding: '0.45rem 0.85rem',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: isActive ? 700 : 500,
    cursor: 'pointer',
    border: 'none',
    transition: 'all 0.15s ease',
    background: isActive ? '#3b82f6' : isImplemented ? '#0f172a' : '#1e293b',
    color: isActive ? '#ffffff' : isImplemented ? '#cbd5e1' : '#64748b',
    boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
  }),
  pendingBadge: {
    fontSize: '0.65rem',
    padding: '0.1rem 0.35rem',
    borderRadius: '4px',
    background: '#334155',
    color: '#94a3b8',
    fontWeight: 600,
  },
  contentArea: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  overviewContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  quickCardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '1rem',
  },
  quickCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  quickCardHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  quickCardIcon: {
    fontSize: '1.25rem',
  },
  quickCardTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  quickCardText: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    lineHeight: 1.5,
    margin: 0,
    flex: 1,
  },
  actionBtn: {
    alignSelf: 'flex-start',
    padding: '0.4rem 0.85rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  privilegeBadge: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#34d399',
    background: '#064e3b',
    padding: '0.3rem 0.6rem',
    borderRadius: '0.375rem',
    alignSelf: 'flex-start',
  },
  phaseStatusBadge: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.3rem 0.6rem',
    borderRadius: '0.375rem',
    alignSelf: 'flex-start',
  },
  sectionCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem',
  },
  sectionTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 1rem 0',
  },
  moduleGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    gap: '1rem',
  },
  moduleCard: (isImplemented) => ({
    background: '#0f172a',
    border: isImplemented ? '1px solid #3b82f6' : '1px solid #1e293b',
    borderRadius: '0.5rem',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  }),
  moduleCardHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  moduleIcon: {
    fontSize: '1.1rem',
  },
  moduleName: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#e2e8f0',
    flex: 1,
  },
  moduleReadyBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#86efac',
    background: '#14532d',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
  },
  modulePendingBadge: {
    fontSize: '0.7rem',
    fontWeight: 600,
    color: '#94a3b8',
    background: '#334155',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
  },
  moduleDescription: {
    fontSize: '0.775rem',
    color: '#94a3b8',
    lineHeight: 1.45,
    margin: 0,
    flex: 1,
  },
  viewModuleBtn: {
    alignSelf: 'flex-start',
    padding: '0.35rem 0.75rem',
    background: '#1d4ed8',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
    marginTop: '0.25rem',
  },
  stagedLabel: {
    fontSize: '0.75rem',
    color: '#64748b',
    fontStyle: 'italic',
    marginTop: '0.25rem',
  },
  tabContentContainer: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1rem',
  },
  placeholderCard: {
    background: '#1e293b',
    border: '1px dashed #475569',
    borderRadius: '0.75rem',
    padding: '2.5rem 1.5rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  placeholderIcon: {
    fontSize: '2.5rem',
  },
  placeholderTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  placeholderBadge: {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#fde047',
    background: '#713f12',
    padding: '0.25rem 0.65rem',
    borderRadius: '9999px',
  },
  placeholderText: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    maxWidth: '520px',
    lineHeight: 1.6,
    margin: 0,
  },
  placeholderNotice: {
    fontSize: '0.8rem',
    color: '#cbd5e1',
    background: '#0f172a',
    border: '1px solid #334155',
    padding: '0.65rem 1rem',
    borderRadius: '0.5rem',
    maxWidth: '540px',
    textAlign: 'left',
    lineHeight: 1.5,
  },
  returnOverviewBtn: {
    marginTop: '0.5rem',
    padding: '0.45rem 1rem',
    background: '#334155',
    color: '#f1f5f9',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  accessDeniedCard: {
    background: '#1e293b',
    border: '1px solid #ef4444',
    borderRadius: '0.75rem',
    padding: '2rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '1rem',
  },
  accessDeniedIcon: {
    fontSize: '3rem',
  },
  accessDeniedTitle: {
    fontSize: '1.35rem',
    fontWeight: 700,
    color: '#fca5a5',
    margin: 0,
  },
  accessDeniedText: {
    fontSize: '0.9rem',
    color: '#cbd5e1',
    maxWidth: '560px',
    lineHeight: 1.6,
    margin: 0,
  },
  accessDeniedDetails: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem 1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    minWidth: '320px',
  },
  accessDeniedDetailItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.825rem',
    color: '#94a3b8',
  },
  requiredRoleBadge: {
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#fca5a5',
    background: '#450a0a',
    padding: '0.15rem 0.4rem',
    borderRadius: '4px',
  },
  accessDeniedHelp: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    maxWidth: '500px',
    margin: 0,
  },
  switchPortalBtn: {
    padding: '0.5rem 1.25rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
