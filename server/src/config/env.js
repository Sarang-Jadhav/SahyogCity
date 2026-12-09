/**
 * SahyogCity Backend — Idempotent Environment Loader
 *
 * Loads environment variables before any configuration module reads process.env.
 *
 * Precedence (highest to lowest):
 * 1. Existing process.env variables (Docker Compose, shell, CI/CD) — never overridden
 * 2. Service-specific server/.env (for standalone host backend execution)
 * 3. Repository-root .env (shared stack configuration)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

let envLoaded = false;

function loadEnv() {
  if (envLoaded) {
    return;
  }
  envLoaded = true;

  const candidatePaths = [
    path.resolve(__dirname, '../../.env'),     // server/.env
    path.resolve(__dirname, '../../../.env'),  // <repo-root>/.env
  ];

  for (const envPath of candidatePaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false });
    }
  }
}

loadEnv();

module.exports = { loadEnv };
