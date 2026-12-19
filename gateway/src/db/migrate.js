// =============================================================================
// db/migrate.js — Reproducible SQL Migration Runner
// =============================================================================
//
// WHAT: Applies ordered `.sql` migration files from `database/migrations/`
//       exactly once, recording each applied filename in `schema_migrations`.
//
// WHY:  Manual table edits in pgAdmin drift between machines. Committing SQL
//       migration files and tracking applied versions lets any developer rebuild
//       the exact schema reproducibly from an empty PostgreSQL database.
//
// HOW:  1. Ensures `schema_migrations` tracking table exists.
//       2. Lists `*.sql` files in `database/migrations/` sorted lexicographically.
//       3. Skips files already recorded in `schema_migrations`.
//       4. Wraps each pending migration + its tracking INSERT in a single
//          transaction (BEGIN / COMMIT, or ROLLBACK on error) so partial
//          migrations never leave the database half-updated.
//
// USAGE:
//   cd gateway && npm run migrate
// =============================================================================

const fs = require('fs');
const path = require('path');
const { getPool, closePool } = require('./pool');

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../database/migrations');

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );
  `);
}

/**
 * Runs all pending SQL migrations. Exported so integration tests can invoke it.
 *
 * @returns {Promise<string[]>} List of filenames newly applied during this run
 */
async function runMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const pool = getPool();
  const client = await pool.connect();
  const appliedNow = [];

  try {
    await ensureMigrationsTable(client);

    const existingResult = await client.query(
      'SELECT filename FROM schema_migrations ORDER BY filename ASC'
    );
    const appliedSet = new Set(existingResult.rows.map((row) => row.filename));

    for (const filename of files) {
      if (appliedSet.has(filename)) {
        continue;
      }

      const fullPath = path.join(MIGRATIONS_DIR, filename);
      const sql = fs.readFileSync(fullPath, 'utf8');

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [filename]
        );
        await client.query('COMMIT');
        appliedNow.push(filename);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed (${filename}): ${err.message}`, { cause: err });
      }
    }

    return appliedNow;
  } finally {
    client.release();
  }
}

// Allow running directly via `node src/db/migrate.js` or `npm run migrate`
if (require.main === module) {
  runMigrations()
    .then((applied) => {
      if (applied.length === 0) {
        console.log('[MIGRATE] Database schema is already up to date.');
      } else {
        console.log(`[MIGRATE] Applied ${applied.length} migration(s): ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error(`[MIGRATE ERROR] ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}

module.exports = {
  runMigrations,
  MIGRATIONS_DIR
};
