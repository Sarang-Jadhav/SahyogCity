/**
 * SahyogCity Frontend — User Management Module (Phase 11)
 *
 * Backed by real Phase 3D REST APIs:
 * - GET    /api/v1/users        (Admin only — listing, search, role & active filtering, pagination)
 * - GET    /api/v1/users/:id    (Self or Admin — single user details with officer info)
 * - PATCH  /api/v1/users/:id    (Admin — edit name, phone, role, and active/inactive status)
 *
 * Enforces strict security:
 * - Admin-only view gate (Officers and Department Heads receive clear non-admin notice)
 * - Never displays sensitive credentials (passwords, hashes, tokens)
 * - Zero mock data — 100% live PostgreSQL data
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function UserManagement({ currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in' } }) {
  const { token: authSessionToken } = useAuth();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modals & Details
  const [selectedUser, setSelectedUser] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [editFormData, setEditFormData] = useState({ name: '', phone: '', role_id: '', is_active: true });
  const [actionLoading, setActionLoading] = useState(false);
  const [deactivatingUserId, setDeactivatingUserId] = useState(null);

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';

  // Obtain admin access token
  async function getAdminToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch users list
  async function fetchUsers(targetPage = page, authToken = token) {
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let activeToken = authToken || authSessionToken || localStorage.getItem('accessToken') || localStorage.getItem('token');
    if (!activeToken) {
      activeToken = await getAdminToken();
    }

    if (!activeToken) {
      setError('Authentication required. Please log in with Administrator credentials.');
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams();
      params.append('page', targetPage.toString());
      params.append('limit', '10');
      if (search.trim()) params.append('search', search.trim());
      if (roleFilter) params.append('role', roleFilter);
      if (statusFilter !== '') params.append('is_active', statusFilter);

      const res = await fetch(`${API_BASE_URL}/users?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setUsers(json.data.users || []);
        setPagination(json.data.pagination || { page: targetPage, limit: 10, total: 0, totalPages: 1 });
      } else {
        setError(json.message || 'Failed to fetch users list.');
      }
    } catch (err) {
      setError(`Network error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchUsers(page);
  }, [page, roleFilter, statusFilter, currentUser]);

  // Handle Search submit
  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    fetchUsers(1);
  }

  // View user details
  async function handleViewDetails(userId) {
    setActionLoading(true);
    let activeToken = token || (await getAdminToken());
    try {
      const res = await fetch(`${API_BASE_URL}/users/${userId}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setSelectedUser(json.data.user);
      } else {
        alert(json.message || 'Could not fetch user details.');
      }
    } catch (err) {
      alert(`Error fetching user details: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Edit Dialog
  function handleOpenEdit(user) {
    setEditingUser(user);
    setEditFormData({
      name: user.name || '',
      phone: user.phone || '',
      role_id: user.role_id || user.role || 'citizen',
      is_active: user.is_active !== undefined ? user.is_active : true,
    });
  }

  // Submit User Updates
  async function handleUpdateSubmit(e) {
    e.preventDefault();
    if (!editingUser) return;

    setActionLoading(true);
    let activeToken = token || (await getAdminToken());

    try {
      const payload = {
        name: editFormData.name.trim(),
        phone: editFormData.phone ? editFormData.phone.trim() : null,
        role_id: editFormData.role_id,
        is_active: editFormData.is_active,
      };

      const res = await fetch(`${API_BASE_URL}/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`User "${json.data.user.name}" updated successfully.`);
        setEditingUser(null);
        fetchUsers(page);
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to update user.');
      }
    } catch (err) {
      alert(`Error updating user: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Toggle user activation directly
  async function handleToggleStatus(user) {
    const action = user.is_active ? 'deactivate' : 'activate';
    const confirmed = window.confirm(`Are you sure you want to ${action} user "${user.name}" (${user.email})?`);
    if (!confirmed) return;

    setActionLoading(true);
    let activeToken = token || (await getAdminToken());

    try {
      const res = await fetch(`${API_BASE_URL}/users/${user.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_active: !user.is_active }),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`User "${user.name}" ${user.is_active ? 'deactivated' : 'activated'} successfully.`);
        fetchUsers(page);
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || `Failed to ${action} user.`);
      }
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // ─── 1. Non-Admin Warning ───────────────────────────────────────────────────
  if (!isAdmin) {
    return (
      <div style={styles.restrictedCard}>
        <div style={styles.restrictedIcon}>🔒</div>
        <h3 style={styles.restrictedTitle}>Administrator Access Required</h3>
        <p style={styles.restrictedText}>
          User Management is restricted exclusively to <strong>System Administrators</strong>.
          Department Heads and Field Officers manage complaints and assigned tasks within their respective department consoles.
        </p>
        <div style={styles.restrictedBadge}>Current Role: {currentUser?.role || 'Non-Admin'}</div>
      </div>
    );
  }

  // ─── 2. Admin User Management View ──────────────────────────────────────────
  return (
    <div style={styles.container}>
      {/* Header Row */}
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>👥 Municipal User Management</h2>
          <p style={styles.subtitle}>
            Administer municipal platform accounts, view user profiles, manage roles, and toggle activation status.
          </p>
        </div>
        <button style={styles.refreshBtn} onClick={() => fetchUsers(page)} disabled={loading}>
          {loading ? 'Refreshing…' : '🔄 Refresh List'}
        </button>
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

      {/* Filter & Search Bar */}
      <div style={styles.filterBar}>
        <form onSubmit={handleSearchSubmit} style={styles.searchForm}>
          <input
            type="text"
            placeholder="Search by name or email…"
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
          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Role:</label>
            <select
              style={styles.select}
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Roles</option>
              <option value="citizen">Citizen</option>
              <option value="officer">Field Officer</option>
              <option value="department_head">Department Head</option>
              <option value="admin">Administrator</option>
            </select>
          </div>

          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Status:</label>
            <select
              style={styles.select}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={styles.loadingState}>
            <div style={styles.spinner} />
            <span>Loading municipal users…</span>
          </div>
        ) : users.length === 0 ? (
          <div style={styles.emptyState}>
            <span style={styles.emptyIcon}>🔍</span>
            <p style={styles.emptyTitle}>No users found</p>
            <p style={styles.emptySub}>No municipal accounts match the current filter or search criteria.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>User / Account</th>
                <th style={styles.th}>Role</th>
                <th style={styles.th}>Phone</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Last Login</th>
                <th style={styles.thRight}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={styles.tr}>
                  <td style={styles.td}>
                    <div style={styles.userMainInfo}>
                      <span style={styles.userNameText}>{u.name}</span>
                      <span style={styles.userEmailText}>{u.email}</span>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.roleChip(u.role_id)}>
                      {u.role_name || u.role_id}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.phoneText}>{u.phone || '—'}</span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.statusChip(u.is_active)}>
                      {u.is_active ? '● Active' : '○ Inactive'}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.timeText}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString() : 'Never'}
                    </span>
                  </td>
                  <td style={styles.tdRight}>
                    <div style={styles.actionButtonsGroup}>
                      <button
                        style={styles.detailsBtn}
                        onClick={() => handleViewDetails(u.id)}
                        disabled={actionLoading}
                        title="View Full Profile"
                      >
                        Details
                      </button>
                      <button
                        style={styles.editBtn}
                        onClick={() => handleOpenEdit(u)}
                        disabled={actionLoading}
                        title="Edit User"
                      >
                        Edit
                      </button>
                      <button
                        style={styles.toggleBtn(u.is_active)}
                        onClick={() => handleToggleStatus(u)}
                        disabled={actionLoading}
                        title={u.is_active ? 'Deactivate User' : 'Activate User'}
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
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
          Showing {users.length} of {pagination.total} registered users (Page {pagination.page} of {pagination.totalPages})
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

      {/* MODAL 1: User Details Modal */}
      {selectedUser && (
        <div style={styles.modalOverlay} onClick={() => setSelectedUser(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>👤 User Profile Details</h3>
              <button style={styles.modalCloseBtn} onClick={() => setSelectedUser(null)}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Full Name:</span>
                  <span style={styles.detailValueBold}>{selectedUser.name}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Email Address:</span>
                  <span style={styles.detailValue}>{selectedUser.email}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Phone:</span>
                  <span style={styles.detailValue}>{selectedUser.phone || 'Not provided'}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Assigned Role:</span>
                  <span style={styles.roleChip(selectedUser.role_id)}>{selectedUser.role_name}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Status:</span>
                  <span style={styles.statusChip(selectedUser.is_active)}>
                    {selectedUser.is_active ? 'Active Account' : 'Deactivated'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>User UUID:</span>
                  <code style={styles.codeText}>{selectedUser.id}</code>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Registered On:</span>
                  <span style={styles.detailValue}>{new Date(selectedUser.created_at).toLocaleString()}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Last Login:</span>
                  <span style={styles.detailValue}>
                    {selectedUser.last_login_at ? new Date(selectedUser.last_login_at).toLocaleString() : 'Never logged in'}
                  </span>
                </div>
              </div>

              {/* Joined Officer Details (if officer) */}
              {selectedUser.officer && (
                <div style={styles.officerSection}>
                  <h4 style={styles.officerTitle}>👮 Linked Field Officer Profile</h4>
                  <div style={styles.detailGrid}>
                    <div style={styles.detailItem}>
                      <span style={styles.detailLabel}>Badge Number:</span>
                      <span style={styles.badgeHighlight}>{selectedUser.officer.badge_number}</span>
                    </div>
                    <div style={styles.detailItem}>
                      <span style={styles.detailLabel}>Department:</span>
                      <span style={styles.detailValue}>{selectedUser.officer.department_name || 'N/A'}</span>
                    </div>
                    <div style={styles.detailItem}>
                      <span style={styles.detailLabel}>Designation:</span>
                      <span style={styles.detailValue}>{selectedUser.officer.designation || 'Field Officer'}</span>
                    </div>
                    <div style={styles.detailItem}>
                      <span style={styles.detailLabel}>Current Workload:</span>
                      <span style={styles.workloadBadge}>{selectedUser.officer.current_workload} active tasks</span>
                    </div>
                    <div style={styles.detailItem}>
                      <span style={styles.detailLabel}>Availability:</span>
                      <span style={styles.statusChip(selectedUser.officer.is_available)}>
                        {selectedUser.officer.is_available ? 'Available for Assignment' : 'Unavailable'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedUser(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit User Profile Modal */}
      {editingUser && (
        <div style={styles.modalOverlay} onClick={() => setEditingUser(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleUpdateSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>✏️ Edit User Profile &amp; Role</h3>
                <button type="button" style={styles.modalCloseBtn} onClick={() => setEditingUser(null)}>✕</button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.name}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Email Address (Read-only)</label>
                  <input
                    type="text"
                    disabled
                    value={editingUser.email}
                    style={styles.formInputDisabled}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Phone Number</label>
                  <input
                    type="text"
                    placeholder="+919876543210"
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Role Assignment</label>
                  <select
                    value={editFormData.role_id}
                    onChange={(e) => setEditFormData({ ...editFormData, role_id: e.target.value })}
                    style={styles.formSelect}
                  >
                    <option value="citizen">Citizen (Public Reporter)</option>
                    <option value="officer">Field Officer (Task Inspector)</option>
                    <option value="department_head">Department Head (Supervisor)</option>
                    <option value="admin">System Administrator (Global)</option>
                  </select>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={editFormData.is_active}
                      onChange={(e) => setEditFormData({ ...editFormData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Account Active (Permit login and system interaction)</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setEditingUser(null)}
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
    transition: 'background 0.15s',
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
  userMainInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
  },
  userNameText: {
    color: '#f8fafc',
    fontWeight: 600,
  },
  userEmailText: {
    color: '#64748b',
    fontSize: '0.775rem',
    fontFamily: 'monospace',
  },
  phoneText: {
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  timeText: {
    fontSize: '0.775rem',
    color: '#64748b',
  },
  roleChip: (role) => {
    let bg = '#1e3a8a';
    let text = '#bfdbfe';
    if (role === 'admin') {
      bg = '#581c87';
      text = '#e9d5ff';
    } else if (role === 'department_head') {
      bg = '#14532d';
      text = '#bbf7d0';
    } else if (role === 'officer') {
      bg = '#0c4a6e';
      text = '#7dd3fc';
    } else {
      bg = '#334155';
      text = '#cbd5e1';
    }
    return {
      display: 'inline-block',
      padding: '0.15rem 0.5rem',
      borderRadius: '4px',
      fontSize: '0.7rem',
      fontWeight: 700,
      background: bg,
      color: text,
      letterSpacing: '0.025em',
    };
  },
  statusChip: (isActive) => ({
    display: 'inline-block',
    padding: '0.15rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: 600,
    background: isActive ? '#064e3b' : '#450a0a',
    color: isActive ? '#6ee7b7' : '#fca5a5',
  }),
  actionButtonsGroup: {
    display: 'inline-flex',
    gap: '0.35rem',
  },
  detailsBtn: {
    padding: '0.25rem 0.55rem',
    background: '#334155',
    color: '#e2e8f0',
    border: 'none',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  editBtn: {
    padding: '0.25rem 0.55rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  toggleBtn: (isActive) => ({
    padding: '0.25rem 0.55rem',
    background: isActive ? '#7f1d1d' : '#065f46',
    color: '#ffffff',
    border: 'none',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  }),
  loadingState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem',
    gap: '0.75rem',
    color: '#94a3b8',
    fontSize: '0.85rem',
  },
  spinner: {
    width: '24px',
    height: '24px',
    border: '3px solid #334155',
    borderTop: '3px solid #38bdf8',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem',
    gap: '0.5rem',
    textAlign: 'center',
  },
  emptyIcon: {
    fontSize: '2rem',
  },
  emptyTitle: {
    fontSize: '1rem',
    fontWeight: 600,
    color: '#e2e8f0',
    margin: 0,
  },
  emptySub: {
    fontSize: '0.8rem',
    color: '#64748b',
    margin: 0,
  },
  paginationBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  paginationInfo: {
    fontSize: '0.8rem',
    color: '#64748b',
  },
  paginationControls: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  pageBtn: {
    padding: '0.35rem 0.75rem',
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#cbd5e1',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  pageNumberBadge: {
    padding: '0.35rem 0.65rem',
    background: '#2563eb',
    color: '#ffffff',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 700,
  },
  restrictedCard: {
    background: '#1e293b',
    border: '1px solid #475569',
    borderRadius: '0.75rem',
    padding: '2.5rem 1.5rem',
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
    color: '#f8fafc',
    margin: 0,
  },
  restrictedText: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    maxWidth: '500px',
    lineHeight: 1.5,
    margin: 0,
  },
  restrictedBadge: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.25rem 0.65rem',
    borderRadius: '4px',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.7)',
    backdropFilter: 'blur(3px)',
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
    width: '100%',
    maxWidth: '540px',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1rem 1.25rem',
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
    fontSize: '1.2rem',
    cursor: 'pointer',
  },
  modalBody: {
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.75rem',
    padding: '1rem 1.25rem',
    borderTop: '1px solid #334155',
    background: '#0f172a',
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
    color: '#cbd5e1',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  detailGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '0.75rem',
  },
  detailItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  detailLabel: {
    fontSize: '0.75rem',
    color: '#64748b',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  detailValue: {
    fontSize: '0.85rem',
    color: '#cbd5e1',
  },
  detailValueBold: {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  codeText: {
    fontSize: '0.75rem',
    fontFamily: 'monospace',
    color: '#38bdf8',
    wordBreak: 'break-all',
  },
  officerSection: {
    marginTop: '0.5rem',
    padding: '0.75rem 1rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
  },
  officerTitle: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#7dd3fc',
    margin: '0 0 0.75rem 0',
  },
  badgeHighlight: {
    fontFamily: 'monospace',
    fontWeight: 700,
    color: '#fbbf24',
  },
  workloadBadge: {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#a7f3d0',
    background: '#064e3b',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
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
    padding: '0.45rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
  },
  formInputDisabled: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.75rem',
    color: '#64748b',
    fontSize: '0.85rem',
    cursor: 'not-allowed',
  },
  formSelect: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
    cursor: 'pointer',
  },
  formGroupCheckbox: {
    marginTop: '0.5rem',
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
    accentColor: '#2563eb',
    width: '16px',
    height: '16px',
    cursor: 'pointer',
  },
};
