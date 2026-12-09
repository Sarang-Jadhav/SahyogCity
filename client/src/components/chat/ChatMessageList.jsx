/**
 * SahyogCity Frontend — Chat Message List Component
 *
 * Renders the chronological list of messages in a complaint discussion:
 * - Distinguishes between current user's messages and other participants
 * - Displays sender profile, municipal designation, and badge number
 * - Formats timestamps into localized human-readable format
 * - Safely escapes user-generated plain text content against XSS
 * - Auto-scrolls to the bottom upon new messages
 * - Provides "Load Older Messages" pagination controls
 */

import React, { useEffect, useRef } from 'react';

/**
 * Formats ISO timestamp string to readable localized time.
 */
function formatMessageTime(isoString) {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '';

    const today = new Date();
    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();

    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (isToday) {
      return timeStr;
    }
    const monthStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${monthStr}, ${timeStr}`;
  } catch (_) {
    return '';
  }
}

/**
 * Renders role badge for message sender.
 */
function RoleBadge({ role }) {
  if (!role) return null;

  const normalized = role.toLowerCase();
  let bg = '#475569';
  let label = role;

  if (normalized === 'citizen') {
    bg = '#059669'; // Emerald
    label = 'Citizen';
  } else if (normalized === 'officer') {
    bg = '#2563eb'; // Blue
    label = 'Officer';
  } else if (normalized === 'department_head') {
    bg = '#7c3aed'; // Purple
    label = 'Dept Head';
  } else if (normalized === 'admin') {
    bg = '#d97706'; // Amber
    label = 'Admin';
  }

  return (
    <span
      style={{
        backgroundColor: bg,
        color: '#ffffff',
        padding: '0.1rem 0.35rem',
        borderRadius: '0.25rem',
        fontSize: '0.65rem',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        lineHeight: 1,
      }}
    >
      {label}
    </span>
  );
}

export default function ChatMessageList({
  messages = [],
  currentUserId,
  isLoading = false,
  isLoadingOlder = false,
  hasOlder = false,
  onLoadOlder,
  error = null,
}) {
  const listBottomRef = useRef(null);
  const containerRef = useRef(null);
  const prevMessagesCountRef = useRef(0);

  // Auto-scroll to bottom on new messages (unless user scrolled up to read history)
  useEffect(() => {
    if (messages.length > prevMessagesCountRef.current && containerRef.current) {
      // If we loaded older messages, don't jump to the bottom
      const isOlderBatch = messages.length > 0 && prevMessagesCountRef.current > 0 && isLoadingOlder;
      if (!isOlderBatch) {
        listBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
    prevMessagesCountRef.current = messages.length;
  }, [messages, isLoadingOlder]);

  // Loading state
  if (isLoading && messages.length === 0) {
    return (
      <div style={styles.stateContainer}>
        <div style={styles.spinner} />
        <p style={styles.stateText}>Loading conversation history...</p>
      </div>
    );
  }

  // Error state
  if (error && messages.length === 0) {
    return (
      <div style={styles.stateContainer}>
        <span style={styles.errorIcon}>⚠️</span>
        <p style={styles.errorText}>{error}</p>
      </div>
    );
  }

  // Empty state
  if (messages.length === 0) {
    return (
      <div style={styles.stateContainer}>
        <span style={styles.emptyIcon}>💬</span>
        <h4 style={styles.emptyTitle}>No messages yet</h4>
        <p style={styles.emptySubtitle}>
          Start the conversation regarding this complaint. All authorized officials and citizens can communicate here.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} style={styles.container}>
      {/* Pagination button for older messages */}
      {hasOlder && (
        <div style={styles.paginationRow}>
          <button
            style={styles.loadOlderBtn}
            onClick={onLoadOlder}
            disabled={isLoadingOlder}
          >
            {isLoadingOlder ? '⏳ Loading older messages...' : '↑ Load Older Messages'}
          </button>
        </div>
      )}

      {/* Message stream */}
      <div style={styles.messageStream}>
        {messages.map((msg, index) => {
          const senderId = msg.sender_id || msg.senderId;
          const isOwn = currentUserId && senderId === currentUserId;
          const senderName = msg.sender_name || msg.senderName || (isOwn ? 'You' : 'Participant');
          const senderRole = msg.sender_role || msg.senderRole;
          const badgeNumber = msg.sender_badge_number || msg.senderBadgeNumber;
          const designation = msg.sender_designation || msg.senderDesignation;
          const createdAt = msg.created_at || msg.createdAt;
          const formattedTime = formatMessageTime(createdAt);

          return (
            <div
              key={msg.id || `msg-${index}-${createdAt}`}
              style={{
                ...styles.messageRow,
                justifyContent: isOwn ? 'flex-end' : 'flex-start',
              }}
            >
              <div
                style={{
                  ...styles.bubble,
                  ...(isOwn ? styles.ownBubble : styles.otherBubble),
                }}
              >
                {/* Sender Header info */}
                <div style={styles.senderHeader}>
                  <div style={styles.senderIdentity}>
                    <span style={styles.senderName}>{isOwn ? 'You' : senderName}</span>
                    <RoleBadge role={senderRole} />
                  </div>
                  {formattedTime && <span style={styles.timestamp}>{formattedTime}</span>}
                </div>

                {/* Officer Designation / Badge info if present */}
                {(badgeNumber || designation) && !isOwn && (
                  <div style={styles.officerBadgeRow}>
                    {designation && <span>{designation}</span>}
                    {badgeNumber && (
                      <span style={styles.badgeNumberText}>({badgeNumber})</span>
                    )}
                  </div>
                )}

                {/* Safe plain text message content (Never uses dangerouslySetInnerHTML) */}
                <div style={styles.messageText}>
                  {msg.message}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={listBottomRef} />
      </div>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    height: '380px',
    overflowY: 'auto',
    padding: '1rem',
    background: '#0f172a',
    gap: '0.75rem',
  },
  stateContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '380px',
    background: '#0f172a',
    padding: '2rem',
    textAlign: 'center',
    gap: '0.75rem',
  },
  spinner: {
    width: '32px',
    height: '32px',
    border: '3px solid #334155',
    borderTopColor: '#38bdf8',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  stateText: {
    color: '#94a3b8',
    fontSize: '0.9rem',
    margin: 0,
  },
  emptyIcon: {
    fontSize: '2.5rem',
    lineHeight: 1,
  },
  emptyTitle: {
    margin: 0,
    fontSize: '1.1rem',
    fontWeight: 600,
    color: '#f1f5f9',
  },
  emptySubtitle: {
    margin: 0,
    fontSize: '0.85rem',
    color: '#64748b',
    maxWidth: '380px',
    lineHeight: 1.5,
  },
  errorIcon: {
    fontSize: '2rem',
  },
  errorText: {
    color: '#fca5a5',
    fontSize: '0.85rem',
    margin: 0,
  },
  paginationRow: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: '0.5rem',
  },
  loadOlderBtn: {
    background: '#1e293b',
    border: '1px solid #334155',
    color: '#94a3b8',
    padding: '0.3rem 0.8rem',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  messageStream: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.65rem',
  },
  messageRow: {
    display: 'flex',
    width: '100%',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: '0.65rem',
    padding: '0.65rem 0.85rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.2)',
    wordBreak: 'break-word',
  },
  ownBubble: {
    background: '#1e3a8a', // Indigo/Blue
    border: '1px solid #2563eb',
    color: '#f8fafc',
    borderBottomRightRadius: '0.15rem',
  },
  otherBubble: {
    background: '#1e293b', // Slate
    border: '1px solid #334155',
    color: '#e2e8f0',
    borderBottomLeftRadius: '0.15rem',
  },
  senderHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
  },
  senderIdentity: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexWrap: 'wrap',
  },
  senderName: {
    fontWeight: 600,
    fontSize: '0.8rem',
    color: '#f1f5f9',
  },
  timestamp: {
    fontSize: '0.68rem',
    color: '#94a3b8',
    whiteSpace: 'nowrap',
  },
  officerBadgeRow: {
    fontSize: '0.7rem',
    color: '#38bdf8',
    display: 'flex',
    alignItems: 'center',
    gap: '0.25rem',
    fontStyle: 'italic',
  },
  badgeNumberText: {
    fontFamily: 'monospace',
  },
  messageText: {
    fontSize: '0.875rem',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
  },
};
