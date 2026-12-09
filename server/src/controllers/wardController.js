/**
 * SahyogCity Backend — Ward Controller
 *
 * Handles HTTP request/response lifecycles for ward endpoints:
 * - GET    /api/v1/wards       (List wards with PostGIS centroids/stats)
 * - GET    /api/v1/wards/:id   (Ward details with boundary & routing rules)
 * - POST   /api/v1/wards       (Admin create ward)
 * - PATCH  /api/v1/wards/:id   (Admin update ward)
 */

'use strict';

const wardService = require('../services/wardService');

async function listWards(req, res) {
  const { is_active, search } = req.query;

  const wards = await wardService.listWards({
    isActive: is_active,
    search,
  });

  res.status(200).json({
    status: 'success',
    data: {
      wards,
    },
  });
}

async function getWardById(req, res) {
  const { id } = req.params;
  const ward = await wardService.getWardById(id);

  res.status(200).json({
    status: 'success',
    data: {
      ward,
    },
  });
}

async function createWard(req, res) {
  const { name, ward_number, description, is_active, boundary } = req.body;

  const createdWard = await wardService.createWard({
    name,
    wardNumber: ward_number,
    description,
    isActive: is_active,
    boundary,
  });

  res.status(201).json({
    status: 'success',
    message: 'Ward created successfully.',
    data: {
      ward: createdWard,
    },
  });
}

async function updateWard(req, res) {
  const { id } = req.params;

  const updatedWard = await wardService.updateWard(id, req.body);

  res.status(200).json({
    status: 'success',
    message: 'Ward updated successfully.',
    data: {
      ward: updatedWard,
    },
  });
}

module.exports = {
  listWards,
  getWardById,
  createWard,
  updateWard,
};
