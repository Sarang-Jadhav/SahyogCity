/**
 * SahyogCity Frontend — Assign / Reassign Officer Modal (Phase 12E)
 *
 * Allows Department Heads (and Admins) to inspect the live department officer roster,
 * review current workloads and availability status, and assign/reassign a complaint
 * to an available field officer.
 *
 * Backed by POST /api/v1/complaints/:id/assign
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

export default function AssignOfficerModal({
  complaint,
  departmentOfficers = [],
  onClose,
  onSuccess,
}) {
  const { token, user } = useAuth();

  const [officers, setOfficers] = useState(departmentOfficers);
  const [selectedOfficerId, setSelectedOfficerId] = useState(complaint.assigned_officer_id || '');
  const [remarks, setRemarks] = useState('');
  const [loadingOfficers, setLoadingOfficers] = useState(departmentOfficers.length === 0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // If departmentOfficers wasn't provided, fetch officers from backend
  useEffect(() => {
    if (departmentOfficers && departmentOfficers.length > 0) {
      setOfficers(departmentOfficers);
      return;
    }

    async function loadOfficers() {
      setLoadingOfficers(true);
      try {
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const deptParam = complaint.department_id ? `?department_id=${complaint.department_id}` : '';
        const res = await fetch(`${API_BASE_URL}/officers${deptParam}`, { headers });
        const json = await res.json();
        if (res.ok && Array.isArray(json.data?.officers)) {
          setOfficers(json.data.officers);
        }
      } catch (err) {
        console.warn('Could not load officers:', err.message);
      } finally {
        setLoadingOfficers(false);
      }
    }

    loadOfficers();
  }, [complaint.department_id, token, departmentOfficers]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedOfficerId) {
      setError('Please select an officer from the available roster.');
      return;
    }

    const targetOfficer = officers.find((o) => o.id === selectedOfficerId);
    if (targetOfficer && !targetOfficer.is_available) {
      setError('Selected officer is currently marked unavailable. Please choose an active officer.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const payload = {
        officer_id: selectedOfficerId,
        department_id: complaint.department_id || undefined,
        remarks: remarks.trim() || undefined,
      };

      const res = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/assign`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Failed to assign complaint.');
      }

      if (onSuccess) onSuccess(json.data?.complaint);
      if (onClose) onClose();
    } catch (err) {
      console.error('[AssignOfficerModal] Error:', err.message);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const isReassignment = Boolean(complaint.assigned_officer_id);

  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-label="Assign Officer Dialog">
      <div style={s.modalBox}>
        {/* Header */}
        <div style={s.header}>
          <div style={s.headerTitleWrap}>
            <span style={s.headerIcon} aria-hidden="true">👮</span>
            <div>
              <h3 style={s.headerTitle}>
                {isReassignment ? 'Reassign Complaint Officer' : 'Assign Complaint to Officer'}
              </h3>
              <p style={s.headerSubtitle}>
                Select an available municipal officer. Database workloads will be updated upon confirmation.
              </p>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label="Close dialog" disabled={submitting}>
            ✕
          </button>
        </div>

        {/* Complaint Details Card */}
        <div style={s.complaintCard}>
          <div style={s.complaintTitle}>{complaint.title}</div>
          <div style={s.metaRow}>
            <span>Category: <strong>{complaint.category_name || 'Civic'}</strong></span>
            <span>Ward: <strong>{complaint.ward_name || 'Assigned'}</strong></span>
            <span>Current Status: <strong style={{ color: '#60a5fa' }}>{complaint.status}</strong></span>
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
          <div style={s.fieldGroup}>
            <label style={s.label}>
              Department Officer Roster <span style={s.req}>*</span>
            </label>

            {loadingOfficers ? (
              <div style={s.loadingRoster}>
                <span style={s.spinner}>🔄</span> Loading available department officers…
              </div>
            ) : officers.length === 0 ? (
              <div style={s.emptyRoster}>
                <span style={{ fontSize: '1.5rem' }}>⚠️</span>
                <span>No officers registered in this department. Please configure officers in Officer Management.</span>
              </div>
            ) : (
              <div style={s.rosterList} role="radiogroup" aria-label="Department Officers Roster">
                {officers.map((off) => {
                  const isSelected = selectedOfficerId === off.id;
                  const isAvailable = Boolean(off.is_available);
                  const isCurrentAssignee = complaint.assigned_officer_id === off.id;

                  return (
                    <div
                      key={off.id}
                      style={{
                        ...s.officerCard,
                        ...(isSelected ? s.officerCardSelected : {}),
                        ...(!isAvailable ? s.officerCardDisabled : {}),
                      }}
                      onClick={() => isAvailable && setSelectedOfficerId(off.id)}
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={isAvailable ? 0 : -1}
                      onKeyDown={(e) => isAvailable && e.key === 'Enter' && setSelectedOfficerId(off.id)}
                    >
                      <div style={s.officerCardLeft}>
                        <div style={isSelected ? s.radioDotSelected : s.radioDot} />
                        <div>
                          <div style={s.officerNameRow}>
                            <span style={s.officerName}>{off.user_name || off.name || 'Field Officer'}</span>
                            <span style={s.badgeNumber}>{off.badge_number}</span>
                            {isCurrentAssignee && <span style={s.currentTag}>Current Assignee</span>}
                          </div>
                          <div style={s.officerDesignation}>{off.designation || 'Field Inspector'}</div>
                        </div>
                      </div>

                      <div style={s.officerCardRight}>
                        {/* Workload Badge */}
                        <div style={s.workloadBadge}>
                          <span style={s.workloadCount}>{off.current_workload ?? off.active_assigned_count ?? 0}</span>
                          <span style={s.workloadLabel}>Active Tasks</span>
                        </div>

                        {/* Availability Pill */}
                        <div style={isAvailable ? s.availPill : s.unavailPill}>
                          <span style={isAvailable ? s.availDot : s.unavailDot} />
                          {isAvailable ? 'Available' : 'Unavailable'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remarks */}
          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="assign-remarks">
              Assignment Instructions / Notes <span style={s.opt}>(Optional)</span>
            </label>
            <textarea
              id="assign-remarks"
              rows={2}
              placeholder="Add specific instructions for the officer (e.g., inspect site before noon, contact ward supervisor)..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              style={s.textarea}
              maxLength={500}
              disabled={submitting}
            />
          </div>

          {/* Footer Actions */}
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
              disabled={submitting || !selectedOfficerId || loadingOfficers}
            >
              {submitting ? 'Assigning…' : isReassignment ? '🔄 Confirm Reassignment' : '👮 Dispatch Officer'}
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
    maxWidth: '620px',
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
  complaintCard: {
    margin: '1.25rem 1.5rem 0',
    padding: '0.875rem 1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
  },
  complaintTitle: {
    fontSize: '0.9375rem',
    fontWeight: 600,
    color: '#f1f5f9',
    marginBottom: '0.375rem',
  },
  metaRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '1rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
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
    gap: '0.5rem',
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
  loadingRoster: {
    padding: '1.5rem',
    textAlign: 'center',
    color: '#94a3b8',
    backgroundColor: '#0f172a',
    borderRadius: '8px',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
  },
  spinner: {
    animation: 'spin 1s linear infinite',
  },
  emptyRoster: {
    padding: '1.5rem',
    textAlign: 'center',
    color: '#f59e0b',
    backgroundColor: 'rgba(245, 158, 11, 0.05)',
    border: '1px dashed rgba(245, 158, 11, 0.3)',
    borderRadius: '8px',
    fontSize: '0.8125rem',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '0.5rem',
  },
  rosterList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    maxHeight: '260px',
    overflowY: 'auto',
    paddingRight: '0.25rem',
  },
  officerCard: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.75rem 1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'border-color 0.15s, background-color 0.15s',
  },
  officerCardSelected: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  officerCardDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed',
    backgroundColor: '#0b1120',
  },
  officerCardLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  radioDot: {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    border: '2px solid #475569',
    flexShrink: 0,
  },
  radioDotSelected: {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    border: '5px solid #3b82f6',
    backgroundColor: '#ffffff',
    flexShrink: 0,
  },
  officerNameRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  officerName: {
    fontSize: '0.875rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  badgeNumber: {
    backgroundColor: '#1e293b',
    padding: '0.125rem 0.375rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.6875rem',
    color: '#94a3b8',
  },
  currentTag: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    color: '#60a5fa',
    fontSize: '0.6875rem',
    fontWeight: 600,
    padding: '0.125rem 0.375rem',
    borderRadius: '4px',
  },
  officerDesignation: {
    fontSize: '0.75rem',
    color: '#64748b',
    marginTop: '0.125rem',
  },
  officerCardRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
  },
  workloadBadge: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '0.25rem 0.5rem',
    backgroundColor: '#1e293b',
    borderRadius: '6px',
    border: '1px solid #334155',
  },
  workloadCount: {
    fontSize: '0.875rem',
    fontWeight: 700,
    color: '#f8fafc',
    lineHeight: 1,
  },
  workloadLabel: {
    fontSize: '0.625rem',
    color: '#64748b',
    textTransform: 'uppercase',
  },
  availPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.6875rem',
    fontWeight: 600,
    color: '#34d399',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    border: '1px solid rgba(16, 185, 129, 0.25)',
    padding: '0.25rem 0.5rem',
    borderRadius: '9999px',
  },
  unavailPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
    fontSize: '0.6875rem',
    fontWeight: 600,
    color: '#f87171',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.25)',
    padding: '0.25rem 0.5rem',
    borderRadius: '9999px',
  },
  availDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#10b981',
  },
  unavailDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#ef4444',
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
