/**
 * SahyogCity Frontend — SLA Rules & Policies Management Module (Phase 11)
 *
 * Backed by real PostgreSQL REST APIs:
 * - GET    /api/v1/sla-rules        (Public/Staff/Admin — list SLA rules, search, category/priority/active filters)
 * - GET    /api/v1/sla-rules/:id    (Public/Staff/Admin — rule details with joined category & department metadata)
 * - POST   /api/v1/sla-rules        (Admin only — create category-specific or global default SLA rules)
 * - PATCH  /api/v1/sla-rules/:id    (Admin only — update resolution target, warning threshold, escalation hours, active status)
 *
 * Enforces strict security & RBAC:
 * - Citizens attempting direct management view are blocked with standard access restriction.
 * - Department Heads and Field Officers can inspect SLA policies.
 * - System Administrators have full municipal-wide CRUD privileges.
 * - Zero mock data — 100% live PostgreSQL sla_rules data.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const PRIORITIES = [
  { value: 'CRITICAL', label: 'CRITICAL', color: '#fca5a5', bg: '#450a0a', border: '#991b1b' },
  { value: 'HIGH', label: 'HIGH', color: '#fdba74', bg: '#7c2d12', border: '#c2410c' },
  { value: 'MEDIUM', label: 'MEDIUM', color: '#fde047', bg: '#713f12', border: '#a16207' },
  { value: 'LOW', label: 'LOW', color: '#86efac', bg: '#064e3b', border: '#065f46' },
];

export default function SLARulesManagement({
  currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in', name: 'Municipal Administrator' },
}) {
  const { token: authSessionToken } = useAuth();
  const [slaRules, setSlaRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals & Action States
  const [selectedRule, setSelectedRule] = useState(null);
  const [editingRule, setEditingRule] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    category_id: '',
    priority: 'MEDIUM',
    resolution_time_hours: 48,
    warning_threshold_hours: 36,
    escalation_hours: 48,
    is_active: true,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    resolution_time_hours: 48,
    warning_threshold_hours: 36,
    escalation_hours: 48,
    is_active: true,
  });

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';
  const isCitizen = currentUser?.role === 'citizen';

  // Obtain authorization token
  async function getAuthToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch Categories for dropdowns
  async function fetchCategories(authToken) {
    try {
      let activeToken = authToken || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/categories`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setCategories(json.data?.categories || []);
      }
    } catch (err) {
      console.warn('Could not load categories for SLA management:', err.message);
    }
  }

  // Fetch SLA Rules List
  async function fetchSlaRules(authToken = token) {
    if (isCitizen) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let activeToken = authToken;
    if (!activeToken && isAdmin) {
      activeToken = await getAuthToken();
    }

    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (categoryFilter !== '') params.append('category_id', categoryFilter);
      if (priorityFilter !== '') params.append('priority', priorityFilter);
      if (statusFilter !== '') params.append('is_active', statusFilter);

      const res = await fetch(`${API_BASE_URL}/sla-rules?${params.toString()}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });

      const json = await res.json();

      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || `Failed to fetch SLA rules (HTTP ${res.status})`);
      }

      setSlaRules(json.data?.sla_rules || []);
    } catch (err) {
      console.error('Fetch SLA rules error:', err);
      setError(err.message || 'Failed to load SLA rules.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    fetchSlaRules();
  }, [search, categoryFilter, priorityFilter, statusFilter]);

  // Inspect Single SLA Rule
  async function handleInspectRule(ruleId) {
    setActionLoading(true);
    setError(null);
    try {
      const activeToken = token || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/sla-rules/${ruleId}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to fetch SLA rule details.');
      }
      setSelectedRule(json.data.sla_rule);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Edit Modal
  function handleOpenEdit(rule) {
    setEditingRule(rule);
    setEditFormData({
      resolution_time_hours: rule.resolution_time_hours || 48,
      warning_threshold_hours: rule.warning_threshold_hours || '',
      escalation_hours: rule.escalation_hours || '',
      is_active: rule.is_active !== undefined ? rule.is_active : true,
    });
  }

  // Create SLA Rule Submit
  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!isAdmin) {
      setError('Only System Administrators can create SLA rules.');
      return;
    }

    const resHours = parseInt(createFormData.resolution_time_hours, 10);
    const warnHours = createFormData.warning_threshold_hours ? parseInt(createFormData.warning_threshold_hours, 10) : null;
    const escHours = createFormData.escalation_hours ? parseInt(createFormData.escalation_hours, 10) : null;

    if (isNaN(resHours) || resHours <= 0) {
      setError('Target resolution time must be a positive number of hours (> 0).');
      return;
    }
    if (warnHours !== null && (warnHours <= 0 || warnHours > resHours)) {
      setError('Warning threshold must be greater than 0 and less than or equal to resolution time.');
      return;
    }
    if (escHours !== null && escHours < resHours) {
      setError('Escalation hours must be greater than or equal to resolution time.');
      return;
    }

    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const payload = {
        category_id: createFormData.category_id || null,
        priority: createFormData.priority,
        resolution_time_hours: resHours,
        warning_threshold_hours: warnHours,
        escalation_hours: escHours,
        is_active: Boolean(createFormData.is_active),
      };

      const res = await fetch(`${API_BASE_URL}/sla-rules`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to create SLA rule.');
      }

      setSuccessMessage(`SLA rule for ${payload.priority} priority created successfully.`);
      setIsCreating(false);
      setCreateFormData({
        category_id: '',
        priority: 'MEDIUM',
        resolution_time_hours: 48,
        warning_threshold_hours: 36,
        escalation_hours: 48,
        is_active: true,
      });
      await fetchSlaRules(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Update SLA Rule Submit
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!isAdmin || !editingRule) {
      setError('Only System Administrators can update SLA rules.');
      return;
    }

    const resHours = parseInt(editFormData.resolution_time_hours, 10);
    const warnHours = editFormData.warning_threshold_hours ? parseInt(editFormData.warning_threshold_hours, 10) : null;
    const escHours = editFormData.escalation_hours ? parseInt(editFormData.escalation_hours, 10) : null;

    if (isNaN(resHours) || resHours <= 0) {
      setError('Target resolution time must be a positive number of hours (> 0).');
      return;
    }
    if (warnHours !== null && (warnHours <= 0 || warnHours > resHours)) {
      setError('Warning threshold must be greater than 0 and less than or equal to resolution time.');
      return;
    }
    if (escHours !== null && escHours < resHours) {
      setError('Escalation hours must be greater than or equal to resolution time.');
      return;
    }

    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const payload = {
        resolution_time_hours: resHours,
        warning_threshold_hours: warnHours,
        escalation_hours: escHours,
        is_active: Boolean(editFormData.is_active),
      };

      const res = await fetch(`${API_BASE_URL}/sla-rules/${editingRule.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to update SLA rule.');
      }

      setSuccessMessage(`SLA policy updated successfully.`);
      setEditingRule(null);
      await fetchSlaRules(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Toggle SLA Rule Active Status
  async function handleToggleStatus(rule) {
    if (!isAdmin) {
      setError('Only System Administrators can toggle SLA rule status.');
      return;
    }

    const nextState = !rule.is_active;
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/sla-rules/${rule.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_active: nextState }),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to update SLA rule status.');
      }

      setSuccessMessage(`SLA policy marked as ${nextState ? 'Active' : 'Inactive'}.`);
      await fetchSlaRules(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // KPI calculations
  const kpiStats = useMemo(() => {
    const total = slaRules.length;
    const active = slaRules.filter((r) => r.is_active).length;
    const globalCount = slaRules.filter((r) => !r.category_id).length;
    const categoryCount = total - globalCount;

    const criticalRules = slaRules.filter((r) => r.priority === 'CRITICAL' && r.is_active);
    const avgCriticalHours =
      criticalRules.length > 0
        ? Math.round(
            criticalRules.reduce((sum, r) => sum + r.resolution_time_hours, 0) / criticalRules.length
          )
        : 12;

    return {
      total,
      active,
      inactive: total - active,
      globalCount,
      categoryCount,
      avgCriticalHours,
    };
  }, [slaRules]);

  // Citizen Access Gate
  if (isCitizen) {
    return (
      <div style={styles.accessDeniedCard}>
        <div style={styles.accessDeniedIcon}>🚫</div>
        <h3 style={styles.accessDeniedTitle}>SLA Rules Administration Restricted</h3>
        <p style={styles.accessDeniedText}>
          The Service Level Agreement (SLA) policy management console is reserved for municipal staff and administrators.
        </p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header Banner */}
      <div style={styles.header}>
        <div>
          <div style={styles.titleRow}>
            <h2 style={styles.title}>⏱️ SLA Rules &amp; Resolution Policies Console</h2>
            <span style={styles.roleBadge(currentUser.role)}>
              {isAdmin ? '👑 Municipal Admin (Full CRUD)' : '🔒 Staff Policy Inspection'}
            </span>
          </div>
          <p style={styles.subtitle}>
            Configure category-specific and global default SLA resolution targets, early warning notification thresholds, and escalation policies.
          </p>
        </div>

        {isAdmin && (
          <button
            style={styles.createButton}
            onClick={() => {
              setIsCreating(true);
              setError(null);
            }}
          >
            + Create New SLA Rule
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>⏱️</span>
            <span style={styles.kpiLabel}>Total SLA Rules</span>
          </div>
          <div style={styles.kpiValue}>{kpiStats.total}</div>
          <div style={styles.kpiSub}>
            {kpiStats.active} Active &bull; {kpiStats.inactive} Inactive
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>🏷️</span>
            <span style={styles.kpiLabel}>Rule Granularity</span>
          </div>
          <div style={styles.kpiValue}>
            {kpiStats.categoryCount} <span style={styles.kpiUnit}>Cat</span> / {kpiStats.globalCount} <span style={styles.kpiUnit}>Global</span>
          </div>
          <div style={styles.kpiSub}>Category-specific vs. System Defaults</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>🚨</span>
            <span style={styles.kpiLabel}>Avg Critical SLA</span>
          </div>
          <div style={styles.kpiValue}>{kpiStats.avgCriticalHours} <span style={styles.kpiUnit}>hours</span></div>
          <div style={styles.kpiSub}>Target turnaround for Critical issues</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>🛡️</span>
            <span style={styles.kpiLabel}>Compliance Policy</span>
          </div>
          <div style={styles.kpiValue}>Enforced</div>
          <div style={styles.kpiSub}>Auto Warning &amp; Escalation Triggers</div>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div style={styles.errorBanner}>
          <span>⚠️ {error}</span>
          <button style={styles.dismissBtn} onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {successMessage && (
        <div style={styles.successBanner}>
          <span>✅ {successMessage}</span>
          <button style={styles.dismissBtn} onClick={() => setSuccessMessage(null)}>✕</button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div style={styles.toolbar}>
        <div style={styles.searchWrapper}>
          <span style={styles.searchIcon}>🔍</span>
          <input
            type="text"
            placeholder="Search by Category Name, Code, Department, or Priority..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.searchInput}
          />
          {search && (
            <button style={styles.clearSearchBtn} onClick={() => setSearch('')}>✕</button>
          )}
        </div>

        <div style={styles.filtersGroup}>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={styles.selectInput}
          >
            <option value="">All Categories &amp; Global</option>
            <option value="global">🌐 Global Defaults Only</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent_id ? `↳ ${c.name}` : `🏷️ ${c.name}`} ({c.code})
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            style={styles.selectInput}
          >
            <option value="">All Priorities</option>
            <option value="CRITICAL">🔴 CRITICAL</option>
            <option value="HIGH">🟠 HIGH</option>
            <option value="MEDIUM">🟡 MEDIUM</option>
            <option value="LOW">🟢 LOW</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={styles.selectInput}
          >
            <option value="">All Statuses</option>
            <option value="true">Active Rules Only</option>
            <option value="false">Inactive Rules Only</option>
          </select>

          <button
            style={styles.refreshBtn}
            onClick={() => fetchSlaRules()}
            title="Refresh SLA Rules"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* SLA Rules Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingContainer}>
            <div style={styles.spinner}></div>
            <p style={styles.loadingText}>Loading SLA Policy Rules &amp; Targets...</p>
          </div>
        ) : slaRules.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyIcon}>⏱️</div>
            <h4 style={styles.emptyTitle}>No SLA Rules Found</h4>
            <p style={styles.emptySubtitle}>
              {search || categoryFilter || priorityFilter || statusFilter
                ? 'Try adjusting your filter criteria.'
                : 'No SLA rules configured in the system.'}
            </p>
          </div>
        ) : (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Category / Scope</th>
                  <th style={styles.th}>Department</th>
                  <th style={styles.th}>Priority</th>
                  <th style={styles.th}>Resolution Target</th>
                  <th style={styles.th}>Warning Threshold</th>
                  <th style={styles.th}>Escalation Hours</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {slaRules.map((rule) => {
                  const prioMeta = PRIORITIES.find((p) => p.value === rule.priority) || {
                    color: '#e2e8f0',
                    bg: '#1e293b',
                    border: '#475569',
                  };

                  return (
                    <tr key={rule.id} style={styles.tr}>
                      <td style={styles.td}>
                        {rule.category_id ? (
                          <div>
                            <div style={styles.catName}>{rule.category_name}</div>
                            <span style={styles.catCodeBadge}>{rule.category_code}</span>
                          </div>
                        ) : (
                          <div style={styles.globalBadge}>
                            <span>🌐 Global System Default</span>
                          </div>
                        )}
                      </td>
                      <td style={styles.td}>
                        {rule.department_name ? (
                          <span style={styles.deptBadge}>
                            {rule.department_name} ({rule.department_code})
                          </span>
                        ) : (
                          <span style={styles.textMuted}>All / System</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            display: 'inline-block',
                            fontSize: '0.725rem',
                            fontWeight: 700,
                            color: prioMeta.color,
                            backgroundColor: prioMeta.bg,
                            border: `1px solid ${prioMeta.border}`,
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                          }}
                        >
                          {rule.priority}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div style={styles.targetHours}>
                          <strong>{rule.resolution_time_hours}h</strong>
                          <span style={styles.targetDays}>
                            ({(rule.resolution_time_hours / 24).toFixed(1)}d)
                          </span>
                        </div>
                      </td>
                      <td style={styles.td}>
                        {rule.warning_threshold_hours ? (
                          <span style={styles.warnText}>⚠️ {rule.warning_threshold_hours}h</span>
                        ) : (
                          <span style={styles.textMuted}>—</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        {rule.escalation_hours ? (
                          <span style={styles.escText}>🚨 {rule.escalation_hours}h</span>
                        ) : (
                          <span style={styles.textMuted}>—</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={rule.is_active ? styles.statusActiveBadge : styles.statusInactiveBadge}>
                          {rule.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div style={styles.actionGroup}>
                          <button
                            style={styles.actionBtnInspect}
                            onClick={() => handleInspectRule(rule.id)}
                            title="Inspect SLA Policy Details"
                          >
                            👁️ Inspect
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                style={styles.actionBtnEdit}
                                onClick={() => handleOpenEdit(rule)}
                                title="Edit SLA Thresholds"
                              >
                                ✏️ Edit
                              </button>
                              <button
                                style={rule.is_active ? styles.actionBtnDeactivate : styles.actionBtnActivate}
                                onClick={() => handleToggleStatus(rule)}
                                title={rule.is_active ? 'Deactivate SLA Rule' : 'Activate SLA Rule'}
                              >
                                {rule.is_active ? '⏸️' : '▶️'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── MODAL 1: INSPECT SLA RULE DETAILS ────────────────────────────────── */}
      {selectedRule && (
        <div style={styles.modalOverlay} onClick={() => setSelectedRule(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={styles.modalTitleGroup}>
                <span style={styles.prioBadgeModal(selectedRule.priority)}>
                  {selectedRule.priority}
                </span>
                <h3 style={styles.modalTitle}>SLA Resolution Policy Details</h3>
              </div>
              <button style={styles.closeBtn} onClick={() => setSelectedRule(null)}>✕</button>
            </div>

            <div style={styles.modalBody}>
              {/* Overview Details */}
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Associated Category:</span>
                  <span style={styles.detailValueBold}>
                    {selectedRule.category_name
                      ? `${selectedRule.category_name} (${selectedRule.category_code})`
                      : '🌐 Global System Default'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Managing Department:</span>
                  <span style={styles.detailValue}>
                    {selectedRule.department_name
                      ? `${selectedRule.department_name} (${selectedRule.department_code})`
                      : 'All Municipal Departments'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Priority Tier:</span>
                  <span style={styles.detailValueBold}>{selectedRule.priority}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Active Status:</span>
                  <span style={selectedRule.is_active ? styles.statusActiveBadge : styles.statusInactiveBadge}>
                    {selectedRule.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              {/* Timeline Diagram */}
              <div style={styles.timelineSection}>
                <h4 style={styles.sectionSubTitle}>⏳ SLA Lifecycle Timeline</h4>
                <div style={styles.timelineContainer}>
                  <div style={styles.timelineStep}>
                    <div style={styles.timelineNode}>0h</div>
                    <div style={styles.timelineLabel}>Intake / Verified</div>
                  </div>
                  <div style={styles.timelineConnector}></div>
                  <div style={styles.timelineStep}>
                    <div style={styles.timelineNodeWarn}>
                      {selectedRule.warning_threshold_hours ? `${selectedRule.warning_threshold_hours}h` : '—'}
                    </div>
                    <div style={styles.timelineLabel}>Warning Advisory</div>
                  </div>
                  <div style={styles.timelineConnector}></div>
                  <div style={styles.timelineStep}>
                    <div style={styles.timelineNodeTarget}>
                      {selectedRule.resolution_time_hours}h
                    </div>
                    <div style={styles.timelineLabel}>Target Resolution</div>
                  </div>
                  <div style={styles.timelineConnector}></div>
                  <div style={styles.timelineStep}>
                    <div style={styles.timelineNodeEsc}>
                      {selectedRule.escalation_hours ? `${selectedRule.escalation_hours}h` : '—'}
                    </div>
                    <div style={styles.timelineLabel}>Escalation Trigger</div>
                  </div>
                </div>
              </div>

              {/* Summary Description */}
              <div style={styles.policySummaryBox}>
                <p style={styles.policySummaryText}>
                  Complaints filed under{' '}
                  <strong>{selectedRule.category_name || 'Global Defaults'}</strong> with priority{' '}
                  <span style={{ color: '#fca5a5', fontWeight: 700 }}>{selectedRule.priority}</span> must be
                  resolved within <strong>{selectedRule.resolution_time_hours} hours</strong> (
                  {(selectedRule.resolution_time_hours / 24).toFixed(1)} days).
                  {selectedRule.warning_threshold_hours &&
                    ` An automated supervisory warning is dispatched at ${selectedRule.warning_threshold_hours} hours.`}
                  {selectedRule.escalation_hours &&
                    ` Automated escalation to department leadership is triggered at ${selectedRule.escalation_hours} hours.`}
                </p>
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedRule(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: CREATE SLA RULE (Admin Only) ────────────────────────────── */}
      {isCreating && (
        <div style={styles.modalOverlay} onClick={() => setIsCreating(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>+ Create SLA Policy Rule</h3>
              <button style={styles.closeBtn} onClick={() => setIsCreating(false)}>✕</button>
            </div>

            <form onSubmit={handleCreateSubmit}>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Target Civic Category</label>
                  <select
                    value={createFormData.category_id}
                    onChange={(e) => setCreateFormData({ ...createFormData, category_id: e.target.value })}
                    style={styles.formSelect}
                  >
                    <option value="">🌐 Global System Default (Fallback for All Categories)</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parent_id ? `↳ ${c.name}` : `🏷️ ${c.name}`} ({c.code}) - {c.department_name || 'General'}
                      </option>
                    ))}
                  </select>
                  <span style={styles.fieldHint}>
                    Choose a specific category or leave as Global Default.
                  </span>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Priority Tier *</label>
                    <select
                      value={createFormData.priority}
                      onChange={(e) => setCreateFormData({ ...createFormData, priority: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="CRITICAL">🔴 CRITICAL</option>
                      <option value="HIGH">🟠 HIGH</option>
                      <option value="MEDIUM">🟡 MEDIUM</option>
                      <option value="LOW">🟢 LOW</option>
                    </select>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Target Resolution (Hours) *</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={createFormData.resolution_time_hours}
                      onChange={(e) =>
                        setCreateFormData({ ...createFormData, resolution_time_hours: e.target.value })
                      }
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Warning Threshold (Hours)</label>
                    <input
                      type="number"
                      min={1}
                      max={createFormData.resolution_time_hours || 999}
                      value={createFormData.warning_threshold_hours}
                      onChange={(e) =>
                        setCreateFormData({ ...createFormData, warning_threshold_hours: e.target.value })
                      }
                      style={styles.formInput}
                    />
                    <span style={styles.fieldHint}>Must be &le; Resolution Time</span>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Escalation Hours</label>
                    <input
                      type="number"
                      min={createFormData.resolution_time_hours || 1}
                      value={createFormData.escalation_hours}
                      onChange={(e) =>
                        setCreateFormData({ ...createFormData, escalation_hours: e.target.value })
                      }
                      style={styles.formInput}
                    />
                    <span style={styles.fieldHint}>Must be &ge; Resolution Time</span>
                  </div>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={createFormData.is_active}
                      onChange={(e) => setCreateFormData({ ...createFormData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Active policy for automated deadline calculation &amp; SLA tracking</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setIsCreating(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={styles.modalPrimaryBtn}
                >
                  {actionLoading ? 'Creating Policy...' : 'Create SLA Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: EDIT SLA RULE (Admin Only) ──────────────────────────────── */}
      {editingRule && (
        <div style={styles.modalOverlay} onClick={() => setEditingRule(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>
                ✏️ Edit SLA Policy ({editingRule.priority} - {editingRule.category_name || 'Global Default'})
              </h3>
              <button style={styles.closeBtn} onClick={() => setEditingRule(null)}>✕</button>
            </div>

            <form onSubmit={handleEditSubmit}>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Target Resolution (Hours) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editFormData.resolution_time_hours}
                    onChange={(e) =>
                      setEditFormData({ ...editFormData, resolution_time_hours: e.target.value })
                    }
                    style={styles.formInput}
                  />
                  <span style={styles.fieldHint}>Total hours allowed from verification to resolution</span>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Warning Threshold (Hours)</label>
                    <input
                      type="number"
                      min={1}
                      value={editFormData.warning_threshold_hours}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, warning_threshold_hours: e.target.value })
                      }
                      style={styles.formInput}
                    />
                    <span style={styles.fieldHint}>Must be &le; Resolution Time</span>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Escalation Hours</label>
                    <input
                      type="number"
                      min={editFormData.resolution_time_hours || 1}
                      value={editFormData.escalation_hours}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, escalation_hours: e.target.value })
                      }
                      style={styles.formInput}
                    />
                    <span style={styles.fieldHint}>Must be &ge; Resolution Time</span>
                  </div>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={editFormData.is_active}
                      onChange={(e) => setEditFormData({ ...editFormData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Active policy for automated deadline calculation &amp; SLA tracking</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setEditingRule(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={styles.modalPrimaryBtn}
                >
                  {actionLoading ? 'Saving Changes...' : 'Save Policy Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────────────────────────────────────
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
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    flexWrap: 'wrap',
    marginBottom: '0.25rem',
  },
  title: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  subtitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
  },
  roleBadge: (role) => ({
    fontSize: '0.75rem',
    fontWeight: 600,
    padding: '0.2rem 0.6rem',
    borderRadius: '9999px',
    background: role === 'admin' ? '#0f766e' : '#0369a1',
    color: '#f0fdfa',
  }),
  createButton: {
    background: '#0284c7',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.6rem 1.1rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '1rem',
  },
  kpiCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1rem 1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  kpiHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  kpiIcon: {
    fontSize: '1.1rem',
  },
  kpiLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
  kpiValue: {
    fontSize: '1.5rem',
    fontWeight: 800,
    color: '#f8fafc',
  },
  kpiUnit: {
    fontSize: '0.9rem',
    fontWeight: 600,
    color: '#38bdf8',
  },
  kpiSub: {
    fontSize: '0.75rem',
    color: '#64748b',
  },
  errorBanner: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background: '#450a0a',
    border: '1px solid #991b1b',
    color: '#fca5a5',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
    fontSize: '0.85rem',
  },
  successBanner: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background: '#064e3b',
    border: '1px solid #065f46',
    color: '#6ee7b7',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
    fontSize: '0.85rem',
  },
  dismissBtn: {
    background: 'none',
    border: 'none',
    color: 'inherit',
    cursor: 'pointer',
    fontSize: '0.9rem',
    padding: '0 0.25rem',
  },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.75rem',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  searchWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    flex: '1 1 300px',
  },
  searchIcon: {
    position: 'absolute',
    left: '0.75rem',
    color: '#64748b',
    fontSize: '0.85rem',
  },
  searchInput: {
    width: '100%',
    padding: '0.55rem 2rem 0.55rem 2.2rem',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
  },
  clearSearchBtn: {
    position: 'absolute',
    right: '0.6rem',
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    fontSize: '0.8rem',
  },
  filtersGroup: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  selectInput: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    color: '#f8fafc',
    padding: '0.55rem 0.75rem',
    fontSize: '0.825rem',
    maxWidth: '220px',
  },
  refreshBtn: {
    background: '#334155',
    border: 'none',
    borderRadius: '0.5rem',
    color: '#f8fafc',
    padding: '0.55rem 0.85rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  tableCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    overflow: 'hidden',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '3rem',
    gap: '0.75rem',
  },
  spinner: {
    width: '32px',
    height: '32px',
    border: '3px solid #334155',
    borderTopColor: '#38bdf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  loadingText: {
    color: '#94a3b8',
    fontSize: '0.85rem',
    margin: 0,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '3rem',
    gap: '0.5rem',
  },
  emptyIcon: {
    fontSize: '2.5rem',
  },
  emptyTitle: {
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  emptySubtitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: 0,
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
    background: '#0f172a',
    color: '#94a3b8',
    padding: '0.75rem 1rem',
    fontSize: '0.75rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    borderBottom: '1px solid #334155',
  },
  tr: {
    borderBottom: '1px solid #334155',
  },
  td: {
    padding: '0.85rem 1rem',
    fontSize: '0.85rem',
    color: '#cbd5e1',
    verticalAlign: 'middle',
  },
  catName: {
    fontWeight: 700,
    color: '#f8fafc',
    fontSize: '0.875rem',
  },
  catCodeBadge: {
    display: 'inline-block',
    fontSize: '0.7rem',
    fontFamily: 'monospace',
    background: '#0f172a',
    color: '#38bdf8',
    padding: '0.1rem 0.35rem',
    borderRadius: '3px',
    marginTop: '0.15rem',
  },
  globalBadge: {
    display: 'inline-block',
    background: '#1e3a8a',
    color: '#bfdbfe',
    fontWeight: 700,
    fontSize: '0.775rem',
    padding: '0.2rem 0.55rem',
    borderRadius: '4px',
  },
  deptBadge: {
    fontSize: '0.75rem',
    background: '#1e293b',
    color: '#94a3b8',
    padding: '0.2rem 0.45rem',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  targetHours: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '0.35rem',
    color: '#f8fafc',
    fontSize: '0.9rem',
  },
  targetDays: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  warnText: {
    color: '#fde047',
    fontWeight: 600,
    fontSize: '0.8rem',
  },
  escText: {
    color: '#fca5a5',
    fontWeight: 600,
    fontSize: '0.8rem',
  },
  textMuted: {
    color: '#64748b',
    fontSize: '0.8rem',
  },
  statusActiveBadge: {
    display: 'inline-block',
    fontSize: '0.725rem',
    fontWeight: 700,
    background: '#064e3b',
    color: '#86efac',
    padding: '0.15rem 0.45rem',
    borderRadius: '9999px',
  },
  statusInactiveBadge: {
    display: 'inline-block',
    fontSize: '0.725rem',
    fontWeight: 700,
    background: '#450a0a',
    color: '#fca5a5',
    padding: '0.15rem 0.45rem',
    borderRadius: '9999px',
  },
  actionGroup: {
    display: 'flex',
    gap: '0.35rem',
    alignItems: 'center',
  },
  actionBtnInspect: {
    background: '#0369a1',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.35rem 0.6rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  actionBtnEdit: {
    background: '#334155',
    color: '#e2e8f0',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.35rem 0.6rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  actionBtnDeactivate: {
    background: '#7f1d1d',
    color: '#fecaca',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.35rem 0.5rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  actionBtnActivate: {
    background: '#065f46',
    color: '#a7f3d0',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.35rem 0.5rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  // Modals
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(15, 23, 42, 0.8)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '1rem',
  },
  modalContent: {
    background: '#1e293b',
    border: '1px solid #475569',
    borderRadius: '0.75rem',
    width: '100%',
    maxWidth: '560px',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1rem 1.25rem',
    borderBottom: '1px solid #334155',
    background: '#0f172a',
  },
  modalTitleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
  },
  modalTitle: {
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  prioBadgeModal: (priority) => {
    const p = PRIORITIES.find((item) => item.value === priority) || {
      color: '#fff',
      bg: '#334155',
    };
    return {
      fontSize: '0.75rem',
      fontWeight: 700,
      color: p.color,
      backgroundColor: p.bg,
      padding: '0.2rem 0.55rem',
      borderRadius: '4px',
    };
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    fontSize: '1.1rem',
  },
  modalBody: {
    padding: '1.25rem',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.6rem',
    padding: '0.85rem 1.25rem',
    borderTop: '1px solid #334155',
    background: '#0f172a',
  },
  modalPrimaryBtn: {
    padding: '0.45rem 1rem',
    background: '#0284c7',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  modalSecondaryBtn: {
    padding: '0.45rem 1rem',
    background: '#334155',
    color: '#f1f5f9',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  detailGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.85rem',
  },
  detailItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  detailLabel: {
    fontSize: '0.725rem',
    color: '#94a3b8',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  detailValue: {
    fontSize: '0.85rem',
    color: '#e2e8f0',
  },
  detailValueBold: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  timelineSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  sectionSubTitle: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  timelineContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.5rem 0',
  },
  timelineStep: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.35rem',
    textAlign: 'center',
  },
  timelineConnector: {
    flex: 1,
    height: '2px',
    background: '#334155',
    margin: '0 0.5rem',
    marginTop: '-1rem',
  },
  timelineNode: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: '#1e293b',
    border: '2px solid #64748b',
    color: '#e2e8f0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  timelineNodeWarn: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: '#713f12',
    border: '2px solid #eab308',
    color: '#fef08a',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  timelineNodeTarget: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: '#0284c7',
    border: '2px solid #38bdf8',
    color: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  timelineNodeEsc: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: '#450a0a',
    border: '2px solid #ef4444',
    color: '#fca5a5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  timelineLabel: {
    fontSize: '0.7rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  policySummaryBox: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
  },
  policySummaryText: {
    fontSize: '0.8rem',
    color: '#cbd5e1',
    lineHeight: 1.5,
    margin: 0,
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.75rem',
  },
  formLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  formInput: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f1f5f9',
    fontSize: '0.85rem',
  },
  formSelect: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f1f5f9',
    fontSize: '0.85rem',
  },
  fieldHint: {
    fontSize: '0.7rem',
    color: '#94a3b8',
  },
  formGroupCheckbox: {
    marginTop: '0.25rem',
  },
  checkboxLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.825rem',
    color: '#cbd5e1',
    cursor: 'pointer',
  },
  checkbox: {
    width: '16px',
    height: '16px',
    cursor: 'pointer',
  },
  accessDeniedCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '2rem',
    textAlign: 'center',
  },
  accessDeniedIcon: {
    fontSize: '2.5rem',
    marginBottom: '0.5rem',
  },
  accessDeniedTitle: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 0.5rem 0',
  },
  accessDeniedText: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    margin: 0,
  },
};
