// =============================================================================
// middleware/devGuard.middleware.js — Guard for Temporary Phase 2 Endpoints
// =============================================================================
//
// WHAT: Blocks unauthenticated project/key management routes when
//       NODE_ENV === 'production'.
//
// WHY:  User signup/login/JWT authentication are NOT implemented in Phase 2.
//       To prevent temporary development endpoints from accidentally being
//       exposed as fake production security, we explicitly disable them in
//       production environments.
//
// FUTURE: Remove this guard when the Backend API adds JWT auth middleware.
// =============================================================================

const { config } = require('../config/env');

function devOnly(req, res, next) {
  if (config.nodeEnv === 'production') {
    return res.status(403).json({
      error: true,
      message: 'Temporary management endpoints are disabled in production until JWT auth is enabled',
      code: 'DEV_ENDPOINT_DISABLED'
    });
  }
  return next();
}

module.exports = {
  devOnly
};
