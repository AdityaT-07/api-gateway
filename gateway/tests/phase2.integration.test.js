// =============================================================================
// tests/phase2.integration.test.js — PostgreSQL + API Key + Gateway Integration
// =============================================================================
//
// Requires DATABASE_URL configured in `.env` (or shell env) pointing to a
// running PostgreSQL database (api_gateway_platform).
//
// Tests clean up all rows they create. Also spins up a lightweight local mock
// upstream HTTP server to verify X-API-Key stripping, context headers, and
// transparent status propagation independently of Demo API port 6000.
// =============================================================================

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { config } = require('../src/config/env');
const { checkConnection, query, closePool } = require('../src/db/pool');
const { runMigrations } = require('../src/db/migrate');
const { ensureDevUser } = require('../src/db/seed');
const { hashApiKey } = require('../src/services/apiKey.service');
const app = require('../src/app');

function startHttpServer(handlerOrApp) {
  return new Promise((resolve) => {
    const server = http.createServer(handlerOrApp);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

function httpRequest(baseUrl, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const serialized = body !== undefined ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (serialized !== null) {
      reqHeaders['content-type'] = reqHeaders['content-type'] || 'application/json';
      reqHeaders['content-length'] = Buffer.byteLength(serialized);
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers: reqHeaders
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      }
    );

    req.on('error', reject);
    if (serialized !== null) {
      req.write(serialized);
    }
    req.end();
  });
}

const hasDatabaseUrl = Boolean(config.databaseUrl);

