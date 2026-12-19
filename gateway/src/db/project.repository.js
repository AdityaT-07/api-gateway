// =============================================================================
// db/project.repository.js — SQL Data Access for Projects
// =============================================================================
//
// WHAT: Encapsulates all raw parameterized SQL queries for the `projects` table.
//
// WHY:  Keeps SQL isolated from HTTP controllers and business logic.
//       Always uses parameterized placeholders ($1, $2, ...) to prevent
//       SQL injection.
// =============================================================================

const { query } = require('./pool');

/**
 * Inserts a new project belonging to a user.
 */
async function createProject({ userId, name, description, targetUrl }) {
  const result = await query(
    `
      INSERT INTO projects (user_id, name, description, target_url)
      VALUES ($1, $2, $3, $4)
      RETURNING id, user_id, name, description, target_url, created_at, updated_at
    `,
    [userId, name, description ?? null, targetUrl ?? null]
  );
  return result.rows[0];
}

/**
 * Lists all projects belonging to a user, newest first.
 */
async function listProjectsByUser(userId) {
  const result = await query(
    `
      SELECT id, user_id, name, description, target_url, created_at, updated_at
      FROM projects
      WHERE user_id = $1
      ORDER BY created_at DESC, id DESC
    `,
    [userId]
  );
  return result.rows;
}

/**
 * Finds a single project by its primary key.
 */
async function findProjectById(projectId) {
  const result = await query(
    `
      SELECT id, user_id, name, description, target_url, created_at, updated_at
      FROM projects
      WHERE id = $1
    `,
    [projectId]
  );
  return result.rows[0] || null;
}

module.exports = {
  createProject,
  listProjectsByUser,
  findProjectById
};
