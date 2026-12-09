/**
 * SahyogCity Frontend — Citizen Complaint Details & Review Modal (Phase 12D)
 *
 * Displays:
 * - Complete complaint details, coordinates & metadata
 * - Chronological status transition history timeline
 * - Citizen attached evidence media gallery
 * - Officer recorded resolution details & resolution media evidence
 * - Phase 7 Citizen Satisfaction Review Controls (Accept -> CLOSED, Reject -> REOPENED)
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function ComplaintDetailsModal({ complaintId, onClose, onRefreshList }) {
  const { token, user } = useAuth();

  const [complaint, setComplaint] = useState(null);
  const [history, setHistory] = useState([]);
  const [mediaList, setMediaList] = useState([]);
  const [resolutionData, setResolutionData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Citizen Review Interactive State
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(null);
  const [reviewError, setReviewError] = useState(null);

  // Fetch full details
  async function loadComplaintDetails() {
    if (!complaintId) return;
    setLoading(true);
    setError(null);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      // 1. Complaint record
      const compRes = await fetch(`${API_BASE_URL}/complaints/${complaintId}`, { headers });
      const compJson = await compRes.json();
      if (!compRes.ok) throw new Error(compJson.message || 'Could not load complaint details.');
      setComplaint(compJson.data?.complaint);

      // 2. Status History
      try {
        const histRes = await fetch(`${API_BASE_URL}/complaints/${complaintId}/history`, { headers });
        const histJson = await histRes.json();
        if (histRes.ok && Array.isArray(histJson.data?.history)) {
          setHistory(histJson.data.history);
        }
      } catch (hErr) {
        console.warn('History fetch error:', hErr.message);
      }

      // 3. Media Attachments
      try {
        const mediaRes = await fetch(`${API_BASE_URL}/complaints/${complaintId}/media`, { headers });
        const mediaJson = await mediaRes.json();
        if (mediaRes.ok && Array.isArray(mediaJson.data?.media)) {
          setMediaList(mediaJson.data.media);
        }
      } catch (mErr) {
        console.warn('Media fetch error:', mErr.message);
      }

      // 4. Resolution Details
      try {
        const resRes = await fetch(`${API_BASE_URL}/complaints/${complaintId}/resolution`, { headers });
        const resJson = await resRes.json();
        if (resRes.ok && resJson.data) {
          setResolutionData(resJson.data);
        }
      } catch (rErr) {
        console.warn('Resolution fetch error:', rErr.message);
      }
    } catch (err) {
      console.error('[ComplaintDetailsModal] Error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadComplaintDetails();
  }, [complaintId, token]);

  // Submit Citizen Review: Accept Resolution (status -> CLOSED)
  async function handleAcceptResolution() {
    setReviewSubmitting(true);
    setReviewError(null);
    setReviewSuccess(null);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/complaints/${complaintId}/review`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          is_satisfied: true,
          rating,
          feedback: feedback.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to submit satisfaction review.');
      }

      setReviewSuccess('Resolution accepted! This complaint is now officially CLOSED. Thank you for your feedback.');
      await loadComplaintDetails();
      if (onRefreshList) onRefreshList();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setReviewSubmitting(false);
    }
  }

  // Submit Citizen Review: Reject Resolution (status -> REOPENED)
  async function handleRejectResolution() {
    if (!rejectionReason.trim()) {
      setReviewError('Please provide a mandatory reason explaining why the issue is not resolved.');
      return;
    }

    setReviewSubmitting(true);
    setReviewError(null);
    setReviewSuccess(null);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/complaints/${complaintId}/review`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          is_satisfied: false,
          rejection_reason: rejectionReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to reject resolution.');
      }

      setReviewSuccess('Issue reopened! Municipal authorities and field supervisors have been notified to re-investigate.');
      setShowRejectBox(false);
      setRejectionReason('');
      await loadComplaintDetails();
      if (onRefreshList) onRefreshList();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setReviewSubmitting(false);
    }
  }

  const isResolvableByCitizen = complaint?.status === 'RESOLVED' || complaint?.status === 'CITIZEN_REVIEW';

  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-label="Complaint details modal">
      <div style={s.modalBox}>
        {/* Header Bar */}
        <div style={s.modalHeader}>
          <div style={s.modalHeaderLeft}>
            <span style={s.modalHeaderTag}>📁 Complaint Inspection</span>
            <h3 style={s.modalTitle}>{complaint?.title || 'Complaint Details'}</h3>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label="Close dialog">
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div style={s.modalBody}>
          {loading ? (
            <div style={s.loadingBox}>
              <span style={s.spinner}>🔄</span> Loading complaint details...
            </div>
          ) : error ? (
            <div style={s.errorBox}>
              <strong>Error loading details:</strong> {error}
            </div>
          ) : complaint ? (
            <div style={s.detailsGrid}>
              {/* Left Column: Complaint Overview & Resolution Review */}
              <div style={s.leftCol}>
                {/* 1. Summary Card */}
                <div style={s.sectionCard}>
                  <div style={s.statusRow}>
                    <span style={s.statusBadge(complaint.status)}>{complaint.status}</span>
                    <span style={s.categoryBadge}>🏷️ {complaint.category_name || 'General Civic'}</span>
                  </div>

                  <p style={s.descText}>{complaint.description}</p>

                  <div style={s.metaGrid}>
                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Ward:</span>
                      <span style={s.metaVal}>{complaint.ward_name ? `${complaint.ward_name} (Ward #${complaint.ward_number || '—'})` : 'Auto-Routing'}</span>
                    </div>

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Department:</span>
                      <span style={s.metaVal}>{complaint.department_name || 'Assigned on Verification'}</span>
                    </div>

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Location:</span>
                      <span style={s.metaVal}>
                        {complaint.latitude && complaint.longitude
                          ? `${complaint.latitude.toFixed(5)}° N, ${complaint.longitude.toFixed(5)}° E`
                          : 'Coordinates unavailable'}
                      </span>
                    </div>

                    {complaint.address && (
                      <div style={s.metaItem}>
                        <span style={s.metaLabel}>Landmark:</span>
                        <span style={s.metaVal}>📌 {complaint.address}</span>
                      </div>
                    )}

                    <div style={s.metaItem}>
                      <span style={s.metaLabel}>Reported On:</span>
                      <span style={s.metaVal}>{new Date(complaint.created_at).toLocaleString()}</span>
                    </div>

                    {complaint.sla_deadline && (
                      <div style={s.metaItem}>
                        <span style={s.metaLabel}>SLA Deadline:</span>
                        <span style={{ ...s.metaVal, color: '#f59e0b' }}>
                          ⏱️ {new Date(complaint.sla_deadline).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Attached Evidence Media Gallery */}
                {mediaList.length > 0 && (
                  <div style={s.sectionCard}>
                    <h4 style={s.sectionHeader}>📸 Attached Evidence ({mediaList.length})</h4>
                    <div style={s.mediaGallery}>
                      {mediaList.map((m) => (
                        <div key={m.id} style={s.mediaCard}>
                          <span style={s.mediaTypeBadge}>{m.media_type}</span>
                          <span style={s.mediaFileName}>{m.file_name}</span>
                          <span style={s.mediaFileSize}>({Math.round(m.file_size / 1024)} KB)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. Officer Resolution & Proof (When Available) */}
                {resolutionData?.resolution && (
                  <div style={s.resolutionCard}>
                    <h4 style={s.resolutionHeader}>🛠️ Officer Resolution Report</h4>
                    <div style={s.resBody}>
                      <p style={s.resNotes}>"{resolutionData.resolution.resolution_notes}"</p>
                      {resolutionData.resolution.action_taken && (
                        <div style={s.resRow}>
                          <strong>Action Taken:</strong> {resolutionData.resolution.action_taken}
                        </div>
                      )}
                      <div style={s.resRow}>
                        <strong>Resolved Timestamp:</strong> {new Date(resolutionData.resolution.resolved_at).toLocaleString()}
                      </div>
                    </div>

                    {/* Resolution Evidence Attachments */}
                    {Array.isArray(resolutionData.evidenceMedia) && resolutionData.evidenceMedia.length > 0 && (
                      <div style={s.resEvidenceBox}>
                        <span style={s.resEvidenceTitle}>Proof Photos Attached by Officer:</span>
                        <div style={s.mediaGallery}>
                          {resolutionData.evidenceMedia.map((em) => (
                            <div key={em.id} style={s.mediaCard}>
                              <span>📷 {em.file_name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 4. Citizen Review Interactive Panel (Only when in RESOLVED or CITIZEN_REVIEW status) */}
                {isResolvableByCitizen && (
                  <div style={s.reviewCard}>
                    <h4 style={s.reviewTitle}>🧑‍💼 Your Satisfaction Review</h4>
                    <p style={s.reviewSubtitle}>
                      Please inspect the officer's work and confirm if the issue is satisfactorily fixed.
                    </p>

                    {reviewSuccess && <div style={s.reviewSuccessAlert}>✅ {reviewSuccess}</div>}
                    {reviewError && <div style={s.reviewErrorAlert}>⚠️ {reviewError}</div>}

                    {!reviewSuccess && (
                      <>
                        <div style={s.reviewFormGroup}>
                          <label style={s.reviewLabel}>Satisfaction Rating:</label>
                          <div style={s.starRow}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                style={s.starBtn(rating >= star)}
                                onClick={() => setRating(star)}
                                aria-label={`${star} star rating`}
                              >
                                ★
                              </button>
                            ))}
                            <span style={s.ratingText}>{rating} of 5 Stars</span>
                          </div>
                        </div>

                        <div style={s.reviewFormGroup}>
                          <label style={s.reviewLabel}>Feedback Comments (Optional):</label>
                          <textarea
                            rows={2}
                            value={feedback}
                            onChange={(e) => setFeedback(e.target.value)}
                            placeholder="Share your experience or express appreciation for the field team..."
                            style={s.reviewTextarea}
                          />
                        </div>

                        <div style={s.reviewActionRow}>
                          <button
                            type="button"
                            style={s.acceptBtn}
                            onClick={handleAcceptResolution}
                            disabled={reviewSubmitting}
                          >
                            {reviewSubmitting ? 'Processing…' : '✓ Accept Resolution & Close Issue'}
                          </button>

                          <button
                            type="button"
                            style={s.rejectToggleBtn}
                            onClick={() => setShowRejectBox((v) => !v)}
                            disabled={reviewSubmitting}
                          >
                            ✗ Issue Not Fixed? Reopen
                          </button>
                        </div>

                        {/* Reopen Box with Mandatory Rejection Reason */}
                        {showRejectBox && (
                          <div style={s.rejectBox}>
                            <label style={s.rejectLabel}>
                              Reason for Reopening <span style={{ color: '#ef4444' }}>*</span>
                            </label>
                            <textarea
                              rows={2}
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Describe why the work is incomplete or what problem still remains..."
                              style={s.rejectTextarea}
                            />
                            <div style={s.rejectBtnRow}>
                              <button
                                type="button"
                                style={s.confirmRejectBtn}
                                onClick={handleRejectResolution}
                                disabled={reviewSubmitting}
                              >
                                Confirm Reopen (Status → REOPENED)
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Status Transition History Timeline */}
              <div style={s.rightCol}>
                <div style={s.sectionCard}>
                  <h4 style={s.sectionHeader}>📜 Lifecycle Audit Timeline</h4>
                  <p style={s.timelineSubtitle}>
                    Real-time chronological events recorded by the municipal audit engine.
                  </p>

                  {history.length === 0 ? (
                    <div style={s.mutedTimeline}>No status history recorded yet.</div>
                  ) : (
                    <div style={s.timelineList}>
                      {history.map((h, idx) => (
                        <div key={h.id || idx} style={s.timelineItem}>
                          <div style={s.timelineDot} />
                          <div style={s.timelineContent}>
                            <div style={s.timelineHeader}>
                              <span style={s.timelineStatusBadge(h.to_status)}>
                                {formatStatusName(h.to_status)}
                              </span>
                              <span style={s.timelineTime}>
                                {new Date(h.created_at).toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                })}{' '}
                                {new Date(h.created_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            {h.remarks && <p style={s.timelineRemarks}>{h.remarks}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Modal Footer */}
        <div style={s.modalFooter}>
          <button style={s.closeModalBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function formatStatusName(status) {
  const map = {
    DRAFT: 'Draft',
    SUBMITTED: 'Submitted',
    AI_PROCESSING: 'AI Review',
    VERIFICATION_REQUIRED: 'Awaiting Authority Verification',
    VERIFIED: 'Authority Verified',
    ASSIGNED: 'Officer Assigned',
    IN_PROGRESS: 'Work In Progress',
    RESOLVED: 'Work Resolved',
    CITIZEN_REVIEW: 'Citizen Review',
    CLOSED: 'Closed & Accepted',
    REOPENED: 'Reopened by Citizen',
    ESCALATED: 'Escalated',
  };
  return map[status] || status;
}

const s = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0, 0, 0, 0.75)',
    zIndex: 300,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '1rem',
  },
  modalBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '1rem',
    width: '100%',
    maxWidth: '960px',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.5)',
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: '1.25rem 1.5rem',
    background: '#0f172a',
    borderBottom: '1px solid #334155',
  },
  modalHeaderLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  modalHeaderTag: {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#38bdf8',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  modalTitle: {
    fontSize: '1.2rem',
    fontWeight: 800,
    color: '#f8fafc',
    margin: 0,
  },
  closeBtn: {
    background: 'transparent',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.25rem',
    cursor: 'pointer',
    padding: '0.2rem 0.5rem',
    borderRadius: '0.375rem',
  },
  modalBody: {
    padding: '1.5rem',
    overflowY: 'auto',
    flex: 1,
  },
  loadingBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    padding: '3rem',
    color: '#94a3b8',
  },
  spinner: { animation: 'spin 1s infinite linear' },
  errorBox: {
    background: '#450a0a',
    color: '#fca5a5',
    border: '1px solid #7f1d1d',
    padding: '1rem',
    borderRadius: '0.5rem',
  },
  detailsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: '1.25rem',
  },
  leftCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  rightCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  sectionCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'wrap',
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
    }
    return {
      padding: '0.2rem 0.6rem',
      borderRadius: '9999px',
      fontSize: '0.75rem',
      fontWeight: 700,
      background: bg,
      color: text,
      border: `1px solid ${border}`,
    };
  },
  categoryBadge: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  descText: {
    fontSize: '0.875rem',
    color: '#cbd5e1',
    lineHeight: 1.55,
    margin: 0,
    whiteSpace: 'pre-wrap',
  },
  metaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '0.6rem',
    paddingTop: '0.5rem',
    borderTop: '1px solid #1e293b',
  },
  metaItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.1rem',
  },
  metaLabel: {
    fontSize: '0.7rem',
    color: '#64748b',
    fontWeight: 600,
    textTransform: 'uppercase',
  },
  metaVal: {
    fontSize: '0.8rem',
    color: '#e2e8f0',
  },
  sectionHeader: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  mediaGallery: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem',
  },
  mediaCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    background: '#1e293b',
    padding: '0.5rem 0.75rem',
    borderRadius: '0.375rem',
    border: '1px solid #334155',
    fontSize: '0.8rem',
  },
  mediaTypeBadge: {
    fontSize: '0.65rem',
    fontWeight: 700,
    background: '#0284c7',
    color: '#fff',
    padding: '0.1rem 0.35rem',
    borderRadius: '3px',
  },
  mediaFileName: {
    flex: 1,
    color: '#f1f5f9',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  mediaFileSize: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  resolutionCard: {
    background: '#064e3b15',
    border: '1px solid #047857',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
  },
  resolutionHeader: {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#6ee7b7',
    margin: 0,
  },
  resBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
    fontSize: '0.85rem',
  },
  resNotes: {
    margin: '0.2rem 0',
    color: '#e2e8f0',
    fontStyle: 'italic',
    lineHeight: 1.45,
  },
  resRow: {
    color: '#94a3b8',
    fontSize: '0.8rem',
  },
  resEvidenceBox: {
    marginTop: '0.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.3rem',
  },
  resEvidenceTitle: {
    fontSize: '0.75rem',
    color: '#6ee7b7',
    fontWeight: 600,
  },
  reviewCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    border: '1px solid #eab308',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  reviewTitle: {
    fontSize: '1rem',
    fontWeight: 800,
    color: '#fde047',
    margin: 0,
  },
  reviewSubtitle: {
    fontSize: '0.8rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
  },
  reviewSuccessAlert: {
    background: '#052e16',
    border: '1px solid #14532d',
    color: '#86efac',
    padding: '0.75rem',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
  },
  reviewErrorAlert: {
    background: '#450a0a',
    border: '1px solid #7f1d1d',
    color: '#fca5a5',
    padding: '0.75rem',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
  },
  reviewFormGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  reviewLabel: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  starRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.25rem',
  },
  starBtn: (active) => ({
    background: 'none',
    border: 'none',
    color: active ? '#eab308' : '#475569',
    fontSize: '1.5rem',
    cursor: 'pointer',
    padding: 0,
    lineHeight: 1,
  }),
  ratingText: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#94a3b8',
    marginLeft: '0.5rem',
  },
  reviewTextarea: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
    resize: 'vertical',
  },
  reviewActionRow: {
    display: 'flex',
    gap: '0.75rem',
    flexWrap: 'wrap',
    marginTop: '0.25rem',
  },
  acceptBtn: {
    flex: 1,
    minWidth: '180px',
    background: '#16a34a',
    color: '#fff',
    border: 'none',
    padding: '0.65rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  rejectToggleBtn: {
    background: '#334155',
    color: '#fca5a5',
    border: '1px solid #7f1d1d',
    padding: '0.65rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  rejectBox: {
    background: '#450a0a20',
    border: '1px solid #7f1d1d',
    borderRadius: '0.5rem',
    padding: '0.85rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    marginTop: '0.5rem',
  },
  rejectLabel: {
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#fca5a5',
  },
  rejectTextarea: {
    background: '#0f172a',
    border: '1px solid #7f1d1d',
    borderRadius: '0.375rem',
    padding: '0.5rem 0.75rem',
    color: '#f8fafc',
    fontSize: '0.85rem',
    resize: 'vertical',
  },
  rejectBtnRow: {
    display: 'flex',
    justifyContent: 'flex-end',
  },
  confirmRejectBtn: {
    background: '#dc2626',
    color: '#fff',
    border: 'none',
    padding: '0.5rem 1rem',
    borderRadius: '0.375rem',
    fontSize: '0.8rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  timelineSubtitle: {
    fontSize: '0.775rem',
    color: '#64748b',
    margin: 0,
  },
  mutedTimeline: {
    fontSize: '0.8rem',
    color: '#64748b',
    fontStyle: 'italic',
    padding: '1rem 0',
  },
  timelineList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    position: 'relative',
    paddingLeft: '1rem',
    borderLeft: '2px solid #334155',
    margin: '0.5rem 0 0 0.5rem',
  },
  timelineItem: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  timelineDot: {
    position: 'absolute',
    left: '-1.45rem',
    top: '0.3rem',
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    background: '#38bdf8',
    border: '2px solid #0f172a',
  },
  timelineContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  timelineHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  timelineStatusBadge: (status) => ({
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#f8fafc',
  }),
  timelineTime: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  timelineRemarks: {
    fontSize: '0.8rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
  },
  modalFooter: {
    padding: '0.85rem 1.5rem',
    background: '#0f172a',
    borderTop: '1px solid #334155',
    display: 'flex',
    justifyContent: 'flex-end',
  },
  closeModalBtn: {
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    padding: '0.5rem 1.25rem',
    borderRadius: '0.375rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
