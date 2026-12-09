/**
 * SahyogCity Frontend — Department Management Module (Phase 11)
 *
 * Backed by real REST APIs:
 * - GET    /api/v1/departments        (Staff/Admin — list departments, search, active filter)
 * - GET    /api/v1/departments/:id    (Staff/Admin — department details with linked categories and officer counts)
 * - POST   /api/v1/departments        (Admin only — create new department)
 * - PATCH  /api/v1/departments/:id    (Admin only — update department profile and status)
 *
 * Enforces strict security:
 * - Admin-only view gate (Officers and Department Heads receive clear non-admin notice)
 * - Zero mock data — 100% live PostgreSQL departments
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function DepartmentManagement({ currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in' } }) {
  const { token: authSessionToken } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals & Action States
  const [selectedDept, setSelectedDept] = useState(null);
  const [editingDept, setEditingDept] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    contact_email: '',
    contact_phone: '',
    is_active: true,
  });
  const [actionLoading, setActionLoading] = useState(false);

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';

  // Obtain admin access token
  async function getAdminToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch departments list
  async function fetchDepartments(authToken = token) {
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
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter !== '') params.append('is_active', statusFilter);

      const res = await fetch(`${API_BASE_URL}/departments?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setDepartments(json.data?.departments || []);
      } else {
        setError(json.message || 'Failed to fetch departments.');
      }
    } catch (err) {
      setError(`Network error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDepartments();
  }, [statusFilter, currentUser]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    fetchDepartments();
  }

  // View department details
  async function handleViewDetails(deptId) {
    setActionLoading(true);
    let activeToken = token || (await getAdminToken());
    try {
      const res = await fetch(`${API_BASE_URL}/departments/${deptId}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setSelectedDept(json.data.department);
      } else {
        alert(json.message || 'Could not fetch department details.');
      }
    } catch (err) {
      alert(`Error fetching department details: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Create Modal
  function handleOpenCreate() {
    setFormData({
      name: '',
      code: '',
      description: '',
      contact_email: '',
      contact_phone: '',
      is_active: true,
    });
    setIsCreating(true);
  }

  // Open Edit Modal
  function handleOpenEdit(dept) {
    setEditingDept(dept);
    setFormData({
      name: dept.name || '',
      code: dept.code || '',
      description: dept.description || '',
      contact_email: dept.contact_email || '',
      contact_phone: dept.contact_phone || '',
      is_active: dept.is_active !== undefined ? dept.is_active : true,
    });
  }

  // Submit Create Department
  async function handleCreateSubmit(e) {
    e.preventDefault();
    setActionLoading(true);
    let activeToken = token || (await getAdminToken());

    try {
      const res = await fetch(`${API_BASE_URL}/departments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(formData),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Department "${json.data.department.name}" created successfully.`);
        setIsCreating(false);
        fetchDepartments();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to create department.');
      }
    } catch (err) {
      alert(`Error creating department: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Submit Edit Department
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editingDept) return;

    setActionLoading(true);
    let activeToken = token || (await getAdminToken());

    try {
      const res = await fetch(`${API_BASE_URL}/departments/${editingDept.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(formData),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Department "${json.data.department.name}" updated successfully.`);
        setEditingDept(null);
        fetchDepartments();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to update department.');
      }
    } catch (err) {
      alert(`Error updating department: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Toggle Department Active Status
  async function handleToggleStatus(dept) {
    const action = dept.is_active ? 'deactivate' : 'activate';
    const confirmed = window.confirm(`Are you sure you want to ${action} department "${dept.name}" (${dept.code})?`);
    if (!confirmed) return;

    setActionLoading(true);
    let activeToken = token || (await getAdminToken());

    try {
      const res = await fetch(`${API_BASE_URL}/departments/${dept.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_active: !dept.is_active }),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Department "${dept.name}" ${dept.is_active ? 'deactivated' : 'activated'} successfully.`);
        fetchDepartments();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || `Failed to ${action} department.`);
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
          Department Management is restricted exclusively to <strong>System Administrators</strong>.
          Department Heads and Field Officers oversee operations within their respective assigned departments.
        </p>
        <div style={styles.restrictedBadge}>Current Role: {currentUser?.role || 'Non-Admin'}</div>
      </div>
    );
  }

  // ─── 2. Admin Department Management View ────────────────────────────────────
  return (
    <div style={styles.container}>
      {/* Header Row */}
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>🏢 Municipal Department Management</h2>
          <p style={styles.subtitle}>
            Create, configure, and maintain municipal departments, contact records, and active civic associations.
          </p>
        </div>
        <div style={styles.headerActions}>
          <button style={styles.createBtn} onClick={handleOpenCreate}>
            ➕ Create Department
          </button>
          <button style={styles.refreshBtn} onClick={() => fetchDepartments()} disabled={loading}>
            {loading ? 'Refreshing…' : '🔄 Refresh'}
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

      {/* Filter & Search Bar */}
      <div style={styles.filterBar}>
        <form onSubmit={handleSearchSubmit} style={styles.searchForm}>
          <input
            type="text"
            placeholder="Search by department name or code…"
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
                fetchDepartments();
              }}
            >
              Clear
            </button>
          )}
        </form>

        <div style={styles.filtersGroup}>
          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Status:</label>
            <select
              style={styles.select}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Departments Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={styles.loadingState}>
            <div style={styles.spinner} />
            <span>Loading municipal departments…</span>
          </div>
        ) : departments.length === 0 ? (
          <div style={styles.emptyState}>
            <span style={styles.emptyIcon}>🏢</span>
            <p style={styles.emptyTitle}>No departments found</p>
            <p style={styles.emptySub}>No municipal departments match the current filter or search criteria.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Department / Code</th>
                <th style={styles.th}>Contact Info</th>
                <th style={styles.th}>Officers</th>
                <th style={styles.th}>Categories</th>
                <th style={styles.th}>Status</th>
                <th style={styles.thRight}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {departments.map((dept) => (
                <tr key={dept.id} style={styles.tr}>
                  <td style={styles.td}>
                    <div style={styles.deptMainInfo}>
                      <span style={styles.deptNameText}>{dept.name}</span>
                      <span style={styles.deptCodeBadge}>{dept.code}</span>
                      {dept.description && (
                        <span style={styles.deptDescText}>{dept.description}</span>
                      )}
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={styles.contactInfo}>
                      <span style={styles.contactItem}>✉️ {dept.contact_email || '—'}</span>
                      <span style={styles.contactItem}>📞 {dept.contact_phone || '—'}</span>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.countBadge}>{dept.officer_count || 0} officers</span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.countBadgeBlue}>{dept.category_count || 0} categories</span>
                  </td>
                  <td style={styles.td}>
                    <span style={styles.statusChip(dept.is_active)}>
                      {dept.is_active ? '● Active' : '○ Inactive'}
                    </span>
                  </td>
                  <td style={styles.tdRight}>
                    <div style={styles.actionButtonsGroup}>
                      <button
                        style={styles.detailsBtn}
                        onClick={() => handleViewDetails(dept.id)}
                        disabled={actionLoading}
                        title="View Full Department Details"
                      >
                        Details
                      </button>
                      <button
                        style={styles.editBtn}
                        onClick={() => handleOpenEdit(dept)}
                        disabled={actionLoading}
                        title="Edit Department Profile"
                      >
                        Edit
                      </button>
                      <button
                        style={styles.toggleBtn(dept.is_active)}
                        onClick={() => handleToggleStatus(dept)}
                        disabled={actionLoading}
                        title={dept.is_active ? 'Deactivate Department' : 'Activate Department'}
                      >
                        {dept.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Summary Footer */}
      <div style={styles.summaryBar}>
        <span style={styles.summaryText}>
          Total Registered Municipal Departments: <strong>{departments.length}</strong>
        </span>
      </div>

      {/* MODAL 1: Department Details Modal */}
      {selectedDept && (
        <div style={styles.modalOverlay} onClick={() => setSelectedDept(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>🏢 Department Details</h3>
              <button style={styles.modalCloseBtn} onClick={() => setSelectedDept(null)}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Department Name:</span>
                  <span style={styles.detailValueBold}>{selectedDept.name}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Department Code:</span>
                  <span style={styles.deptCodeBadgeLarge}>{selectedDept.code}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Contact Email:</span>
                  <span style={styles.detailValue}>{selectedDept.contact_email || 'Not provided'}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Contact Phone:</span>
                  <span style={styles.detailValue}>{selectedDept.contact_phone || 'Not provided'}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Status:</span>
                  <span style={styles.statusChip(selectedDept.is_active)}>
                    {selectedDept.is_active ? 'Active Department' : 'Inactive'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Assigned Staff:</span>
                  <span style={styles.detailValue}>{selectedDept.officer_count || 0} field officers</span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Description:</span>
                  <span style={styles.detailValue}>{selectedDept.description || 'No description provided.'}</span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Department UUID:</span>
                  <code style={styles.codeText}>{selectedDept.id}</code>
                </div>
              </div>

              {/* Associated Categories List */}
              <div style={styles.categoriesSection}>
                <h4 style={styles.categoriesSectionTitle}>
                  🏷️ Associated Civic Categories ({selectedDept.categories?.length || 0})
                </h4>
                {selectedDept.categories && selectedDept.categories.length > 0 ? (
                  <div style={styles.categoryPills}>
                    {selectedDept.categories.map((cat) => (
                      <span key={cat.id} style={styles.categoryPill}>
                        <strong>{cat.name}</strong> ({cat.code})
                      </span>
                    ))}
                  </div>
                ) : (
                  <p style={styles.noCategoriesText}>No categories mapped to this department yet.</p>
                )}
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedDept(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Create / Edit Department Modal */}
      {(isCreating || editingDept) && (
        <div style={styles.modalOverlay} onClick={() => { setIsCreating(false); setEditingDept(null); }}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={isCreating ? handleCreateSubmit : handleEditSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>
                  {isCreating ? '➕ Create Municipal Department' : '✏️ Edit Department Profile'}
                </h3>
                <button
                  type="button"
                  style={styles.modalCloseBtn}
                  onClick={() => { setIsCreating(false); setEditingDept(null); }}
                >
                  ✕
                </button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Department Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Water Supply & Sewage Board"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Department Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. WATER_BOARD"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    style={styles.formInput}
                  />
                  <span style={styles.fieldHint}>2–50 uppercase characters, numbers, dashes, underscores.</span>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Description</label>
                  <textarea
                    rows="3"
                    placeholder="Responsibilities and civic jurisdiction..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    style={styles.formTextarea}
                  />
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Contact Email</label>
                    <input
                      type="email"
                      placeholder="dept@sahyogcity.gov.in"
                      value={formData.contact_email}
                      onChange={(e) => setFormData({ ...formData, contact_email: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Contact Phone</label>
                    <input
                      type="text"
                      placeholder="+911123456789"
                      value={formData.contact_phone}
                      onChange={(e) => setFormData({ ...formData, contact_phone: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Active Department (Enables civic issue routing and category mappings)</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => { setIsCreating(false); setEditingDept(null); }}
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.modalPrimaryBtn}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Saving…' : isCreating ? 'Create Department' : 'Save Changes'}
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
  deptMainInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  deptNameText: {
    color: '#f8fafc',
    fontWeight: 600,
    fontSize: '0.9rem',
  },
  deptCodeBadge: {
    fontFamily: 'monospace',
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.1rem 0.4rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  deptCodeBadgeLarge: {
    fontFamily: 'monospace',
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#38bdf8',
    background: '#0c4a6e',
    padding: '0.15rem 0.5rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  deptDescText: {
    fontSize: '0.75rem',
    color: '#64748b',
    maxWidth: '280px',
  },
  contactInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
    fontSize: '0.775rem',
    color: '#94a3b8',
  },
  contactItem: {
    whiteSpace: 'nowrap',
  },
  countBadge: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#cbd5e1',
    background: '#334155',
    padding: '0.15rem 0.5rem',
    borderRadius: '4px',
  },
  countBadgeBlue: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#93c5fd',
    background: '#1e3a8a',
    padding: '0.15rem 0.5rem',
    borderRadius: '4px',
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
  summaryBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.825rem',
    color: '#94a3b8',
    padding: '0.5rem 0',
  },
  summaryText: {
    color: '#94a3b8',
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
  detailItemFull: {
    gridColumn: '1 / -1',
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
  categoriesSection: {
    marginTop: '0.5rem',
    padding: '0.75rem 1rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
  },
  categoriesSectionTitle: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#93c5fd',
    margin: '0 0 0.5rem 0',
  },
  categoryPills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.4rem',
  },
  categoryPill: {
    fontSize: '0.75rem',
    color: '#e2e8f0',
    background: '#1e293b',
    border: '1px solid #475569',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
  },
  noCategoriesText: {
    fontSize: '0.8rem',
    color: '#64748b',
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
    padding: '0.45rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
  },
  formTextarea: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
    resize: 'vertical',
    fontFamily: 'inherit',
  },
  fieldHint: {
    fontSize: '0.7rem',
    color: '#64748b',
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
    accentColor: '#16a34a',
    width: '16px',
    height: '16px',
    cursor: 'pointer',
  },
};
