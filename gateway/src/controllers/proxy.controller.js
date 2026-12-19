// =============================================================================
// proxy.controller.js — Proxy Request Handler
// =============================================================================
//
// WHAT: Controller handling the routing of requests to the proxy service.
//
// WHY:  Separates request/response HTTP semantics (Express req and res)
//       from network communication details (the fetch call in proxy.service.js).
//
// HOW:  1. Extracts the method, originalUrl, headers, and body from req.
//       2. Invokes proxyService.forwardRequest().
//       3. Receives the target API's status code and data.
//       4. Returns the response to the client with the SAME status code and body
//          that the target returned (preserving 200, 201, 400, 404, etc.).
//       5. If the target API is unreachable (502) or times out (504), returns
//          a structured JSON error matching AGENTS.md conventions.
//
// INTERVIEW:
//   Q: Why shouldn't an API gateway always return 200 if it successfully reached the target?
//   A: Because the client needs to know whether their business request succeeded or failed.
//      If the client requested an invalid product ID and the backend responded with 404,
//      returning 200 would mislead the client into thinking the resource was found.
//      The gateway must transparently propagate the target's HTTP status code.
// =============================================================================

const proxyService = require('../services/proxy.service');

/**
 * Express handler for forwarding requests to the target API.
 */
async function handleProxy(req, res, next) {
  try {
    const upstreamHeaders = { ...req.headers };

    // Attach non-secret gateway context headers for authenticated traffic
    if (req.apiKey) {
      upstreamHeaders['x-gateway-project-id'] = String(req.apiKey.projectId);
      upstreamHeaders['x-gateway-key-id'] = String(req.apiKey.id);
    }

    const result = await proxyService.forwardRequest({
      method: req.method,
      path: req.originalUrl,
      headers: upstreamHeaders,
      body: req.body,
      targetUrl: req.apiKey ? req.apiKey.targetUrl : undefined
    });

    // Propagate target API's status code and body transparently
    if (typeof result.data === 'object' && result.data !== null) {
      return res.status(result.status).json(result.data);
    }
    return res.status(result.status).send(result.data);
  } catch (error) {
    // If the error was caught and formatted by the service (502 Bad Gateway / 504 Timeout)
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        error: true,
        message: error.message,
        code: error.code || 'GATEWAY_ERROR'
      });
    }

    // Pass unexpected internal errors to the global error handler
    next(error);
  }
}

module.exports = {
  handleProxy
};
