/**
 * SahyogCity Backend — SLA Rules Controller
 *
 * Handles HTTP request/response lifecycles for SLA rule endpoints:
 * - GET    /api/v1/sla-rules       (List SLA rules with filters)
 * - GET    /api/v1/sla-rules/:id   (SLA rule details)
 * - POST   /api/v1/sla-rules       (Admin create SLA rule)
 * - PATCH  /api/v1/sla-rules/:id   (Admin update SLA rule)
 */

'use strict';

const slaService = require('../services/slaService');

async function listSlaRules(req, res) {
  const { category_id, priority, is_active, search } = req.query;

  const slaRules = await slaService.listSlaRules({
    categoryId: category_id,
    priority,
    isActive: is_active,
    search,
  });

  res.status(200).json({
    status: 'success',
    data: {
      sla_rules: slaRules,
    },
  });
}

async function getSlaRuleById(req, res) {
  const { id } = req.params;
  const slaRule = await slaService.getSlaRuleById(id);

  res.status(200).json({
    status: 'success',
    data: {
      sla_rule: slaRule,
    },
  });
}

async function createSlaRule(req, res) {
  const {
    category_id,
    priority,
    resolution_time_hours,
    warning_threshold_hours,
    escalation_hours,
    is_active,
  } = req.body;

  const createdSlaRule = await slaService.createSlaRule({
    categoryId: category_id,
    priority,
    resolutionTimeHours: resolution_time_hours,
    warningThresholdHours: warning_threshold_hours,
    escalationHours: escalation_hours,
    isActive: is_active,
  });

  res.status(201).json({
    status: 'success',
    message: 'SLA rule created successfully.',
    data: {
      sla_rule: createdSlaRule,
    },
  });
}

async function updateSlaRule(req, res) {
  const { id } = req.params;

  const updatedSlaRule = await slaService.updateSlaRule(id, req.body);

  res.status(200).json({
    status: 'success',
    message: 'SLA rule updated successfully.',
    data: {
      sla_rule: updatedSlaRule,
    },
  });
}

module.exports = {
  listSlaRules,
  getSlaRuleById,
  createSlaRule,
  updateSlaRule,
};
