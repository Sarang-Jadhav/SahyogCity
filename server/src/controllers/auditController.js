/**
 * SahyogCity Backend — Platform Audit & Activity Controller
 *
 * Handles requests for multi-source activity inspection, summary metrics, and detail lookup.
 */

'use strict';

const auditService = require('../services/auditService');
const { validateAuditQuery, validateCompoundId } = require('../validators/auditValidator');

/**
 * GET /api/v1/audit (and /api/v1/audit/logs)
 * Retrieve paginated audit logs.
 */
async function getAuditLogs(req, res) {
  const validation = validateAuditQuery(req.query);
  if (!validation.isValid) {
    return res.status(400).json({
      status: 'error',
      error: 'VALIDATION_ERROR',
      message: validation.error,
    });
  }

  const result = await auditService.getAuditLogs(validation.sanitized, req.user);
  return res.status(200).json(result);
}

/**
 * GET /api/v1/audit/summary
 * Retrieve high-level audit & activity KPIs.
 */
async function getAuditSummary(req, res) {
  const result = await auditService.getAuditSummary(req.user);
  return res.status(200).json(result);
}

/**
 * GET /api/v1/audit/events/:compoundId
 * Retrieve single event details by compound ID (<SOURCE>:<UUID>).
 */
async function getAuditEventDetail(req, res) {
  const validation = validateCompoundId(req.params.compoundId);
  if (!validation.isValid) {
    return res.status(400).json({
      status: 'error',
      error: 'VALIDATION_ERROR',
      message: validation.error,
    });
  }

  const event = await auditService.getAuditEventById(validation.source, validation.recordId, req.user);
  if (!event) {
    return res.status(404).json({
      status: 'error',
      error: 'NOT_FOUND',
      message: `Audit event "${req.params.compoundId}" not found or not accessible within your department scope.`,
    });
  }

  return res.status(200).json({
    status: 'success',
    data: event,
  });
}

module.exports = {
  getAuditLogs,
  getAuditSummary,
  getAuditEventDetail,
};
