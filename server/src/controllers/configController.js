/**
 * SahyogCity Backend — Platform Configuration Controller
 *
 * Exposes administrative inspection of application & infrastructure settings.
 */

'use strict';

const platformConfigService = require('../services/platformConfigService');
const { validateConfigQuery } = require('../validators/configValidator');

/**
 * GET /api/v1/config (and /api/v1/admin/config)
 * Retrieve categorized platform configuration.
 */
function getConfig(req, res) {
  const validation = validateConfigQuery(req.query);
  if (!validation.isValid) {
    return res.status(400).json({
      status: 'error',
      error: 'VALIDATION_ERROR',
      message: validation.error,
    });
  }

  const result = platformConfigService.getPlatformConfiguration(validation.sanitized.category);
  return res.status(200).json(result);
}

module.exports = {
  getConfig,
};
