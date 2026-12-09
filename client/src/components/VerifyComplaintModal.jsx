/**
 * SahyogCity Frontend — Verify Complaint Modal (Phase 12E)
 *
 * Allows Department Heads (and Admins) to verify submitted complaints,
 * review citizen details, adjust/confirm priority and severity, optionally
 * re-route to another department, and provide official verification remarks.
 *
 * Backed by POST /api/v1/complaints/:id/verify
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export default function VerifyComplaintModal({ complaint, onClose, onSuccess }) {
  const { token, user } = useAuth();

  const [priority, setPriority] = useState(complaint.priority || 'MEDIUM');
  const [severity, setSeverity] = useState(complaint.severity || 'MEDIUM');
  const [departmentId, setDepartmentId] = useState(complaint.department_id || '');
  const [remarks, setRemarks] = useState('');
  const [departments, setDepartments] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [loadingDepts, setLoadingDepts] = useState(false);
  const [error, setError] = useState(null);

  const isAdmin = user?.role === 'admin';

  // Fetch departments list if Admin or if reassignment is possible
  useEffect(() => {
    async function loadDepartments() {
      setLoadingDepts(true);
      try {
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(`${API_BASE_URL}/departments`, { headers });
        const json = await res.json();
        if (res.ok && Array.isArray(json.data?.departments)) {
          setDepartments(json.data.departments.filter((d) => d.is_active));
        }
      } catch (err) {
        console.warn('Could not load departments:', err.message);
      } finally {
        setLoadingDepts(false);
      }
    }
    loadDepartments();
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const payload = {
        priority,
        severity,
        department_id: departmentId || undefined,
        remarks: remarks.trim() || undefined,
      };

      const res = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/verify`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Failed to verify complaint.');
      }

      if (onSuccess) onSuccess(json.data?.complaint);
      if (onClose) onClose();
    } catch (err) {
      console.error('[VerifyComplaintModal] Error:', err.message);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-label="Verify Complaint Dialog">
      <div style={s.modalBox}>
        {/* Header */}
        <div style={s.header}>
          <div style={s.headerTitleWrap}>
            <span style={s.headerIcon} aria-hidden="true">✅</span>
            <div>
              <h3 style={s.headerTitle}>Verify &amp; Triage Complaint</h3>
              <p style={s.headerSubtitle}>
                Confirm civic report validity, set SLA priority/severity, and route for officer dispatch.
              </p>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label="Close dialog" disabled={submitting}>
            ✕
          </button>
        </div>

        {/* Complaint Inspection Summary */}
        <div style={s.summaryCard}>
          <div style={s.summaryTitleRow}>
            <span style={s.summaryBadge}>{complaint.status}</span>
            <h4 style={s.summaryTitle}>{complaint.title}</h4>
          </div>

          <p style={s.summaryDesc}>{complaint.description}</p>

          <div style={s.metaGrid}>
            <div style={s.metaItem}>
              <span style={s.metaLabel}>Category:</span>
              <span style={s.metaVal}>🏷️ {complaint.category_name || 'General Civic'}</span>
            </div>
            <div style={s.metaItem}>
              <span style={s.metaLabel}>Ward:</span>
              <span style={s.metaVal}>{complaint.ward_name || 'Unassigned'}</span>
            </div>
            <div style={s.metaItem}>
              <span style={s.metaLabel}>Citizen:</span>
              <span style={s.metaVal}>👤 {complaint.citizen_name || 'Anonymous Citizen'}</span>
            </div>
            {complaint.address && (
              <div style={s.metaItem}>
                <span style={s.metaLabel}>Location:</span>
                <span style={s.metaVal}>📍 {complaint.address}</span>
              </div>
            )}
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div style={s.errorBox} role="alert">
            <span>❌</span> {error}
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={s.form}>
          <div style={s.rowTwoCol}>
            {/* Priority */}
            <div style={s.fieldGroup}>
              <label style={s.label} htmlFor="verify-priority">
                SLA Priority <span style={s.req}>*</span>
              </label>
              <select
                id="verify-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                style={s.select}
                disabled={submitting}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p === 'CRITICAL' ? '🔴 CRITICAL (12h Target)' : p === 'HIGH' ? '🟠 HIGH (24h Target)' : p === 'MEDIUM' ? '🟡 MEDIUM (48h Target)' : '🟢 LOW (72h Target)'}
                  </option>
                ))}
              </select>
            </div>

            {/* Severity */}
            <div style={s.fieldGroup}>
              <label style={s.label} htmlFor="verify-severity">
                Physical Severity <span style={s.req}>*</span>
              </label>
              <select
                id="verify-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                style={s.select}
                disabled={submitting}
              >
                {SEVERITIES.map((sv) => (
                  <option key={sv} value={sv}>
                    {sv}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Department Selection (Admin or verification re-routing) */}
          {departments.length > 0 && (
            <div style={s.fieldGroup}>
              <label style={s.label} htmlFor="verify-department">
                Assigned Department {isAdmin ? <span style={s.req}>*</span> : <span style={s.opt}>(Confirm department)</span>}
              </label>
              <select
                id="verify-department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                style={s.select}
                disabled={submitting || (!isAdmin && Boolean(complaint.department_id))}
              >
                <option value="">— Select Department —</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Remarks */}
          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="verify-remarks">
              Verification Remarks / Instructions <span style={s.opt}>(Optional)</span>
            </label>
            <textarea
              id="verify-remarks"
              rows={2}
              placeholder="Add instructions for the assigned field officer or verification notes..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              style={s.textarea}
              maxLength={500}
              disabled={submitting}
            />
          </div>

          {/* Action Row */}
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
              disabled={submitting}
            >
              {submitting ? 'Verifying…' : '✅ Verify Complaint'}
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
    maxWidth: '580px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
    display: 'flex',
    flexDirection: 'column',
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
    fontSize: '1.25rem',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    color: '#60a5fa',
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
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
  summaryCard: {
    margin: '1.25rem 1.5rem 0',
    padding: '1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '10px',
  },
  summaryTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    marginBottom: '0.5rem',
  },
  summaryBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    color: '#f59e0b',
    border: '1px solid rgba(245, 158, 11, 0.3)',
    fontSize: '0.6875rem',
    fontWeight: 700,
    padding: '0.125rem 0.5rem',
    borderRadius: '9999px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  summaryTitle: {
    margin: 0,
    fontSize: '0.9375rem',
    fontWeight: 600,
    color: '#f8fafc',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  summaryDesc: {
    margin: '0 0 0.75rem',
    fontSize: '0.8125rem',
    color: '#94a3b8',
    lineHeight: 1.4,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  metaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '0.5rem',
    fontSize: '0.75rem',
    color: '#cbd5e1',
    borderTop: '1px solid #1e293b',
    paddingTop: '0.625rem',
  },
  metaItem: {
    display: 'flex',
    gap: '0.375rem',
  },
  metaLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  metaVal: {
    color: '#cbd5e1',
    fontWeight: 500,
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
  rowTwoCol: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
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
    backgroundColor: '#2563eb',
    border: 'none',
    color: '#ffffff',
    padding: '0.625rem 1.25rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 600,
    cursor: 'pointer',
    boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.3)',
  },
};
