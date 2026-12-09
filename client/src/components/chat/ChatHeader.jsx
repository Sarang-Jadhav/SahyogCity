/**
 * SahyogCity Frontend — Chat Header Component
 *
 * Displays chat identity, complaint reference, participant overview,
 * unread count badge, and live Socket.IO connection status indicator.
 */

import React from 'react';
import UnreadBadge from './UnreadBadge';

export default function ChatHeader({
  complaintId,
  complaintTitle,
  participants = [],
  unreadCount = 0,
  connectionState = 'DISCONNECTED', // 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'
  onRefresh,
  isRefreshing = false,
}) {
  // Connection status styling
  let statusColor = '#ef4444'; // Red for offline
  let statusText = 'Offline (REST Mode)';

  if (connectionState === 'CONNECTED') {
    statusColor = '#22c55e'; // Green
    statusText = 'Realtime Connected';
  } else if (connectionState === 'CONNECTING') {
    statusColor = '#f59e0b'; // Amber
    statusText = 'Connecting...';
  }

  // Format participant summary
  const participantSummary = participants.length > 0
    ? `${participants.length} Participant${participants.length > 1 ? 's' : ''}`
    : 'Participants active';

  return (
    <div style={styles.headerContainer}>
      <div style={styles.leftSection}>
        <div style={styles.titleRow}>
          <span style={styles.chatIcon}>💬</span>
          <h3 style={styles.chatTitle}>Complaint Discussion</h3>
          <UnreadBadge count={unreadCount} size="small" />
        </div>

        <div style={styles.subtitleRow}>
          {complaintTitle && (
            <span style={styles.complaintTitle} title={complaintTitle}>
              {complaintTitle}
            </span>
          )}
          {complaintId && (
            <span style={styles.complaintIdBadge} title={`Complaint UUID: ${complaintId}`}>
              ID: {complaintId.length > 12 ? `${complaintId.substring(0, 8)}...` : complaintId}
            </span>
          )}
          <span style={styles.participantText}>• {participantSummary}</span>
        </div>
      </div>

      <div style={styles.rightSection}>
        {/* Realtime Status Badge */}
        <div style={styles.statusBadge(statusColor)} title={`Socket.IO /realtime namespace state: ${connectionState}`}>
          <span style={{ ...styles.statusDot, backgroundColor: statusColor }} />
          <span style={styles.statusText}>{statusText}</span>
        </div>

        {/* Manual Refresh Button */}
        {onRefresh && (
          <button
            style={styles.refreshBtn}
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh chat history via REST API"
            aria-label="Refresh chat messages"
          >
            {isRefreshing ? '⏳ Syncing...' : '🔄 Sync'}
          </button>
        )}
      </div>
    </div>
  );
}

const styles = {
  headerContainer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
    padding: '0.85rem 1.15rem',
    background: '#1e293b',
    borderBottom: '1px solid #334155',
    borderTopLeftRadius: '0.75rem',
    borderTopRightRadius: '0.75rem',
  },
  leftSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  chatIcon: {
    fontSize: '1.25rem',
    lineHeight: 1,
  },
  chatTitle: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  subtitleRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.45rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  complaintTitle: {
    fontWeight: 500,
    color: '#cbd5e1',
    maxWidth: '220px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  complaintIdBadge: {
    background: '#0f172a',
    border: '1px solid #334155',
    color: '#38bdf8',
    padding: '0.1rem 0.35rem',
    borderRadius: '0.25rem',
    fontFamily: 'monospace',
    fontSize: '0.7rem',
  },
  participantText: {
    color: '#64748b',
  },
  rightSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  statusBadge: (color) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    background: '#0f172a',
    border: `1px solid ${color}40`,
    padding: '0.25rem 0.6rem',
    borderRadius: '9999px',
    fontSize: '0.75rem',
    fontWeight: 500,
    color: '#e2e8f0',
  }),
  statusDot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    display: 'inline-block',
  },
  statusText: {
    fontSize: '0.75rem',
    fontWeight: 500,
  },
  refreshBtn: {
    background: '#334155',
    color: '#e2e8f0',
    border: '1px solid #475569',
    padding: '0.25rem 0.55rem',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    cursor: 'pointer',
    transition: 'background 0.2s',
  },
};
