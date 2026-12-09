/**
 * SahyogCity Frontend — Unread Badge Component
 *
 * Renders a clean indicator for unread message counts in complaint chat conversations.
 */

import React from 'react';

export default function UnreadBadge({ count = 0, size = 'medium', pulse = false }) {
  if (!count || count <= 0) return null;

  const displayCount = count > 99 ? '99+' : count;

  const sizeStyles = size === 'small'
    ? { fontSize: '0.7rem', padding: '0.15rem 0.45rem', minWidth: '18px', height: '18px' }
    : { fontSize: '0.8rem', padding: '0.2rem 0.55rem', minWidth: '22px', height: '22px' };

  return (
    <span
      style={{
        ...styles.badge,
        ...sizeStyles,
        ...(pulse ? styles.pulse : {}),
      }}
      title={`${count} unread message${count > 1 ? 's' : ''}`}
      aria-label={`${count} unread messages`}
    >
      {displayCount}
    </span>
  );
}

const styles = {
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#ef4444',
    color: '#ffffff',
    fontWeight: 700,
    borderRadius: '9999px',
    lineHeight: 1,
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
    userSelect: 'none',
    letterSpacing: '-0.02em',
  },
  pulse: {
    animation: 'pulse-glow 2s infinite',
  },
};
