-- =============================================================================
-- Migration 001: Initial Schema (users, projects, api_keys)
-- =============================================================================
-- Relationships:
--   users (1) ──── (N) projects (1) ──── (N) api_keys
--
-- Design notes:
--   - Uses TIMESTAMPTZ so timestamps are timezone-aware (stored as UTC).
--   - Every table has id, created_at, updated_at per AGENTS.md standards.
--   - Plaintext API keys are NEVER stored; key_hash enforces a 64-char
--     lowercase SHA-256 hex digest via a CHECK constraint.
--   - Revocation uses nullable revoked_at (soft revocation) instead of DELETE
--     so audit history and future analytics references remain intact.
-- =============================================================================

-- Trigger helper to automatically keep updated_at current on every UPDATE
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. users
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  name          VARCHAR(255),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT users_email_not_empty CHECK (char_length(trim(email)) > 0)
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. projects
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(255) NOT NULL,
  description TEXT,
  target_url  VARCHAR(500),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT projects_name_not_empty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT projects_user_name_unique UNIQUE (user_id, name),
  CONSTRAINT projects_target_url_scheme CHECK (
    target_url IS NULL OR target_url ~* '^https?://'
  )
);

-- Foreign key lookup index: list projects belonging to a user
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);

CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON projects
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. api_keys
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS api_keys (
  id           SERIAL PRIMARY KEY,
  project_id   INTEGER      NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name         VARCHAR(255) NOT NULL,
  key_prefix   VARCHAR(32)  NOT NULL,
  key_hash     CHAR(64)     NOT NULL UNIQUE,
  revoked_at   TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT api_keys_name_not_empty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT api_keys_prefix_not_empty CHECK (char_length(trim(key_prefix)) > 0),
  CONSTRAINT api_keys_hash_sha256_hex CHECK (key_hash ~ '^[0-9a-f]{64}$')
);

-- Foreign key lookup index: list API keys belonging to a project
CREATE INDEX IF NOT EXISTS idx_api_keys_project_id ON api_keys(project_id);

-- Note: key_hash already has a UNIQUE constraint, which automatically creates
-- a B-tree index in PostgreSQL for O(log N) exact lookups during validation.

CREATE TRIGGER trg_api_keys_updated_at
  BEFORE UPDATE ON api_keys
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
