// =============================================================================
// routes/apiKey.routes.js — Temporary Phase 2 API Key Revocation Route
// =============================================================================
//
// Mounted at `/api/keys` BEFORE proxy routes so revocation is handled locally.
//
// Routes:
//   POST /api/keys/:keyId/revoke -> Soft-revoke an API key (sets revoked_at)
// =============================================================================

const express = require('express');
const { devOnly } = require('../middleware/devGuard.middleware');
const { handleRevokeApiKey } = require('../controllers/apiKey.controller');

const router = express.Router();

router.use(devOnly);

router.post('/:keyId/revoke', handleRevokeApiKey);

module.exports = router;
