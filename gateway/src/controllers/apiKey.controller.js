// =============================================================================
// controllers/apiKey.controller.js — HTTP Handlers for API Key Management
// =============================================================================

const apiKeyService = require('../services/apiKey.service');

function parsePositiveIntId(rawId, label) {
  if (!/^\d+$/.test(rawId)) {
    const err = new Error(`${label} must be a positive integer`);
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }
  const value = Number.parseInt(rawId, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    const err = new Error(`${label} must be a positive integer`);
    err.statusCode = 400;
    err.code = 'INVALID_ID';
    throw err;
  }
  return value;
}

async function handleCreateApiKey(req, res, next) {
  try {
    const projectId = parsePositiveIntId(req.params.projectId, 'projectId');
    const { name } = req.body || {};
    const created = await apiKeyService.createApiKey({ projectId, name });
    return res.status(201).json({ data: created });
  } catch (err) {
    return next(err);
  }
}

async function handleListApiKeys(req, res, next) {
  try {
    const projectId = parsePositiveIntId(req.params.projectId, 'projectId');
    const keys = await apiKeyService.listApiKeysForProject(projectId);
    return res.status(200).json({ data: keys });
  } catch (err) {
    return next(err);
  }
}

async function handleRevokeApiKey(req, res, next) {
  try {
    const keyId = parsePositiveIntId(req.params.keyId, 'keyId');
    const revoked = await apiKeyService.revokeApiKey(keyId);
    return res.status(200).json({ data: revoked });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  handleCreateApiKey,
  handleListApiKeys,
  handleRevokeApiKey
};
