// =============================================================================
// services/project.service.js — Project Business Logic
// =============================================================================
//
// WHAT: Validates inputs and coordinates project creation/listing.
//
// TEMPORARY PHASE 2 BEHAVIOR:
//   Because user signup/login/JWT auth are not yet implemented, projects are
//   scoped to the seeded development user (`ensureDevUser()`). When JWT auth is
//   added in the backend phase, controllers will pass `req.user.id` instead.
// =============================================================================

const projectRepo = require('../db/project.repository');
const { ensureDevUser } = require('../db/seed');

function createAppError(message, statusCode, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function validateTargetUrl(targetUrl) {
  if (targetUrl === undefined || targetUrl === null || targetUrl === '') {
    return null;
  }

  if (typeof targetUrl !== 'string') {
    throw createAppError('targetUrl must be a string', 400, 'INVALID_TARGET_URL');
  }

  const trimmed = targetUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createAppError('targetUrl must be a valid HTTP or HTTPS URL', 400, 'INVALID_TARGET_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw createAppError('targetUrl must use http:// or https:// protocol', 400, 'INVALID_TARGET_URL');
  }

  return trimmed.replace(/\/+$/, '');
}

async function createProject({ name, description, targetUrl }) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw createAppError('Project name is required', 400, 'INVALID_PROJECT_NAME');
  }

  const cleanName = name.trim();
  if (cleanName.length > 255) {
    throw createAppError('Project name must be 255 characters or fewer', 400, 'INVALID_PROJECT_NAME');
  }

  if (description !== undefined && description !== null && typeof description !== 'string') {
    throw createAppError('Project description must be a string', 400, 'INVALID_PROJECT_DESCRIPTION');
  }

  const cleanTargetUrl = validateTargetUrl(targetUrl);
  const devUser = await ensureDevUser();

  return projectRepo.createProject({
    userId: devUser.id,
    name: cleanName,
    description: description ? description.trim() : null,
    targetUrl: cleanTargetUrl
  });
}

async function listProjects() {
  const devUser = await ensureDevUser();
  return projectRepo.listProjectsByUser(devUser.id);
}

async function getProjectById(projectId) {
  return projectRepo.findProjectById(projectId);
}

module.exports = {
  createProject,
  listProjects,
  getProjectById,
  validateTargetUrl
};
