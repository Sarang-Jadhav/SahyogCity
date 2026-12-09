import React from 'react';

/**
 * DuplicateWarningBanner — Non-blocking pre-submission warning for Citizens.
 *
 * Warns citizens if matching complaints are already active nearby:
 * - Shows candidate count, closest distance, category, and status
 * - Citizen can inspect matching complaints or click "Submit Anyway"
 * - Sanitized: Zero citizen PII is rendered
 */
export default function DuplicateWarningBanner({
  candidates = [],
  onViewCandidate,
  onDismiss,
}) {
  if (!candidates || candidates.length === 0) {
    return null;
  }

  const topCandidate = candidates[0];
  const count = candidates.length;

  return (
    <div style={styles.banner}>
      <div style={styles.headerRow}>
        <span style={styles.warningIcon}>⚠️</span>
        <div style={styles.headerText}>
          <strong>
            {count === 1
              ? 'Similar complaint already reported nearby!'
              : `${count} similar complaints already reported nearby!`}
          </strong>
          <p style={styles.subText}>
            A similar issue was reported{' '}
            {topCandidate.distance_meters !== undefined
              ? `${Math.round(topCandidate.distance_meters)} meters away`
              : 'nearby'}{' '}
            (Status: <strong>{topCandidate.status}</strong>, Category: {topCandidate.category_name}).
          </p>
        </div>
      </div>

      <div style={styles.candidateList}>
        {candidates.slice(0, 3).map((c) => (
          <div key={c.id} style={styles.candidateCard}>
            <div style={styles.candidateInfo}>
              <span style={styles.candidateTitle}>{c.title}</span>
              <span style={styles.candidateMeta}>
                {c.category_name} • {Math.round(c.distance_meters)}m away • Match: {Math.round((c.similarity_score || 0) * 100)}%
              </span>
            </div>
            <span style={styles.statusBadge(c.status)}>{c.status}</span>
          </div>
        ))}
      </div>

      <div style={styles.actionRow}>
        <button
          type="button"
          onClick={onDismiss}
          style={styles.dismissBtn}
        >
          Proceed with Submission
        </button>
      </div>
    </div>
  );
}

const styles = {
  banner: {
    background: '#fffbeb',
    border: '1px solid #f59e0b',
    borderRadius: '8px',
    padding: '16px',
    margin: '16px 0',
    boxShadow: '0 2px 4px rgba(245, 158, 11, 0.1)',
  },
  headerRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    marginBottom: '12px',
  },
  warningIcon: {
    fontSize: '24px',
    lineHeight: 1,
  },
  headerText: {
    flex: 1,
    color: '#92400e',
    fontSize: '14px',
  },
  subText: {
    margin: '4px 0 0 0',
    color: '#78350f',
    fontSize: '13px',
  },
  candidateList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    margin: '12px 0',
  },
  candidateCard: {
    background: '#ffffff',
    border: '1px solid #fde68a',
    borderRadius: '6px',
    padding: '10px 14px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  candidateInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  candidateTitle: {
    fontWeight: 600,
    fontSize: '13px',
    color: '#1e293b',
  },
  candidateMeta: {
    fontSize: '12px',
    color: '#64748b',
  },
  statusBadge: (status) => ({
    fontSize: '11px',
    fontWeight: 700,
    padding: '3px 8px',
    borderRadius: '12px',
    background:
      status === 'RESOLVED'
        ? '#dcfce7'
        : status === 'IN_PROGRESS'
        ? '#dbeafe'
        : '#fef3c7',
    color:
      status === 'RESOLVED'
        ? '#166534'
        : status === 'IN_PROGRESS'
        ? '#1e40af'
        : '#92400e',
  }),
  actionRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: '8px',
  },
  dismissBtn: {
    background: '#f59e0b',
    color: '#ffffff',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    fontWeight: 600,
    fontSize: '13px',
    cursor: 'pointer',
  },
};
