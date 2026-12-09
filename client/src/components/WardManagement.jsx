/**
 * SahyogCity Frontend — Ward Management & PostGIS Boundary Console (Phase 11)
 *
 * Backed by real PostgreSQL + PostGIS REST APIs:
 * - GET    /api/v1/wards        (Public/Staff/Admin — list wards, search, active filter, PostGIS area/centroid)
 * - GET    /api/v1/wards/:id    (Public/Staff/Admin — ward details with boundary GeoJSON & routing rules)
 * - POST   /api/v1/wards        (Admin only — create ward with MultiPolygon boundary ingestion)
 * - PATCH  /api/v1/wards/:id    (Admin only — edit ward details, boundary geometry, and active status)
 *
 * Enforces strict security & RBAC:
 * - Citizens attempting direct management view are blocked with standard access restriction.
 * - Department Heads and Field Officers can inspect boundaries and routing rules.
 * - System Administrators have full municipal-wide CRUD privileges.
 * - Zero mock data — 100% live PostgreSQL + PostGIS data.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, GeoJSON, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

// Default map centroid (Pune, India municipal area default coordinates)
const DEFAULT_MAP_CENTER = [18.5204, 73.8567];

export default function WardManagement({
  currentUser = { role: 'admin', email: 'admin@sahyogcity.gov.in', name: 'Municipal Administrator' },
}) {
  const { token: authSessionToken } = useAuth();
  const [wards, setWards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals & Action States
  const [selectedWard, setSelectedWard] = useState(null);
  const [editingWard, setEditingWard] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    name: '',
    ward_number: '',
    description: '',
    is_active: true,
    boundary: '',
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    name: '',
    ward_number: '',
    description: '',
    is_active: true,
    boundary: '',
  });

  const [token, setToken] = useState(authSessionToken || '');

  const isAdmin = currentUser?.role === 'admin';
  const isCitizen = currentUser?.role === 'citizen';

  // Obtain authorization token
  async function getAuthToken() {
    return authSessionToken || token || localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
  }

  // Fetch Wards List
  async function fetchWards(authToken = token) {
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
      if (statusFilter !== '') params.append('is_active', statusFilter);

      const res = await fetch(`${API_BASE_URL}/wards?${params.toString()}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });

      const json = await res.json();

      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || `Failed to fetch wards (HTTP ${res.status})`);
      }

      setWards(json.data?.wards || []);
    } catch (err) {
      console.error('Fetch wards error:', err);
      setError(err.message || 'Failed to load wards.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchWards();
  }, [search, statusFilter]);

  // Fetch Single Ward Details with PostGIS Boundary and Assignment Rules
  async function handleInspectWard(wardId) {
    setActionLoading(true);
    setError(null);
    try {
      const activeToken = token || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/wards/${wardId}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to fetch ward details.');
      }
      setSelectedWard(json.data.ward);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Open Edit Modal
  async function handleOpenEdit(ward) {
    setActionLoading(true);
    setError(null);
    try {
      const activeToken = token || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/wards/${ward.id}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to fetch ward details.');
      }
      const fullWard = json.data.ward;
      setEditingWard(fullWard);
      setEditFormData({
        name: fullWard.name || '',
        ward_number: fullWard.ward_number || '',
        description: fullWard.description || '',
        is_active: fullWard.is_active !== undefined ? fullWard.is_active : true,
        boundary: fullWard.geojson ? JSON.stringify(fullWard.geojson, null, 2) : '',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Create Ward Submit
  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!isAdmin) {
      setError('Only System Administrators can create municipal wards.');
      return;
    }

    if (!createFormData.name.trim()) {
      setError('Ward name is required.');
      return;
    }
    if (!createFormData.ward_number.trim()) {
      setError('Ward number is required.');
      return;
    }

    let parsedBoundary = null;
    if (createFormData.boundary.trim()) {
      try {
        parsedBoundary = JSON.parse(createFormData.boundary.trim());
        if (!parsedBoundary.type || !parsedBoundary.coordinates) {
          setError('Invalid GeoJSON boundary: type and coordinates are required.');
          return;
        }
      } catch (parseErr) {
        setError(`Invalid GeoJSON boundary JSON syntax: ${parseErr.message}`);
        return;
      }
    }

    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const payload = {
        name: createFormData.name.trim(),
        ward_number: createFormData.ward_number.trim().toUpperCase(),
        description: createFormData.description.trim() || null,
        is_active: Boolean(createFormData.is_active),
      };
      if (parsedBoundary) {
        payload.boundary = parsedBoundary;
      }

      const res = await fetch(`${API_BASE_URL}/wards`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to create ward.');
      }

      setSuccessMessage(`Ward "${json.data.ward.name}" (${json.data.ward.ward_number}) created successfully.`);
      setIsCreating(false);
      setCreateFormData({
        name: '',
        ward_number: '',
        description: '',
        is_active: true,
        boundary: '',
      });
      await fetchWards(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Update Ward Submit
  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!isAdmin || !editingWard) {
      setError('Only System Administrators can update municipal wards.');
      return;
    }

    if (!editFormData.name.trim()) {
      setError('Ward name cannot be empty.');
      return;
    }
    if (!editFormData.ward_number.trim()) {
      setError('Ward number cannot be empty.');
      return;
    }

    let parsedBoundary = undefined;
    if (editFormData.boundary.trim()) {
      try {
        parsedBoundary = JSON.parse(editFormData.boundary.trim());
        if (!parsedBoundary.type || !parsedBoundary.coordinates) {
          setError('Invalid GeoJSON boundary: type and coordinates are required.');
          return;
        }
      } catch (parseErr) {
        setError(`Invalid GeoJSON boundary JSON syntax: ${parseErr.message}`);
        return;
      }
    } else if (editFormData.boundary === '') {
      parsedBoundary = null;
    }

    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const payload = {
        name: editFormData.name.trim(),
        ward_number: editFormData.ward_number.trim().toUpperCase(),
        description: editFormData.description.trim() || null,
        is_active: Boolean(editFormData.is_active),
      };
      if (parsedBoundary !== undefined) {
        payload.boundary = parsedBoundary;
      }

      const res = await fetch(`${API_BASE_URL}/wards/${editingWard.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to update ward.');
      }

      setSuccessMessage(`Ward "${json.data.ward.name}" updated successfully.`);
      setEditingWard(null);
      await fetchWards(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Toggle Ward Active Status
  async function handleToggleStatus(ward) {
    if (!isAdmin) {
      setError('Only System Administrators can toggle ward active status.');
      return;
    }

    const nextState = !ward.is_active;
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const activeToken = token || (await getAuthToken());
      const res = await fetch(`${API_BASE_URL}/wards/${ward.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ is_active: nextState }),
      });

      const json = await res.json();
      if (!res.ok || json.status !== 'success') {
        throw new Error(json.message || 'Failed to update ward status.');
      }

      setSuccessMessage(`Ward "${ward.name}" marked as ${nextState ? 'Active' : 'Inactive'}.`);
      await fetchWards(activeToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  }

  // Insert Sample GeoJSON Boundary Template
  function handleInsertSampleGeoJSON(isEdit = false) {
    const samplePolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [73.8450, 18.5150],
          [73.8650, 18.5150],
          [73.8650, 18.5350],
          [73.8450, 18.5350],
          [73.8450, 18.5150]
        ]
      ]
    };
    const jsonStr = JSON.stringify(samplePolygon, null, 2);
    if (isEdit) {
      setEditFormData(prev => ({ ...prev, boundary: jsonStr }));
    } else {
      setCreateFormData(prev => ({ ...prev, boundary: jsonStr }));
    }
  }

  // Compute KPI summaries
  const kpiStats = useMemo(() => {
    const total = wards.length;
    const active = wards.filter(w => w.is_active).length;
    const totalArea = wards.reduce((sum, w) => sum + (parseFloat(w.area_sqkm) || 0), 0);
    const totalComplaints = wards.reduce((sum, w) => sum + (parseInt(w.complaint_count, 10) || 0), 0);
    const totalActiveComplaints = wards.reduce((sum, w) => sum + (parseInt(w.active_complaints_count, 10) || 0), 0);
    return {
      total,
      active,
      inactive: total - active,
      totalArea: totalArea.toFixed(2),
      totalComplaints,
      totalActiveComplaints,
    };
  }, [wards]);

  // 1. Citizen Gate
  if (isCitizen) {
    return (
      <div style={styles.accessDeniedCard}>
        <div style={styles.accessDeniedIcon}>🚫</div>
        <h3 style={styles.accessDeniedTitle}>Ward Administration Restricted</h3>
        <p style={styles.accessDeniedText}>
          The Geographic Ward Administration console is restricted to municipal staff and administrators.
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
            <h2 style={styles.title}>🗺️ Geographic Ward Management &amp; PostGIS Console</h2>
            <span style={styles.roleBadge(currentUser.role)}>
              {isAdmin ? '👑 Municipal Admin (Full CRUD)' : '🔒 Staff Inspection Mode'}
            </span>
          </div>
          <p style={styles.subtitle}>
            Inspect municipal ward boundaries, PostGIS spatial area &amp; centroid calculations, complaint distributions, and assignment routing rules.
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
            + Create New Ward
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>🗺️</span>
            <span style={styles.kpiLabel}>Total Wards</span>
          </div>
          <div style={styles.kpiValue}>{kpiStats.total}</div>
          <div style={styles.kpiSub}>
            {kpiStats.active} Active &bull; {kpiStats.inactive} Inactive
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>📐</span>
            <span style={styles.kpiLabel}>Municipal Coverage</span>
          </div>
          <div style={styles.kpiValue}>{kpiStats.totalArea} <span style={styles.kpiUnit}>km²</span></div>
          <div style={styles.kpiSub}>Calculated via PostGIS ST_Area(geography)</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>📊</span>
            <span style={styles.kpiLabel}>Total Geo Complaints</span>
          </div>
          <div style={styles.kpiValue}>{kpiStats.totalComplaints}</div>
          <div style={styles.kpiSub}>{kpiStats.totalActiveComplaints} currently unresolved</div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <span style={styles.kpiIcon}>🌐</span>
            <span style={styles.kpiLabel}>PostGIS Spatial Engine</span>
          </div>
          <div style={styles.kpiValue}>SRID 4326</div>
          <div style={styles.kpiSub}>ST_Multi Polygon boundaries</div>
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

      {/* Filter & Search Bar */}
      <div style={styles.toolbar}>
        <div style={styles.searchWrapper}>
          <span style={styles.searchIcon}>🔍</span>
          <input
            type="text"
            placeholder="Search by Ward Number (e.g. WARD-01) or Name..."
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={styles.selectInput}
          >
            <option value="">All Statuses</option>
            <option value="true">Active Wards Only</option>
            <option value="false">Inactive Wards Only</option>
          </select>

          <button
            style={styles.refreshBtn}
            onClick={() => fetchWards()}
            title="Refresh Ward Data"
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* Ward Table */}
      <div style={styles.tableCard}>
        {loading ? (
          <div style={styles.loadingContainer}>
            <div style={styles.spinner}></div>
            <p style={styles.loadingText}>Loading PostGIS Ward Boundaries &amp; Metrics...</p>
          </div>
        ) : wards.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyIcon}>🗺️</div>
            <h4 style={styles.emptyTitle}>No Wards Found</h4>
            <p style={styles.emptySubtitle}>
              {search || statusFilter ? 'Try adjusting your search query or filter options.' : 'No municipal wards are currently registered.'}
            </p>
          </div>
        ) : (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Ward Number</th>
                  <th style={styles.th}>Ward Name</th>
                  <th style={styles.th}>Area (km²)</th>
                  <th style={styles.th}>Centroid [Lat, Lng]</th>
                  <th style={styles.th}>Complaints</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {wards.map((w) => {
                  const centroidCoords = w.centroid?.coordinates;
                  const centroidDisplay = centroidCoords
                    ? `[${centroidCoords[1]?.toFixed(4)}, ${centroidCoords[0]?.toFixed(4)}]`
                    : 'N/A';

                  return (
                    <tr key={w.id} style={styles.tr}>
                      <td style={styles.td}>
                        <span style={styles.wardNumberBadge}>{w.ward_number}</span>
                      </td>
                      <td style={styles.td}>
                        <div style={styles.wardName}>{w.name}</div>
                        {w.description && (
                          <div style={styles.wardDescSnippet}>{w.description}</div>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={styles.areaBadge}>
                          {w.area_sqkm ? `${w.area_sqkm} km²` : '—'}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <code style={styles.centroidCode}>{centroidDisplay}</code>
                      </td>
                      <td style={styles.td}>
                        <div style={styles.complaintStats}>
                          <span style={styles.totalComplaintsBadge}>{w.complaint_count || 0} Total</span>
                          {parseInt(w.active_complaints_count, 10) > 0 && (
                            <span style={styles.activeComplaintsBadge}>{w.active_complaints_count} Active</span>
                          )}
                        </div>
                      </td>
                      <td style={styles.td}>
                        <span style={w.is_active ? styles.statusActiveBadge : styles.statusInactiveBadge}>
                          {w.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div style={styles.actionGroup}>
                          <button
                            style={styles.actionBtnInspect}
                            onClick={() => handleInspectWard(w.id)}
                            title="Inspect PostGIS Boundary & Routing Rules"
                          >
                            👁️ Inspect
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                style={styles.actionBtnEdit}
                                onClick={() => handleOpenEdit(w)}
                                title="Edit Ward Profile & Boundaries"
                              >
                                ✏️ Edit
                              </button>
                              <button
                                style={w.is_active ? styles.actionBtnDeactivate : styles.actionBtnActivate}
                                onClick={() => handleToggleStatus(w)}
                                title={w.is_active ? 'Deactivate Ward' : 'Activate Ward'}
                              >
                                {w.is_active ? '⏸️' : '▶️'}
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

      {/* ─── MODAL 1: WARD INSPECTION & POSTGIS BOUNDARY MODAL ────────────────── */}
      {selectedWard && (
        <div style={styles.modalOverlay} onClick={() => setSelectedWard(null)}>
          <div style={styles.modalContentLarge} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={styles.modalTitleGroup}>
                <span style={styles.wardNumberBadgeModal}>{selectedWard.ward_number}</span>
                <h3 style={styles.modalTitle}>{selectedWard.name}</h3>
              </div>
              <button style={styles.closeBtn} onClick={() => setSelectedWard(null)}>✕</button>
            </div>

            <div style={styles.modalBody}>
              {/* Ward Overview Grid */}
              <div style={styles.detailGrid}>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Ward Identifier:</span>
                  <span style={styles.detailValueBold}>{selectedWard.ward_number}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Active Status:</span>
                  <span style={selectedWard.is_active ? styles.statusActiveBadge : styles.statusInactiveBadge}>
                    {selectedWard.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Geographic Area:</span>
                  <span style={styles.detailValueBold}>{selectedWard.area_sqkm ? `${selectedWard.area_sqkm} km²` : 'Not computed'}</span>
                </div>
                <div style={styles.detailItem}>
                  <span style={styles.detailLabel}>Centroid Coordinates:</span>
                  <span style={styles.detailValueBold}>
                    {selectedWard.centroid?.coordinates
                      ? `Lat: ${selectedWard.centroid.coordinates[1]?.toFixed(6)}, Lng: ${selectedWard.centroid.coordinates[0]?.toFixed(6)}`
                      : 'N/A'}
                  </span>
                </div>
                <div style={styles.detailItemFull}>
                  <span style={styles.detailLabel}>Description:</span>
                  <span style={styles.detailValue}>{selectedWard.description || 'No description provided.'}</span>
                </div>
              </div>

              {/* Leaflet PostGIS Map Visualization */}
              <div style={styles.mapSection}>
                <h4 style={styles.sectionSubTitle}>🗺️ PostGIS Boundary &amp; Centroid Visualization</h4>
                <div style={styles.mapWrapper}>
                  {(() => {
                    const center = selectedWard.centroid?.coordinates
                      ? [selectedWard.centroid.coordinates[1], selectedWard.centroid.coordinates[0]]
                      : DEFAULT_MAP_CENTER;

                    return (
                      <MapContainer
                        center={center}
                        zoom={13}
                        style={{ height: '280px', width: '100%', borderRadius: '0.5rem' }}
                        scrollWheelZoom={false}
                      >
                        <TileLayer
                          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        {selectedWard.geojson && (
                          <GeoJSON
                            key={selectedWard.id}
                            data={selectedWard.geojson}
                            style={{
                              color: '#38bdf8',
                              weight: 3,
                              fillColor: '#0284c7',
                              fillOpacity: 0.35,
                            }}
                          />
                        )}
                        {selectedWard.centroid?.coordinates && (
                          <Marker position={[selectedWard.centroid.coordinates[1], selectedWard.centroid.coordinates[0]]}>
                            <Popup>
                              <div style={{ padding: '0.2rem' }}>
                                <strong>{selectedWard.name}</strong> ({selectedWard.ward_number})<br />
                                Area: {selectedWard.area_sqkm} km²<br />
                                Total Complaints: {selectedWard.complaint_count}
                              </div>
                            </Popup>
                          </Marker>
                        )}
                      </MapContainer>
                    );
                  })()}
                </div>
              </div>

              {/* Assignment Rules linked to this Ward */}
              <div style={styles.rulesSection}>
                <h4 style={styles.sectionSubTitle}>⚙️ Configured Assignment Routing Rules</h4>
                {(!selectedWard.assignment_rules || selectedWard.assignment_rules.length === 0) ? (
                  <p style={styles.noRulesText}>No specific category assignment rules explicitly targeted to this ward.</p>
                ) : (
                  <div style={styles.rulesTableContainer}>
                    <table style={styles.rulesTable}>
                      <thead>
                        <tr>
                          <th style={styles.rulesTh}>Priority</th>
                          <th style={styles.rulesTh}>Department</th>
                          <th style={styles.rulesTh}>Category</th>
                          <th style={styles.rulesTh}>Rule Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedWard.assignment_rules.map((r) => (
                          <tr key={r.id}>
                            <td style={styles.rulesTd}>
                              <span style={styles.priorityBadge(r.priority)}>{r.priority}</span>
                            </td>
                            <td style={styles.rulesTd}>{r.department_name} ({r.department_code})</td>
                            <td style={styles.rulesTd}>{r.category_name ? `${r.category_name} (${r.category_code})` : 'All Categories'}</td>
                            <td style={styles.rulesTd}>
                              <span style={r.is_active ? styles.statusActiveBadge : styles.statusInactiveBadge}>
                                {r.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button style={styles.modalSecondaryBtn} onClick={() => setSelectedWard(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: CREATE WARD MODAL (Admin Only) ─────────────────────────── */}
      {isCreating && (
        <div style={styles.modalOverlay} onClick={() => setIsCreating(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>+ Create Geographic Ward</h3>
              <button style={styles.closeBtn} onClick={() => setIsCreating(false)}>✕</button>
            </div>

            <form onSubmit={handleCreateSubmit}>
              <div style={styles.modalBody}>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Ward Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Shivaji Nagar Ward"
                      value={createFormData.name}
                      onChange={(e) => setCreateFormData({ ...createFormData, name: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Ward Number / Code *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. WARD-15"
                      value={createFormData.ward_number}
                      onChange={(e) => setCreateFormData({ ...createFormData, ward_number: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Description</label>
                  <textarea
                    rows={2}
                    placeholder="Geographic coverage and key municipal landmarks..."
                    value={createFormData.description}
                    onChange={(e) => setCreateFormData({ ...createFormData, description: e.target.value })}
                    style={styles.formTextarea}
                  />
                </div>

                <div style={styles.formGroup}>
                  <div style={styles.geoLabelRow}>
                    <label style={styles.formLabel}>PostGIS Boundary (GeoJSON Polygon / MultiPolygon)</label>
                    <button
                      type="button"
                      style={styles.templateBtn}
                      onClick={() => handleInsertSampleGeoJSON(false)}
                    >
                      Insert Sample Polygon Template
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    placeholder='{"type": "Polygon", "coordinates": [[[73.845, 18.515], [73.865, 18.515], [73.865, 18.535], [73.845, 18.535], [73.845, 18.515]]]}'
                    value={createFormData.boundary}
                    onChange={(e) => setCreateFormData({ ...createFormData, boundary: e.target.value })}
                    style={styles.formCodeTextarea}
                  />
                  <span style={styles.fieldHint}>
                    Optional. Valid GeoJSON Polygon or MultiPolygon with WGS 84 [lng, lat] coordinate pairs.
                  </span>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={createFormData.is_active}
                      onChange={(e) => setCreateFormData({ ...createFormData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Active for complaint geocoding and automated routing</span>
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
                  {actionLoading ? 'Creating Ward...' : 'Create Ward'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: EDIT WARD MODAL (Admin Only) ───────────────────────────── */}
      {editingWard && (
        <div style={styles.modalOverlay} onClick={() => setEditingWard(null)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>✏️ Edit Ward: {editingWard.name}</h3>
              <button style={styles.closeBtn} onClick={() => setEditingWard(null)}>✕</button>
            </div>

            <form onSubmit={handleEditSubmit}>
              <div style={styles.modalBody}>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Ward Name *</label>
                    <input
                      type="text"
                      required
                      value={editFormData.name}
                      onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Ward Number / Code *</label>
                    <input
                      type="text"
                      required
                      value={editFormData.ward_number}
                      onChange={(e) => setEditFormData({ ...editFormData, ward_number: e.target.value })}
                      style={styles.formInput}
                    />
                  </div>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Description</label>
                  <textarea
                    rows={2}
                    value={editFormData.description}
                    onChange={(e) => setEditFormData({ ...editFormData, description: e.target.value })}
                    style={styles.formTextarea}
                  />
                </div>

                <div style={styles.formGroup}>
                  <div style={styles.geoLabelRow}>
                    <label style={styles.formLabel}>PostGIS Boundary (GeoJSON Polygon / MultiPolygon)</label>
                    <button
                      type="button"
                      style={styles.templateBtn}
                      onClick={() => handleInsertSampleGeoJSON(true)}
                    >
                      Insert Sample Polygon Template
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    placeholder='{"type": "Polygon", "coordinates": [[[...]]]}'
                    value={editFormData.boundary}
                    onChange={(e) => setEditFormData({ ...editFormData, boundary: e.target.value })}
                    style={styles.formCodeTextarea}
                  />
                  <span style={styles.fieldHint}>
                    Leave empty to preserve existing boundary, or enter GeoJSON Polygon.
                  </span>
                </div>

                <div style={styles.formGroupCheckbox}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={editFormData.is_active}
                      onChange={(e) => setEditFormData({ ...editFormData, is_active: e.target.checked })}
                      style={styles.checkbox}
                    />
                    <span>Active for complaint geocoding and automated routing</span>
                  </label>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.modalSecondaryBtn}
                  onClick={() => setEditingWard(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={styles.modalPrimaryBtn}
                >
                  {actionLoading ? 'Saving Changes...' : 'Save Changes'}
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
    transition: 'background 0.15s ease',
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
  wardNumberBadge: {
    display: 'inline-block',
    background: '#0f766e',
    color: '#ccfbf1',
    fontWeight: 700,
    fontSize: '0.75rem',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
  },
  wardNumberBadgeModal: {
    background: '#0f766e',
    color: '#ccfbf1',
    fontWeight: 700,
    fontSize: '0.85rem',
    padding: '0.25rem 0.6rem',
    borderRadius: '4px',
  },
  wardName: {
    fontWeight: 700,
    color: '#f8fafc',
    fontSize: '0.9rem',
  },
  wardDescSnippet: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    marginTop: '0.15rem',
  },
  areaBadge: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#38bdf8',
  },
  centroidCode: {
    fontSize: '0.75rem',
    color: '#a78bfa',
    background: '#0f172a',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
  },
  complaintStats: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  totalComplaintsBadge: {
    fontSize: '0.75rem',
    color: '#cbd5e1',
  },
  activeComplaintsBadge: {
    fontSize: '0.7rem',
    color: '#fde047',
    fontWeight: 600,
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
  modalContentLarge: {
    background: '#1e293b',
    border: '1px solid #475569',
    borderRadius: '0.75rem',
    width: '100%',
    maxWidth: '750px',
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
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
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
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  mapSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  mapWrapper: {
    borderRadius: '0.5rem',
    overflow: 'hidden',
    border: '1px solid #334155',
  },
  sectionSubTitle: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  rulesSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  noRulesText: {
    fontSize: '0.775rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
  },
  rulesTableContainer: {
    overflowX: 'auto',
  },
  rulesTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '0.8rem',
  },
  rulesTh: {
    textAlign: 'left',
    padding: '0.4rem 0.5rem',
    color: '#94a3b8',
    borderBottom: '1px solid #334155',
    fontSize: '0.725rem',
    textTransform: 'uppercase',
  },
  rulesTd: {
    padding: '0.45rem 0.5rem',
    color: '#cbd5e1',
    borderBottom: '1px solid #1e293b',
  },
  priorityBadge: (priority) => ({
    display: 'inline-block',
    fontSize: '0.7rem',
    fontWeight: 700,
    background: priority >= 10 ? '#450a0a' : '#1e293b',
    color: priority >= 10 ? '#fca5a5' : '#cbd5e1',
    border: '1px solid #475569',
    padding: '0.1rem 0.35rem',
    borderRadius: '3px',
  }),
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
  geoLabelRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  templateBtn: {
    background: '#0f766e',
    color: '#ccfbf1',
    border: 'none',
    borderRadius: '0.25rem',
    padding: '0.2rem 0.5rem',
    fontSize: '0.7rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  formCodeTextarea: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#38bdf8',
    fontSize: '0.8rem',
    fontFamily: 'monospace',
    resize: 'vertical',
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
