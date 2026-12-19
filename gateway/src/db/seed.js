// =============================================================================
// db/seed.js — Temporary Phase 2 Development User Seed
// =============================================================================
//
// WHAT: Ensures a single development user exists in `users` so projects can be
//       created before signup/login/JWT authentication is implemented.
//
// WHY:  Every row in `projects` requires a valid `user_id` foreign key.
//       Instead of dropping the FK constraint (which would compromise schema
//       integrity), we seed a non-loginable dev user explicitly.
//
// SECURITY:
//   - The placeholder `password_hash` starts with '!' and is NOT a bcrypt hash,
//     so it can never be matched by a password login check later.
//   - Refuses to run when NODE_ENV === 'production'.
// =============================================================================

const { config } = require('../config/env');
const { query, closePool } = require('./pool');

const DISABLED_PASSWORD_PLACEHOLDER = '!DISABLED_NO_LOGIN_PHASE_2!';

async function ensureDevUser() {
  if (config.nodeEnv === 'production') {
    throw new Error('Development user seed is disabled in production.');
  }

  // Idempotent insert: creates dev user if missing, otherwise returns existing row
  const insertResult = await query(
    `
      INSERT INTO users (email, password_hash, name)
      VALUES ($1, $2, $3)
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email, name, created_at, updated_at
    `,
    [config.devUserEmail, DISABLED_PASSWORD_PLACEHOLDER, config.devUserName]
  );

  if (insertResult.rows.length > 0) {
    return insertResult.rows[0];
  }

  const selectResult = await query(
    `
      SELECT id, email, name, created_at, updated_at
      FROM users
      WHERE email = $1
    `,
    [config.devUserEmail]
  );

  return selectResult.rows[0];
}

if (require.main === module) {
  ensureDevUser()
    .then((user) => {
      console.log(`[SEED] Ready dev user id=${user.id} email=${user.email}`);
    })
    .catch((err) => {
      console.error(`[SEED ERROR] ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}

module.exports = {
  ensureDevUser,
  DISABLED_PASSWORD_PLACEHOLDER
};
