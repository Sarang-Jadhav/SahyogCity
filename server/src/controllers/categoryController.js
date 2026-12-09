/**
 * SahyogCity Backend — Category Controller
 *
 * Handles HTTP request/response lifecycles for category endpoints:
 * - GET    /api/v1/categories       (List categories)
 * - GET    /api/v1/categories/:id   (Category details)
 * - POST   /api/v1/categories       (Admin create category)
 * - PATCH  /api/v1/categories/:id   (Admin update category)
 */

'use strict';

const categoryService = require('../services/categoryService');

async function listCategories(req, res) {
  const { department_id, parent_id, is_active, search } = req.query;

  const categories = await categoryService.listCategories({
    departmentId: department_id,
    parentId: parent_id,
    isActive: is_active,
    search,
  });

  res.status(200).json({
    status: 'success',
    data: {
      categories,
    },
  });
}

async function getCategoryById(req, res) {
  const { id } = req.params;
  const category = await categoryService.getCategoryById(id);

  res.status(200).json({
    status: 'success',
    data: {
      category,
    },
  });
}

async function createCategory(req, res) {
  const { name, code, description, department_id, parent_id, is_active } = req.body;

  const createdCategory = await categoryService.createCategory({
    name,
    code,
    description,
    departmentId: department_id,
    parentId: parent_id,
    isActive: is_active,
  });

  res.status(201).json({
    status: 'success',
    message: 'Category created successfully.',
    data: {
      category: createdCategory,
    },
  });
}

async function updateCategory(req, res) {
  const { id } = req.params;

  const updatedCategory = await categoryService.updateCategory(id, req.body);

  res.status(200).json({
    status: 'success',
    message: 'Category updated successfully.',
    data: {
      category: updatedCategory,
    },
  });
}

module.exports = {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
};
