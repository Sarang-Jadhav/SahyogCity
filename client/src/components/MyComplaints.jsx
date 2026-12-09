/**
 * SahyogCity Frontend — My Complaints Portal (Phase 12D)
 *
 * Real citizen complaints listing:
 * - Scoped exclusively to the authenticated citizen via backend RBAC
 * - Server-side search & status filtering
 * - Pagination support
 * - Clean cards showing status badges, categories, dates, and locations
 * - Integrated ComplaintDetailsModal for full timeline and citizen satisfaction review
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import ComplaintDetailsModal from './ComplaintDetailsModal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const STATUS_FILTERS = [
  { value: '', label: 'All Statuses' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'AI_PROCESSING', label: 'AI Processing' },
  { value: 'VERIFICATION_REQUIRED', label: 'Verification Required' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'RESOLVED', label: 'Resolved (Needs Review)' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'REOPENED', label: 'Reopened' },
  { value: 'ESCALATED', label: 'Escalated' },
];

export default function MyComplaints({ onNavigate, initialSelectedId = null }) {
  const { token } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selected complaint for modal inspection
  const [selectedComplaintId, setSelectedComplaintId] = useState(initialSelectedId);

  const fetchComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const params = new URLSearchParams();
      params.set('page', page.toString());
      params.set('limit', '8');

      if (statusFilter) params.set('status', statusFilter);
      if (appliedSearch) params.set('search', appliedSearch);

      const res = await fetch(`${API_BASE_URL}/complaints?${params.toString()}`, { headers });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to fetch your complaints.');
      }

      setComplaints(data.data?.complaints || []);
      setTotalCount(data.data?.total || 0);
      setTotalPages(data.data?.totalPages || 1);
    } catch (err) {
      console.error('[MyComplaints] Error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, page, statusFilter, appliedSearch]);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  // Handle search submission
  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function handleFilterChange(e) {
    setStatusFilter(e.target.value);
    setPage(1);
  }

  return (
    <div style={styles.container}>
      {/* ── Header ────────────────────────────────────────────── */}
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>📁 My Complaints</h2>
          <p style={styles.subtitle}>
            Track the status, officer assignments, and resolution timeline of all issues reported by you.
          </p>
        </div>

        <button
          style={styles.newReportBtn}
          onClick={() => onNavigate && onNavigate('report')}
          aria-label="Report new civic issue"
        >
          📢 Report New Issue
        </button>
      </div>

      {/* ── Search & Filter Toolbar ───────────────────────────── */}
      <div style={styles.toolbar}>
        <form onSubmit={handleSearchSubmit} style={styles.searchForm}>
          <input
            type="text"
            placeholder="Search by title, description or landmark..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={styles.searchInput}
            aria-label="Search complaints input"
          />
          <button type="submit" style={styles.searchBtn}>
            🔍 Search
          </button>
          {appliedSearch && (
            <button
              type="button"
              style={styles.clearSearchBtn}
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
            >
              ✕ Clear
            </button>
          )}
        </form>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel} htmlFor="status-filter">
            Status:
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={handleFilterChange}
            style={styles.selectFilter}
          >
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Error Banner ────────────────────────────────────────── */}
      {error && (
        <div style={styles.errorAlert} role="alert">
          <div>
            <strong>Error loading complaints:</strong> {error}
          </div>
          <button style={styles.retryBtn} onClick={fetchComplaints}>
            🔄 Retry
          </button>
        </div>
      )}

      {/* ── Content Body ────────────────────────────────────────── */}
      {loading ? (
        <div style={styles.loadingCard}>
          <span style={styles.spinner}>🔄</span> Loading your complaints...
        </div>
      ) : complaints.length === 0 ? (
        <div style={styles.emptyCard}>
          <span style={styles.emptyIcon}>📭</span>
          <h3 style={styles.emptyTitle}>
            {appliedSearch || statusFilter
              ? 'No complaints match your search or filter.'
              : 'You haven\'t reported any civic issues yet.'}
          </h3>
          <p style={styles.emptyDesc}>
            {appliedSearch || statusFilter
              ? 'Try adjusting your search terms or clearing status filters to view all complaints.'
              : 'Spot a civic problem in your area? Report it to municipal authorities and track its resolution.'}
          </p>
          {!appliedSearch && !statusFilter && (
            <button
              style={styles.primaryActionBtn}
              onClick={() => onNavigate && onNavigate('report')}
            >
              📢 Report an Issue
            </button>
          )}
        </div>
      ) : (
        <div style={styles.listContainer}>
          <div style={styles.resultsCount}>
            Showing <strong>{complaints.length}</strong> of <strong>{totalCount}</strong> total reported issues
          </div>

          <div style={styles.cardsGrid}>
            {complaints.map((comp) => (
              <div key={comp.id} style={styles.card}>
                <div style={styles.cardHeader}>
                  <span style={styles.categoryTag}>
                    🏷️ {comp.category_name || 'General Civic'}
                  </span>
                  <span style={styles.statusBadge(comp.status)}>{formatStatusText(comp.status)}</span>
                </div>

                <h3 style={styles.cardTitle}>{comp.title}</h3>
                <p style={styles.cardDesc}>
                  {comp.description.length > 150
                    ? `${comp.description.slice(0, 150)}…`
                    : comp.description}
                </p>

                <div style={styles.cardDetails}>
                  {comp.ward_name && (
                    <div style={styles.detailRow}>
                      <span style={styles.detailLabel}>Ward Area:</span>
                      <span style={styles.detailValue}>📍 {comp.ward_name}</span>
                    </div>
                  )}

                  {comp.address && (
                    <div style={styles.detailRow}>
                      <span style={styles.detailLabel}>Landmark:</span>
                      <span style={styles.detailValue}>📌 {comp.address}</span>
                    </div>
                  )}

                  {comp.assigned_officer_name && (
                    <div style={styles.detailRow}>
                      <span style={styles.detailLabel}>Officer:</span>
                      <span style={styles.detailValue}>👮 {comp.assigned_officer_name}</span>
                    </div>
                  )}

                  <div style={styles.detailRow}>
                    <span style={styles.detailLabel}>Submitted:</span>
                    <span style={styles.detailValue}>
                      🕒 {new Date(comp.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </div>

                <div style={styles.cardActionRow}>
                  {comp.status === 'RESOLVED' && (
                    <span style={styles.reviewPromptBadge}>⭐ Review Needed</span>
                  )}
                  <button
                    style={styles.detailsBtn}
                    onClick={() => setSelectedComplaintId(comp.id)}
                    aria-label={`View full details for ${comp.title}`}
                  >
                    View Timeline &amp; Details →
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* ── Pagination Bar ──────────────────────────────────── */}
          {totalPages > 1 && (
            <div style={styles.paginationBar}>
              <button
                style={styles.pageBtn}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                disabled={page <= 1}
              >
                ← Previous
              </button>
              <span style={styles.pageInfo}>
                Page <strong>{page}</strong> of <strong>{totalPages}</strong>
              </span>
              <button
                style={styles.pageBtn}
                onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
                disabled={page >= totalPages}
              >
                Next →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Complaint Details Modal ────────────────────────────── */}
      {selectedComplaintId && (
        <ComplaintDetailsModal
          complaintId={selectedComplaintId}
          onClose={() => setSelectedComplaintId(null)}
          onRefreshList={fetchComplaints}
        />
      )}
    </div>
  );
}

function formatStatusText(status) {
  const labels = {
    DRAFT: 'Draft',
    SUBMITTED: 'Submitted',
    AI_PROCESSING: 'AI Review in Progress',
    VERIFICATION_REQUIRED: 'Pending Verification',
    VERIFIED: 'Verified',
    ASSIGNED: 'Assigned to Officer',
    IN_PROGRESS: 'Work in Progress',
    RESOLVED: 'Resolved (Action Needed)',
    CITIZEN_REVIEW: 'Review Requested',
    CLOSED: 'Closed & Accepted',
    REOPENED: 'Reopened',
    ESCALATED: 'Escalated',
  };
  return labels[status] || status;
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
    maxWidth: '1100px',
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem 1.5rem',
  },
  title: {
    fontSize: '1.35rem',
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 0.25rem 0',
  },
  subtitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: 0,
  },
  newReportBtn: {
    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.65rem 1.25rem',
    fontSize: '0.875rem',
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 4px 10px rgba(37, 99, 235, 0.3)',
  },
  toolbar: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '0.85rem 1.25rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
  },
  searchForm: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flex: 1,
    minWidth: '260px',
  },
  searchInput: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
    flex: 1,
  },
  searchBtn: {
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.85rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  clearSearchBtn: {
    background: '#334155',
    color: '#94a3b8',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.65rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  filterGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  filterLabel: {
    fontSize: '0.8rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  selectFilter: {
    background: '#0f172a',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    fontSize: '0.825rem',
  },
  errorAlert: {
    background: '#450a0a',
    border: '1px solid #7f1d1d',
    color: '#fca5a5',
    padding: '0.85rem 1.25rem',
    borderRadius: '0.5rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.85rem',
  },
  retryBtn: {
    background: '#7f1d1d',
    color: '#fff',
    border: 'none',
    padding: '0.3rem 0.65rem',
    borderRadius: '0.25rem',
    cursor: 'pointer',
    fontSize: '0.75rem',
    fontWeight: 600,
  },
  loadingCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '3rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.75rem',
    color: '#94a3b8',
  },
  spinner: { animation: 'spin 1s infinite linear' },
  emptyCard: {
    background: '#1e293b',
    border: '1px dashed #334155',
    borderRadius: '0.75rem',
    padding: '3.5rem 2rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.75rem',
  },
  emptyIcon: { fontSize: '2.5rem' },
  emptyTitle: {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#f1f5f9',
    margin: 0,
  },
  emptyDesc: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    maxWidth: '480px',
    lineHeight: 1.5,
    margin: 0,
  },
  primaryActionBtn: {
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    padding: '0.65rem 1.25rem',
    borderRadius: '0.5rem',
    fontSize: '0.875rem',
    fontWeight: 700,
    cursor: 'pointer',
    marginTop: '0.5rem',
  },
  listContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  resultsCount: {
    fontSize: '0.8rem',
    color: '#64748b',
  },
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
    gap: '1rem',
  },
  card: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  categoryTag: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  statusBadge: (status) => {
    let bg = '#1e293b';
    let text = '#cbd5e1';
    let border = '#334155';
    if (status === 'RESOLVED') {
      bg = '#064e3b';
      text = '#a7f3d0';
      border = '#047857';
    } else if (status === 'CLOSED') {
      bg = '#14532d';
      text = '#86efac';
      border = '#15803d';
    } else if (status === 'IN_PROGRESS' || status === 'ASSIGNED') {
      bg = '#1e3a8a';
      text = '#bfdbfe';
      border = '#2563eb';
    } else if (status === 'REOPENED' || status === 'ESCALATED') {
      bg = '#450a0a';
      text = '#fca5a5';
      border = '#dc2626';
    } else if (status === 'SUBMITTED' || status === 'AI_PROCESSING' || status === 'VERIFICATION_REQUIRED') {
      bg = '#451a03';
      text = '#fde68a';
      border = '#d97706';
    }
    return {
      padding: '0.2rem 0.55rem',
      borderRadius: '9999px',
      fontSize: '0.7rem',
      fontWeight: 700,
      background: bg,
      color: text,
      border: `1px solid ${border}`,
    };
  },
  cardTitle: {
    fontSize: '1.05rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  cardDesc: {
    fontSize: '0.825rem',
    color: '#94a3b8',
    lineHeight: 1.5,
    margin: 0,
  },
  cardDetails: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
    paddingTop: '0.5rem',
    borderTop: '1px solid #1e293b',
  },
  detailRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '0.775rem',
  },
  detailLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  detailValue: {
    color: '#cbd5e1',
    fontWeight: 600,
  },
  cardActionRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    marginTop: '0.25rem',
  },
  reviewPromptBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#fde047',
    background: '#854d0e30',
    border: '1px solid #eab30840',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
  },
  detailsBtn: {
    background: '#0f172a',
    color: '#38bdf8',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.4rem 0.8rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    marginLeft: 'auto',
  },
  paginationBar: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '1rem',
    padding: '1rem 0',
  },
  pageBtn: {
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#f8fafc',
    padding: '0.45rem 1rem',
    borderRadius: '0.375rem',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  pageInfo: {
    fontSize: '0.825rem',
    color: '#94a3b8',
  },
};
