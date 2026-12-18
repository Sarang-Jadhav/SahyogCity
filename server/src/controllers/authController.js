/**
 * SahyogCity Backend — Authentication Controller
 *
 * Handles HTTP requests and responses for authentication endpoints:
 * - POST /api/v1/auth/register
 * - POST /api/v1/auth/login
 * - POST /api/v1/auth/refresh
 * - POST /api/v1/auth/logout
 * - GET  /api/v1/auth/me
 */

'use strict';

const authService = require('../services/authService');

/**
 * Handle user registration.
 */
async function register(req, res) {
  const result = await authService.register({
    name: req.body.name,
    email: req.body.email,
    password: req.body.password,
    phone: req.body.phone,
  });

  res.status(201).json({
    status: 'success',
    message: 'User registered successfully.',
    data: result,
  });
}

/**
 * Handle user login.
 */
async function login(req, res) {
  const result = await authService.login({
    email: req.body.email,
    password: req.body.password,
    expectedRole: req.body.expectedRole,
  });

  res.status(200).json({
    status: 'success',
    message: 'Login successful.',
    data: result,
  });
}

/**
 * Handle refresh token rotation.
 */
async function refresh(req, res) {
  const result = await authService.refreshToken({
    refreshToken: req.body.refreshToken,
  });

  res.status(200).json({
    status: 'success',
    message: 'Token refreshed successfully.',
    data: result,
  });
}

/**
 * Handle user logout.
 */
async function logout(req, res) {
  const result = await authService.logout({
    refreshToken: req.body?.refreshToken || null,
    userId: req.user?.id || null,
    all: req.body?.all === true,
  });

  res.status(200).json({
    status: 'success',
    message: result.message || 'Logged out successfully.',
  });
}

/**
 * Handle authenticated user profile retrieval.
 */
async function getMe(req, res) {
  const user = await authService.getMe(req.user.id);

  res.status(200).json({
    status: 'success',
    data: {
      user,
    },
  });
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
};
