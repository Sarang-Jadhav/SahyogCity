/**
 * SahyogCity Backend — Authentication Request Validators
 *
 * Provides request input validation middleware for authentication endpoints:
 * - Registration (name, email, password strength, phone)
 * - Login (email, password)
 * - Token Refresh (refreshToken format)
 */

'use strict';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const VALID_LOGIN_ROLES = new Set(['citizen', 'officer', 'department_head', 'admin']);

/**
 * Helper to build a standard 400 validation error response.
 */
function sendValidationError(res, errors) {
  return res.status(400).json({
    status: 'error',
    error: 'VALIDATION_ERROR',
    message: 'Request validation failed.',
    details: errors,
  });
}

/**
 * Validates the registration request body.
 */
function validateRegister(req, res, next) {
  const { name, email, password, phone } = req.body || {};
  const errors = [];

  // Name validation
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    errors.push({ field: 'name', message: 'Name is required.' });
  } else if (name.trim().length < 2 || name.trim().length > 150) {
    errors.push({ field: 'name', message: 'Name must be between 2 and 150 characters.' });
  }

  // Email validation
  if (!email || typeof email !== 'string' || email.trim().length === 0) {
    errors.push({ field: 'email', message: 'Email is required.' });
  } else if (email.trim().length > 255) {
    errors.push({ field: 'email', message: 'Email cannot exceed 255 characters.' });
  } else if (!EMAIL_REGEX.test(email.trim())) {
    errors.push({ field: 'email', message: 'A valid email address is required.' });
  }

  // Password validation: minimum 8 chars, at least one uppercase, one lowercase, one digit or symbol
  if (!password || typeof password !== 'string') {
    errors.push({ field: 'password', message: 'Password is required.' });
  } else if (password.length < 8) {
    errors.push({ field: 'password', message: 'Password must be at least 8 characters long.' });
  } else if (password.length > 128) {
    errors.push({ field: 'password', message: 'Password cannot exceed 128 characters.' });
  } else if (!/[a-z]/.test(password)) {
    errors.push({ field: 'password', message: 'Password must contain at least one lowercase letter.' });
  } else if (!/[A-Z]/.test(password)) {
    errors.push({ field: 'password', message: 'Password must contain at least one uppercase letter.' });
  } else if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    errors.push({ field: 'password', message: 'Password must contain at least one number or special character.' });
  }

  // Phone validation (optional)
  if (phone !== undefined && phone !== null && phone !== '') {
    if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim().replace(/[\s-]/g, ''))) {
      errors.push({ field: 'phone', message: 'Phone number must contain 10 to 15 digits.' });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  // Normalize inputs
  req.body.name = name.trim();
  req.body.email = email.trim().toLowerCase();
  if (phone && typeof phone === 'string') {
    req.body.phone = phone.trim().replace(/[\s-]/g, '');
  }

  next();
}

/**
 * Validates the login request body.
 */
function validateLogin(req, res, next) {
  const { email, password, expectedRole } = req.body || {};
  const errors = [];

  if (!email || typeof email !== 'string' || email.trim().length === 0) {
    errors.push({ field: 'email', message: 'Email is required.' });
  } else if (!EMAIL_REGEX.test(email.trim())) {
    errors.push({ field: 'email', message: 'A valid email address is required.' });
  }

  if (!password || typeof password !== 'string' || password.length === 0) {
    errors.push({ field: 'password', message: 'Password is required.' });
  }

  if (expectedRole !== undefined && expectedRole !== null && expectedRole !== '') {
    if (typeof expectedRole !== 'string' || !VALID_LOGIN_ROLES.has(expectedRole.trim().toLowerCase())) {
      errors.push({
        field: 'expectedRole',
        message: 'Selected login role must be citizen, officer, department_head, or admin.',
      });
    }
  }

  if (errors.length > 0) {
    return sendValidationError(res, errors);
  }

  req.body.email = email.trim().toLowerCase();
  if (typeof expectedRole === 'string' && expectedRole.trim().length > 0) {
    req.body.expectedRole = expectedRole.trim().toLowerCase();
  } else {
    delete req.body.expectedRole;
  }
  next();
}

/**
 * Validates the refresh token request body or authorization header.
 */
function validateRefresh(req, res, next) {
  let refreshToken = req.body?.refreshToken;

  // Fallback to checking Authorization header if refreshToken not in body
  if (!refreshToken && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    refreshToken = req.headers.authorization.split(' ')[1];
  }

  if (!refreshToken || typeof refreshToken !== 'string' || refreshToken.trim().length === 0) {
    return sendValidationError(res, [
      { field: 'refreshToken', message: 'Refresh token is required.' },
    ]);
  }

  req.body.refreshToken = refreshToken.trim();
  next();
}

module.exports = {
  validateRegister,
  validateLogin,
  validateRefresh,
  EMAIL_REGEX,
  PHONE_REGEX,
};
