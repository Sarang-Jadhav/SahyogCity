/**
 * SahyogCity Frontend — Resolution & Citizen Review Panel
 *
 * Demonstrates and simulates Phase 7 workflows:
 * 1. Field Officer Resolution Submission:
 *    - Resolution notes entry & action taken details
 *    - Resolution evidence media attachment
 *    - Transition to RESOLVED with automatic officer workload decrement
 * 2. Citizen Satisfaction Review & Lifecycle Closure:
 *    - View officer resolution summary & evidence gallery
 *    - 5-Star rating selection and feedback input
 *    - Accept Resolution -> Transitions to CLOSED
 *    - Reject & Reopen -> Transitions to REOPENED with mandatory reason & officer notification
 */

import React, { useState } from 'react';

const INITIAL_RESOLVABLE_COMPLAINTS = [
  {
    id: 'comp-201',
    title: 'Hazardous Open Manhole on Main Street',
    category: 'Drainage Problem',
    priority: 'HIGH',
    severity: 'CRITICAL',
    status: 'IN_PROGRESS',
    citizen_name: 'Pooja Mehta',
    address: 'Near City Mall Gate 2',
    assigned_officer: 'Anita Sharma (SAN-002)',
    resolution: null,
    review: null,
    evidenceMedia: [],
  },
  {
    id: 'comp-202',
    title: 'Severe Garbage Dump Overflow at Park Avenue',
    category: 'Garbage Overflow',
    priority: 'MEDIUM',
    severity: 'HIGH',
    status: 'RESOLVED',
    citizen_name: 'Amit Patel',
    address: 'Park Avenue, Ward 8',
    assigned_officer: 'Rajesh Kumar (SAN-001)',
    resolution: {
      notes: 'Cleared 4.2 tons of mixed solid waste using municipal compactor trucks. Area disinfected with bleaching powder.',
      actionTaken: 'Waste removal, compactor hauling, chemical spray',
      resolved_at: 'Just now',
    },
    review: null,
    evidenceMedia: [
      { id: 'med-1', name: 'cleared_dump_site.jpg', type: 'IMAGE', size: '2.4 MB' },
    ],
  },
];

