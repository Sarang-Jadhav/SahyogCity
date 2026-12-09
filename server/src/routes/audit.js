/**
 * SahyogCity Backend — Platform Audit & Activity Routes
 *
 * Mounted at /api/v1/audit and /api/v1/audit/logs.
 * Accessible by Administrators (city-wide) and Department Heads (department-scoped).
 * Officers and Citizens are strictly forbidden (403).
 */

'use strict';

const express = require('express');
const auditController = require('../controllers/auditController');
const { authenticate } = require('../middleware/auth');
const { requireDepartmentHead } = require('../middleware/rbac');

const router = express.Router();

// Protected: Admins & Department Heads only
router.use(authenticate, requireDepartmentHead);

// GET /api/v1/audit/summary
router.get('/summary', auditController.getAuditSummary);

// GET /api/v1/audit/events/:compoundId
router.get('/events/:compoundId', auditController.getAuditEventDetail);

// GET /api/v1/audit/logs
router.get('/logs', auditController.getAuditLogs);

// GET /api/v1/audit (root listing)
router.get('/', auditController.getAuditLogs);

module.exports = router;