describe(
  'Phase 2 integration: PostgreSQL + API Keys + Gateway',
  { skip: !hasDatabaseUrl ? 'DATABASE_URL not set; configure .env to run DB integration tests' : false },
  () => {
    let gatewayServer;
    let gatewayUrl;
    let mockUpstreamServer;
    let mockUpstreamUrl;
    let createdProjectId = null;
    let createdKeyId = null;
    let plaintextKey = null;
    let lastUpstreamRequest = null;

    before(async () => {
      // 1. Verify PostgreSQL connectivity
      assert.equal(await checkConnection(), true);

      // 2. Run migrations (and verify idempotency)
      await runMigrations();
      const secondRun = await runMigrations();
      assert.deepEqual(secondRun, []);

      // 3. Seed dev user
      await ensureDevUser();

      // 4. Start mock upstream server to verify forwarding & header hygiene
      const upstream = await startHttpServer((req, res) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          lastUpstreamRequest = {
            method: req.method,
            url: req.url,
            headers: req.headers,
            body: Buffer.concat(chunks).toString('utf8')
          };

          if (req.url === '/health') {
            res.writeHead(200, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({ status: 'ok', service: 'mock-upstream' }));
          }

          if (req.url === '/api/echo-error') {
            res.writeHead(404, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({ error: true, message: 'Not found upstream', code: 'UPSTREAM_404' }));
          }

          res.writeHead(200, { 'content-type': 'application/json' });
          return res.end(
            JSON.stringify({
              ok: true,
              receivedMethod: req.method,
              receivedPath: req.url
            })
          );
        });
      });
      mockUpstreamServer = upstream.server;
      mockUpstreamUrl = upstream.url;

      // 5. Start gateway app on an ephemeral port
      const gw = await startHttpServer(app);
      gatewayServer = gw.server;
      gatewayUrl = gw.url;
    });

    after(async () => {
      if (createdProjectId) {
        // Relies on ON DELETE CASCADE to clean up test api_keys
        await query('DELETE FROM projects WHERE id = $1', [createdProjectId]);
      }
      if (gatewayServer) {
        await new Promise((resolve) => gatewayServer.close(resolve));
      }
      if (mockUpstreamServer) {
        await new Promise((resolve) => mockUpstreamServer.close(resolve));
      }
      await closePool();
    });

    it('enforces database constraints (unique email, FK, and SHA-256 CHECK on key_hash)', async () => {
      const devUser = await ensureDevUser();

      // Foreign key constraint: non-existent user_id must fail with 23503
      await assert.rejects(
        () => query('INSERT INTO projects (user_id, name) VALUES ($1, $2)', [999999999, 'orphan-project']),
        (err) => err.code === '23503'
      );

      // Unique constraint on users.email must fail with 23505
      await assert.rejects(
        () =>
          query('INSERT INTO users (email, password_hash) VALUES ($1, $2)', [
            devUser.email,
            '!PLACEHOLDER!'
          ]),
        (err) => err.code === '23505'
      );

      // CHECK constraint on api_keys.key_hash must reject plaintext keys (23514)
      const tempProject = await query(
        'INSERT INTO projects (user_id, name) VALUES ($1, $2) RETURNING id',
        [devUser.id, `constraint-check-${Date.now()}`]
      );
      const tempProjectId = tempProject.rows[0].id;
      try {
        await assert.rejects(
          () =>
            query(
              'INSERT INTO api_keys (project_id, name, key_prefix, key_hash) VALUES ($1, $2, $3, $4)',
              [tempProjectId, 'bad-key', 'ak_live_bad', 'plaintext_secret_key']
            ),
          (err) => err.code === '23514'
        );
      } finally {
        await query('DELETE FROM projects WHERE id = $1', [tempProjectId]);
      }
    });

    it('reports gateway readiness with PostgreSQL connected', async () => {
      const res = await httpRequest(gatewayUrl, '/gateway/health');
      assert.equal(res.status, 200);
      assert.equal(res.json.status, 'ok');
      assert.equal(res.json.database, 'connected');
    });

    it('creates and lists a project via temporary Phase 2 endpoints', async () => {
      const projectName = `integration-test-${Date.now()}`;
      const createRes = await httpRequest(gatewayUrl, '/api/projects', {
        method: 'POST',
        body: {
          name: projectName,
          description: 'Temporary integration test project',
          targetUrl: mockUpstreamUrl
        }
      });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.json.data.name, projectName);
      assert.equal(createRes.json.data.target_url, mockUpstreamUrl);
      createdProjectId = createRes.json.data.id;

      // Duplicate project name for same user -> 409 Conflict
      const dupRes = await httpRequest(gatewayUrl, '/api/projects', {
        method: 'POST',
        body: { name: projectName }
      });
      assert.equal(dupRes.status, 409);

      const listRes = await httpRequest(gatewayUrl, '/api/projects');
      assert.equal(listRes.status, 200);
      assert.ok(listRes.json.data.some((p) => p.id === createdProjectId));
    });

    it('creates an API key, returns plaintext once, and stores only the SHA-256 hash', async () => {
      const createRes = await httpRequest(gatewayUrl, `/api/projects/${createdProjectId}/keys`, {
        method: 'POST',
        body: { name: 'Integration Test Key' }
      });

      assert.equal(createRes.status, 201);
      createdKeyId = createRes.json.data.id;
      plaintextKey = createRes.json.data.api_key;

      assert.match(plaintextKey, /^ak_live_[0-9a-f]{64}$/);
      assert.equal(createRes.json.data.key_hash, undefined);
      assert.ok(createRes.json.data.warning);

      // Direct DB check: only SHA-256 hash stored, never plaintext
      const dbRow = await query('SELECT key_prefix, key_hash FROM api_keys WHERE id = $1', [createdKeyId]);
      assert.equal(dbRow.rows[0].key_hash, hashApiKey(plaintextKey));
      assert.notEqual(dbRow.rows[0].key_hash, plaintextKey);
      assert.equal(dbRow.rows[0].key_prefix.length, 16);

      // Listing keys must never return plaintext or key_hash
      const listRes = await httpRequest(gatewayUrl, `/api/projects/${createdProjectId}/keys`);
      assert.equal(listRes.status, 200);
      const listed = listRes.json.data.find((k) => k.id === createdKeyId);
      assert.ok(listed);
      assert.equal(listed.api_key, undefined);
      assert.equal(listed.key_hash, undefined);
    });

    it('rejects missing and invalid API keys with 401 before hitting upstream', async () => {
      lastUpstreamRequest = null;

      const missingRes = await httpRequest(gatewayUrl, '/api/users');
      assert.equal(missingRes.status, 401);
      assert.equal(missingRes.json.code, 'API_KEY_MISSING');
      assert.equal(lastUpstreamRequest, null);

      const invalidRes = await httpRequest(gatewayUrl, '/api/users', {
        headers: { 'X-API-Key': `ak_live_${'0'.repeat(64)}` }
      });
      assert.equal(invalidRes.status, 401);
      assert.equal(invalidRes.json.code, 'API_KEY_INVALID');
      assert.equal(lastUpstreamRequest, null);
    });

    it('forwards valid API key requests, strips X-API-Key, attaches context headers, and propagates status codes', async () => {
      const okRes = await httpRequest(gatewayUrl, '/api/users', {
        headers: { 'X-API-Key': plaintextKey }
      });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.json.ok, true);
      assert.equal(lastUpstreamRequest.url, '/api/users');
      assert.equal(lastUpstreamRequest.headers['x-api-key'], undefined);
      assert.equal(lastUpstreamRequest.headers['x-gateway-project-id'], String(createdProjectId));
      assert.equal(lastUpstreamRequest.headers['x-gateway-key-id'], String(createdKeyId));

      const errRes = await httpRequest(gatewayUrl, '/api/echo-error', {
        headers: { 'X-API-Key': plaintextKey }
      });
      assert.equal(errRes.status, 404);
      assert.equal(errRes.json.code, 'UPSTREAM_404');
    });

    it('soft-revokes an API key and rejects subsequent requests with 401 API_KEY_REVOKED', async () => {
      const revokeRes = await httpRequest(gatewayUrl, `/api/keys/${createdKeyId}/revoke`, {
        method: 'POST'
      });
      assert.equal(revokeRes.status, 200);
      assert.ok(revokeRes.json.data.revoked_at);

      // Re-revoking returns 409
      const revokeAgainRes = await httpRequest(gatewayUrl, `/api/keys/${createdKeyId}/revoke`, {
        method: 'POST'
      });
      assert.equal(revokeAgainRes.status, 409);
      assert.equal(revokeAgainRes.json.code, 'API_KEY_ALREADY_REVOKED');

      // Row still exists in DB (soft revocation)
      const dbRow = await query('SELECT revoked_at FROM api_keys WHERE id = $1', [createdKeyId]);
      assert.equal(dbRow.rows.length, 1);
      assert.ok(dbRow.rows[0].revoked_at);

      // Subsequent gateway call is blocked with 401 API_KEY_REVOKED
      lastUpstreamRequest = null;
      const blockedRes = await httpRequest(gatewayUrl, '/api/users', {
        headers: { 'X-API-Key': plaintextKey }
      });
      assert.equal(blockedRes.status, 401);
      assert.equal(blockedRes.json.code, 'API_KEY_REVOKED');
      assert.equal(lastUpstreamRequest, null);
    });
  }
);
