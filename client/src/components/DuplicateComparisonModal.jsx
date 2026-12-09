import React, { useState } from 'react';

/**
 * DuplicateComparisonModal — Authority Side-by-Side Comparison & Factor Breakdown.
 *
 * Displays:
 * - Left Pane: Target complaint details
 * - Right Pane: Candidate master complaint details & photos
 * - Center: 5-Factor Similarity Score Bars (Geo, Cat, Text, Image, Time)
 * - Action: Link as Duplicate or Dismiss
 */
export default function DuplicateComparisonModal({
  isOpen,
  onClose,
  targetComplaint,
  candidate,
  onLinkDuplicate,
  isLinking = false,
}) {
  const [linkReason, setLinkReason] = useState('Verified duplicate issue upon authority review.');

  if (!isOpen || !candidate) {
    return null;
  }

  const factors = candidate.factors || {};
  const scorePercent = Math.round((candidate.composite_score || 0) * 100);

  const handleLink = () => {
    if (onLinkDuplicate) {
      onLinkDuplicate({
        masterComplaintId: candidate.candidate_id,
        linkReason,
      });
    }
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        {/* Header */}
        <div style={styles.header}>
          <div>
            <h3 style={styles.title}>Duplicate Issue Inspector</h3>
            <span style={styles.subTitle}>
              Composite Match Likelihood: <strong>{scorePercent}%</strong> (
              <span style={styles.classificationBadge(candidate.classification)}>
                {candidate.classification}
              </span>
              )
            </span>
          </div>
          <button type="button" onClick={onClose} style={styles.closeBtn}>
            ✕
          </button>
        </div>

        {/* 5-Factor Similarity Breakdown */}
        <div style={styles.factorCard}>
          <h4 style={styles.sectionHeading}>5-Factor Mathematical Breakdown</h4>
          <div style={styles.factorGrid}>
            <FactorBar
              label="Geographic Proximity"
              score={factors.geo_score}
              weight={candidate.normalized_weights?.geo || 0.3}
              detail={`${factors.distance_meters || 0}m away`}
            />
            <FactorBar
              label="Category Similarity"
              score={factors.category_score}
              weight={candidate.normalized_weights?.cat || 0.15}
              detail={candidate.category_name}
            />
            <FactorBar
              label="Text Semantic Similarity"
              score={factors.text_score}
              weight={candidate.normalized_weights?.text || 0.25}
              detail="Sentence-Transformers (384-dim)"
            />
            <FactorBar
              label="Visual Similarity"
              score={factors.image_score}
              weight={candidate.normalized_weights?.img || 0.2}
              detail="CLIP (512-dim)"
            />
            <FactorBar
              label="Temporal Relevance"
              score={factors.time_score}
              weight={candidate.normalized_weights?.time || 0.1}
              detail={`${factors.time_diff_hours || 0}h apart`}
            />
          </div>
        </div>

        {/* Side-by-Side Comparison */}
        <div style={styles.comparisonGrid}>
          {/* Target Complaint */}
          <div style={styles.pane}>
            <h4 style={styles.paneHeading}>Current Complaint</h4>
            <div style={styles.paneBody}>
              <p><strong>Title:</strong> {targetComplaint?.title || 'Current issue'}</p>
              <p><strong>Description:</strong> {targetComplaint?.description || 'N/A'}</p>
              <p><strong>Status:</strong> {targetComplaint?.status || 'SUBMITTED'}</p>
            </div>
          </div>

          {/* Candidate Master Complaint */}
          <div style={styles.pane}>
            <h4 style={styles.paneHeading}>Candidate Match #{candidate.candidate_id?.substring(0, 8)}</h4>
            <div style={styles.paneBody}>
              <p><strong>Title:</strong> {candidate.title}</p>
              <p><strong>Category:</strong> {candidate.category_name}</p>
              <p><strong>Status:</strong> {candidate.status}</p>
              <p><strong>Assigned Officer:</strong> {candidate.assigned_officer_name || 'Unassigned'}</p>

              {candidate.media_thumbnails && candidate.media_thumbnails.length > 0 && (
                <div style={styles.thumbnailRow}>
                  {candidate.media_thumbnails.map((t) => (
                    <img
                      key={t.id}
                      src={t.url}
                      alt={t.file_name}
                      style={styles.thumbnail}
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Linking Action Form */}
        <div style={styles.linkForm}>
          <label style={styles.label}>
            Link Reason / Authority Verification Note:
            <input
              type="text"
              value={linkReason}
              onChange={(e) => setLinkReason(e.target.value)}
              style={styles.input}
              placeholder="e.g. Verified identical defect at same location reported by multiple citizens."
            />
          </label>
        </div>

        {/* Footer Buttons */}
        <div style={styles.footer}>
          <button type="button" onClick={onClose} style={styles.secondaryBtn}>
            Dismiss
          </button>
          <button
            type="button"
            onClick={handleLink}
            disabled={isLinking}
            style={styles.primaryBtn}
          >
            {isLinking ? 'Linking...' : 'Confirm & Link to Master Cluster'}
          </button>
        </div>
      </div>
    </div>
  );
}

function FactorBar({ label, score = 0, weight = 0, detail = '' }) {
  const pct = Math.round(Math.max(0, Math.min(1, score)) * 100);
  const wtPct = Math.round(weight * 100);

  return (
    <div style={styles.factorRow}>
      <div style={styles.factorLabelRow}>
        <span style={styles.factorName}>{label} ({wtPct}% wt)</span>
        <span style={styles.factorValue}>{pct}% ({detail})</span>
      </div>
      <div style={styles.barTrack}>
        <div style={{ ...styles.barFill, width: `${pct}%` }} />
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '20px',
  },
  modal: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    maxWidth: '850px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    padding: '24px',
    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottom: '1px solid #e2e8f0',
    paddingBottom: '16px',
    marginBottom: '16px',
  },
  title: {
    margin: 0,
    fontSize: '18px',
    fontWeight: 700,
    color: '#0f172a',
  },
  subTitle: {
    fontSize: '13px',
    color: '#64748b',
    marginTop: '4px',
    display: 'inline-block',
  },
  classificationBadge: (cls) => ({
    fontWeight: 700,
    color: cls === 'HIGH_DUPLICATE_LIKELIHOOD' ? '#dc2626' : '#d97706',
  }),
  closeBtn: {
    background: 'none',
    border: 'none',
    fontSize: '18px',
    color: '#64748b',
    cursor: 'pointer',
  },
  sectionHeading: {
    margin: '0 0 12px 0',
    fontSize: '14px',
    fontWeight: 600,
    color: '#334155',
  },
  factorCard: {
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    padding: '16px',
    marginBottom: '16px',
  },
  factorGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '12px',
  },
  factorRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  factorLabelRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '12px',
  },
  factorName: {
    color: '#475569',
    fontWeight: 500,
  },
  factorValue: {
    color: '#0f172a',
    fontWeight: 600,
  },
  barTrack: {
    background: '#e2e8f0',
    borderRadius: '4px',
    height: '6px',
    overflow: 'hidden',
  },
  barFill: {
    background: '#3b82f6',
    height: '100%',
    borderRadius: '4px',
    transition: 'width 0.3s ease',
  },
  comparisonGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '16px',
    marginBottom: '16px',
  },
  pane: {
    background: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    padding: '14px',
  },
  paneHeading: {
    margin: '0 0 10px 0',
    fontSize: '13px',
    fontWeight: 700,
    color: '#1e293b',
    borderBottom: '1px solid #f1f5f9',
    paddingBottom: '6px',
  },
  paneBody: {
    fontSize: '13px',
    color: '#334155',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  thumbnailRow: {
    display: 'flex',
    gap: '8px',
    marginTop: '8px',
  },
  thumbnail: {
    width: '60px',
    height: '60px',
    objectFit: 'cover',
    borderRadius: '4px',
    border: '1px solid #e2e8f0',
  },
  linkForm: {
    marginBottom: '20px',
  },
  label: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    fontSize: '13px',
    fontWeight: 600,
    color: '#334155',
  },
  input: {
    padding: '8px 12px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    fontSize: '13px',
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
  },
  secondaryBtn: {
    padding: '8px 16px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#475569',
    fontWeight: 600,
    fontSize: '13px',
    cursor: 'pointer',
  },
  primaryBtn: {
    padding: '8px 20px',
    borderRadius: '6px',
    border: 'none',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 600,
    fontSize: '13px',
    cursor: 'pointer',
  },
};
