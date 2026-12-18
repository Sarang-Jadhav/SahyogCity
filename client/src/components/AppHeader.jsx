/**
 * SahyogCity Frontend — App Header (Phase 12F)
 *
 * Clean, professional top header for the authenticated application shell.
 * Contains:
 *   - SahyogCity branding
 *   - Hamburger menu toggle (mobile)
 *   - In-App Notifications Center (Realtime Socket.IO + PostgreSQL feed)
 *   - Authenticated user pill: name + role badge + profile dropdown
 *   - Sign Out button
 *
 * Security:
 * - Strictly user-scoped notification data (0 cross-user leakage)
 * - Zero token exposure in UI
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { createRealtimeSocket, onNotification } from '../realtime/socket';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/* Role badge metadata */
const ROLE_BADGES = {
  admin: { label: '👑 Admin', bg: '#581c87', color: '#e9d5ff' },
  department_head: { label: '🏢 Dept Head', bg: '#14532d', color: '#bbf7d0' },
  officer: { label: '👮 Officer', bg: '#1e3a8a', color: '#bfdbfe' },
  citizen: { label: '👤 Citizen', bg: '#334155', color: '#cbd5e1' },
};

/* Type-specific notification icons */
const NOTIF_ICONS = {
  COMPLAINT_VERIFIED: '🔍',
  COMPLAINT_ASSIGNED: '👮',
  COMPLAINT_RESOLVED: '✅',
  COMPLAINT_REOPENED: '🔄',
  COMPLAINT_CLOSED: '📁',
  COMPLAINT_ESCALATED: '🚨',
  default: '📢',
};

/* Scope label per role */
function getScopeLabel(role) {
  if (role === 'admin') return 'City-Wide Scope';
  if (role === 'department_head') return 'Department Scoped';
  if (role === 'officer') return 'Department Field Scoped';
  return 'Citizen Access';
}

