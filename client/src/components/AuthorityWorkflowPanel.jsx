/**
 * SahyogCity Frontend — Authority Workflow & Workload Management Panel
 *
 * Simulates and demonstrates municipal operations for Phase 6:
 * - Role Switcher (Department Head View vs. Field Officer View)
 * - Department Head Workspace:
 *   - Unassigned complaint queue
 *   - Complaint verification (VERIFIED)
 *   - Real-time Officer Workload Roster & Assignment / Reassignment
 *   - Manual / SLA Escalations
 * - Field Officer Workspace:
 *   - Assigned tasks queue with SLA deadline indicators
 *   - Status transition action: "Start Work" (IN_PROGRESS)
 */

import React, { useState } from 'react';

const MOCK_OFFICERS = [
  { id: 'off-1', name: 'Rajesh Kumar', badge_number: 'SAN-001', designation: 'Senior Inspector', is_available: true, current_workload: 3 },
  { id: 'off-2', name: 'Anita Sharma', badge_number: 'SAN-002', designation: 'Field Supervisor', is_available: true, current_workload: 1 },
  { id: 'off-3', name: 'Vikram Singh', badge_number: 'SAN-003', designation: 'Sanitation Officer', is_available: false, current_workload: 4 },
];

const INITIAL_COMPLAINTS = [
  {
    id: 'comp-101',
    title: 'Severe Garbage Overflow at Sector 4 Market',
    category: 'Garbage Overflow',
    priority: 'HIGH',
    severity: 'HIGH',
    status: 'SUBMITTED',
    address: 'Sector 4 Central Market, Ward 12',
    sla_deadline: 'In 24 hours',
    assigned_officer_id: null,
  },
  {
    id: 'comp-102',
    title: 'Blocked Drain Causing Waterlogging',
    category: 'Drainage Problem',
    priority: 'CRITICAL',
    severity: 'CRITICAL',
    status: 'ASSIGNED',
    address: 'Near Metro Pillar 142',
    sla_deadline: 'In 8 hours (Urgent)',
    assigned_officer_id: 'off-1',
  },
];

