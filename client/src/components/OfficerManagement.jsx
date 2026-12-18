/**
 * SahyogCity Frontend — Officer Management & Workload Roster Module (Phase 11)
 *
 * Backed by real Phase 3D REST APIs:
 * - GET    /api/v1/officers        (Staff/Admin — list officers, search, dept & availability filtering, pagination)
 * - GET    /api/v1/officers/:id    (Staff/Admin — single officer details)
 * - POST   /api/v1/officers        (Admin only — appoint/register new officer from existing user)
 * - PATCH  /api/v1/officers/:id    (Dept Head own dept / Admin global — edit designation, badge, workload, availability, dept)
 *
 * Enforces strict security & RBAC:
 * - Citizens are completely blocked from accessing this management interface.
 * - Field Officers have read-only visibility into their assigned department roster.
 * - Department Heads can view and modify availability/workload for officers in their department.
 * - System Administrators have full municipal-wide oversight, creation, and department reassignment authority.
 * - Zero mock data — 100% live PostgreSQL data.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function OfficerManagement({
  currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in', name: 'Municipal Administrator' },
}) {
  const { token: authSessionToken } = useAuth();
  const [officers, setOfficers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [candidateUsers, setCandidateUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modals & Action States
  const [selectedOfficer, setSelectedOfficer] = useState(null);
  const [editingOfficer, setEditingOfficer] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    user_id: '',
    department_id: '',
    designation: '',
    badge_number: '',
    is_available: true,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    designation: '',
    badge_number: '',
    is_available: true,
    current_workload: 0,
    department_id: '',
  });

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';
  const isDeptHead = currentUser?.role === 'department_head';
  const isOfficer = currentUser?.role === 'officer';
  const isCitizen = currentUser?.role === 'citizen';
  const canManageOfficers = isAdmin || isDeptHead;

  function canManageOfficerRow(off) {
    if (!off) return false;
    if (isAdmin) return true;
    if (!isDeptHead) return false;
    if (off.user_id && currentUser?.id && off.user_id === currentUser.id) return false;
    if (off.user_role && off.user_role !== 'officer') return false;
    if (off.user_is_active === false) return false;
    return true;
  }

  // Obtain authorization token
  async function getAuthToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch Auxiliary Data (Departments and Candidate Users for Admin)
  async function fetchAuxiliaryData(authToken) {
    if (!isAdmin) return;
    try {
      // Fetch departments for dropdowns
      const deptRes = await fetch(`${API_BASE_URL}/departments`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const deptData = await deptRes.json();
      if (deptRes.ok && deptData.status === 'success') {
        setDepartments(deptData.data?.departments || []);
      }

      // Fetch users to populate candidate selection for new officer creation
      const userRes = await fetch(`${API_BASE_URL}/users?limit=50`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const userData = await userRes.json();
      if (userRes.ok && userData.status === 'success') {
        setCandidateUsers(userData.data?.users || []);
      }
    } catch (err) {
      console.warn('Could not load auxiliary options:', err.message);
    }
  }

  // Fetch Officers List
  async function fetchOfficers(targetPage = page, authToken = token) {
    if (isCitizen) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let activeToken = authToken;
    if (!activeToken) {
      activeToken = await getAuthToken();
    }

    if (!activeToken) {
      setError('Authentication required. Please sign in with staff credentials.');
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams();
      params.append('page', targetPage.toString());
      params.append('limit', '10');

      if (search.trim()) params.append('search', search.trim());
      if (isAdmin && departmentFilter) params.append('department_id', departmentFilter);
      if (availabilityFilter !== '') params.append('is_available', availabilityFilter);

      const res = await fetch(`${API_BASE_URL}/officers?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setOfficers(json.data?.officers || []);
        setPagination(json.data?.pagination || { page: targetPage, limit: 10, total: 0, totalPages: 1 });
      } else {
        setError(json.message || 'Failed to fetch officer roster.');
      }
    } catch (err) {
      setError(`Network error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  // Initial Load
  useEffect(() => {
    async function init() {
      const activeToken = await getAuthToken();
      if (activeToken) {
        fetchAuxiliaryData(activeToken);
      }
      fetchOfficers(page, activeToken);
    }
    init();
  }, [page, departmentFilter, availabilityFilter, currentUser]);

  // Handle Search Submission
  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    fetchOfficers(1);
  }

  // View Officer Details
  async function handleViewDetails(officerId) {
    setActionLoading(true);
    let activeToken = token || (await getAuthToken());
    try {
      const res = await fetch(`${API_BASE_URL}/officers/${officerId}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setSelectedOfficer(json.data.officer);
      } else {
        alert(json.message || 'Could not fetch officer details.');
      }
    } catch (err) {
      alert(`Error fetching officer details: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Create Modal (Admin Only)
  function handleOpenCreate() {
    setCreateFormData({
      user_id: candidateUsers[0]?.id || '',
      department_id: departments[0]?.id || '',
      designation: 'Field Inspector',
      badge_number: '',
      is_available: true,
    });
    setIsCreating(true);
  }

  // Open Edit Modal
  function handleOpenEdit(off) {
    if (!canManageOfficerRow(off)) return;
    setEditingOfficer(off);
    setEditFormData({
      designation: off.designation || '',
      badge_number: off.badge_number || '',
      is_available: off.is_available !== undefined ? off.is_available : true,
      current_workload: off.current_workload || 0,
      department_id: off.department_id || '',
    });
  }

  // Submit Officer Creation
  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!isAdmin) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const payload = {
        user_id: createFormData.user_id,
        department_id: createFormData.department_id,
        designation: createFormData.designation.trim(),
        badge_number: createFormData.badge_number.trim() || undefined,
        is_available: createFormData.is_available,
      };

      const res = await fetch(`${API_BASE_URL}/officers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Officer "${json.data.officer.user_name || 'Record'}" registered successfully.`);
        setIsCreating(false);
        fetchOfficers(1);
        fetchAuxiliaryData(activeToken);
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to create officer record.');
      }
    } catch (err) {
      alert(`Error creating officer: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Submit Officer Edit
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editingOfficer) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const payload = {
        designation: editFormData.designation.trim(),
        badge_number: editFormData.badge_number.trim() || null,
        is_available: editFormData.is_available,
        current_workload: parseInt(editFormData.current_workload, 10) || 0,
      };

      if (isAdmin && editFormData.department_id) {
        payload.department_id = editFormData.department_id;
      }

      const res = await fetch(`${API_BASE_URL}/officers/${editingOfficer.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Officer "${json.data.officer.user_name}" updated successfully.`);
        setEditingOfficer(null);
        fetchOfficers(page);
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to update officer.');
      }
    } catch (err) {
      alert(`Error updating officer: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Quick Toggle Availability
  async function handleToggleAvailability(off) {
    if (!canManageOfficerRow(off)) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const newStatus = !off.is_available;
      const res = await fetch(`${API_BASE_URL}/officers/${off.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_available: newStatus }),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Officer "${off.user_name}" is now marked as ${newStatus ? 'AVAILABLE' : 'BUSY'}.`);
        fetchOfficers(page);
        setTimeout(() => setSuccessMessage(null), 3500);
      } else {
        alert(json.message || 'Failed to toggle officer availability.');
      }
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // ─── 1. Citizen Gate ────────────────────────────────────────────────────────
  if (isCitizen) {
    return (
      <div style={styles.restrictedCard}>
        <div style={styles.restrictedIcon}>🔒</div>
        <h3 style={styles.restrictedTitle}>Staff Access Required</h3>
        <p style={styles.restrictedText}>
          The Municipal Officer Management and Workload Roster is restricted exclusively to authenticated municipal staff
          (<strong>Field Officers</strong>, <strong>Department Heads</strong>, and <strong>System Administrators</strong>).
        </p>
        <div style={styles.restrictedBadge}>Current Role: Citizen (Restricted)</div>
      </div>
    );
  }

  // ─── Workload Calculations for Roster Summary ───────────────────────────────
  const totalOfficersCount = officers.length;
  const availableOfficersCount = officers.filter((o) => o.is_available).length;
  const highWorkloadCount = officers.filter((o) => (o.current_workload || 0) >= 4).length;
  const totalWorkloadSum = officers.reduce((sum, o) => sum + (o.current_workload || 0), 0);
  const avgWorkload = totalOfficersCount > 0 ? (totalWorkloadSum / totalOfficersCount).toFixed(1) : '0.0';

  // ─── 2. Officer Management & Workload Console ───────────────────────────────
  return (
    <div style={styles.container}>
      {/* Header Row */}
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>👮 Municipal Officer Management &amp; Workload Roster</h2>
          <p style={styles.subtitle}>
            {isAdmin && 'City-wide field officer roster, department assignments, workload balancing, and profile management.'}
            {isDeptHead && 'Department officer dispatch roster, active workload inspection, and availability management.'}
            {isOfficer && 'Department field officer roster overview and availability status.'}
          </p>
        </div>
        <div style={styles.headerActions}>
          {isAdmin && (
            <button style={styles.createBtn} onClick={handleOpenCreate}>
              ➕ Appoint Officer
            </button>
          )}
          <button style={styles.refreshBtn} onClick={() => fetchOfficers(page)} disabled={loading}>
            {loading ? 'Refreshing…' : '🔄 Refresh Roster'}
          </button>
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div style={styles.successBanner}>
          <span>✅ {successMessage}</span>
          <button style={styles.closeAlertBtn} onClick={() => setSuccessMessage(null)}>✕</button>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div style={styles.errorBanner}>
          <span>⚠️ {error}</span>
          <button style={styles.closeAlertBtn} onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {/* Quick Workload Roster Summary Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Total Visible Officers</span>
          <span style={styles.kpiValue}>{pagination.total || totalOfficersCount}</span>
          <span style={styles.kpiSub}>Active in current scope</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Available for Assignment</span>
          <span style={styles.kpiValueGreen}>{availableOfficersCount}</span>
          <span style={styles.kpiSub}>Ready for dispatch</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>High Workload Officers</span>
          <span style={highWorkloadCount > 0 ? styles.kpiValueRed : styles.kpiValueNeutral}>
            {highWorkloadCount}
          </span>
          <span style={styles.kpiSub}>≥ 4 active tasks</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Avg Workload per Officer</span>
          <span style={styles.kpiValueBlue}>{avgWorkload}</span>
          <span style={styles.kpiSub}>tasks / officer</span>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div style={styles.filterBar}>
        <form onSubmit={handleSearchSubmit} style={styles.searchForm}>
          <input
            type="text"
            placeholder="Search officer name, designation, badge…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.searchInput}
          />
          <button type="submit" style={styles.searchBtn} disabled={loading}>
            🔍 Search
          </button>
          {search && (
            <button
              type="button"
              style={styles.clearBtn}
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </form>

        <div style={styles.filtersGroup}>
          {/* Department Filter (Admin only) */}
          {isAdmin && (
            <div style={styles.filterItem}>
              <label style={styles.filterLabel}>Department:</label>
              <select
                style={styles.select}
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Availability Filter */}
          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Availability:</label>
            <select
              style={styles.select}
              value={availabilityFilter}
              onChange={(e) => {
                setAvailabilityFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="true">Available Only</option>
              <option value="false">Busy / Unavailable Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Officers Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={styles.loadingState}>
            <div style={styles.spinner} />
            <span>Loading municipal officer roster…</span>
          </div>
        ) : officers.length === 0 ? (
          <div style={styles.emptyState}>
            <span style={styles.emptyIcon}>👮</span>
            <p style={styles.emptyTitle}>No officers found</p>
            <p style={styles.emptySub}>No officers match the current filter or search criteria.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Officer / Identity</th>
                <th style={styles.th}>Department</th>
                <th style={styles.th}>Badge &amp; Title</th>
                <th style={styles.th}>Workload</th>
                <th style={styles.th}>Availability</th>
                <th style={styles.thRight}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {officers.map((off) => (
                <tr key={off.id} style={styles.tr}>
                  <td style={styles.td}>
                    <div style={styles.officerMainInfo}>
                      <span style={styles.officerNameText}>{off.user_name || 'Officer'}</span>
                      <span style={styles.officerEmailText}>{off.user_email}</span>
                      {off.user_phone && <span style={styles.officerPhoneText}>📞 {off.user_phone}</span>}
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={styles.deptInfo}>
                      <span style={styles.deptNameText}>{off.department_name || 'Municipal Department'}</span>
                      <span style={styles.deptCodeBadge}>{off.department_code || 'DEPT'}</span>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={styles.badgeTitleInfo}>
                      <span style={styles.designationText}>{off.designation || 'Field Officer'}</span>
                      <span style={styles.badgeText}>{off.badge_number ? `#${off.badge_number}` : 'No Badge'}</span>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={styles.workloadWrapper}>
                      <span style={styles.workloadBadge(off.current_workload)}>
                        {off.current_workload} active tasks
                      </span>
                      <div style={styles.workloadBarContainer}>
                        <div
                          style={styles.workloadBarFill(off.current_workload)}
                        />
                      </div>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.statusChip(off.is_available)}>
                      {off.is_available ? '● Available' : '○ Busy'}
                    </span>
                  </td>
                  <td style={styles.tdRight}>
                    <div style={styles.actionButtonsGroup}>
                      <button
                        style={styles.detailsBtn}
                        onClick={() => handleViewDetails(off.id)}
                        disabled={actionLoading}
                        title="View Full Officer Profile"
                      >
                        Details
                      </button>

                      {canManageOfficerRow(off) && (
                        <>
                          <button
                            style={styles.editBtn}
                            onClick={() => handleOpenEdit(off)}
                            disabled={actionLoading}
                            title="Edit Officer Details"
                          >
                            Edit
                          </button>
                          <button
                            style={styles.toggleBtn(off.is_available)}
                            onClick={() => handleToggleAvailability(off)}
                            disabled={actionLoading}
                            title={off.is_available ? 'Mark as Busy' : 'Mark as Available'}
                          >
                            {off.is_available ? 'Set Busy' : 'Set Avail'}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Bar */}
      <div style={styles.paginationBar}>
        <span style={styles.paginationInfo}>
          Showing {officers.length} of {pagination.total} registered officers (Page {pagination.page} of {pagination.totalPages})
        </span>
        <div style={styles.paginationControls}>
          <button
            style={styles.pageBtn}
            disabled={pagination.page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Previous
          </button>
          <span style={styles.pageNumberBadge}>{pagination.page}</span>
          <button
            style={styles.pageBtn}
            disabled={pagination.page >= pagination.totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next →
          </button>
        </div>
      </div>

      {/* MODAL 1: Officer Details Modal */}
      {selectedOfficer && (
        <div style={styles.modalOverlay} onClick={() => setSelectedOfficer(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>👮 Officer Profile &amp; Workload Details</h3>
              <button style={styles.modalCloseBtn} onClick={() => setSelectedOfficer(null)}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Officer Name:</span>
                  <span style={styles.detailValueBold}>{selectedOfficer.user_name}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Badge Number:</span>
                  <span style={styles.badgeHighlight}>
                    {selectedOfficer.badge_number ? `#${selectedOfficer.badge_number}` : 'None Assigned'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Email Address:</span>
                  <span style={styles.detailValue}>{selectedOfficer.user_email}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Phone:</span>
                  <span style={styles.detailValue}>{selectedOfficer.user_phone || 'Not provided'}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Department:</span>
                  <span style={styles.detailValue}>
                    {selectedOfficer.department_name} ({selectedOfficer.department_code})
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Designation / Title:</span>
                  <span style={styles.detailValue}>{selectedOfficer.designation}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Active Workload:</span>
                  <span style={styles.workloadBadge(selectedOfficer.current_workload)}>
                    {selectedOfficer.current_workload} active tasks
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Availability Status:</span>
                  <span style={styles.statusChip(selectedOfficer.is_available)}>
                    {selectedOfficer.is_available ? '● Available for Dispatch' : '○ Busy / Unavailable'}
                  </span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Officer Record UUID:</span>
                  <code style={styles.codeText}>{selectedOfficer.id}</code>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Linked User UUID:</span>
                  <code style={styles.codeText}>{selectedOfficer.user_id}</code>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Registered On:</span>
                  <span style={styles.detailValue}>
                    {selectedOfficer.created_at ? new Date(selectedOfficer.created_at).toLocaleString() : '—'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Last Updated:</span>
                  <span style={styles.detailValue}>
                    {selectedOfficer.updated_at ? new Date(selectedOfficer.updated_at).toLocaleString() : '—'}
                  </span>
                </div>
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedOfficer(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Create / Appoint Officer Modal (Admin Only) */}
      {isCreating && isAdmin && (
        <div style={styles.modalOverlay} onClick={() => setIsCreating(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleCreateSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>➕ Appoint &amp; Register Municipal Officer</h3>
                <button type="button" style={styles.modalCloseBtn} onClick={() => setIsCreating(false)}>✕</button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Select User Account *</label>
                  {candidateUsers.length > 0 ? (
                    <select
                      required
                      value={createFormData.user_id}
                      onChange={(e) => setCreateFormData({ ...createFormData, user_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="">Select a user account...</option>
                      {candidateUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email}) — Current Role: {u.role_id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      placeholder="Enter user account UUID..."
                      value={createFormData.user_id}
                      onChange={(e) => setCreateFormData({ ...createFormData, user_id: e.target.value })}
                      style={styles.formInput}
                    />
                  )}
                  <span style={styles.fieldHint}>
                    Appointing this user will automatically transition their platform role to <strong>officer</strong>.
                  </span>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Assigned Department *</label>
                  <select
                    required
                    value={createFormData.department_id}
                    onChange={(e) => setCreateFormData({ ...createFormData, department_id: e.target.value })}
                    style={styles.formSelect}
                  >
                    <option value="">Select department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Designation / Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Field Inspector, Sanitation Supervisor"
                      value={createFormData.designation}
                      onChange={(e) => setCreateFormData({ ...createFormData, designation: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Badge Number</label>
                    <input
                      type="text"
                      placeholder="e.g. SAN-105"
                      value={createFormData.badge_number}
                      onChange={(e) => setCreateFormData({ ...createFormData, badge_number: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={createFormData.is_available}
                      onChange={(e) => setCreateFormData({ ...createFormData, is_available: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Available immediately for dispatch and complaint assignment</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setIsCreating(false)}
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.modalPrimaryBtn}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Appointing…' : 'Appoint Officer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Officer Modal */}
      {editingOfficer && (
        <div style={styles.modalOverlay} onClick={() => setEditingOfficer(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleEditSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>✏️ Edit Officer Record</h3>
                <button type="button" style={styles.modalCloseBtn} onClick={() => setEditingOfficer(null)}>✕</button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Officer Name</label>
                  <input
                    type="text"
                    disabled
                    value={editingOfficer.user_name || editingOfficer.user_email}
                    style={styles.formInputDisabled}
                  />
                </div>

                {isAdmin ? (
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Department Assignment (Admin Global Reassignment)</label>
                    <select
                      value={editFormData.department_id}
                      onChange={(e) => setEditFormData({ ...editFormData, department_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Department (Read-only for Department Head)</label>
                    <input
                      type="text"
                      disabled
                      value={`${editingOfficer.department_name} (${editingOfficer.department_code})`}
                      style={styles.formInputDisabled}
                    />
                  </div>
                )}

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Designation / Title *</label>
                    <input
                      type="text"
                      required
                      value={editFormData.designation}
                      onChange={(e) => setEditFormData({ ...editFormData, designation: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Badge Number</label>
                    <input
                      type="text"
                      placeholder="e.g. SAN-001"
                      value={editFormData.badge_number}
                      onChange={(e) => setEditFormData({ ...editFormData, badge_number: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Current Workload (Active Tasks)</label>
                  <input
                    type="number"
                    min="0"
                    value={editFormData.current_workload}
                    onChange={(e) => setEditFormData({ ...editFormData, current_workload: e.target.value })}
                    style={styles.formInput}
                  />
                  <span style={styles.fieldHint}>Non-negative integer representing currently assigned complaints.</span>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={editFormData.is_available}
                      onChange={(e) => setEditFormData({ ...editFormData, is_available: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Available for complaint assignment</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setEditingOfficer(null)}
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.modalPrimaryBtn}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline Styles ────────────────────────────────────────────────────────────
const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  title: {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  subtitle: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    margin: '0.25rem 0 0 0',
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  createBtn: {
    padding: '0.45rem 0.9rem',
    background: '#16a34a',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  refreshBtn: {
    padding: '0.45rem 0.9rem',
    background: '#1d4ed8',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  successBanner: {
    background: '#064e3b',
    border: '1px solid #059669',
    color: '#a7f3d0',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorBanner: {
    background: '#450a0a',
    border: '1px solid #b91c1c',
    color: '#fca5a5',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeAlertBtn: {
    background: 'none',
    border: 'none',
    color: 'inherit',
    cursor: 'pointer',
    fontSize: '1rem',
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
    gap: '1rem',
  },
  kpiCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  kpiLabel: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.025em',
  },
  kpiValue: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#f1f5f9',
  },
  kpiValueGreen: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#4ade80',
  },
  kpiValueRed: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#f87171',
  },
  kpiValueNeutral: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#cbd5e1',
  },
  kpiValueBlue: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#38bdf8',
  },
  kpiSub: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  filterBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
  },
  searchForm: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flex: 1,
    minWidth: '260px',
  },
  searchInput: {
    flex: 1,
    background: '#1e293b',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.75rem',
    color: '#f1f5f9',
    fontSize: '0.85rem',
  },
  searchBtn: {
    padding: '0.45rem 0.85rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  clearBtn: {
    padding: '0.45rem 0.65rem',
    background: '#334155',
    color: '#cbd5e1',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  filtersGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    flexWrap: 'wrap',
  },
  filterItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
  },
  filterLabel: {
    fontSize: '0.8rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  select: {
    background: '#1e293b',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.4rem 0.6rem',
    color: '#f1f5f9',
    fontSize: '0.825rem',
    cursor: 'pointer',
  },
  tableContainer: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    overflowX: 'auto',
    minHeight: '260px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
    fontSize: '0.85rem',
  },
  tableHeadRow: {
    background: '#1e293b',
    borderBottom: '1px solid #334155',
  },
  th: {
    padding: '0.75rem 1rem',
    color: '#94a3b8',
    fontWeight: 600,
    fontSize: '0.775rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  thRight: {
    padding: '0.75rem 1rem',
    color: '#94a3b8',
    fontWeight: 600,
    fontSize: '0.775rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    textAlign: 'right',
  },
  tr: {
    borderBottom: '1px solid #1e293b',
    transition: 'background 0.15s ease',
  },
  td: {
    padding: '0.75rem 1rem',
    color: '#cbd5e1',
    verticalAlign: 'middle',
  },
  tdRight: {
    padding: '0.75rem 1rem',
    textAlign: 'right',
    verticalAlign: 'middle',
  },
  officerMainInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
  },
  officerNameText: {
    fontWeight: 600,
    color: '#f8fafc',
    fontSize: '0.9rem',
  },
  officerEmailText: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  officerPhoneText: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  deptInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  deptNameText: {
    color: '#e2e8f0',
    fontWeight: 500,
  },
  deptCodeBadge: {
    display: 'inline-block',
    fontSize: '0.675rem',
    fontFamily: 'monospace',
    background: '#1e293b',
    color: '#38bdf8',
    border: '1px solid #334155',
    padding: '0.1rem 0.35rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  badgeTitleInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  designationText: {
    color: '#f1f5f9',
    fontWeight: 500,
  },
  badgeText: {
    fontSize: '0.7rem',
    fontFamily: 'monospace',
    color: '#fbbf24',
  },
  workloadWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
    minWidth: '110px',
  },
  workloadBadge: (workload) => {
    let bg = '#064e3b';
    let text = '#86efac';
    if (workload >= 5) {
      bg = '#450a0a';
      text = '#fca5a5';
    } else if (workload >= 3) {
      bg = '#713f12';
      text = '#fde047';
    }
    return {
      display: 'inline-block',
      fontSize: '0.725rem',
      fontWeight: 600,
      background: bg,
      color: text,
      padding: '0.15rem 0.45rem',
      borderRadius: '4px',
      alignSelf: 'flex-start',
    };
  },
  workloadBarContainer: {
    height: '4px',
    background: '#1e293b',
    borderRadius: '2px',
    overflow: 'hidden',
  },
  workloadBarFill: (workload) => {
    const percent = Math.min(100, Math.max(8, (workload / 8) * 100));
    let color = '#22c55e';
    if (workload >= 5) color = '#ef4444';
    else if (workload >= 3) color = '#eab308';
    return {
      width: `${percent}%`,
      height: '100%',
      background: color,
      borderRadius: '2px',
    };
  },
  statusChip: (isAvailable) => ({
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0.2rem 0.55rem',
    borderRadius: '9999px',
    fontSize: '0.725rem',
    fontWeight: 600,
    background: isAvailable ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
    color: isAvailable ? '#4ade80' : '#f87171',
    border: isAvailable ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
  }),
  actionButtonsGroup: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
  },
  detailsBtn: {
    padding: '0.3rem 0.6rem',
    background: '#0284c7',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.3rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  editBtn: {
    padding: '0.3rem 0.6rem',
    background: '#475569',
    color: '#f8fafc',
    border: 'none',
    borderRadius: '0.3rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  toggleBtn: (isAvailable) => ({
    padding: '0.3rem 0.55rem',
    background: isAvailable ? '#7f1d1d' : '#14532d',
    color: isAvailable ? '#fca5a5' : '#86efac',
    border: 'none',
    borderRadius: '0.3rem',
    fontSize: '0.725rem',
    fontWeight: 600,
    cursor: 'pointer',
  }),
  paginationBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
    padding: '0.25rem 0.5rem',
  },
  paginationInfo: {
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  paginationControls: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  pageBtn: {
    padding: '0.35rem 0.75rem',
    background: '#1e293b',
    border: '1px solid #475569',
    color: '#f1f5f9',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  pageNumberBadge: {
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#38bdf8',
    padding: '0.2rem 0.5rem',
    background: '#0f172a',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  loadingState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.75rem',
    padding: '3rem 1rem',
    color: '#94a3b8',
    fontSize: '0.875rem',
  },
  spinner: {
    width: '28px',
    height: '28px',
    border: '3px solid #334155',
    borderTopColor: '#38bdf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem 1rem',
    textAlign: 'center',
  },
  emptyIcon: {
    fontSize: '2.5rem',
    marginBottom: '0.5rem',
  },
  emptyTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 0.25rem 0',
  },
  emptySub: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    margin: 0,
  },
  restrictedCard: {
    background: '#1e293b',
    border: '1px solid #ef4444',
    borderRadius: '0.75rem',
    padding: '2rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  restrictedIcon: {
    fontSize: '2.5rem',
  },
  restrictedTitle: {
    fontSize: '1.2rem',
    fontWeight: 700,
    color: '#fca5a5',
    margin: 0,
  },
  restrictedText: {
    fontSize: '0.875rem',
    color: '#cbd5e1',
    maxWidth: '520px',
    lineHeight: 1.5,
    margin: 0,
  },
  restrictedBadge: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    background: '#0f172a',
    padding: '0.25rem 0.65rem',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0, 0, 0, 0.75)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '1rem',
  },
  modalContent: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    maxWidth: '560px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1.25rem 1.5rem',
    borderBottom: '1px solid #334155',
  },
  modalTitle: {
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  modalCloseBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.25rem',
    cursor: 'pointer',
  },
  modalBody: {
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.75rem',
    padding: '1rem 1.5rem',
    borderTop: '1px solid #334155',
  },
  modalPrimaryBtn: {
    padding: '0.45rem 1rem',
    background: '#2563eb',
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '0.85rem',
  },
  detailItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  detailItemFull: {
    gridColumn: '1 / -1',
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
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  badgeHighlight: {
    fontFamily: 'monospace',
    fontWeight: 700,
    color: '#fbbf24',
    fontSize: '0.85rem',
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#38bdf8',
    background: '#0f172a',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
    wordBreak: 'break-all',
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
  formInputDisabled: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#64748b',
    fontSize: '0.85rem',
    cursor: 'not-allowed',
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
};
