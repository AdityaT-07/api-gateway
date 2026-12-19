// =============================================================================
// proxy.service.js — HTTP Forwarding Engine
// =============================================================================
//
// WHAT: This service handles network communication between the API Gateway
//       and the target backend API (Demo API).
//
// WHY:  Separating forwarding logic into a service layer isolates HTTP client mechanics,
//       timeout management, and connection error handling from route/controller logic.
//
// HOW:  1. Uses Node.js's built-in 'http' (and 'https') module.
//       2. Strips hop-by-hop headers (Host, Connection, Transfer-Encoding).
//       3. Sets socket timeout to trigger 504 Gateway Timeout if backend stalls.
//       4. Detects connection failures (ECONNREFUSED) to return 502 Bad Gateway.
//       5. Preserves status code and response payload from the backend.
//
// ARCHITECTURAL DECISION & INTERVIEW TALKING POINT:
//   Q: Why use Node's built-in 'http' module instead of global 'fetch'?
//   A: Node 18+ global 'fetch' adheres strictly to the WHATWG Fetch Specification.
//      Port 6000 is classified as a "restricted / bad port" in the Fetch spec (it is
//      historically reserved for X11 Window System to prevent cross-protocol attacks).
//      Calling fetch('http://localhost:6000') throws "TypeError: fetch failed (cause: bad port)".
//      Node's core 'http' module is a backend-to-backend networking client that does not
//      enforce browser-specific port bans, making it the ideal zero-dependency choice.
// =============================================================================

const http = require('http');
const https = require('https');
const { URL } = require('url');
const { config } = require('../config/env');

// Target backend URL: Configurable via environment variable
const TARGET_API_URL = config.targetApiUrl;

// Maximum time to wait for target API to respond before returning 504 (in ms)
const DEFAULT_TIMEOUT_MS = config.proxyTimeoutMs;

/**
 * Hop-by-hop headers that must NOT be forwarded from client to target.
 * Also strips gateway credentials (`x-api-key`) so upstream targets never
 * receive client API keys.
 */
const STRIPPED_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'x-api-key'
]);

/**
 * Filter client headers before sending to target API.
 */
function sanitizeHeaders(headers) {
  const cleanHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!STRIPPED_HEADERS.has(key.toLowerCase()) && value !== undefined) {
      cleanHeaders[key] = value;
    }
  }
  return cleanHeaders;
}

/**
 * Forwards an HTTP request to the target backend API using Node's http/https module.
 *
 * @param {Object} options
 * @param {string} options.method - HTTP method (GET, POST, etc.)
 * @param {string} options.path - Request path with query string (req.originalUrl)
 * @param {Object} options.headers - Incoming request headers
 * @param {any} options.body - Incoming request body
 * @param {string} [options.targetUrl] - Optional per-project target API base URL
 * @returns {Promise<{ status: number, headers: Object, data: any }>} Target API response
 */
function forwardRequest({ method, path, headers, body, targetUrl: overrideTargetUrl }) {
  return new Promise((resolve, reject) => {
    const baseUrl = (overrideTargetUrl || TARGET_API_URL).replace(/\/+$/, '');
    const targetUrl = new URL(`${baseUrl}${path}`);
    const client = targetUrl.protocol === 'https:' ? https : http;

    const forwardHeaders = sanitizeHeaders(headers);

    let serializedBody = null;
    if (['POST', 'PUT', 'PATCH'].includes(method.toUpperCase()) && body && Object.keys(body).length > 0) {
      serializedBody = JSON.stringify(body);
      forwardHeaders['content-type'] = 'application/json';
      forwardHeaders['content-length'] = Buffer.byteLength(serializedBody);
    }

    const requestOptions = {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method: method.toUpperCase(),
      headers: forwardHeaders,
      timeout: DEFAULT_TIMEOUT_MS
    };

    const targetReq = client.request(requestOptions, (targetRes) => {
      const chunks = [];

      targetRes.on('data', (chunk) => {
        chunks.push(chunk);
      });

      targetRes.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf-8');
        const contentType = targetRes.headers['content-type'] || '';
        let parsedData = rawBody;

        if (contentType.includes('application/json') && rawBody.length > 0) {
          try {
            parsedData = JSON.parse(rawBody);
          } catch {
            // Keep as string if JSON parsing fails
            parsedData = rawBody;
          }
        }

        resolve({
          status: targetRes.statusCode,
          headers: targetRes.headers,
          data: parsedData
        });
      });
    });

    // Handle network timeout
    targetReq.on('timeout', () => {
      targetReq.destroy();
      const timeoutError = new Error(`Target API timed out after ${DEFAULT_TIMEOUT_MS}ms`);
      timeoutError.statusCode = 504;
      timeoutError.code = 'GATEWAY_TIMEOUT';
      reject(timeoutError);
    });

    // Handle connection failures and network errors
    targetReq.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') {
        const connError = new Error(`Target API unavailable: Connection refused at ${baseUrl}`);
        connError.statusCode = 502;
        connError.code = 'BAD_GATEWAY';
        return reject(connError);
      }

      const networkError = new Error(`Failed to forward request to target API: ${err.message}`);
      networkError.statusCode = 502;
      networkError.code = 'BAD_GATEWAY';
      reject(networkError);
    });

    // Write body if applicable
    if (serializedBody) {
      targetReq.write(serializedBody);
    }

    targetReq.end();
  });
}

module.exports = {
  forwardRequest,
  TARGET_API_URL,
  DEFAULT_TIMEOUT_MS
};
