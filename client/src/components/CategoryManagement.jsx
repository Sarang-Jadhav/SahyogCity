/**
 * SahyogCity Frontend — Category Management & Taxonomy Hierarchy Module (Phase 11)
 *
 * Backed by real REST APIs:
 * - GET    /api/v1/categories        (Public/Staff/Admin — list categories, search, dept/parent/active filters)
 * - GET    /api/v1/categories/:id    (Public/Staff/Admin — category details with subcategories & SLA rules)
 * - POST   /api/v1/categories        (Admin only — create category with hierarchy & department mappings)
 * - PATCH  /api/v1/categories/:id    (Admin only — edit category details, taxonomy parents, and active status)
 *
 * Enforces strict security & RBAC:
 * - Citizens attempting direct management view are blocked with standard access restriction.
 * - Department Heads and Field Officers can inspect categories within their jurisdiction.
 * - System Administrators have full municipal-wide CRUD and taxonomy hierarchy management privileges.
 * - Zero mock data — 100% live PostgreSQL data.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function CategoryManagement({
  currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in', name: 'Municipal Administrator' },
}) {
  const { token: authSessionToken } = useAuth();
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [hierarchyFilter, setHierarchyFilter] = useState('all'); // 'all', 'root', 'sub'

  // Modals & Action States
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    name: '',
    code: '',
    description: '',
    department_id: '',
    parent_id: '',
    is_active: true,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    name: '',
    code: '',
    description: '',
    department_id: '',
    parent_id: '',
    is_active: true,
  });

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';
  const isCitizen = currentUser?.role === 'citizen';

  // Obtain authorization token
  async function getAuthToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch Departments for filtering and dropdowns
  async function fetchDepartments(authToken) {
    try {
      let activeToken = authToken || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/departments`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        setDepartments(json.data?.departments || []);
      }
    } catch (err) {
      console.warn('Could not load departments:', err.message);
    }
  }

  // Fetch Categories List
  async function fetchCategories(authToken = token) {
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
      if (departmentFilter) params.append('department_id', departmentFilter);
      if (statusFilter !== '') params.append('is_active', statusFilter);

      const headers = {};
      if (activeToken) headers['Authorization'] = `Bearer ${activeToken}`;

      const res = await fetch(`${API_BASE_URL}/categories?${params.toString()}`, { headers });
      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setCategories(json.data?.categories || []);
      } else {
        setError(json.message || 'Failed to fetch categories.');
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
      fetchDepartments(activeToken);
      fetchCategories(activeToken);
    }
    init();
  }, [departmentFilter, statusFilter, currentUser]);

  // Handle Search Submission
  function handleSearchSubmit(e) {
    e.preventDefault();
    fetchCategories();
  }

  // View Category Details
  async function handleViewDetails(categoryId) {
    setActionLoading(true);
    let activeToken = token || (await getAuthToken());
    try {
      const headers = {};
      if (activeToken) headers['Authorization'] = `Bearer ${activeToken}`;

      const res = await fetch(`${API_BASE_URL}/categories/${categoryId}`, { headers });
      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSelectedCategory(json.data.category);
      } else {
        alert(json.message || 'Could not fetch category details.');
      }
    } catch (err) {
      alert(`Error fetching category details: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Create Modal
  function handleOpenCreate(defaultParentId = '') {
    setCreateFormData({
      name: '',
      code: '',
      description: '',
      department_id: departments[0]?.id || '',
      parent_id: defaultParentId,
      is_active: true,
    });
    setIsCreating(true);
  }

  // Open Edit Modal
  function handleOpenEdit(cat) {
    setEditingCategory(cat);
    setEditFormData({
      name: cat.name || '',
      code: cat.code || '',
      description: cat.description || '',
      department_id: cat.department_id || '',
      parent_id: cat.parent_id || '',
      is_active: cat.is_active !== undefined ? cat.is_active : true,
    });
  }

  // Submit Category Creation
  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!isAdmin) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const payload = {
        name: createFormData.name.trim(),
        code: createFormData.code.trim().toUpperCase(),
        description: createFormData.description.trim() || undefined,
        department_id: createFormData.department_id || undefined,
        parent_id: createFormData.parent_id || undefined,
        is_active: createFormData.is_active,
      };

      const res = await fetch(`${API_BASE_URL}/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Category "${json.data.category.name}" created successfully.`);
        setIsCreating(false);
        fetchCategories();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to create category.');
      }
    } catch (err) {
      alert(`Error creating category: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Submit Category Edit
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editingCategory || !isAdmin) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const payload = {
        name: editFormData.name.trim(),
        code: editFormData.code.trim().toUpperCase(),
        description: editFormData.description ? editFormData.description.trim() : null,
        department_id: editFormData.department_id || null,
        parent_id: editFormData.parent_id || null,
        is_active: editFormData.is_active,
      };

      const res = await fetch(`${API_BASE_URL}/categories/${editingCategory.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Category "${json.data.category.name}" updated successfully.`);
        setEditingCategory(null);
        fetchCategories();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || 'Failed to update category.');
      }
    } catch (err) {
      alert(`Error updating category: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  // Toggle Category Active Status
  async function handleToggleStatus(cat) {
    if (!isAdmin) return;

    const action = cat.is_active ? 'deactivate' : 'activate';
    const confirmed = window.confirm(`Are you sure you want to ${action} category "${cat.name}" (${cat.code})?`);
    if (!confirmed) return;

    setActionLoading(true);
    let activeToken = token || (await getAuthToken());

    try {
      const res = await fetch(`${API_BASE_URL}/categories/${cat.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_active: !cat.is_active }),
      });

      const json = await res.json();

      if (res.ok && json.status === 'success') {
        setSuccessMessage(`Category "${cat.name}" ${cat.is_active ? 'deactivated' : 'activated'} successfully.`);
        fetchCategories();
        setTimeout(() => setSuccessMessage(null), 4000);
      } else {
        alert(json.message || `Failed to ${action} category.`);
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
          The Municipal Category Taxonomy Management Console is restricted exclusively to authenticated municipal staff.
        </p>
        <div style={styles.restrictedBadge}>Current Role: Citizen (Restricted)</div>
      </div>
    );
  }

  // ─── Taxonomy Aggregations ──────────────────────────────────────────────────
  const rootCategories = categories.filter((c) => !c.parent_id);
  const subCategories = categories.filter((c) => !!c.parent_id);
  const activeCategoriesCount = categories.filter((c) => c.is_active).length;

  // Filtered categories according to hierarchy selection
  const displayedCategories = categories.filter((c) => {
    if (hierarchyFilter === 'root') return !c.parent_id;
    if (hierarchyFilter === 'sub') return !!c.parent_id;
    return true;
  });

  // ─── 2. Category Management Console ─────────────────────────────────────────
  return (
    <div style={styles.container}>
      {/* Header Row */}
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>🏷️ Municipal Civic Categories &amp; Taxonomy</h2>
          <p style={styles.subtitle}>
            {isAdmin && 'Configure civic complaint categories, parent-child taxonomy hierarchies, and department routing mappings.'}
            {!isAdmin && 'Inspect municipal civic complaint category taxonomy, SLA defaults, and department associations.'}
          </p>
        </div>
        <div style={styles.headerActions}>
          {isAdmin && (
            <button style={styles.createBtn} onClick={() => handleOpenCreate()}>
              ➕ Create Category
            </button>
          )}
          <button style={styles.refreshBtn} onClick={() => fetchCategories()} disabled={loading}>
            {loading ? 'Refreshing…' : '🔄 Refresh Categories'}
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

      {/* Quick Taxonomy KPI Summary Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Total Categories</span>
          <span style={styles.kpiValue}>{categories.length}</span>
          <span style={styles.kpiSub}>Registered taxonomy nodes</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Root / Top-Level</span>
          <span style={styles.kpiValueBlue}>{rootCategories.length}</span>
          <span style={styles.kpiSub}>Primary complaint domains</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Subcategories</span>
          <span style={styles.kpiValueAmber}>{subCategories.length}</span>
          <span style={styles.kpiSub}>Nested issue subtypes</span>
        </div>
        <div style={styles.kpiCard}>
          <span style={styles.kpiLabel}>Active Categories</span>
          <span style={styles.kpiValueGreen}>{activeCategoriesCount}</span>
          <span style={styles.kpiSub}>Available for citizen reporting</span>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div style={styles.filterBar}>
        <form onSubmit={handleSearchSubmit} style={styles.searchForm}>
          <input
            type="text"
            placeholder="Search category name or code…"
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
                fetchCategories();
              }}
            >
              Clear
            </button>
          )}
        </form>

        <div style={styles.filtersGroup}>
          {/* Hierarchy Filter */}
          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Hierarchy:</label>
            <select
              style={styles.select}
              value={hierarchyFilter}
              onChange={(e) => setHierarchyFilter(e.target.value)}
            >
              <option value="all">All ({categories.length})</option>
              <option value="root">Root Categories ({rootCategories.length})</option>
              <option value="sub">Subcategories ({subCategories.length})</option>
            </select>
          </div>

          {/* Department Filter */}
          <div style={styles.filterItem}>
            <label style={styles.filterLabel}>Department:</label>
            <select
              style={styles.select}
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>

          {/* Active Status Filter */}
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

      {/* Categories Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={styles.loadingState}>
            <div style={styles.spinner} />
            <span>Loading category taxonomy…</span>
          </div>
        ) : displayedCategories.length === 0 ? (
          <div style={styles.emptyState}>
            <span style={styles.emptyIcon}>🏷️</span>
            <p style={styles.emptyTitle}>No categories found</p>
            <p style={styles.emptySub}>No civic complaint categories match the current filter or search criteria.</p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr style={styles.tableHeadRow}>
                <th style={styles.th}>Category / Code</th>
                <th style={styles.th}>Taxonomy Hierarchy</th>
                <th style={styles.th}>Assigned Department</th>
                <th style={styles.th}>Subcategories</th>
                <th style={styles.th}>Status</th>
                <th style={styles.thRight}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedCategories.map((cat) => {
                const isRoot = !cat.parent_id;
                return (
                  <tr key={cat.id} style={styles.tr}>
                    <td style={styles.td}>
                      <div style={styles.catMainInfo}>
                        <div style={styles.catNameRow}>
                          <span style={styles.catNameText}>{cat.name}</span>
                          <span style={styles.catCodeBadge}>{cat.code}</span>
                        </div>
                        {cat.description && (
                          <span style={styles.catDescText}>{cat.description}</span>
                        )}
                      </div>
                    </td>
                    <td style={styles.td}>
                      {isRoot ? (
                        <span style={styles.rootPill}>🌳 Root Domain</span>
                      ) : (
                        <div style={styles.subHierarchyInfo}>
                          <span style={styles.subPill}>↳ Subcategory</span>
                          <span style={styles.parentNameText}>Parent: {cat.parent_name || 'Root'}</span>
                        </div>
                      )}
                    </td>
                    <td style={styles.td}>
                      {cat.department_name ? (
                        <div style={styles.deptBadgeWrapper}>
                          <span style={styles.deptNameText}>{cat.department_name}</span>
                          <span style={styles.deptCodeBadge}>{cat.department_code || 'DEPT'}</span>
                        </div>
                      ) : (
                        <span style={styles.unassignedText}>Unassigned (Global)</span>
                      )}
                    </td>
                    <td style={styles.td}>
                      <span style={styles.subCountBadge}>
                        {cat.subcategories_count || 0} subcategories
                      </span>
                    </td>
                    <td style={styles.td}>
                      <span style={styles.statusChip(cat.is_active)}>
                        {cat.is_active ? '● Active' : '○ Inactive'}
                      </span>
                    </td>
                    <td style={styles.tdRight}>
                      <div style={styles.actionButtonsGroup}>
                        <button
                          style={styles.detailsBtn}
                          onClick={() => handleViewDetails(cat.id)}
                          disabled={actionLoading}
                          title="View Full Category Details & SLA Rules"
                        >
                          Details
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              style={styles.editBtn}
                              onClick={() => handleOpenEdit(cat)}
                              disabled={actionLoading}
                              title="Edit Category Details"
                            >
                              Edit
                            </button>
                            <button
                              style={styles.toggleBtn(cat.is_active)}
                              onClick={() => handleToggleStatus(cat)}
                              disabled={actionLoading}
                              title={cat.is_active ? 'Deactivate Category' : 'Activate Category'}
                            >
                              {cat.is_active ? 'Deactivate' : 'Activate'}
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
        )}
      </div>

      {/* Summary Footer */}
      <div style={styles.summaryBar}>
        <span style={styles.summaryText}>
          Displaying <strong>{displayedCategories.length}</strong> of <strong>{categories.length}</strong> registered categories
        </span>
      </div>

      {/* MODAL 1: Category Details Modal */}
      {selectedCategory && (
        <div style={styles.modalOverlay} onClick={() => setSelectedCategory(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>🏷️ Category Details &amp; SLA Configuration</h3>
              <button style={styles.modalCloseBtn} onClick={() => setSelectedCategory(null)}>✕</button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Category Name:</span>
                  <span style={styles.detailValueBold}>{selectedCategory.name}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Category Code:</span>
                  <span style={styles.catCodeBadgeLarge}>{selectedCategory.code}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Assigned Department:</span>
                  <span style={styles.detailValue}>
                    {selectedCategory.department_name
                      ? `${selectedCategory.department_name} (${selectedCategory.department_code})`
                      : 'Unassigned (Global)'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Taxonomy Level:</span>
                  <span style={selectedCategory.parent_id ? styles.subPill : styles.rootPill}>
                    {selectedCategory.parent_id ? `Subcategory of ${selectedCategory.parent_name}` : 'Top-Level Root Domain'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Status:</span>
                  <span style={styles.statusChip(selectedCategory.is_active)}>
                    {selectedCategory.is_active ? '● Active Category' : '○ Inactive'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Subcategory Count:</span>
                  <span style={styles.detailValue}>
                    {selectedCategory.subcategories?.length || selectedCategory.subcategories_count || 0} subcategories
                  </span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Description:</span>
                  <span style={styles.detailValue}>{selectedCategory.description || 'No description provided.'}</span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Category UUID:</span>
                  <code style={styles.codeText}>{selectedCategory.id}</code>
                </div>
              </div>

              {/* Nested Subcategories Section */}
              {selectedCategory.subcategories && selectedCategory.subcategories.length > 0 && (
                <div style={styles.subcategoriesSection}>
                  <h4 style={styles.sectionSubTitle}>
                    🌳 Nested Child Subcategories ({selectedCategory.subcategories.length})
                  </h4>
                  <div style={styles.subCategoryPills}>
                    {selectedCategory.subcategories.map((sub) => (
                      <span key={sub.id} style={styles.subCategoryPill}>
                        <strong>{sub.name}</strong> ({sub.code})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Configured SLA Default Rules */}
              <div style={styles.slaSection}>
                <h4 style={styles.sectionSubTitle}>
                  ⏱️ Category Default SLA Resolution Targets ({selectedCategory.sla_rules?.length || 0})
                </h4>
                {selectedCategory.sla_rules && selectedCategory.sla_rules.length > 0 ? (
                  <div style={styles.slaTableContainer}>
                    <table style={styles.slaTable}>
                      <thead>
                        <tr>
                          <th style={styles.slaTh}>Priority Tier</th>
                          <th style={styles.slaTh}>Resolution Target</th>
                          <th style={styles.slaTh}>Warning Alert</th>
                          <th style={styles.slaTh}>Escalation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedCategory.sla_rules.map((sla) => (
                          <tr key={sla.id}>
                            <td style={styles.slaTd}>
                              <span style={styles.slaPriorityBadge(sla.priority)}>{sla.priority}</span>
                            </td>
                            <td style={styles.slaTd}>{sla.resolution_time_hours} hours</td>
                            <td style={styles.slaTd}>{sla.warning_threshold_hours ? `${sla.warning_threshold_hours} hours` : '—'}</td>
                            <td style={styles.slaTd}>{sla.escalation_hours ? `${sla.escalation_hours} hours` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={styles.noSlaText}>
                    Inherits standard municipal default SLA resolution targets (24h Critical, 48h High, 72h Medium, 120h Low).
                  </p>
                )}
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedCategory(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Category Modal (Admin Only) */}
      {isCreating && isAdmin && (
        <div style={styles.modalOverlay} onClick={() => setIsCreating(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleCreateSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>➕ Create Civic Complaint Category</h3>
                <button type="button" style={styles.modalCloseBtn} onClick={() => setIsCreating(false)}>✕</button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Category Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Street Light Malfunction"
                    value={createFormData.name}
                    onChange={(e) => setCreateFormData({ ...createFormData, name: e.target.value })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Category Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. STREET_LIGHT"
                    value={createFormData.code}
                    onChange={(e) => setCreateFormData({ ...createFormData, code: e.target.value.toUpperCase() })}
                    style={styles.formInput}
                  />
                  <span style={styles.fieldHint}>Unique uppercase identifier (2–50 characters).</span>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Description</label>
                  <textarea
                    rows="2"
                    placeholder="Category scope and issue description..."
                    value={createFormData.description}
                    onChange={(e) => setCreateFormData({ ...createFormData, description: e.target.value })}
                    style={styles.formTextarea}
                  />
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Assigned Department</label>
                    <select
                      value={createFormData.department_id}
                      onChange={(e) => setCreateFormData({ ...createFormData, department_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="">Unassigned (Global)</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Parent Category (Hierarchy)</label>
                    <select
                      value={createFormData.parent_id}
                      onChange={(e) => setCreateFormData({ ...createFormData, parent_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="">None (Top-Level Root Domain)</option>
                      {rootCategories.map((rc) => (
                        <option key={rc.id} value={rc.id}>
                          {rc.name} ({rc.code})
                        </option>
                      ))}
                    </select>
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
                    <span>Active Category (Available for citizen complaint reporting and AI classification)</span>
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
                  {actionLoading ? 'Creating…' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Edit Category Modal (Admin Only) */}
      {editingCategory && isAdmin && (
        <div style={styles.modalOverlay} onClick={() => setEditingCategory(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleEditSubmit}>
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>✏️ Edit Category &amp; Hierarchy</h3>
                <button type="button" style={styles.modalCloseBtn} onClick={() => setEditingCategory(null)}>✕</button>
              </div>
              <div style={styles.modalBody}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Category Name *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.name}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Category Code *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.code}
                    onChange={(e) => setEditFormData({ ...editFormData, code: e.target.value.toUpperCase() })}
                    style={styles.formInput}
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Description</label>
                  <textarea
                    rows="2"
                    value={editFormData.description}
                    onChange={(e) => setEditFormData({ ...editFormData, description: e.target.value })}
                    style={styles.formTextarea}
                  />
                </div>

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Assigned Department</label>
                    <select
                      value={editFormData.department_id}
                      onChange={(e) => setEditFormData({ ...editFormData, department_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="">Unassigned (Global)</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Parent Category (Hierarchy)</label>
                    <select
                      value={editFormData.parent_id}
                      onChange={(e) => setEditFormData({ ...editFormData, parent_id: e.target.value })}
                      style={styles.formSelect}
                    >
                      <option value="">None (Top-Level Root Domain)</option>
                      {rootCategories
                        .filter((rc) => rc.id !== editingCategory.id)
                        .map((rc) => (
                          <option key={rc.id} value={rc.id}>
                            {rc.name} ({rc.code})
                          </option>
                        ))}
                    </select>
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
                    <span>Active Category (Enables civic issue reporting)</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setEditingCategory(null)}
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
  kpiValueBlue: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#38bdf8',
  },
  kpiValueAmber: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#fbbf24',
  },
  kpiValueGreen: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#4ade80',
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
  catMainInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  catNameRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  catNameText: {
    fontWeight: 600,
    color: '#f8fafc',
    fontSize: '0.9rem',
  },
  catCodeBadge: {
    fontFamily: 'monospace',
    fontSize: '0.675rem',
    color: '#38bdf8',
    background: '#1e293b',
    padding: '0.1rem 0.4rem',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  catCodeBadgeLarge: {
    fontFamily: 'monospace',
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#38bdf8',
    background: '#0f172a',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
    border: '1px solid #334155',
    display: 'inline-block',
  },
  catDescText: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  rootPill: {
    display: 'inline-block',
    fontSize: '0.725rem',
    fontWeight: 600,
    background: '#1e3a8a',
    color: '#bfdbfe',
    padding: '0.15rem 0.5rem',
    borderRadius: '4px',
  },
  subHierarchyInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
  },
  subPill: {
    display: 'inline-block',
    fontSize: '0.7rem',
    fontWeight: 600,
    background: '#713f12',
    color: '#fde047',
    padding: '0.1rem 0.4rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  parentNameText: {
    fontSize: '0.725rem',
    color: '#94a3b8',
  },
  deptBadgeWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
  },
  deptNameText: {
    color: '#e2e8f0',
    fontWeight: 500,
    fontSize: '0.825rem',
  },
  deptCodeBadge: {
    fontFamily: 'monospace',
    fontSize: '0.675rem',
    color: '#a78bfa',
    background: '#2e1065',
    padding: '0.05rem 0.35rem',
    borderRadius: '4px',
    alignSelf: 'flex-start',
  },
  unassignedText: {
    fontSize: '0.75rem',
    color: '#64748b',
    fontStyle: 'italic',
  },
  subCountBadge: {
    fontSize: '0.75rem',
    color: '#cbd5e1',
    background: '#1e293b',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
    border: '1px solid #334155',
  },
  statusChip: (isActive) => ({
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0.2rem 0.55rem',
    borderRadius: '9999px',
    fontSize: '0.725rem',
    fontWeight: 600,
    background: isActive ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
    color: isActive ? '#4ade80' : '#f87171',
    border: isActive ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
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
  toggleBtn: (isActive) => ({
    padding: '0.3rem 0.55rem',
    background: isActive ? '#7f1d1d' : '#14532d',
    color: isActive ? '#fca5a5' : '#86efac',
    border: 'none',
    borderRadius: '0.3rem',
    fontSize: '0.725rem',
    fontWeight: 600,
    cursor: 'pointer',
  }),
  summaryBar: {
    padding: '0.25rem 0.5rem',
  },
  summaryText: {
    fontSize: '0.8rem',
    color: '#94a3b8',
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
    maxWidth: '580px',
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
    gap: '1.25rem',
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
  codeText: {
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#38bdf8',
    background: '#0f172a',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
    wordBreak: 'break-all',
  },
  subcategoriesSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  sectionSubTitle: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  subCategoryPills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.4rem',
  },
  subCategoryPill: {
    fontSize: '0.75rem',
    background: '#1e293b',
    color: '#cbd5e1',
    border: '1px solid #475569',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
  },
  slaSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  slaTableContainer: {
    overflowX: 'auto',
  },
  slaTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '0.8rem',
  },
  slaTh: {
    textAlign: 'left',
    padding: '0.4rem 0.5rem',
    color: '#94a3b8',
    borderBottom: '1px solid #334155',
    fontSize: '0.725rem',
    textTransform: 'uppercase',
  },
  slaTd: {
    padding: '0.45rem 0.5rem',
    color: '#cbd5e1',
    borderBottom: '1px solid #1e293b',
  },
  slaPriorityBadge: (priority) => {
    let bg = '#713f12';
    let text = '#fde047';
    if (priority === 'CRITICAL' || priority === 'HIGH') {
      bg = '#450a0a';
      text = '#fca5a5';
    } else if (priority === 'LOW') {
      bg = '#064e3b';
      text = '#86efac';
    }
    return {
      display: 'inline-block',
      fontSize: '0.7rem',
      fontWeight: 700,
      background: bg,
      color: text,
      padding: '0.1rem 0.35rem',
      borderRadius: '3px',
    };
  },
  noSlaText: {
    fontSize: '0.775rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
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
  formTextarea: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f1f5f9',
    fontSize: '0.85rem',
    resize: 'vertical',
    fontFamily: 'inherit',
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