/* Format relative timestamp */
function formatTimeAgo(isoString) {
  if (!isoString) return '';
  const now = new Date();
  const date = new Date(isoString);
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function AppHeader({ onMenuToggle, isMobileMenuOpen }) {
  const { user, role, token, logout, refreshTokens } = useAuth();
  const badge = ROLE_BADGES[role] || ROLE_BADGES.citizen;
  const displayName = user?.name || user?.email || 'User';
  const scopeLabel = getScopeLabel(role);

  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  const profileRef = useRef(null);
  const notifRef = useRef(null);

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Fetch User's Notifications from REST API
  // ───────────────────────────────────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      setLoadingNotifs(true);
      const res = await fetch(`${API_BASE_URL}/notifications?limit=20`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.ok) {
        const json = await res.json();
        const items = json.data?.notifications || [];
        setNotifications(items);
        setUnreadCount(json.data?.unreadCount || 0);
      }
    } catch (err) {
      console.warn('[AppHeader] Could not load notifications:', err.message);
    } finally {
      setLoadingNotifs(false);
    }
  }, [token]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Realtime Socket.IO In-App Notification Stream
  // ───────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;

    let socket;
    try {
      socket = createRealtimeSocket(token, undefined, {
        onAuthError: (code) => {
          if (code === 'TOKEN_EXPIRED' && typeof refreshTokens === 'function') {
            refreshTokens();
          }
        },
      });
    } catch (err) {
      return;
    }

    const unsubscribe = onNotification(socket, (payload) => {
      const notifData = payload?.data || payload;
      if (!notifData || !notifData.id) return;

      setNotifications((prev) => {
        // Prevent duplicate insertion
        if (prev.some((n) => n.id === notifData.id)) {
          return prev;
        }
        return [
          {
            id: notifData.id,
            title: notifData.title,
            message: notifData.message,
            type: notifData.type,
            is_read: false,
            created_at: notifData.createdAt || notifData.created_at || new Date().toISOString(),
            metadata: notifData.metadata || {},
          },
          ...prev,
        ];
      });

      setUnreadCount((c) => c + 1);
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
      if (socket && socket.disconnect) socket.disconnect();
    };
  }, [token, refreshTokens]);

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Mark Single Notification Read
  // ───────────────────────────────────────────────────────────────────────────
  const handleMarkAsRead = async (notifId, isCurrentlyRead) => {
    if (isCurrentlyRead || !token) return;

    try {
      // Optimistic update
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));

      await fetch(`${API_BASE_URL}/notifications/${notifId}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (err) {
      console.warn('[AppHeader] Failed to mark notification read:', err.message);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Mark All Notifications Read
  // ───────────────────────────────────────────────────────────────────────────
  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || !token) return;

    try {
      // Optimistic update
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);

      await fetch(`${API_BASE_URL}/notifications/mark-all-read`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (err) {
      console.warn('[AppHeader] Failed to mark all notifications read:', err.message);
    }
  };

  /* Close dropdowns on outside click */
  useEffect(() => {
    function handleClick(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <header style={s.header} role="banner">
      {/* ── Left: hamburger + branding ──────────────────── */}
      <div style={s.left}>
        <button
          style={s.hamburger}
          onClick={onMenuToggle}
          aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMobileMenuOpen}
        >
          <span style={s.hamburgerIcon}>{isMobileMenuOpen ? '✕' : '☰'}</span>
        </button>

        <div style={s.brand}>
          <span style={s.brandIcon} aria-hidden="true">🏙️</span>
          <span style={s.brandName}>SahyogCity</span>
        </div>
      </div>

      {/* ── Right: notification + profile + sign out ────── */}
      <div style={s.right}>
        {/* Notification bell & Dropdown */}
        <div style={s.dropdownWrapper} ref={notifRef}>
          <button
            style={s.iconBtn}
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            aria-label={`Notifications ${unreadCount > 0 ? `(${unreadCount} unread)` : ''}`}
            aria-haspopup="true"
            aria-expanded={notifOpen}
            title="Notifications"
          >
            🔔
            {unreadCount > 0 && (
              <span style={s.badge} aria-label={`${unreadCount} unread notifications`}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div style={s.notifDropdown} role="dialog" aria-label="Notifications panel">
              <div style={s.dropdownHeader}>
                <div style={s.dropdownTitleRow}>
                  <span style={s.dropdownTitle}>Notifications</span>
                  {unreadCount > 0 && (
                    <span style={s.unreadCounterPill}>{unreadCount} unread</span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    style={s.markAllReadBtn}
                    onClick={handleMarkAllRead}
                    aria-label="Mark all notifications as read"
                  >
                    Mark all as read
                  </button>
                )}
              </div>

              <div style={s.notifList}>
                {loadingNotifs && notifications.length === 0 ? (
                  <div style={s.notifLoading}>
                    <span>⏳ Syncing notifications…</span>
                  </div>
                ) : notifications.length === 0 ? (
                  <div style={s.notifEmpty}>
                    <span style={s.notifEmptyIcon}>🔕</span>
                    <p style={s.notifEmptyText}>
                      No notifications yet. You will receive real-time updates when your complaints are verified, assigned, or resolved.
                    </p>
                  </div>
                ) : (
                  notifications.map((notif) => {
                    const icon = NOTIF_ICONS[notif.type] || NOTIF_ICONS.default;
                    const isUnread = !notif.is_read;

                    return (
                      <div
                        key={notif.id}
                        onClick={() => handleMarkAsRead(notif.id, notif.is_read)}
                        style={{
                          ...s.notifItem,
                          ...(isUnread ? s.notifItemUnread : {}),
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleMarkAsRead(notif.id, notif.is_read);
                          }
                        }}
                        aria-label={`Notification: ${notif.title}`}
                      >
                        <div style={s.notifIconCol}>
                          <span style={s.notifTypeIcon}>{icon}</span>
                        </div>
                        <div style={s.notifContentCol}>
                          <div style={s.notifItemHeader}>
                            <h5 style={s.notifItemTitle}>{notif.title}</h5>
                            <span style={s.notifItemTime}>
                              {formatTimeAgo(notif.created_at)}
                            </span>
                          </div>
                          <p style={s.notifItemMessage}>{notif.message}</p>
                        </div>
                        {isUnread && <span style={s.unreadDot} aria-hidden="true" />}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Profile pill + dropdown */}
        <div style={s.dropdownWrapper} ref={profileRef}>
          <button
            style={s.profilePill}
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            aria-label={`Signed in as ${displayName}`}
            aria-haspopup="true"
            aria-expanded={profileOpen}
          >
            <span style={s.userName}>{displayName}</span>
            <span
              style={{ ...s.roleBadge, background: badge.bg, color: badge.color }}
              aria-label={`Role: ${badge.label}`}
            >
              {badge.label}
            </span>
            <span style={s.chevron} aria-hidden="true">▾</span>
          </button>

          {profileOpen && (
            <div style={s.profileDropdown} role="dialog" aria-label="Profile information">
              <div style={s.dropdownHeader}>
                <span style={s.dropdownTitle}>My Profile</span>
              </div>
              <div style={s.profileBody}>
                <div style={s.profileRow}>
                  <span style={s.profileLabel}>Name</span>
                  <span style={s.profileValue}>{user?.name || '—'}</span>
                </div>
                <div style={s.profileRow}>
                  <span style={s.profileLabel}>Email</span>
                  <span style={s.profileValue}>{user?.email || '—'}</span>
                </div>
                <div style={s.profileRow}>
                  <span style={s.profileLabel}>Role</span>
                  <span
                    style={{ ...s.roleBadge, background: badge.bg, color: badge.color, fontSize: '0.75rem' }}
                  >
                    {badge.label}
                  </span>
                </div>
                <div style={s.profileRow}>
                  <span style={s.profileLabel}>Scope</span>
                  <span style={s.scopeValue}>{scopeLabel}</span>
                </div>
              </div>
              <div style={s.profileFooter}>
                <button
                  style={s.signOutBtnDropdown}
                  onClick={logout}
                  aria-label="Sign out of your session"
                >
                  🚪 Sign Out
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Standalone Sign Out (visible on wider screens) */}
        <button
          style={s.signOutBtn}
          onClick={logout}
          title="Sign out of your session"
          aria-label="Sign out"
        >
          Sign Out
        </button>
      </div>
    </header>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = {
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: '#1e293b',
    borderBottom: '1px solid #334155',
    padding: '0 1rem',
    height: '56px',
    flexShrink: 0,
    position: 'sticky',
    top: 0,
    zIndex: 100,
  },
  left: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    minWidth: 0,
  },
  hamburger: {
    background: 'transparent',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    cursor: 'pointer',
    padding: '0.3rem 0.5rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#cbd5e1',
    lineHeight: 1,
  },
  hamburgerIcon: {
    fontSize: '1.1rem',
    fontWeight: 700,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    flexShrink: 0,
  },
  brandIcon: {
    fontSize: '1.4rem',
  },
  brandName: {
    fontSize: '1.1rem',
    fontWeight: 800,
    color: '#f8fafc',
    letterSpacing: '-0.02em',
    whiteSpace: 'nowrap',
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flexShrink: 0,
  },
  dropdownWrapper: {
    position: 'relative',
  },
  iconBtn: {
    position: 'relative',
    background: 'transparent',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    cursor: 'pointer',
    padding: '0.3rem 0.55rem',
    fontSize: '1rem',
    color: '#cbd5e1',
    lineHeight: 1,
    transition: 'border-color 0.15s',
  },
  badge: {
    position: 'absolute',
    top: '-5px',
    right: '-5px',
    background: '#ef4444',
    color: '#ffffff',
    fontSize: '0.65rem',
    fontWeight: 800,
    minWidth: '17px',
    height: '17px',
    borderRadius: '9999px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 3px',
    boxShadow: '0 0 4px rgba(0,0,0,0.5)',
  },
  profilePill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.45rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    cursor: 'pointer',
    padding: '0.3rem 0.6rem',
    transition: 'border-color 0.15s',
  },
  userName: {
    fontSize: '0.825rem',
    fontWeight: 600,
    color: '#f1f5f9',
    maxWidth: '140px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  roleBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
    letterSpacing: '0.02em',
    whiteSpace: 'nowrap',
  },
  chevron: {
    color: '#64748b',
    fontSize: '0.7rem',
  },
  notifDropdown: {
    position: 'absolute',
    top: 'calc(100% + 8px)',
    right: 0,
    width: '340px',
    maxHeight: '460px',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
    zIndex: 200,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  dropdownHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.75rem 1rem',
    borderBottom: '1px solid #334155',
    background: '#0f172a',
  },
  dropdownTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  dropdownTitle: {
    fontSize: '0.875rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  unreadCounterPill: {
    background: '#ef444422',
    color: '#fca5a5',
    border: '1px solid #ef444455',
    fontSize: '0.68rem',
    fontWeight: 700,
    padding: '0.1rem 0.4rem',
    borderRadius: '9999px',
  },
  markAllReadBtn: {
    background: 'transparent',
    border: 'none',
    color: '#38bdf8',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
    padding: '0.2rem 0.4rem',
  },
  notifList: {
    overflowY: 'auto',
    maxHeight: '380px',
    display: 'flex',
    flexDirection: 'column',
  },
  notifLoading: {
    padding: '2rem 1rem',
    textAlign: 'center',
    fontSize: '0.825rem',
    color: '#94a3b8',
  },
  notifEmpty: {
    padding: '2.5rem 1.5rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.5rem',
  },
  notifEmptyIcon: {
    fontSize: '2rem',
    opacity: 0.6,
  },
  notifEmptyText: {
    fontSize: '0.8rem',
    color: '#94a3b8',
    lineHeight: 1.4,
    margin: 0,
  },
  notifItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.65rem',
    padding: '0.75rem 1rem',
    borderBottom: '1px solid #1e293b',
    background: '#131d2e',
    cursor: 'pointer',
    position: 'relative',
    transition: 'background 0.15s ease',
  },
  notifItemUnread: {
    background: '#1e293b',
  },
  notifIconCol: {
    flexShrink: 0,
    marginTop: '0.1rem',
  },
  notifTypeIcon: {
    fontSize: '1.1rem',
  },
  notifContentCol: {
    flex: 1,
    minWidth: 0,
  },
  notifItemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '0.4rem',
    marginBottom: '0.2rem',
  },
  notifItemTitle: {
    fontSize: '0.825rem',
    fontWeight: 600,
    color: '#f8fafc',
    margin: 0,
    lineHeight: 1.3,
  },
  notifItemTime: {
    fontSize: '0.7rem',
    color: '#64748b',
    flexShrink: 0,
  },
  notifItemMessage: {
    fontSize: '0.78rem',
    color: '#cbd5e1',
    margin: 0,
    lineHeight: 1.35,
    wordBreak: 'break-word',
  },
  unreadDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    background: '#38bdf8',
    flexShrink: 0,
    marginTop: '0.35rem',
  },
  profileDropdown: {
    position: 'absolute',
    top: 'calc(100% + 8px)',
    right: 0,
    width: '240px',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.65rem',
    boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
    zIndex: 200,
    overflow: 'hidden',
  },
  profileBody: {
    padding: '0.75rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  profileRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
  },
  profileLabel: {
    fontSize: '0.775rem',
    color: '#64748b',
    fontWeight: 500,
  },
  profileValue: {
    fontSize: '0.8rem',
    color: '#e2e8f0',
    fontWeight: 600,
    maxWidth: '130px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  scopeValue: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  profileFooter: {
    padding: '0.5rem 1rem 0.75rem',
    borderTop: '1px solid #334155',
  },
  signOutBtnDropdown: {
    width: '100%',
    background: '#334155',
    border: '1px solid #475569',
    color: '#f8fafc',
    padding: '0.4rem',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'center',
    transition: 'background 0.15s',
  },
  signOutBtn: {
    background: 'transparent',
    border: '1px solid #334155',
    color: '#94a3b8',
    padding: '0.3rem 0.65rem',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'all 0.15s',
  },
};
