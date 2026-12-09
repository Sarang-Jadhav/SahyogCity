/**
 * SahyogCity Backend — Authentication Routes
 *
 * Base Route: /api/v1/auth
 *
 * Endpoints:
 * - POST /register -> Register new citizen user
 * - POST /login    -> Authenticate user credentials
 * - POST /refresh  -> Rotate refresh token session
 * - POST /logout   -> Revoke refresh token session
 * - GET  /me       -> Retrieve current user profile (requires Bearer token)
 */

'use strict';

const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const {
  validateRegister,
  validateLogin,
  validateRefresh,
} = require('../validators/authValidator');
const { authenticate, optionalAuth } = require('../middleware/auth');

// Public authentication endpoints
router.post('/register', validateRegister, authController.register);
router.post('/login', validateLogin, authController.login);
router.post('/refresh', validateRefresh, authController.refresh);
router.post('/logout', optionalAuth, authController.logout);

// Protected authentication endpoints
router.get('/me', authenticate, authController.getMe);

module.exports = router;
