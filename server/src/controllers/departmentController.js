/**
 * SahyogCity Backend — Department Management Controller
 *
 * Handles HTTP requests and responses for department endpoints:
 * - GET    /api/v1/departments        (Staff/Admin — list departments)
 * - GET    /api/v1/departments/:id    (Staff/Admin — get department details)
 * - POST   /api/v1/departments        (Admin only — create department)
 * - PATCH  /api/v1/departments/:id    (Admin only — update department)
 */

'use strict';

const departmentService = require('../services/departmentService');

async function listDepartments(req, res) {
  const { is_active, search, page, limit } = req.query;

  const result = await departmentService.listDepartments({
    isActive: is_active,
    search,
    page,
    limit,
  });

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

async function getDepartmentById(req, res) {
  const { id } = req.params;
  const department = await departmentService.getDepartmentById(id);

  res.status(200).json({
    status: 'success',
    data: {
      department,
    },
  });
}

async function createDepartment(req, res) {
  const department = await departmentService.createDepartment(req.body);

  res.status(201).json({
    status: 'success',
    message: 'Department created successfully.',
    data: {
      department,
    },
  });
}

async function updateDepartment(req, res) {
  const { id } = req.params;
  const department = await departmentService.updateDepartment(id, req.body);

  res.status(200).json({
    status: 'success',
    message: 'Department updated successfully.',
    data: {
      department,
    },
  });
}

module.exports = {
  listDepartments,
  getDepartmentById,
  createDepartment,
  updateDepartment,
};
