/**
 * SahyogCity Backend — Officer Management Controller
 *
 * Handles HTTP requests and responses for officer endpoints:
 * - POST  /api/v1/officers       (Admin only)
 * - GET   /api/v1/officers       (Staff/Admin, department-scoped)
 * - GET   /api/v1/officers/:id   (Staff/Admin)
 * - PATCH /api/v1/officers/:id   (Head for own dept, Admin global)
 */

'use strict';

const officerService = require('../services/officerService');

async function createOfficer(req, res) {
  const { user_id, department_id, designation, badge_number, is_available } = req.body;

  const result = await officerService.createOfficer({
    userId: user_id,
    departmentId: department_id,
    designation,
    badgeNumber: badge_number,
    isAvailable: is_available,
  });

  res.status(201).json({
    status: 'success',
    message: 'Officer record created successfully.',
    data: {
      officer: result,
    },
  });
}

async function listOfficers(req, res) {
  const { page, limit, department_id, is_available, search } = req.query;
  const callerRole = req.user.role;
  const callerUserId = req.user.id;

  const result = await officerService.listOfficers({
    page,
    limit,
    departmentId: department_id,
    isAvailable: is_available,
    search,
    callerRole,
    callerUserId,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

async function getOfficerById(req, res) {
  const { id } = req.params;
  const officer = await officerService.getOfficerById(id, {
    callerRole: req.user.role,
    callerUserId: req.user.id,
  });

  res.status(200).json({
    status: 'success',
    data: {
      officer,
    },
  });
}

async function updateOfficer(req, res) {
  const { id } = req.params;
  const callerRole = req.user.role;
  const callerUserId = req.user.id;

  const updatedOfficer = await officerService.updateOfficer(id, req.body, callerRole, callerUserId);

  res.status(200).json({
    status: 'success',
    message: 'Officer record updated successfully.',
    data: {
      officer: updatedOfficer,
    },
  });
}

module.exports = {
  createOfficer,
  listOfficers,
  getOfficerById,
  updateOfficer,
};
