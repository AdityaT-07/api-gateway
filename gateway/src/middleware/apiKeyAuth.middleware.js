// =============================================================================
// middleware/apiKeyAuth.middleware.js — Gateway API-Key Authentication
// =============================================================================
//
// WHAT: Extracts `X-API-Key` from incoming requests, validates it via
//       `apiKeyService.validateApiKey()`, and attaches `req.apiKey` on success.
//
// WHY:  Rejects missing, invalid, or revoked API keys BEFORE the request ever
//       reaches the upstream target API (Demo API).
//
// SECURITY:
//   - Returns 401 Unauthorized for missing, invalid, or revoked keys.
//   - Returns 503 Service Unavailable if PostgreSQL is unreachable (fail-closed
//     for authentication — we NEVER allow unauthenticated traffic through).
//   - Never logs the raw API key or key hash.
// =============================================================================

const apiKeyService = require('../services/apiKey.service');
const { isDatabaseUnavailableError } = require('../db/pool');

async function apiKeyAuth(req, res, next) {
  const headerValue = req.get('X-API-Key');

  try {
    const result = await apiKeyService.validateApiKey(headerValue);

    if (!result.valid) {
      return res.status(result.statusCode).json({
        error: true,
        message: result.message,
        code: result.code
      });
    }

    // Attach validated project/key metadata for downstream proxy & future phases
    req.apiKey = result.keyContext;
    return next();
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      console.error(`[API KEY AUTH] Database unavailable: ${err.code || 'UNKNOWN'}`);
      return res.status(503).json({
        error: true,
        message: 'Authentication service temporarily unavailable',
        code: 'DATABASE_UNAVAILABLE'
      });
    }

    console.error(`[API KEY AUTH] Unexpected validation error: ${err.code || 'INTERNAL'}`);
    return res.status(500).json({
      error: true,
      message: 'Failed to validate API key',
      code: 'AUTH_INTERNAL_ERROR'
    });
  }
}

module.exports = {
  apiKeyAuth
};
