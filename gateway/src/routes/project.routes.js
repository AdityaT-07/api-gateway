// =============================================================================
// routes/project.routes.js — Temporary Phase 2 Project & Key Routes
// =============================================================================
//
// Mounted at `/api/projects` BEFORE proxy routes so requests are handled
// locally against PostgreSQL instead of forwarded to the Demo API.
//
// Routes:
//   POST /api/projects                 -> Create a project
//   GET  /api/projects                 -> List projects
//   POST /api/projects/:projectId/keys -> Generate a new API key (shown once)
//   GET  /api/projects/:projectId/keys -> List non-secret API key metadata
// =============================================================================

const express = require('express');
const { devOnly } = require('../middleware/devGuard.middleware');
const { handleCreateProject, handleListProjects } = require('../controllers/project.controller');
const { handleCreateApiKey, handleListApiKeys } = require('../controllers/apiKey.controller');

const router = express.Router();

router.use(devOnly);

router.post('/', handleCreateProject);
router.get('/', handleListProjects);
router.post('/:projectId/keys', handleCreateApiKey);
router.get('/:projectId/keys', handleListApiKeys);

module.exports = router;
