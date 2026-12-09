/**
 * SahyogCity Backend — Platform Configuration Routes
 *
 * Mounted at /api/v1/config and /api/v1/admin/config.
 * Administrative-only inspection of platform parameters.
 */

'use strict';

const express = require('express');
const configController = require('../controllers/configController');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/rbac');

const router = express.Router();

// All configuration routes require admin privileges
router.use(authenticate, requireAdmin);

// GET /api/v1/config
router.get('/', configController.getConfig);

module.exports = router;
