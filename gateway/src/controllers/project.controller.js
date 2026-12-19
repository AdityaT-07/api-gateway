// =============================================================================
// controllers/project.controller.js — HTTP Handlers for /api/projects
// =============================================================================

const projectService = require('../services/project.service');

async function handleCreateProject(req, res, next) {
  try {
    const { name, description, targetUrl } = req.body || {};
    const project = await projectService.createProject({ name, description, targetUrl });
    return res.status(201).json({ data: project });
  } catch (err) {
    return next(err);
  }
}

async function handleListProjects(req, res, next) {
  try {
    const projects = await projectService.listProjects();
    return res.status(200).json({ data: projects });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  handleCreateProject,
  handleListProjects
};
