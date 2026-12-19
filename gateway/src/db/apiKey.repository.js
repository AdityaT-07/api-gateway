// =============================================================================
// db/apiKey.repository.js — SQL Data Access for API Keys
// =============================================================================
//
// WHAT: Encapsulates all raw parameterized SQL queries for the `api_keys` table.
//
// SECURITY:
//   - List and public creation queries NEVER select or return `key_hash`.
//   - Only `findByHashForValidation()` selects `key_hash`, exclusively for
//     internal constant-time verification in `apiKey.service.js`.
//   - Plaintext API keys never enter this layer.
// =============================================================================

const { query } = require('./pool');

/**
 * Stores a newly generated API key's hash and safe public prefix.
 * Returns only non-secret metadata.
 */
async function insertApiKey({ projectId, name, keyPrefix, keyHash }) {
  const result = await query(
    `
      INSERT INTO api_keys (project_id, name, key_prefix, key_hash)
      VALUES ($1, $2, $3, $4)
      RETURNING id, project_id, name, key_prefix, revoked_at, last_used_at, created_at, updated_at
    `,
    [projectId, name, keyPrefix, keyHash]
  );
  return result.rows[0];
}

/**
 * Lists non-secret API key metadata for a project.
 * Never returns `key_hash` or plaintext keys.
 */
async function listKeysByProject(projectId) {
  const result = await query(
    `
      SELECT id, project_id, name, key_prefix, revoked_at, last_used_at, created_at, updated_at
      FROM api_keys
      WHERE project_id = $1
      ORDER BY created_at DESC, id DESC
    `,
    [projectId]
  );
  return result.rows;
}

/**
 * Looks up an API key by SHA-256 hex digest along with its owning project's
 * routing config. Used strictly inside the validation service.
 */
async function findByHashForValidation(keyHash) {
  const result = await query(
    `
      SELECT
        ak.id,
        ak.project_id,
        ak.name,
        ak.key_prefix,
        ak.key_hash,
        ak.revoked_at,
        p.name AS project_name,
        p.target_url AS project_target_url
      FROM api_keys ak
      INNER JOIN projects p ON p.id = ak.project_id
      WHERE ak.key_hash = $1
    `,
    [keyHash]
  );
  return result.rows[0] || null;
}

/**
 * Finds a single key's non-secret metadata by ID.
 */
async function findKeyById(keyId) {
  const result = await query(
    `
      SELECT id, project_id, name, key_prefix, revoked_at, last_used_at, created_at, updated_at
      FROM api_keys
      WHERE id = $1
    `,
    [keyId]
  );
  return result.rows[0] || null;
}

/**
 * Soft-revokes an API key by setting `revoked_at = NOW()`.
 * Preserves the row for auditing and future analytics integrity.
 * Returns null if the key does not exist or is already revoked.
 */
async function revokeKeyById(keyId) {
  const result = await query(
    `
      UPDATE api_keys
      SET revoked_at = NOW()
      WHERE id = $1 AND revoked_at IS NULL
      RETURNING id, project_id, name, key_prefix, revoked_at, last_used_at, created_at, updated_at
    `,
    [keyId]
  );
  return result.rows[0] || null;
}

/**
 * Updates `last_used_at` timestamp after a successful authenticated request.
 */
async function updateLastUsedAt(keyId) {
  await query(
    `
      UPDATE api_keys
      SET last_used_at = NOW()
      WHERE id = $1
    `,
    [keyId]
  );
}

module.exports = {
  insertApiKey,
  listKeysByProject,
  findByHashForValidation,
  findKeyById,
  revokeKeyById,
  updateLastUsedAt
};
