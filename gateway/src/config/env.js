// =============================================================================
// config/env.js — Environment Configuration Loader
// =============================================================================
//
// WHAT: Loads `.env` (if present) using Node's built-in `process.loadEnvFile`
//       and exports typed, centralized configuration for the gateway.
//
// WHY:  Centralizing env var access prevents hardcoded values, avoids scattering
//       `process.env.*` checks across files, and keeps dependencies minimal
//       (no `dotenv` package required on Node 20.12+/22+/24+).
//
// HOW:  Checks `gateway/.env` first, then `<project-root>/.env`. Existing
//       process.env values (set by the shell or test runner) always take
//       precedence because `process.loadEnvFile` does not overwrite them.
//       Missing `.env` files are ignored cleanly.
// =============================================================================

const fs = require('fs');
const path = require('path');

function loadEnvIfPresent(envPath) {
  if (!fs.existsSync(envPath)) {
    return;
  }

  // Available natively in Node.js >= 20.12.0 (this project uses v24+)
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

// Search gateway/.env first, then repository root .env
const GATEWAY_ENV_PATH = path.resolve(__dirname, '../../.env');
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');

loadEnvIfPresent(GATEWAY_ENV_PATH);
loadEnvIfPresent(ROOT_ENV_PATH);

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePositiveInt(process.env.PORT, 5000),
  targetApiUrl: process.env.TARGET_API_URL || 'http://localhost:6000',
  proxyTimeoutMs: parsePositiveInt(process.env.PROXY_TIMEOUT_MS, 5000),

  // PostgreSQL connection config (no hardcoded credentials or defaults for secrets)
  databaseUrl: process.env.DATABASE_URL || '',
  dbPoolMax: parsePositiveInt(process.env.DB_POOL_MAX, 10),
  dbIdleTimeoutMs: parsePositiveInt(process.env.DB_IDLE_TIMEOUT_MS, 30000),
  dbConnectionTimeoutMs: parsePositiveInt(process.env.DB_CONNECTION_TIMEOUT_MS, 5000),

  // Temporary Phase 2 dev user (management endpoints are disabled in production)
  devUserEmail: (process.env.DEV_USER_EMAIL || 'dev@local.invalid').trim().toLowerCase(),
  devUserName: (process.env.DEV_USER_NAME || 'Local Developer').trim()
};

function requireDatabaseUrl() {
  if (!config.databaseUrl) {
    const err = new Error(
      'DATABASE_URL environment variable is not set. Copy .env.example to .env and configure DATABASE_URL.'
    );
    err.code = 'MISSING_DATABASE_URL';
    throw err;
  }
  return config.databaseUrl;
}

module.exports = {
  config,
  requireDatabaseUrl
};
