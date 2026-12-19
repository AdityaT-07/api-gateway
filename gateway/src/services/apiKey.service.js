// =============================================================================
// services/apiKey.service.js — API Key Generation, Hashing, Validation & Revocation
// =============================================================================
//
// WHAT: Implements the full secure API-key lifecycle using Node's built-in
//       `crypto` module (no external crypto dependencies, no custom algorithms).
//
// KEY FORMAT:
//   ak_live_<64 lowercase hex chars>  (32 bytes = 256 bits of CSPRNG entropy)
//   Public prefix stored in DB/logs:  ak_live_<first 8 hex chars> (16 chars)
//
// WHY SHA-256 (NOT bcrypt) FOR API KEYS:
//   - Passwords are low-entropy (human-chosen) → require slow, salted bcrypt/argon2.
//   - API keys are high-entropy (256 bits random) → brute force is infeasible.
//   - SHA-256 is fast (runs on every gateway request) and deterministic (enables
//     indexed O(log N) lookup by `key_hash` in PostgreSQL).
//
// SECURITY:
//   - Uses `crypto.randomBytes(32)` — NEVER `Math.random()`.
//   - Plaintext key is returned ONLY once from `createApiKey()`.
//   - Never logs plaintext keys or full hashes.
// =============================================================================

const crypto = require('crypto');
const projectRepo = require('../db/project.repository');
const apiKeyRepo = require('../db/apiKey.repository');

const KEY_NAMESPACE = 'ak_live_';
const RANDOM_BYTE_LENGTH = 32; // 256 bits of entropy
const PUBLIC_PREFIX_RANDOM_CHARS = 8;
const EXPECTED_KEY_PATTERN = /^ak_live_[0-9a-f]{64}$/;

function createAppError(message, statusCode, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

/**
 * Generates a cryptographically secure API key, its non-secret public prefix,
 * and its SHA-256 hex digest. Pure function (easy to unit test without DB).
 */
function generateApiKeyMaterial() {
  const randomHex = crypto.randomBytes(RANDOM_BYTE_LENGTH).toString('hex');
  const rawKey = `${KEY_NAMESPACE}${randomHex}`;
  const keyPrefix = `${KEY_NAMESPACE}${randomHex.slice(0, PUBLIC_PREFIX_RANDOM_CHARS)}`;
  const keyHash = hashApiKey(rawKey);

  return { rawKey, keyPrefix, keyHash };
}

/**
 * Computes the lowercase SHA-256 hex digest of an API key.
 */
function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

/**
 * Constant-time comparison of two 64-character hex SHA-256 digests.
 */
function hashesMatchTimingSafe(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== 32 || bufB.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Creates a new API key scoped to an existing project.
 * Returns the plaintext key ONCE alongside non-secret metadata.
 */
async function createApiKey({ projectId, name }) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw createAppError('API key name is required', 400, 'INVALID_KEY_NAME');
  }

  const cleanName = name.trim();
  if (cleanName.length > 255) {
    throw createAppError('API key name must be 255 characters or fewer', 400, 'INVALID_KEY_NAME');
  }

  const project = await projectRepo.findProjectById(projectId);
  if (!project) {
    throw createAppError(`Project with id ${projectId} not found`, 404, 'PROJECT_NOT_FOUND');
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKeyMaterial();

  const stored = await apiKeyRepo.insertApiKey({
    projectId: project.id,
    name: cleanName,
    keyPrefix,
    keyHash
  });

  // Plaintext key is returned ONLY here and is never stored or retrievable again.
  return {
    ...stored,
    api_key: rawKey,
    warning: 'Save this API key now. For security reasons, it will not be shown again.'
  };
}

/**
 * Lists non-secret metadata for all API keys belonging to a project.
 */
async function listApiKeysForProject(projectId) {
  const project = await projectRepo.findProjectById(projectId);
  if (!project) {
    throw createAppError(`Project with id ${projectId} not found`, 404, 'PROJECT_NOT_FOUND');
  }

  return apiKeyRepo.listKeysByProject(project.id);
}

/**
 * Soft-revokes an API key (sets revoked_at = NOW()).
 * Keeps the record intact for audit history.
 */
async function revokeApiKey(keyId) {
  const existing = await apiKeyRepo.findKeyById(keyId);
  if (!existing) {
    throw createAppError(`API key with id ${keyId} not found`, 404, 'API_KEY_NOT_FOUND');
  }

  if (existing.revoked_at !== null) {
    throw createAppError(`API key with id ${keyId} is already revoked`, 409, 'API_KEY_ALREADY_REVOKED');
  }

  return apiKeyRepo.revokeKeyById(keyId);
}

/**
 * Validates an incoming `X-API-Key` header value against PostgreSQL.
 *
 * Returns `{ valid: true, keyContext }` when active, or
 * `{ valid: false, statusCode: 401, code, message }` when rejected.
 *
 * Never includes the raw key or its hash in any returned object or message.
 */
async function validateApiKey(rawKey) {
  if (typeof rawKey !== 'string' || rawKey.trim().length === 0) {
    return {
      valid: false,
      statusCode: 401,
      code: 'API_KEY_MISSING',
      message: 'API key is required in the X-API-Key header'
    };
  }

  const trimmedKey = rawKey.trim();

  // Reject obviously malformed keys before hitting PostgreSQL
  if (!EXPECTED_KEY_PATTERN.test(trimmedKey)) {
    return {
      valid: false,
      statusCode: 401,
      code: 'API_KEY_INVALID',
      message: 'Invalid API key'
    };
  }

  const candidateHash = hashApiKey(trimmedKey);
  const record = await apiKeyRepo.findByHashForValidation(candidateHash);

  if (!record || !hashesMatchTimingSafe(candidateHash, record.key_hash)) {
    return {
      valid: false,
      statusCode: 401,
      code: 'API_KEY_INVALID',
      message: 'Invalid API key'
    };
  }

  if (record.revoked_at !== null) {
    return {
      valid: false,
      statusCode: 401,
      code: 'API_KEY_REVOKED',
      message: 'API key has been revoked'
    };
  }

  // Record usage timestamp without blocking or failing the proxied request
  apiKeyRepo.updateLastUsedAt(record.id).catch((err) => {
    console.error(`[API KEY] Failed to update last_used_at for key id=${record.id}: ${err.code || 'DB_ERROR'}`);
  });

  // FUTURE: Phase 3/4 will add Redis caching here for O(1) lookups and rate limiting.
  return {
    valid: true,
    keyContext: {
      id: record.id,
      projectId: record.project_id,
      projectName: record.project_name,
      targetUrl: record.project_target_url || null,
      keyPrefix: record.key_prefix,
      name: record.name
    }
  };
}

module.exports = {
  KEY_NAMESPACE,
  RANDOM_BYTE_LENGTH,
  EXPECTED_KEY_PATTERN,
  generateApiKeyMaterial,
  hashApiKey,
  hashesMatchTimingSafe,
  createApiKey,
  listApiKeysForProject,
  revokeApiKey,
  validateApiKey
};
