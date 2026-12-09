/**
 * SahyogCity Backend — Authority Workflow Controller
 *
 * Handles HTTP request/response lifecycles for authority workflow operations:
 * - POST /api/v1/complaints/:id/verify         (Verify complaint details)
 * - POST /api/v1/complaints/:id/assign         (Assign department / officer)
 * - POST /api/v1/complaints/:id/start-progress (Officer starts work)
 * - POST /api/v1/complaints/:id/escalate       (Escalate complaint)
 * - GET  /api/v1/complaints/authority/officer-dashboard (Officer dashboard)
 * - GET  /api/v1/complaints/authority/head-dashboard    (Head dashboard)
 */

'use strict';

const workflowService = require('../services/workflowService');
const authorityDashboardService = require('../services/authorityDashboardService');

/**
 * Handles complaint verification by Department Head or Admin.
 */
async function verifyComplaint(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { priority, severity, department_id, remarks } = req.body || {};

  const complaint = await workflowService.verifyComplaint(complaintId, user, {
    priority,
    severity,
    departmentId: department_id,
    remarks,
  });

  res.status(200).json({
    status: 'success',
    message: 'Complaint verified successfully.',
    data: {
      complaint,
    },
  });
}

/**
 * Handles department and officer assignments.
 */
async function assignComplaint(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { department_id, officer_id, remarks } = req.body || {};

  const complaint = await workflowService.assignComplaint(complaintId, user, {
    departmentId: department_id,
    officerId: officer_id,
    remarks,
  });

  res.status(200).json({
    status: 'success',
    message: 'Complaint assigned successfully.',
    data: {
      complaint,
    },
  });
}

/**
 * Handles transitioning assigned complaint to IN_PROGRESS.
 */
async function startProgress(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { remarks } = req.body || {};

  const complaint = await workflowService.startProgress(complaintId, user, { remarks });

  res.status(200).json({
    status: 'success',
    message: 'Work on complaint has commenced.',
    data: {
      complaint,
    },
  });
}

/**
 * Handles complaint escalation.
 */
async function escalateComplaint(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { reason, remarks } = req.body || {};

  const complaint = await workflowService.escalateComplaint(complaintId, user, {
    reason,
    remarks,
  });

  res.status(200).json({
    status: 'success',
    message: 'Complaint escalated successfully.',
    data: {
      complaint,
    },
  });
}

/**
 * Retrieves officer-specific dashboard metrics and assigned queue.
 */
async function getOfficerDashboard(req, res) {
  const data = await authorityDashboardService.getOfficerDashboardMetrics(req.user.id);

  res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * Retrieves department head overview, officer roster, and unassigned queue.
 */
async function getHeadDashboard(req, res) {
  const data = await authorityDashboardService.getDepartmentHeadDashboardMetrics(req.user.id);

  res.status(200).json({
    status: 'success',
    data,
  });
}

module.exports = {
  verifyComplaint,
  assignComplaint,
  startProgress,
  escalateComplaint,
  getOfficerDashboard,
  getHeadDashboard,
};
