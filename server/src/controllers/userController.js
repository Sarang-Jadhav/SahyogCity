/**
 * SahyogCity Backend — User Management Controller
 *
 * Handles HTTP request/response lifecycles for user endpoints:
 * - GET   /api/v1/users       (Admin only)
 * - GET   /api/v1/users/:id   (Self or Admin)
 * - PATCH /api/v1/users/:id   (Self for profile, Admin for role/status)
 */

'use strict';

const userService = require('../services/userService');

async function listUsers(req, res) {
  const { page, limit, role, is_active, search } = req.query;

  const result = await userService.listUsers({
    page,
    limit,
    role,
    isActive: is_active,
    search,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

async function getUserById(req, res) {
  const { id } = req.params;
  const user = await userService.getUserById(id);

  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });
}

async function updateUser(req, res) {
  const { id } = req.params;
  const callerRole = req.user.role;
  const callerId = req.user.id;

  const updatedUser = await userService.updateUser(id, req.body, callerRole, callerId);

  res.status(200).json({
    status: 'success',
    message: 'User profile updated successfully.',
    data: {
      user: updatedUser,
    },
  });
}

module.exports = {
  listUsers,
  getUserById,
  updateUser,
};