export default function AuthorityWorkflowPanel() {
  const [activeRole, setActiveRole] = useState('department_head');
  const [officers, setOfficers] = useState(MOCK_OFFICERS);
  const [complaints, setComplaints] = useState(INITIAL_COMPLAINTS);
  const [selectedOfficerForAssignment, setSelectedOfficerForAssignment] = useState({});
  const [logMessages, setLogMessages] = useState([
    'System initialized with Phase 6 Authority Workflow schema & SLA rules.',
  ]);

  function addLog(msg) {
    setLogMessages((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 7)]);
  }

  // Action: Verify complaint
  function handleVerify(complaintId) {
    setComplaints((prev) =>
      prev.map((c) => (c.id === complaintId ? { ...c, status: 'VERIFIED' } : c))
    );
    addLog(`Complaint #${complaintId} verified by Department Head. Status -> VERIFIED.`);
  }

  // Action: Assign officer
  function handleAssign(complaintId) {
    const officerId = selectedOfficerForAssignment[complaintId];
    if (!officerId) return;

    const officer = officers.find((o) => o.id === officerId);

    setComplaints((prev) =>
      prev.map((c) =>
        c.id === complaintId
          ? { ...c, status: 'ASSIGNED', assigned_officer_id: officerId }
          : c
      )
    );

    // Update workload
    setOfficers((prev) =>
      prev.map((o) =>
        o.id === officerId ? { ...o, current_workload: o.current_workload + 1 } : o
      )
    );

    addLog(`Complaint #${complaintId} assigned to ${officer.name} (${officer.badge_number}). Status -> ASSIGNED.`);
  }

  // Action: Start progress (Officer)
  function handleStartProgress(complaintId) {
    setComplaints((prev) =>
      prev.map((c) => (c.id === complaintId ? { ...c, status: 'IN_PROGRESS' } : c))
    );
    addLog(`Officer commenced work on Complaint #${complaintId}. Status -> IN_PROGRESS.`);
  }

  // Action: Escalate
  function handleEscalate(complaintId) {
    setComplaints((prev) =>
      prev.map((c) => (c.id === complaintId ? { ...c, status: 'ESCALATED' } : c))
    );
    addLog(`Complaint #${complaintId} escalated for supervisory intervention. Status -> ESCALATED.`);
  }

  return (
    <div style={styles.container}>
      <div style={styles.headerRow}>
        <div>
          <h3 style={styles.title}>🏢 Municipal Authority Operations Workspace</h3>
          <p style={styles.subtitle}>
            Manage complaint verification, real-time workload balancing, and field dispatch workflows.
          </p>
        </div>

        {/* Role Switcher */}
        <div style={styles.roleSwitcher}>
          <button
            style={styles.roleBtn(activeRole === 'department_head')}
            onClick={() => setActiveRole('department_head')}
          >
            👔 Department Head View
          </button>
          <button
            style={styles.roleBtn(activeRole === 'officer')}
            onClick={() => setActiveRole('officer')}
          >
            👷 Field Officer View
          </button>
        </div>
      </div>

      {activeRole === 'department_head' ? (
        /* ──────── Department Head View ──────── */
        <div style={styles.section}>
          <div style={styles.statsGrid}>
            <div style={styles.statCard}>
              <span style={styles.statNum}>{complaints.filter((c) => !c.assigned_officer_id).length}</span>
              <span style={styles.statLabel}>Unassigned Queue</span>
            </div>
            <div style={styles.statCard}>
              <span style={styles.statNum}>{complaints.filter((c) => c.status === 'VERIFIED').length}</span>
              <span style={styles.statLabel}>Verified Issues</span>
            </div>
            <div style={styles.statCard}>
              <span style={styles.statNum}>{complaints.filter((c) => c.status === 'IN_PROGRESS').length}</span>
              <span style={styles.statLabel}>Active In-Progress</span>
            </div>
            <div style={styles.statCard}>
              <span style={styles.statNum}>{complaints.filter((c) => c.status === 'ESCALATED').length}</span>
              <span style={styles.statLabel}>Escalations</span>
            </div>
          </div>

          {/* Officer Workload Roster */}
          <div style={styles.subCard}>
            <h4 style={styles.subTitle}>👥 Department Officer Workload Roster</h4>
            <div style={styles.officerGrid}>
              {officers.map((off) => (
                <div key={off.id} style={styles.officerCard}>
                  <div style={styles.officerHeader}>
                    <strong>{off.name}</strong>
                    <span style={styles.badgeNumber}>{off.badge_number}</span>
                  </div>
                  <div style={styles.officerRole}>{off.designation}</div>
                  <div style={styles.workloadRow}>
                    <span style={styles.workloadLabel}>Active Workload:</span>
                    <span style={styles.workloadVal(off.current_workload)}>{off.current_workload} tasks</span>
                    <span style={styles.availPill(off.is_available)}>
                      {off.is_available ? 'Available' : 'Busy'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Department Queue */}
          <div style={styles.subCard}>
            <h4 style={styles.subTitle}>📋 Department Queue &amp; Assignment Matrix</h4>
            <div style={styles.queueList}>
              {complaints.map((c) => (
                <div key={c.id} style={styles.complaintRow}>
                  <div style={styles.complaintInfo}>
                    <div style={styles.complaintTitleRow}>
                      <span style={styles.statusTag(c.status)}>{c.status}</span>
                      <span style={styles.priorityTag(c.priority)}>{c.priority}</span>
                      <strong>{c.title}</strong>
                    </div>
                    <div style={styles.complaintMeta}>
                      <span>📍 {c.address}</span>
                      <span>⏱️ SLA: {c.sla_deadline}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={styles.actionGroup}>
                    {c.status === 'SUBMITTED' && (
                      <button style={styles.verifyBtn} onClick={() => handleVerify(c.id)}>
                        ✓ Verify
                      </button>
                    )}

                    <div style={styles.assignWrapper}>
                      <select
                        style={styles.selectInput}
                        value={selectedOfficerForAssignment[c.id] || ''}
                        onChange={(e) =>
                          setSelectedOfficerForAssignment({
                            ...selectedOfficerForAssignment,
                            [c.id]: e.target.value,
                          })
                        }
                      >
                        <option value="">Select Officer...</option>
                        {officers
                          .filter((o) => o.is_available)
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} ({o.current_workload} tasks)
                            </option>
                          ))}
                      </select>
                      <button
                        style={styles.assignBtn}
                        onClick={() => handleAssign(c.id)}
                        disabled={!selectedOfficerForAssignment[c.id]}
                      >
                        Assign
                      </button>
                    </div>

                    {c.status !== 'ESCALATED' && (
                      <button style={styles.escalateBtn} onClick={() => handleEscalate(c.id)}>
                        ⚡ Escalate
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* ──────── Field Officer View ──────── */
        <div style={styles.section}>
          <div style={styles.subCard}>
            <h4 style={styles.subTitle}>👷 Officer Tasks &amp; Resolution Workspace (Rajesh Kumar - SAN-001)</h4>
            <div style={styles.queueList}>
              {complaints
                .filter((c) => c.assigned_officer_id === 'off-1' || c.status === 'ASSIGNED')
                .map((c) => (
                  <div key={c.id} style={styles.complaintRow}>
                    <div style={styles.complaintInfo}>
                      <div style={styles.complaintTitleRow}>
                        <span style={styles.statusTag(c.status)}>{c.status}</span>
                        <span style={styles.priorityTag(c.priority)}>{c.priority}</span>
                        <strong>{c.title}</strong>
                      </div>
                      <div style={styles.complaintMeta}>
                        <span>📍 {c.address}</span>
                        <span style={{ color: '#f59e0b' }}>⏱️ SLA Deadline: {c.sla_deadline}</span>
                      </div>
                    </div>

                    <div style={styles.actionGroup}>
                      {c.status === 'ASSIGNED' && (
                        <button style={styles.startBtn} onClick={() => handleStartProgress(c.id)}>
                          ▶ Start Work (IN_PROGRESS)
                        </button>
                      )}
                      {c.status === 'IN_PROGRESS' && (
                        <span style={styles.activePill}>⚙️ Work Underway</span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Live Audit Log Stream */}
      <div style={styles.logCard}>
        <div style={styles.logTitle}>📜 Status Audit Trail &amp; Workflow Event Stream</div>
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
  roleSwitcher: {
    display: 'flex',
    background: '#0f172a',
    padding: '0.25rem',
    borderRadius: '8px',
    border: '1px solid #334155',
  },
  roleBtn: (active) => ({
    background: active ? '#0284c7' : 'transparent',
    color: active ? '#fff' : '#94a3b8',
    border: 'none',
    padding: '0.4rem 0.85rem',
    borderRadius: '6px',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
  }),
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
    gap: '0.75rem',
  },
  statCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '0.75rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  statNum: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: '#38bdf8',
  },
  statLabel: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  subCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1rem',
  },
  subTitle: {
    margin: '0 0 0.75rem 0',
    fontSize: '0.95rem',
    color: '#e2e8f0',
  },
  officerGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '0.75rem',
  },
  officerCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '0.75rem',
  },
  officerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '0.85rem',
    color: '#f1f5f9',
  },
  badgeNumber: {
    fontFamily: 'monospace',
    color: '#38bdf8',
    fontSize: '0.75rem',
  },
  officerRole: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    margin: '0.2rem 0 0.5rem 0',
  },
  workloadRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.75rem',
  },
  workloadLabel: {
    color: '#64748b',
  },
  workloadVal: (workload) => ({
    color: workload > 3 ? '#f87171' : '#4ade80',
    fontWeight: 600,
  }),
  availPill: (avail) => ({
    marginLeft: 'auto',
    fontSize: '0.65rem',
    padding: '0.1rem 0.35rem',
    borderRadius: '4px',
    background: avail ? 'rgba(74, 222, 128, 0.15)' : 'rgba(248, 113, 113, 0.15)',
    color: avail ? '#4ade80' : '#f87171',
  }),
  queueList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  complaintRow: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '0.75rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
  },
  complaintInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  complaintTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.85rem',
    color: '#f8fafc',
  },
  complaintMeta: {
    display: 'flex',
    gap: '1rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  statusTag: (status) => ({
    fontSize: '0.65rem',
    fontWeight: 700,
    padding: '0.15rem 0.4rem',
    borderRadius: '4px',
    background:
      status === 'IN_PROGRESS'
        ? 'rgba(56, 189, 248, 0.15)'
        : status === 'VERIFIED'
        ? 'rgba(74, 222, 128, 0.15)'
        : status === 'ESCALATED'
        ? 'rgba(239, 68, 68, 0.2)'
        : 'rgba(148, 163, 184, 0.15)',
    color:
      status === 'IN_PROGRESS'
        ? '#38bdf8'
        : status === 'VERIFIED'
        ? '#4ade80'
        : status === 'ESCALATED'
        ? '#f87171'
        : '#cbd5e1',
  }),
  priorityTag: (priority) => ({
    fontSize: '0.65rem',
    fontWeight: 700,
    padding: '0.15rem 0.4rem',
    borderRadius: '4px',
    background:
      priority === 'CRITICAL' || priority === 'HIGH'
        ? 'rgba(239, 68, 68, 0.15)'
        : 'rgba(245, 158, 11, 0.15)',
    color:
      priority === 'CRITICAL' || priority === 'HIGH' ? '#fca5a5' : '#fcd34d',
  }),
  actionGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  verifyBtn: {
    background: '#16a34a',
    color: '#fff',
    border: 'none',
    padding: '0.35rem 0.75rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  assignWrapper: {
    display: 'flex',
    gap: '0.35rem',
  },
  selectInput: {
    background: '#0f172a',
    border: '1px solid #334155',
    color: '#e2e8f0',
    padding: '0.3rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
  },
  assignBtn: {
    background: '#0284c7',
    color: '#fff',
    border: 'none',
    padding: '0.35rem 0.65rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  escalateBtn: {
    background: '#b91c1c',
    color: '#fff',
    border: 'none',
    padding: '0.35rem 0.65rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  startBtn: {
    background: '#0284c7',
    color: '#fff',
    border: 'none',
    padding: '0.4rem 0.85rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  activePill: {
    fontSize: '0.75rem',
    color: '#38bdf8',
    background: 'rgba(56, 189, 248, 0.1)',
    padding: '0.3rem 0.6rem',
    borderRadius: '4px',
  },
  logCard: {
    background: '#020617',
    border: '1px solid #1e293b',
    borderRadius: '6px',
    padding: '0.75rem',
  },
  logTitle: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#64748b',
    marginBottom: '0.5rem',
  },
  logList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
    fontFamily: 'monospace',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  logItem: {
    padding: '0.15rem 0',
  },
};