export default function ResolutionReviewPanel() {
  const [activeTab, setActiveTab] = useState('officer'); // 'officer' | 'citizen'
  const [complaints, setComplaints] = useState(INITIAL_RESOLVABLE_COMPLAINTS);
  const [selectedComplaintId, setSelectedComplaintId] = useState('comp-201');

  // Officer form state
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [actionTaken, setActionTaken] = useState('Repaired and sealed with cast-iron reinforced cover.');
  const [evidenceName, setEvidenceName] = useState('site_photo_after_repair.jpg');

  // Citizen review state
  const [selectedRating, setSelectedRating] = useState(5);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);

  // Live event log
  const [logMessages, setLogMessages] = useState([
    'Phase 7 Resolution & Review subsystem online.',
  ]);

  function addLog(msg) {
    setLogMessages((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 6)]);
  }

  const currentComplaint = complaints.find((c) => c.id === selectedComplaintId) || complaints[0];

  // Officer resolves complaint
  function handleResolveSubmit() {
    if (!resolutionNotes.trim()) {
      alert('Please provide resolution notes describing the corrective action taken.');
      return;
    }

    const newEvidence = evidenceName
      ? [{ id: `med-${Date.now()}`, name: evidenceName, type: 'IMAGE', size: '1.8 MB' }]
      : [];

    setComplaints((prev) =>
      prev.map((c) =>
        c.id === selectedComplaintId
          ? {
              ...c,
              status: 'RESOLVED',
              resolution: {
                notes: resolutionNotes.trim(),
                actionTaken: actionTaken.trim(),
                resolved_at: new Date().toLocaleTimeString(),
              },
              evidenceMedia: newEvidence,
            }
          : c
      )
    );

    addLog(`Officer resolved #${selectedComplaintId}: "${resolutionNotes.trim()}". Status -> RESOLVED.`);
    setResolutionNotes('');
  }

  // Citizen accepts resolution
  function handleAcceptReview() {
    setComplaints((prev) =>
      prev.map((c) =>
        c.id === selectedComplaintId
          ? {
              ...c,
              status: 'CLOSED',
              review: {
                is_satisfied: true,
                rating: selectedRating,
                feedback: reviewFeedback.trim() || 'Resolution accepted by citizen.',
                reviewed_at: new Date().toLocaleTimeString(),
              },
            }
          : c
      )
    );

    addLog(`Citizen accepted resolution for #${selectedComplaintId} with ${selectedRating}★. Status -> CLOSED.`);
  }

  // Citizen rejects resolution (Reopen)
  function handleRejectSubmit() {
    if (!rejectionReason.trim()) {
      alert('Please enter a rejection reason explaining why the issue is not resolved.');
      return;
    }

    setComplaints((prev) =>
      prev.map((c) =>
        c.id === selectedComplaintId
          ? {
              ...c,
              status: 'REOPENED',
              review: {
                is_satisfied: false,
                rejection_reason: rejectionReason.trim(),
                reviewed_at: new Date().toLocaleTimeString(),
              },
            }
          : c
      )
    );

    addLog(`Citizen rejected resolution for #${selectedComplaintId}: "${rejectionReason.trim()}". Status -> REOPENED.`);
    setShowRejectModal(false);
    setRejectionReason('');
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerRow}>
        <div>
          <h3 style={styles.title}>✅ Resolution &amp; Citizen Review Workspace</h3>
          <p style={styles.subtitle}>
            Field resolution documentation, evidence proof submission, and citizen satisfaction review.
          </p>
        </div>

        {/* Tab Switcher */}
        <div style={styles.tabSwitcher}>
          <button
            style={styles.tabBtn(activeTab === 'officer')}
            onClick={() => setActiveTab('officer')}
          >
            👷 Field Officer Resolution
          </button>
          <button
            style={styles.tabBtn(activeTab === 'citizen')}
            onClick={() => setActiveTab('citizen')}
          >
            🧑‍💼 Citizen Review &amp; Closure
          </button>
        </div>
      </div>

      {/* Complaint Selector Bar */}
      <div style={styles.selectorBar}>
        <span style={styles.selectorLabel}>Select Active Complaint:</span>
        <div style={styles.complaintChips}>
          {complaints.map((c) => (
            <button
              key={c.id}
              style={styles.chipBtn(selectedComplaintId === c.id)}
              onClick={() => setSelectedComplaintId(c.id)}
            >
              <span style={styles.chipStatus(c.status)}>{c.status}</span>
              <strong>#{c.id}</strong> — {c.title.slice(0, 32)}...
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace */}
      <div style={styles.workspaceGrid}>
        {/* Left: Complaint Overview Card */}
        <div style={styles.infoCard}>
          <div style={styles.cardHeader}>
            <span style={styles.statusBadge(currentComplaint.status)}>{currentComplaint.status}</span>
            <span style={styles.priorityBadge(currentComplaint.priority)}>{currentComplaint.priority} Priority</span>
          </div>

          <h4 style={styles.complaintTitle}>{currentComplaint.title}</h4>
          <p style={styles.metaRow}>📍 <strong>Location:</strong> {currentComplaint.address}</p>
          <p style={styles.metaRow}>🏷️ <strong>Category:</strong> {currentComplaint.category}</p>
          <p style={styles.metaRow}>👤 <strong>Citizen:</strong> {currentComplaint.citizen_name}</p>
          <p style={styles.metaRow}>👮 <strong>Assigned Officer:</strong> {currentComplaint.assigned_officer}</p>

          {currentComplaint.resolution && (
            <div style={styles.resolutionBox}>
              <h5 style={styles.boxTitle}>📝 Recorded Resolution Details:</h5>
              <p style={styles.resNotes}>"{currentComplaint.resolution.notes}"</p>
              <p style={styles.resMeta}><strong>Action Taken:</strong> {currentComplaint.resolution.actionTaken}</p>
              <p style={styles.resMeta}><strong>Resolved Timestamp:</strong> {currentComplaint.resolution.resolved_at}</p>

              {currentComplaint.evidenceMedia.length > 0 && (
                <div style={styles.evidenceGallery}>
                  <strong style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Proof Attachments (MinIO):</strong>
                  {currentComplaint.evidenceMedia.map((m) => (
                    <div key={m.id} style={styles.mediaItem}>
                      📷 {m.name} <span style={styles.sizeBadge}>{m.size}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {currentComplaint.review && (
            <div style={styles.reviewBox(currentComplaint.review.is_satisfied)}>
              <h5 style={styles.boxTitle}>
                {currentComplaint.review.is_satisfied ? '⭐ Citizen Review: Accepted' : '⚠️ Citizen Review: Rejected'}
              </h5>
              {currentComplaint.review.is_satisfied ? (
                <>
                  <p style={{ margin: '0.25rem 0', color: '#f59e0b' }}>
                    {'★'.repeat(currentComplaint.review.rating || 5)}{'☆'.repeat(5 - (currentComplaint.review.rating || 5))} ({currentComplaint.review.rating}/5)
                  </p>
                  <p style={styles.resNotes}>"{currentComplaint.review.feedback}"</p>
                </>
              ) : (
                <p style={{ margin: '0.25rem 0', color: '#ef4444' }}>
                  <strong>Rejection Reason:</strong> "{currentComplaint.review.rejection_reason}"
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: Action Interactive Form */}
        <div style={styles.actionCard}>
          {activeTab === 'officer' ? (
            /* ──────── Officer Resolution Form ──────── */
            <div>
              <h4 style={styles.formTitle}>🛠️ Submit Resolution Evidence</h4>
              <p style={styles.formSubtitle}>
                Document the remedial work performed and attach proof photos before notifying citizen.
              </p>

              <div style={styles.fieldGroup}>
                <label style={styles.label}>Action Taken:</label>
                <input
                  style={styles.input}
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="e.g. Deployed emergency repair squad..."
                />
              </div>

              <div style={styles.fieldGroup}>
                <label style={styles.label}>Resolution Notes (Detailed summary):</label>
                <textarea
                  style={styles.textarea}
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Explain the work completed, materials used, and current site condition..."
                />
              </div>

              <div style={styles.fieldGroup}>
                <label style={styles.label}>Resolution Media Evidence (MinIO resolution-media):</label>
                <div style={styles.uploadRow}>
                  <input
                    style={styles.input}
                    value={evidenceName}
                    onChange={(e) => setEvidenceName(e.target.value)}
                    placeholder="Evidence filename..."
                  />
                </div>
              </div>

              <button
                style={styles.resolveBtn}
                onClick={handleResolveSubmit}
                disabled={currentComplaint.status === 'RESOLVED' || currentComplaint.status === 'CLOSED'}
              >
                ✓ Mark Resolved (Status → RESOLVED)
              </button>
            </div>
          ) : (
            /* ──────── Citizen Review Form ──────── */
            <div>
              <h4 style={styles.formTitle}>🧑‍💼 Citizen Inspection &amp; Feedback</h4>
              <p style={styles.formSubtitle}>
                Review the field officer's work and choose to accept closure or reopen the issue.
              </p>

              <div style={styles.fieldGroup}>
                <label style={styles.label}>Satisfaction Rating:</label>
                <div style={styles.ratingRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      style={styles.starBtn(selectedRating >= star)}
                      onClick={() => setSelectedRating(star)}
                    >
                      ★
                    </button>
                  ))}
                  <span style={{ color: '#94a3b8', fontSize: '0.85rem', marginLeft: '0.5rem' }}>
                    {selectedRating} / 5 Stars
                  </span>
                </div>
              </div>

              <div style={styles.fieldGroup}>
                <label style={styles.label}>Comments / Feedback (Optional):</label>
                <textarea
                  style={styles.textarea}
                  rows={2}
                  value={reviewFeedback}
                  onChange={(e) => setReviewFeedback(e.target.value)}
                  placeholder="Share your experience with the municipal resolution..."
                />
              </div>

              <div style={styles.citizenActionRow}>
                <button
                  style={styles.acceptBtn}
                  onClick={handleAcceptReview}
                  disabled={currentComplaint.status !== 'RESOLVED'}
                >
                  ✓ Accept &amp; Close Issue (CLOSED)
                </button>

                <button
                  style={styles.rejectBtn}
                  onClick={() => setShowRejectModal(true)}
                  disabled={currentComplaint.status !== 'RESOLVED'}
                >
                  ✗ Reject &amp; Reopen (REOPENED)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reject Modal */}
      {showRejectModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalBox}>
            <h4 style={styles.modalTitle}>⚠️ Reopen Civic Complaint</h4>
            <p style={styles.modalSubtitle}>
              Please provide a mandatory reason explaining why the resolution was unsatisfactory:
            </p>

            <textarea
              style={styles.textarea}
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Manhole cover installed improperly; loose edges cause hazard."
            />

            <div style={styles.modalBtnRow}>
              <button style={styles.cancelBtn} onClick={() => setShowRejectModal(false)}>
                Cancel
              </button>
              <button style={styles.confirmRejectBtn} onClick={handleRejectSubmit}>
                Confirm Reopen (Status → REOPENED)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Stream Log */}
      <div style={styles.logCard}>
        <div style={styles.logTitle}>📜 Real-time Resolution &amp; Review Audit Stream</div>
        <div style={styles.logList}>
          {logMessages.map((msg, idx) => (
            <div key={idx} style={styles.logItem}>
              {msg}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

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
    margin: 0,
    fontSize: '1.15rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  subtitle: {
    margin: '0.25rem 0 0 0',
    color: '#94a3b8',
    fontSize: '0.85rem',
  },
  tabSwitcher: {
    display: 'flex',
    background: '#0f172a',
    padding: '0.25rem',
    borderRadius: '8px',
    border: '1px solid #334155',
  },
  tabBtn: (active) => ({
    background: active ? '#10b981' : 'transparent',
    color: active ? '#fff' : '#94a3b8',
    border: 'none',
    padding: '0.4rem 0.85rem',
    borderRadius: '6px',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
  }),
  selectorBar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
    background: '#1e293b',
    padding: '0.75rem 1rem',
    borderRadius: '8px',
    border: '1px solid #334155',
  },
  selectorLabel: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    fontWeight: 500,
  },
  complaintChips: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  chipBtn: (active) => ({
    background: active ? '#334155' : '#0f172a',
    border: active ? '1px solid #10b981' : '1px solid #334155',
    color: '#f8fafc',
    padding: '0.35rem 0.75rem',
    borderRadius: '6px',
    fontSize: '0.8rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  }),
  chipStatus: (status) => ({
    background: status === 'RESOLVED' ? '#10b981' : status === 'CLOSED' ? '#64748b' : status === 'REOPENED' ? '#ef4444' : '#3b82f6',
    color: '#fff',
    fontSize: '0.7rem',
    fontWeight: 700,
    padding: '0.1rem 0.4rem',
    borderRadius: '4px',
  }),
  workspaceGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: '1rem',
  },
  infoCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  actionCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1.25rem',
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusBadge: (status) => ({
    background: status === 'RESOLVED' ? '#065f46' : status === 'CLOSED' ? '#334155' : status === 'REOPENED' ? '#7f1d1d' : '#1e3a8a',
    color: status === 'RESOLVED' ? '#34d399' : status === 'CLOSED' ? '#94a3b8' : status === 'REOPENED' ? '#f87171' : '#60a5fa',
    padding: '0.2rem 0.6rem',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: 700,
  }),
  priorityBadge: (p) => ({
    color: p === 'CRITICAL' ? '#f87171' : '#f59e0b',
    fontSize: '0.75rem',
    fontWeight: 600,
  }),
  complaintTitle: {
    margin: '0.5rem 0',
    fontSize: '1rem',
    color: '#f8fafc',
  },
  metaRow: {
    margin: '0.2rem 0',
    fontSize: '0.85rem',
    color: '#cbd5e1',
  },
  resolutionBox: {
    marginTop: '0.75rem',
    background: '#0f172a',
    border: '1px solid #047857',
    borderRadius: '6px',
    padding: '0.75rem',
  },
  reviewBox: (satisfied) => ({
    marginTop: '0.75rem',
    background: '#0f172a',
    border: satisfied ? '1px solid #047857' : '1px solid #b91c1c',
    borderRadius: '6px',
    padding: '0.75rem',
  }),
  boxTitle: {
    margin: '0 0 0.4rem 0',
    fontSize: '0.85rem',
    color: '#f8fafc',
  },
  resNotes: {
    margin: '0.25rem 0',
    fontSize: '0.85rem',
    fontStyle: 'italic',
    color: '#cbd5e1',
  },
  resMeta: {
    margin: '0.2rem 0',
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  evidenceGallery: {
    marginTop: '0.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
  },
  mediaItem: {
    fontSize: '0.8rem',
    color: '#38bdf8',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  sizeBadge: {
    background: '#334155',
    color: '#94a3b8',
    fontSize: '0.7rem',
    padding: '0.1rem 0.3rem',
    borderRadius: '4px',
  },
  formTitle: {
    margin: '0 0 0.25rem 0',
    fontSize: '0.95rem',
    color: '#f8fafc',
  },
  formSubtitle: {
    margin: '0 0 1rem 0',
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  fieldGroup: {
    marginBottom: '1rem',
  },
  label: {
    display: 'block',
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#cbd5e1',
    marginBottom: '0.35rem',
  },
  input: {
    width: '100%',
    padding: '0.5rem 0.75rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '6px',
    color: '#f8fafc',
    fontSize: '0.85rem',
    boxSizing: 'border-box',
  },
  textarea: {
    width: '100%',
    padding: '0.5rem 0.75rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '6px',
    color: '#f8fafc',
    fontSize: '0.85rem',
    boxSizing: 'border-box',
    resize: 'vertical',
  },
  uploadRow: {
    display: 'flex',
    gap: '0.5rem',
  },
  resolveBtn: {
    width: '100%',
    background: '#10b981',
    color: '#fff',
    border: 'none',
    padding: '0.65rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  ratingRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.3rem',
  },
  starBtn: (active) => ({
    background: 'none',
    border: 'none',
    color: active ? '#f59e0b' : '#475569',
    fontSize: '1.4rem',
    cursor: 'pointer',
    padding: 0,
  }),
  citizenActionRow: {
    display: 'flex',
    gap: '0.75rem',
    marginTop: '1.25rem',
  },
  acceptBtn: {
    flex: 1,
    background: '#10b981',
    color: '#fff',
    border: 'none',
    padding: '0.65rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  rejectBtn: {
    flex: 1,
    background: '#ef4444',
    color: '#fff',
    border: 'none',
    padding: '0.65rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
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
  },
  modalBox: {
    background: '#1e293b',
    border: '1px solid #ef4444',
    borderRadius: '8px',
    padding: '1.5rem',
    maxWidth: '460px',
    width: '90%',
  },
  modalTitle: {
    margin: '0 0 0.5rem 0',
    color: '#f87171',
    fontSize: '1.1rem',
  },
  modalSubtitle: {
    margin: '0 0 1rem 0',
    color: '#cbd5e1',
    fontSize: '0.85rem',
  },
  modalBtnRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.75rem',
    marginTop: '1rem',
  },
  cancelBtn: {
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    padding: '0.5rem 1rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    cursor: 'pointer',
  },
  confirmRejectBtn: {
    background: '#dc2626',
    color: '#fff',
    border: 'none',
    padding: '0.5rem 1rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  logCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1rem',
  },
  logTitle: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#94a3b8',
    marginBottom: '0.5rem',
  },
  logList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  logItem: {
    fontSize: '0.8rem',
    color: '#34d399',
    fontFamily: 'monospace',
  },
};
