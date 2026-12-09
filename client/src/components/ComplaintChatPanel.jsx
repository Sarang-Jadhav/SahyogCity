/**
 * SahyogCity Frontend — Complaint Chat Workspace (Phase 12F)
 *
 * Master-detail chat workspace for civic complaint communications:
 * - Dynamic, user-scoped complaint conversations loaded from backend APIs
 * - Citizen, Officer, Department Head, and Admin authorized communication flows
 * - Real-time Socket.IO synchronization via ComplaintChat master component
 * - Zero hardcoded sample UUIDs or diagnostic token overrides
 * - Full responsive layout for mobile and desktop viewports
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ComplaintChat } from './chat';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const STATUS_CONFIG = {
  SUBMITTED: { label: 'Submitted', bg: '#1e293b', color: '#94a3b8' },
  AI_PROCESSING: { label: 'AI Processing', bg: '#1e1b4b', color: '#a5b4fc' },
  VERIFIED: { label: 'Verified', bg: '#14532d', color: '#86efac' },
  ASSIGNED: { label: 'Assigned', bg: '#1e3a8a', color: '#93c5fd' },
  IN_PROGRESS: { label: 'In Progress', bg: '#78350f', color: '#fde047' },
  RESOLVED: { label: 'Resolved', bg: '#064e3b', color: '#6ee7b7' },
  CITIZEN_REVIEW: { label: 'Review', bg: '#581c87', color: '#d8b4fe' },
  CLOSED: { label: 'Closed', bg: '#334155', color: '#cbd5e1' },
  REOPENED: { label: 'Reopened', bg: '#831843', color: '#f9a8d4' },
  ESCALATED: { label: 'Escalated', bg: '#7f1d1d', color: '#fca5a5' },
};

export default function ComplaintChatPanel({ initialComplaintId = null, onNavigate }) {
  const { token, user, role } = useAuth();

  const [complaints, setComplaints] = useState([]);
  const [selectedComplaintId, setSelectedComplaintId] = useState(initialComplaintId);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showMobileList, setShowMobileList] = useState(!initialComplaintId);

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Fetch Authorized Complaints for the User
  // ───────────────────────────────────────────────────────────────────────────
  const fetchComplaints = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);

    try {
      let endpoint = `${API_BASE_URL}/complaints?limit=50`;
      if (role === 'officer') {
        endpoint = `${API_BASE_URL}/complaints/authority/assigned-work?limit=50`;
      }

      const res = await fetch(endpoint, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || `Failed to fetch complaints (${res.status})`);
      }

      const list = json.data?.complaints || json.data?.items || json.data || [];
      const safeList = Array.isArray(list) ? list : [];
      setComplaints(safeList);

      // Auto-select initial or first complaint if available
      if (initialComplaintId && safeList.some((c) => c.id === initialComplaintId)) {
        setSelectedComplaintId(initialComplaintId);
      } else if (!selectedComplaintId && safeList.length > 0) {
        setSelectedComplaintId(safeList[0].id);
      }
    } catch (err) {
      console.error('[ComplaintChatPanel] Fetch error:', err.message);
      setError(err.message || 'Unable to load complaint discussions.');
    } finally {
      setIsLoading(false);
    }
  }, [token, role, initialComplaintId, selectedComplaintId]);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Filter Complaints by Search Query
  // ───────────────────────────────────────────────────────────────────────────
  const filteredComplaints = useMemo(() => {
    if (!searchQuery.trim()) return complaints;
    const q = searchQuery.toLowerCase().trim();
    return complaints.filter((c) => {
      const title = (c.title || '').toLowerCase();
      const cat = (c.category_name || c.category || '').toLowerCase();
      const status = (c.status || '').toLowerCase();
      const id = (c.id || '').toLowerCase();
      return title.includes(q) || cat.includes(q) || status.includes(q) || id.includes(q);
    });
  }, [complaints, searchQuery]);

  const selectedComplaint = useMemo(() => {
    return complaints.find((c) => c.id === selectedComplaintId) || null;
  }, [complaints, selectedComplaintId]);

  const handleSelectComplaint = (id) => {
    setSelectedComplaintId(id);
    setShowMobileList(false);
  };

  return (
    <div style={styles.container}>
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={styles.headerRow}>
        <div>
          <h2 style={styles.title}>💬 Messages &amp; Realtime Discussions</h2>
          <p style={styles.subtitle}>
            Direct, official communications on civic complaints between citizens and assigned authorities.
          </p>
        </div>
        <div style={styles.headerStats}>
          <span style={styles.statBadge}>
            📋 {complaints.length} Active {complaints.length === 1 ? 'Discussion' : 'Discussions'}
          </span>
          <button
            type="button"
            style={styles.refreshBtn}
            onClick={fetchComplaints}
            disabled={isLoading}
            title="Refresh discussions"
            aria-label="Refresh discussions list"
          >
            {isLoading ? '⏳ Syncing…' : '🔄 Refresh'}
          </button>
        </div>
      </div>

      {/* ── Error Banner ───────────────────────────────────────────────────── */}
      {error && (
        <div style={styles.errorBanner} role="alert">
          <span>⚠️ {error}</span>
          <button style={styles.retryBtn} onClick={fetchComplaints}>
            Retry
          </button>
        </div>
      )}

      {/* ── Main Workspace Layout ─────────────────────────────────────────── */}
      <div style={styles.workspace}>
        {/* ── Left Sidebar: Complaint Discussions List ───────────────────── */}
        <div
          style={{
            ...styles.sidebar,
            ...(showMobileList ? styles.sidebarMobileVisible : styles.sidebarMobileHidden),
          }}
        >
          {/* Search bar */}
          <div style={styles.searchBox}>
            <span style={styles.searchIcon}>🔍</span>
            <input
              type="text"
              placeholder="Search by title, category, or ID…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={styles.searchInput}
              aria-label="Search complaint discussions"
            />
            {searchQuery && (
              <button
                type="button"
                style={styles.clearSearchBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* List Content */}
          <div style={styles.listContainer}>
            {isLoading && complaints.length === 0 ? (
              <div style={styles.loadingState}>
                <div style={styles.spinner} />
                <span style={styles.loadingText}>Loading conversations…</span>
              </div>
            ) : filteredComplaints.length === 0 ? (
              <div style={styles.emptyListState}>
                <span style={styles.emptyIcon}>📭</span>
                <p style={styles.emptyTitle}>
                  {searchQuery ? 'No matching discussions' : 'No discussions yet'}
                </p>
                <p style={styles.emptySubtitle}>
                  {searchQuery
                    ? 'Try adjusting your search criteria.'
                    : role === 'citizen'
                    ? 'File a new complaint to start an official discussion channel.'
                    : 'Discussions will appear here once complaints are assigned.'}
                </p>
                {!searchQuery && role === 'citizen' && typeof onNavigate === 'function' && (
                  <button
                    type="button"
                    style={styles.fileComplaintBtn}
                    onClick={() => onNavigate('report')}
                  >
                    📢 Report an Issue
                  </button>
                )}
              </div>
            ) : (
              filteredComplaints.map((c) => {
                const isSelected = c.id === selectedComplaintId;
                const statusInfo = STATUS_CONFIG[c.status] || {
                  label: c.status,
                  bg: '#334155',
                  color: '#cbd5e1',
                };
                const categoryName = c.category_name || c.category || 'General';

                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectComplaint(c.id)}
                    style={{
                      ...styles.complaintCard,
                      ...(isSelected ? styles.complaintCardActive : {}),
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectComplaint(c.id);
                      }
                    }}
                    aria-label={`Select discussion for complaint: ${c.title}`}
                    aria-selected={isSelected}
                  >
                    <div style={styles.cardTopRow}>
                      <span style={styles.categoryPill}>🏷️ {categoryName}</span>
                      <span
                        style={{
                          ...styles.statusPill,
                          background: statusInfo.bg,
                          color: statusInfo.color,
                        }}
                      >
                        {statusInfo.label}
                      </span>
                    </div>

                    <h4 style={styles.cardTitle}>{c.title || 'Untitled Complaint'}</h4>

                    <div style={styles.cardBottomRow}>
                      <span style={styles.idSnippet}>
                        ID: {c.id.substring(0, 8)}…
                      </span>
                      {c.created_at && (
                        <span style={styles.cardDate}>
                          {new Date(c.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ── Right Panel: Active Complaint Chat ─────────────────────────── */}
        <div style={styles.chatArea}>
          {/* Mobile Back Button (when chat is open on mobile) */}
          <div style={styles.mobileBackRow}>
            <button
              type="button"
              style={styles.mobileBackBtn}
              onClick={() => setShowMobileList(true)}
              aria-label="Back to conversations list"
            >
              ← Back to Discussions
            </button>
            {selectedComplaint && (
              <span style={styles.mobileSelectedTitle}>
                {selectedComplaint.title}
              </span>
            )}
          </div>

          {selectedComplaintId ? (
            <div style={styles.chatWrapper}>
              <ComplaintChat
                key={selectedComplaintId}
                complaintId={selectedComplaintId}
                token={token}
                currentUser={user}
              />
            </div>
          ) : (
            <div style={styles.noSelectionState}>
              <span style={styles.noSelectionIcon}>💬</span>
              <h3 style={styles.noSelectionTitle}>No Discussion Selected</h3>
              <p style={styles.noSelectionText}>
                Select an active complaint from the left sidebar to inspect and participate in the official conversation thread.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    height: '100%',
    minHeight: '680px',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: '0.75rem',
  },
  title: {
    fontSize: '1.35rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  subtitle: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    margin: '0.25rem 0 0 0',
    lineHeight: 1.5,
  },
  headerStats: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
  },
  statBadge: {
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#cbd5e1',
    fontSize: '0.8rem',
    fontWeight: 600,
    padding: '0.35rem 0.75rem',
    borderRadius: '0.5rem',
  },
  refreshBtn: {
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#94a3b8',
    fontSize: '0.8rem',
    fontWeight: 600,
    padding: '0.35rem 0.75rem',
    borderRadius: '0.5rem',
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
  errorBanner: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background: '#450a0a',
    border: '1px solid #991b1b',
    color: '#fca5a5',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
  },
  retryBtn: {
    background: '#991b1b',
    border: 'none',
    color: '#fff',
    padding: '0.25rem 0.6rem',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '0.78rem',
    fontWeight: 600,
  },
  workspace: {
    display: 'flex',
    gap: '1rem',
    flex: 1,
    minHeight: '580px',
    position: 'relative',
  },
  sidebar: {
    width: '320px',
    flexShrink: 0,
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  sidebarMobileVisible: {
    display: 'flex',
  },
  sidebarMobileHidden: {
    // Hidden on very small screens if chat is active
    '@media (max-width: 768px)': {
      display: 'none',
    },
  },
  searchBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    padding: '0.75rem',
    borderBottom: '1px solid #334155',
    background: '#0f172a',
  },
  searchIcon: {
    fontSize: '0.85rem',
    color: '#64748b',
  },
  searchInput: {
    flex: 1,
    background: 'transparent',
    border: 'none',
    color: '#f1f5f9',
    fontSize: '0.825rem',
    outline: 'none',
  },
  clearSearchBtn: {
    background: 'transparent',
    border: 'none',
    color: '#64748b',
    cursor: 'pointer',
    fontSize: '0.8rem',
    padding: '0.1rem 0.3rem',
  },
  listContainer: {
    flex: 1,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    padding: '0.5rem',
    gap: '0.4rem',
  },
  loadingState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem 1rem',
    gap: '0.75rem',
  },
  spinner: {
    width: '28px',
    height: '28px',
    border: '3px solid #334155',
    borderTopColor: '#38bdf8',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: {
    fontSize: '0.825rem',
    color: '#94a3b8',
  },
  emptyListState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem 1.25rem',
    textAlign: 'center',
    gap: '0.5rem',
  },
  emptyIcon: {
    fontSize: '2rem',
  },
  emptyTitle: {
    fontSize: '0.925rem',
    fontWeight: 600,
    color: '#e2e8f0',
    margin: 0,
  },
  emptySubtitle: {
    fontSize: '0.78rem',
    color: '#64748b',
    margin: 0,
    lineHeight: 1.4,
  },
  fileComplaintBtn: {
    marginTop: '0.75rem',
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    padding: '0.4rem 0.85rem',
    borderRadius: '0.4rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  complaintCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
    padding: '0.65rem 0.75rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  complaintCardActive: {
    background: '#1e3a8a22',
    borderColor: '#3b82f6',
    boxShadow: '0 0 0 1px #3b82f6',
  },
  cardTopRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.4rem',
  },
  categoryPill: {
    fontSize: '0.72rem',
    color: '#94a3b8',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  statusPill: {
    fontSize: '0.68rem',
    fontWeight: 700,
    padding: '0.1rem 0.4rem',
    borderRadius: '4px',
    letterSpacing: '0.02em',
    flexShrink: 0,
  },
  cardTitle: {
    fontSize: '0.84rem',
    fontWeight: 600,
    color: '#f1f5f9',
    margin: 0,
    lineHeight: 1.3,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
  },
  cardBottomRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.72rem',
    color: '#64748b',
    marginTop: '0.1rem',
  },
  idSnippet: {
    fontFamily: 'monospace',
    color: '#64748b',
  },
  cardDate: {
    color: '#64748b',
  },
  chatArea: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  mobileBackRow: {
    display: 'none',
    alignItems: 'center',
    gap: '0.75rem',
    marginBottom: '0.5rem',
  },
  mobileBackBtn: {
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#94a3b8',
    padding: '0.35rem 0.65rem',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    cursor: 'pointer',
  },
  mobileSelectedTitle: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#f8fafc',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  chatWrapper: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  noSelectionState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '3rem 1.5rem',
    textAlign: 'center',
    gap: '0.75rem',
  },
  noSelectionIcon: {
    fontSize: '3rem',
    opacity: 0.7,
  },
  noSelectionTitle: {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  noSelectionText: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    maxWidth: '420px',
    lineHeight: 1.5,
    margin: 0,
  },
};
