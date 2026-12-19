// =============================================================================
// tests/apiKey.unit.test.js — Unit Tests (No PostgreSQL Required)
// =============================================================================

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  KEY_NAMESPACE,
  EXPECTED_KEY_PATTERN,
  generateApiKeyMaterial,
  hashApiKey,
  hashesMatchTimingSafe,
  validateApiKey
} = require('../src/services/apiKey.service');
const { validateTargetUrl } = require('../src/services/project.service');
const { config } = require('../src/config/env');
const { devOnly } = require('../src/middleware/devGuard.middleware');

describe('API key generation and hashing', () => {
  it('generates a key matching ak_live_<64 hex chars> with 256-bit entropy', () => {
    const { rawKey, keyPrefix, keyHash } = generateApiKeyMaterial();

    assert.match(rawKey, EXPECTED_KEY_PATTERN);
    assert.ok(rawKey.startsWith(KEY_NAMESPACE));
    assert.equal(rawKey.length, KEY_NAMESPACE.length + 64);

    assert.ok(keyPrefix.startsWith(KEY_NAMESPACE));
    assert.equal(keyPrefix.length, KEY_NAMESPACE.length + 8);
    assert.ok(rawKey.startsWith(keyPrefix));
    assert.notEqual(keyPrefix, rawKey);

    assert.match(keyHash, /^[0-9a-f]{64}$/);
    assert.notEqual(keyHash, rawKey);
    assert.equal(hashApiKey(rawKey), keyHash);
  });

  it('produces unique keys on repeated calls', () => {
    const generated = new Set();
    for (let i = 0; i < 50; i += 1) {
      generated.add(generateApiKeyMaterial().rawKey);
    }
    assert.equal(generated.size, 50);
  });

  it('performs timing-safe digest comparison accurately', () => {
    const { keyHash: hashA } = generateApiKeyMaterial();
    const { keyHash: hashB } = generateApiKeyMaterial();

    assert.equal(hashesMatchTimingSafe(hashA, hashA), true);
    assert.equal(hashesMatchTimingSafe(hashA, hashB), false);
    assert.equal(hashesMatchTimingSafe(hashA, 'not-a-hash'), false);
    assert.equal(hashesMatchTimingSafe(null, hashA), false);
  });
});

describe('API key pre-DB validation', () => {
  it('rejects missing or empty keys with 401 API_KEY_MISSING', async () => {
    for (const bad of [undefined, null, '', '   ']) {
      const result = await validateApiKey(bad);
      assert.equal(result.valid, false);
      assert.equal(result.statusCode, 401);
      assert.equal(result.code, 'API_KEY_MISSING');
    }
  });

  it('rejects malformed keys with 401 API_KEY_INVALID without exposing input', async () => {
    const malformed = 'ak_live_definitely_not_valid';
    const result = await validateApiKey(malformed);
    assert.equal(result.valid, false);
    assert.equal(result.statusCode, 401);
    assert.equal(result.code, 'API_KEY_INVALID');
    assert.equal(result.message.includes(malformed), false);
  });
});

describe('Project target URL validation', () => {
  it('accepts null/empty or valid http/https URLs and strips trailing slashes', () => {
    assert.equal(validateTargetUrl(undefined), null);
    assert.equal(validateTargetUrl(''), null);
    assert.equal(validateTargetUrl('http://localhost:6000/'), 'http://localhost:6000');
    assert.equal(validateTargetUrl('https://api.example.com///'), 'https://api.example.com');
  });

  it('rejects non-HTTP(S) schemes and invalid URLs', () => {
    assert.throws(() => validateTargetUrl('ftp://example.com'), (err) => err.statusCode === 400);
    assert.throws(() => validateTargetUrl('not-a-url'), (err) => err.statusCode === 400);
    assert.throws(() => validateTargetUrl(12345), (err) => err.statusCode === 400);
  });
});

describe('devOnly production guard', () => {
  it('blocks temporary management routes when NODE_ENV is production', () => {
    const originalEnv = config.nodeEnv;
    config.nodeEnv = 'production';

    let statusCode = null;
    let body = null;
    let nextCalled = false;

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      }
    };

    try {
      devOnly({}, res, () => {
        nextCalled = true;
      });
    } finally {
      config.nodeEnv = originalEnv;
    }

    assert.equal(nextCalled, false);
    assert.equal(statusCode, 403);
    assert.equal(body.code, 'DEV_ENDPOINT_DISABLED');
  });
});
