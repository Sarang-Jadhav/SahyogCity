/**
 * SahyogCity Frontend — Escalate Complaint Modal (Phase 12E)
 *
 * Allows authorized staff (Field Officers, Department Heads, Admins)
 * to escalate an active complaint with a mandatory reason and optional remarks.
 *
 * Backed by POST /api/v1/complaints/:id/escalate
 */

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const COMMON_REASONS = [
  'SLA Breach Imminent / Overdue',
  'Inter-Departmental Coordination Required',
  'Specialized Equipment / Heavy Machinery Needed',
  'Budgetary / Procurement Approval Required',
  'High Citizen Impact / Public Safety Risk',
  'Field Access / Jurisdiction Impediment',
  'Other Operational Reason',
];

export default function EscalateComplaintModal({ complaint, onClose, onSuccess }) {
  const { token } = useAuth();
  const [reasonCategory, setReasonCategory] = useState(COMMON_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const finalReason = reasonCategory === 'Other Operational Reason' ? customReason.trim() : reasonCategory;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!finalReason) {
      setError('Please provide a valid escalation reason.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/escalate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          reason: finalReason,
          remarks: remarks.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to escalate complaint.');
      }

      if (onSuccess) onSuccess(data.data?.complaint);
      if (onClose) onClose();
    } catch (err) {
      console.error('[EscalateComplaintModal] Error:', err.message);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-label="Escalate Complaint Dialog">
      <div style={s.modalBox}>
        {/* Header */}
        <div style={s.header}>
          <div style={s.headerTitleWrap}>
            <span style={s.headerIcon} aria-hidden="true">⚠️</span>
            <div>
              <h3 style={s.headerTitle}>Escalate Complaint</h3>
              <p style={s.headerSubtitle}>Flag this complaint for supervisory priority and elevated municipal oversight.</p>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label="Close dialog" disabled={submitting}>
            ✕
          </button>
        </div>

        {/* Complaint Preview Card */}
        <div style={s.previewCard}>
          <div style={s.previewRow}>
            <span style={s.previewLabel}>Complaint:</span>
            <span style={s.previewValue}>{complaint.title}</span>
          </div>
          <div style={s.previewMeta}>
            <span>ID: <code style={s.code}>{complaint.id ? complaint.id.slice(0, 8) : '—'}</code></span>
            <span>Category: <strong>{complaint.category_name || 'Civic Issue'}</strong></span>
            <span>Current Status: <strong style={{ color: '#f59e0b' }}>{complaint.status}</strong></span>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div style={s.errorBox} role="alert">
            <span>❌</span> {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} style={s.form}>
          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="escalation-reason-select">
              Primary Reason for Escalation <span style={s.req}>*</span>
            </label>
            <select
              id="escalation-reason-select"
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              style={s.select}
              disabled={submitting}
            >
              {COMMON_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {reasonCategory === 'Other Operational Reason' && (
            <div style={s.fieldGroup}>
              <label style={s.label} htmlFor="custom-reason-input">
                Specify Reason <span style={s.req}>*</span>
              </label>
              <input
                id="custom-reason-input"
                type="text"
                placeholder="Enter specific escalation reason..."
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                style={s.input}
                maxLength={200}
                required
                disabled={submitting}
              />
            </div>
          )}

          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="escalation-remarks">
              Additional Remarks / Justification <span style={s.opt}>(Optional)</span>
            </label>
            <textarea
              id="escalation-remarks"
              rows={3}
              placeholder="Provide context on road blocks, resources required, or steps already taken..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              style={s.textarea}
              maxLength={1000}
              disabled={submitting}
            />
          </div>

          <div style={s.actionRow}>
            <button
              type="button"
              style={s.cancelBtn}
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={s.submitBtn}
              disabled={submitting || (reasonCategory === 'Other Operational Reason' && !customReason.trim())}
            >
              {submitting ? 'Escalating…' : '⚠️ Confirm Escalation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const s = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1100,
    padding: '1rem',
  },
  modalBox: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    maxWidth: '560px',
    width: '100%',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: '1.25rem 1.5rem',
    borderBottom: '1px solid #334155',
    backgroundColor: 'rgba(30, 41, 59, 0.5)',
  },
  headerTitleWrap: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.75rem',
  },
  headerIcon: {
    fontSize: '1.5rem',
  },
  headerTitle: {
    margin: 0,
    fontSize: '1.125rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  headerSubtitle: {
    margin: '0.25rem 0 0',
    fontSize: '0.8125rem',
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.25rem',
    cursor: 'pointer',
    padding: '0.25rem',
    lineHeight: 1,
  },
  previewCard: {
    margin: '1.25rem 1.5rem 0',
    padding: '0.875rem 1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
  },
  previewRow: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'baseline',
    marginBottom: '0.5rem',
  },
  previewLabel: {
    fontSize: '0.75rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: '#64748b',
    fontWeight: 600,
  },
  previewValue: {
    fontSize: '0.9375rem',
    fontWeight: 600,
    color: '#f1f5f9',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  previewMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '1rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  code: {
    backgroundColor: '#1e293b',
    padding: '0.125rem 0.375rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    color: '#cbd5e1',
  },
  errorBox: {
    margin: '1rem 1.5rem 0',
    padding: '0.75rem 1rem',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    borderRadius: '8px',
    color: '#f87171',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  form: {
    padding: '1.25rem 1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.375rem',
  },
  label: {
    fontSize: '0.8125rem',
    fontWeight: 500,
    color: '#cbd5e1',
  },
  req: {
    color: '#ef4444',
  },
  opt: {
    color: '#64748b',
    fontWeight: 400,
  },
  select: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.625rem 0.875rem',
    fontSize: '0.875rem',
    outline: 'none',
  },
  input: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.625rem 0.875rem',
    fontSize: '0.875rem',
    outline: 'none',
  },
  textarea: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.625rem 0.875rem',
    fontSize: '0.875rem',
    outline: 'none',
    resize: 'vertical',
    fontFamily: 'inherit',
  },
  actionRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.75rem',
    marginTop: '0.5rem',
  },
  cancelBtn: {
    backgroundColor: 'transparent',
    border: '1px solid #475569',
    color: '#cbd5e1',
    padding: '0.625rem 1.25rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  submitBtn: {
    backgroundColor: '#dc2626',
    border: 'none',
    color: '#ffffff',
    padding: '0.625rem 1.25rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 600,
    cursor: 'pointer',
    boxShadow: '0 4px 6px -1px rgba(220, 38, 38, 0.3)',
  },
};
