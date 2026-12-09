/**
 * SahyogCity Backend — Complaint Controller
 *
 * Handles HTTP request/response lifecycles for complaint endpoints:
 * - POST   /api/v1/complaints            (Create complaint)
 * - GET    /api/v1/complaints            (List complaints with role-based scoping)
 * - GET    /api/v1/complaints/stats      (Citizen dashboard summary stats)
 * - GET    /api/v1/complaints/:id        (Get single complaint details)
 * - GET    /api/v1/complaints/:id/history (Get complaint status audit history)
 * - PATCH  /api/v1/complaints/:id        (Update complaint details)
 */

'use strict';

const complaintService = require('../services/complaintService');

/**
 * Creates a new complaint.
 */
async function createComplaint(req, res) {
  const citizenId = req.user.id;
  const complaint = await complaintService.createComplaint(citizenId, req.body);

  res.status(201).json({
    status: 'success',
    message: 'Complaint submitted successfully.',
    data: {
      complaint,
    },
  });
}

/**
 * Lists complaints with role-based scoping and filtering.
 */
async function listComplaints(req, res) {
  const result = await complaintService.listComplaints(req.user, req.query);

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

/**
 * Retrieves summary statistics for the authenticated citizen.
 */
async function getCitizenStats(req, res) {
  const stats = await complaintService.getCitizenStats(req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      stats,
    },
  });
}

/**
 * Retrieves full details of a single complaint by UUID.
 */
async function getComplaintById(req, res) {
  const { id } = req.params;
  const complaint = await complaintService.getComplaintById(id, req.user);

  res.status(200).json({
    status: 'success',
    data: {
      complaint,
    },
  });
}

/**
 * Retrieves status transition history for a complaint.
 */
async function getComplaintHistory(req, res) {
  const { id } = req.params;
  const history = await complaintService.getComplaintHistory(id, req.user);

  res.status(200).json({
    status: 'success',
    data: {
      history,
    },
  });
}

/**
 * Updates a complaint's details.
 */
async function updateComplaint(req, res) {
  const { id } = req.params;
  const updatedComplaint = await complaintService.updateComplaint(id, req.user, req.body);

  res.status(200).json({
    status: 'success',
    message: 'Complaint updated successfully.',
    data: {
      complaint: updatedComplaint,
    },
  });
}

/**
 * Searches for complaints near a GPS coordinate.
 */
async function getNearbyComplaints(req, res) {
  const { latitude, longitude, radius, limit, category_id, status } = req.query;

  const result = await complaintService.findNearbyComplaints({
    latitude,
    longitude,
    radius,
    limit,
    categoryId: category_id,
    status,
    user: req.user,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

module.exports = {
  createComplaint,
  listComplaints,
  getCitizenStats,
  getComplaintById,
  getComplaintHistory,
  updateComplaint,
  getNearbyComplaints,
};
