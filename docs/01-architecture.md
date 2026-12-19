# docs/01-architecture.md
# System Architecture — Rate-Limited API Gateway

> **Reading time:** ~30 minutes
> This is the most important document to understand before writing any code.
> Every component, every data flow, every algorithm decision is explained here.

---

## Part 1: Complete Request Flow

### Scenario: A developer's app makes an API call through our gateway

Let us trace a single request from start to finish, step by step:

```
Step 1:  Developer's App sends request
         POST https://ourgateway.com/proxy/api/users
         Headers:
           X-API-Key: gw_live_abc123def456ghi789...
           Content-Type: application/json
         Body: { "name": "John Doe" }

Step 2:  Nginx receives the request
         - Terminates SSL (HTTPS ? HTTP internally)
         - Matches the /proxy/* route pattern
         - Forwards to Gateway Node.js process on port 3001

Step 3:  Gateway receives the request
         - Express router picks up the request
         - Runs through middleware chain (in order):
           [requestLogger] ? [apiKeyValidator] ? [rateLimiter] ? [proxyHandler]

Step 4:  apiKeyValidator middleware
         a. Extracts X-API-Key from headers
         b. Checks Redis cache: GET key_meta:{hash_of_api_key}
            - CACHE HIT: Gets projectId, keyId, targetUrl from Redis
            - CACHE MISS: Queries PostgreSQL, stores result in Redis (TTL 5 minutes)
         c. If key not found or revoked: respond 401 Unauthorized, STOP
         d. Attaches { keyId, projectId, targetUrl, rateLimitConfig } to req object

Step 5:  rateLimiter middleware
         a. Computes window start: Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds
         b. Builds Redis key: rl:{keyId}:{windowStart}
            Example: rl:key_456:1725926400
         c. Executes atomic Lua script in Redis:
            ---
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then
              redis.call('EXPIRE', KEYS[1], ARGV[1])
            end
            return count
            ---
         d. If count > maxRequests:
            - Respond 429 Too Many Requests
            - Headers: X-RateLimit-Limit: 100, X-RateLimit-Remaining: 0
            - STOP (do not forward to target API)
         e. If count <= maxRequests:
            - Continue to next middleware
            - Add headers: X-RateLimit-Limit: 100, X-RateLimit-Remaining: 53

Step 6:  proxyHandler middleware
         a. Records start time (for latency calculation)
         b. Forwards request to target URL:
            - Same method (POST), same headers, same body
            - Adds X-Forwarded-For: {client IP}
            - Adds X-Gateway-Key-Id: {keyId}
         c. Receives response from target API (e.g., 200 OK, body: { id: 1, name: "John" })
         d. Records end time, calculates latency

Step 7:  Response sent back to client
         - Target API response body returned as-is
         - Gateway adds its own headers:
           X-RateLimit-Limit: 100
           X-RateLimit-Remaining: 53
           X-RateLimit-Reset: 1725926460  (unix timestamp of window reset)
           X-Gateway-Latency: 23ms

Step 8:  Request logging (ASYNC — does NOT block response)
         - After response is sent, gateway logs to PostgreSQL:
           INSERT INTO request_logs (key_id, project_id, method, path, status_code,
                                    latency_ms, created_at)
           VALUES (456, 789, 'POST', '/api/users', 200, 23, NOW())
```

---

## Part 2: Data Model (Entity Relationships)

### Tables and Their Relationships

```sql
-- USERS: Developer accounts
users
  id           SERIAL PRIMARY KEY
  email        VARCHAR(255) UNIQUE NOT NULL
  password_hash VARCHAR(255) NOT NULL          -- bcrypt hash, never raw password
  name         VARCHAR(255)
  created_at   TIMESTAMP DEFAULT NOW()
  updated_at   TIMESTAMP DEFAULT NOW()

-- PROJECTS: Logical groupings (one user has many projects)
projects
  id           SERIAL PRIMARY KEY
  user_id      INTEGER REFERENCES users(id)    -- foreign key ? users
  name         VARCHAR(255) NOT NULL
  description  TEXT
  target_url   VARCHAR(500)                    -- where to proxy requests to
  created_at   TIMESTAMP DEFAULT NOW()
  updated_at   TIMESTAMP DEFAULT NOW()

-- API_KEYS: Generated keys (one project has many keys)
api_keys
  id           SERIAL PRIMARY KEY
  project_id   INTEGER REFERENCES projects(id) -- foreign key ? projects
  name         VARCHAR(255)                    -- user-friendly label ("Production Key")
  key_hash     VARCHAR(255) UNIQUE NOT NULL    -- SHA-256 hash of the actual key
  key_prefix   VARCHAR(16) NOT NULL            -- first 8 chars of key (for display: "gw_live_ab...")
  is_active    BOOLEAN DEFAULT TRUE
  last_used_at TIMESTAMP
  created_at   TIMESTAMP DEFAULT NOW()
  updated_at   TIMESTAMP DEFAULT NOW()

-- RATE_LIMIT_CONFIGS: Rules per API key
rate_limit_configs
  id             SERIAL PRIMARY KEY
  api_key_id     INTEGER REFERENCES api_keys(id) UNIQUE  -- one-to-one
  max_requests   INTEGER NOT NULL DEFAULT 100
  window_seconds INTEGER NOT NULL DEFAULT 3600            -- 3600 = 1 hour
  algorithm      VARCHAR(50) DEFAULT 'fixed_window'       -- enum: fixed_window, sliding_window
  created_at     TIMESTAMP DEFAULT NOW()
  updated_at     TIMESTAMP DEFAULT NOW()

-- REQUEST_LOGS: Every proxied request (append-only)
request_logs
  id           BIGSERIAL PRIMARY KEY           -- BIGSERIAL for high volume
  api_key_id   INTEGER REFERENCES api_keys(id)
  project_id   INTEGER REFERENCES projects(id)
  method       VARCHAR(10)                     -- GET, POST, PUT, DELETE, etc.
  path         VARCHAR(1000)
  status_code  INTEGER
  latency_ms   INTEGER
  was_limited  BOOLEAN DEFAULT FALSE           -- true if this was a 429 response
  created_at   TIMESTAMP DEFAULT NOW()         -- NO updated_at (logs are immutable)
```

### Entity Relationship Diagram

```
users (1) -------- (N) projects (1) -------- (N) api_keys (1) ------ (1) rate_limit_configs
                                                      ¦
                                                      ¦ (1)
                                                      ¦
                                                     (N)
                                               request_logs
```

### How They Relate in Real Use

- Alice (user) creates a "Weather API Wrapper" (project)
- She generates two keys for that project: "Development Key" and "Production Key"
- Each key gets a rate limit config: Dev key = 10 req/min, Prod key = 1000 req/min
- Every request through either key creates a row in request_logs
- Alice's dashboard shows charts by querying request_logs filtered by her project_id

---

## Part 3: Rate Limiting Algorithms

### What Is Rate Limiting?

Rate limiting is the practice of controlling how many times a client can perform an action within a time period. Without it:
- A single bad client could make millions of requests and crash your server
- Your costs could skyrocket (if target APIs charge per request)
- Other clients get degraded service

### Algorithm 1: Fixed Window

**How it works:**
- Divide time into equal windows (e.g., every 60 seconds)
- Each window has a counter starting at 0
- Every request in the window increments the counter
- If counter > limit, reject the request
- When the window ends, counter resets to 0

**Example (limit: 5 requests per 60-second window):**
```
Window: 14:00:00 – 14:00:59
  Request at 14:00:10  ? counter = 1, allow
  Request at 14:00:20  ? counter = 2, allow
  Request at 14:00:30  ? counter = 3, allow
  Request at 14:00:40  ? counter = 4, allow
  Request at 14:00:50  ? counter = 5, allow
  Request at 14:00:55  ? counter = 6, REJECT (429)

Window: 14:01:00 – 14:01:59 (counter resets to 0)
  Request at 14:01:01  ? counter = 1, allow
```

**Redis implementation:**
```
Key:   rl:{keyId}:{windowStart}
       e.g., rl:456:1725926400

Commands:
  INCR rl:456:1725926400      ? returns new count (e.g., 4)
  EXPIRE rl:456:1725926400 60 ? auto-delete after 60 seconds (window duration)

These two must be ATOMIC — use Lua script (see Step 5 in request flow above).
```

**The Boundary Burst Problem (critical interview topic):**
```
Limit: 5 per minute

14:00:55 ? 5 requests (uses up entire limit for window 14:00 – 14:01)
14:01:00 ? 5 more requests (new window, fresh counter)

In 10 seconds, client made 10 requests — double their limit!
```

This is the core weakness of Fixed Window. An adversarial client can always exploit window boundaries to burst at 2x their configured limit.

**Pros:**
- Extremely simple to implement
- O(1) Redis operations (single INCR command)
- Very low memory usage (one key per window)
- Easy to explain and debug

**Cons:**
- Boundary burst problem (can exceed limit by 2x at window boundaries)
- Not suitable for strict per-second limiting

**When to use:**
- Starting point for any rate limiting implementation
- Fine for most developer platform use cases (where strict precision is not required)

---

### Algorithm 2: Sliding Window Log

**How it works:**
- Store the timestamp of every request in a Redis Sorted Set
- On each request:
  1. Remove timestamps older than (current_time - window_duration)
  2. Count remaining timestamps (these are requests in the current "sliding" window)
  3. If count >= limit: reject
  4. Otherwise: add current timestamp, allow

**Example (same limit: 5 per 60 seconds):**
```
Current time: 14:01:30

Stored timestamps (sorted set):
  14:00:40, 14:00:50, 14:00:55, 14:01:10, 14:01:20

Check window: 14:00:30 – 14:01:30 (last 60 seconds)
Remove timestamps before 14:00:30: none to remove
Count in window: 5 (already at limit!)
? REJECT

vs Fixed Window: counter for 14:01 window is only 2 (14:01:10 and 14:01:20)
? Fixed Window would ALLOW, Sliding Window correctly REJECTS
```

**Redis implementation:**
```
Key:   rl_log:{keyId}
       Sorted Set where score = timestamp

ZREMRANGEBYSCORE rl_log:456 0 {now - windowSeconds}   ? remove old entries
ZCARD rl_log:456                                       ? count remaining
ZADD rl_log:456 {now} {requestId}                     ? add this request
EXPIRE rl_log:456 {windowSeconds}                      ? cleanup
```

**Pros:**
- Perfectly accurate — no boundary burst problem
- Smooth rate limiting regardless of when requests arrive

**Cons:**
- Memory-intensive: stores one entry per request (if limit is 10,000/hour, stores 10,000 entries)
- Slightly more complex Redis operations (4 commands vs 1-2)

---

### Algorithm 3: Sliding Window Counter (Hybrid — RECOMMENDED for Phase 7)

**How it works:**
A smart approximation that combines the simplicity of Fixed Window with the accuracy of Sliding Window Log.

**The math:**
```
current_window_count = count in current fixed window
previous_window_count = count in previous fixed window

time_elapsed_in_current_window = (current_time - window_start) / window_duration
weight_of_previous_window = 1 - time_elapsed_in_current_window

estimated_rate = (previous_window_count * weight_of_previous_window) + current_window_count

if estimated_rate >= limit ? reject
```

**Example:**
```
Limit: 10 per 60 seconds

Previous window (14:00 – 14:01): 8 requests
Current window (14:01 – 14:02): 3 requests
Current time: 14:01:45 (75% through current window ? 25% of previous window still counts)

Estimated rate = (8 * 0.25) + 3 = 2 + 3 = 5 requests
? Under limit, ALLOW
```

**Pros:**
- O(1) memory (only two counters — current and previous window)
- Much better accuracy than fixed window
- Industry-used: Cloudflare uses this algorithm

**Cons:**
- Approximate (not perfectly accurate, but accurate to within ~0.1%)
- Slightly more complex logic

---

### Algorithm 4: Token Bucket

**How it works:**
Imagine a bucket that holds tokens. The bucket is refilled at a constant rate (e.g., 10 tokens per second). Each request consumes one token. If the bucket is empty, reject the request.

```
Capacity: 100 tokens
Refill rate: 10 tokens/second

State: { tokens: 87, last_refill: 14:00:00 }

Request at 14:00:05 (5 seconds later):
  tokens_to_add = 5 * 10 = 50 (but capped at 100)
  tokens = min(87 + 50, 100) = 100
  tokens = 100 - 1 = 99 (consume 1 for this request)
  ? ALLOW

Burst scenario: 100 requests arrive immediately
  First 100 requests all consume 1 token each
  Request 101: tokens = 0, REJECT
  After 0.1 seconds: 1 new token added (at 10/sec rate)
  One more request allowed
```

**Pros:**
- Handles bursts gracefully (bucket absorbs sudden spikes)
- Smooth, consistent refill rate (not choppy like window resets)
- Industry standard: used by Stripe, AWS, Nginx

**Cons:**
- More complex to implement correctly (especially atomically)
- Requires storing last_refill_time, which means more complex Lua scripts

**When to use:**
- When you need to allow short bursts above the average rate
- When you want smooth rate limiting without the "cliff" at window boundaries

---

### Our Recommendation

| Phase | Algorithm | Reason |
|---|---|---|
| Phase 3 | Fixed Window | Fastest to implement, easiest to explain |
| Phase 7 | Sliding Window Counter | Better accuracy, still O(1), good interview story |
| Future | Token Bucket | For production with burst-tolerance requirements |

The progression tells a great interview story:
"I started with Fixed Window because it was simple to reason about. I knew about the boundary burst problem, and I addressed it in Phase 7 by upgrading to Sliding Window Counter, which gives ~99.9% accuracy with the same O(1) memory footprint. In production, I would use Token Bucket for burst tolerance."

---

## Part 4: Security Considerations

### 1. API Key Security
- **Never store raw keys** — store SHA-256 hash only
- **Show key once** — after creation, it cannot be retrieved; user must regenerate
- **Key prefix display** — store first 8 chars as `key_prefix` for display (e.g., "gw_live_ab...")
- **Rate limit key lookup** — cache key hashes in Redis to avoid DB hit on every request, but invalidate cache on revocation

### 2. SQL Injection Prevention
- **Always use parameterized queries**: `db.query('SELECT * FROM users WHERE email = $1', [email])`
- **Never**: `db.query('SELECT * FROM users WHERE email = ' + email)` ? SQL injection!
- This allows an attacker to inject: `email = "' OR 1=1; DROP TABLE users; --"`

### 3. JWT Security
- **Secret key must be strong** (32+ random bytes) and stored in environment variable
- **Short-ish expiry** — 24 hours is a reasonable balance
- **HTTPS only** — never send JWTs over plain HTTP (they can be intercepted)
- **Known limitation**: JWT cannot be revoked. Document this. Solution: short expiry + refresh tokens, or Redis blacklist.

### 4. Rate Limit Bypass Attempts
- Attackers might try to guess API keys — use 256-bit random keys (makes brute force infeasible)
- IP-based rate limiting on the gateway itself (regardless of API key) — prevents key stuffing attacks
- Log and alert on repeated 401 responses from the same IP

### 5. CORS (Cross-Origin Resource Sharing)
- The backend API must configure CORS to allow only the frontend's origin
- Never use `cors({ origin: '*' })` in production — this allows any website to make requests to your API

### 6. Request Validation
- Validate all inputs: types, lengths, formats
- Maximum request body size limits (prevent large payload attacks)
- Maximum header size limits

### 7. Environment Variables
- Never commit `.env` files to git (add to `.gitignore`)
- Use `.env.example` to document required variables (without values)
- Required variables: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `PORT`, `GATEWAY_PORT`

---

## Part 5: Concurrency and Race Conditions

### The Core Problem

Two requests arrive at EXACTLY the same millisecond. Both are the 100th request in a 100-request-per-minute window. Without atomic operations:

```
Request A: reads counter = 99 (under limit)
Request B: reads counter = 99 (under limit)  ? both read BEFORE either increments!
Request A: increments counter to 100, responds OK
Request B: increments counter to 100 (should be 101!), responds OK  ? BUG!
```

Both requests got through even though one should have been rejected. This is a race condition.

### Solution: Redis Atomic Lua Script

The Lua script runs as a single indivisible unit in Redis. No other command can run between lines of the script:

```lua
-- This entire script executes atomically
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return count
```

Why check `if count == 1`? Because we only want to set the expiry when the key is FIRST created (count goes from 0 to 1). If we set EXPIRE on every INCR, we would accidentally reset the TTL on every request.

### Other Concurrency Considerations

**API Key Revocation Race:**
- Key is revoked in PostgreSQL
- Redis cache still has the key as "valid" for up to 5 minutes (TTL)
- Solution: on revocation, also delete the Redis cache key immediately

**Database Connection Pool:**
- PostgreSQL is not Redis — it uses a connection pool
- `pg` library has a Pool with a max number of connections
- Never share a single DB connection across requests — use pool.query()

**Parallel Request Log Writes:**
- Multiple gateway instances writing request_logs simultaneously
- PostgreSQL handles this — each INSERT is atomic
- Use a BIGSERIAL (not SERIAL) for the ID column — handles high-volume inserts

---

## Part 6: Failure Scenarios

### Scenario 1: Redis Is Unavailable

Redis could crash, restart, or be unreachable due to network issues. This affects rate limiting.

**Two strategies:**

**Fail-Open (our default):**
When Redis is unavailable, allow ALL requests through without rate limiting. The system is "open" — clients bypass rate limiting temporarily.
- Pros: No service disruption for legitimate users
- Cons: Rate limiting is bypassed until Redis recovers

**Fail-Closed:**
When Redis is unavailable, REJECT ALL requests (503 Service Unavailable).
- Pros: Enforces strict rate limiting even during outages
- Cons: Service is completely unavailable — bad user experience

**Our implementation:**
```javascript
try {
  const count = await redisClient.runLuaScript(...)
  if (count > limit) return res.status(429).json({ error: 'Rate limit exceeded' })
  next()
} catch (redisError) {
  if (process.env.RATE_LIMIT_FAIL_OPEN === 'true') {
    console.error('Redis unavailable, failing open:', redisError)
    next()  // allow through
  } else {
    res.status(503).json({ error: 'Rate limiting service unavailable' })
  }
}
```

**Interview talking point:**
"I implemented a configurable fail-open strategy for Redis unavailability. The default is fail-open because I prioritized availability over strict rate enforcement. In a production system, I would discuss this trade-off with the team — a billing-critical API might prefer fail-closed."

### Scenario 2: Target API Is Unavailable or Slow

**Timeout handling:**
Set a timeout on outgoing requests from the gateway (e.g., 10 seconds). If the target API does not respond within 10 seconds, return 504 Gateway Timeout.

**Circuit Breaker Pattern (advanced — mention in interviews):**
If the target API fails repeatedly (e.g., 5 failures in 30 seconds), "open" the circuit — stop forwarding requests entirely for 30 seconds. This prevents your gateway from hammering a struggling service.

**Retry logic:**
For idempotent requests (GET, PUT), retry once on timeout. Never retry POST (could create duplicates).

**Our implementation (Phase 4):**
```javascript
const response = await fetch(targetUrl, {
  ...options,
  signal: AbortSignal.timeout(10000)  // 10 second timeout
})

if (!response.ok && response.status >= 500) {
  // log the error, return 502 Bad Gateway
  return res.status(502).json({ error: 'Target API error' })
}
```

**Headers to set:**
- `504 Gateway Timeout` — target API took too long
- `502 Bad Gateway` — target API returned an error
- `503 Service Unavailable` — gateway cannot process the request (Redis down, fail-closed)

---

## Part 7: Development Phases — Detailed Breakdown

### Phase 0: Architecture & Documentation (CURRENT)
- Read and understand this document
- Set up local development environment (Node, PostgreSQL, Redis)
- No code yet

### Phase 1: Database Schema
- Write `database/schema.sql`
- Create the `api_gateway_dev` database
- Run the schema to verify it works
- Document in `docs/02-database-schema.md`
- **Learning focus:** SQL, relational modeling, primary/foreign keys, indexes

### Phase 2: Backend API
- Initialize Node.js + Express in `backend/`
- User registration: `POST /api/auth/register` (bcrypt password hashing)
- User login: `POST /api/auth/login` (returns JWT)
- Auth middleware (verify JWT on protected routes)
- Project CRUD: `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:id`
- API key generation: `POST /api/projects/:id/keys`
- API key listing and revocation
- **Learning focus:** Express routing, middleware, JWT, bcrypt, PostgreSQL queries

### Phase 3: Redis + Rate Limiting Logic
- Set up Redis connection
- Implement Fixed Window rate limiting as a standalone module
- Write Lua script for atomic INCR + EXPIRE
- Unit test the rate limiter in isolation
- Rate limit config CRUD in backend API
- **Learning focus:** Redis commands, Lua scripts, atomic operations, TTL

### Phase 4: Gateway (The Core)
- Initialize Node.js + Express in `gateway/`
- Start demo API in `demo-api/`
- API key validation middleware
- Rate limiter middleware (using Phase 3 module)
- Proxy middleware (forward requests to target API)
- Add rate limit response headers
- Async request logging to PostgreSQL
- **Learning focus:** Reverse proxy, request/response lifecycle, error handling, async logging

### Phase 5: Frontend Dashboard
- Initialize React app in `frontend/`
- Set up Tailwind CSS
- Login and register pages
- Dashboard layout (sidebar navigation)
- Projects list and create project form
- API key list, generate key, show-once reveal, revoke
- Rate limit config form per key
- **Learning focus:** React components, state management, API calls with fetch, form handling

### Phase 6: Analytics
- Analytics query endpoint in backend: `GET /api/projects/:id/analytics`
  - Total requests today
  - Requests over time (last 24h, by hour)
  - Error rate (% of 4xx/5xx)
  - Top paths
  - Rate limit hit rate
- Analytics dashboard page with Recharts
- **Learning focus:** SQL aggregation (GROUP BY, COUNT, AVG), time-series data, charting

### Phase 7: Sliding Window Rate Limiting
- Implement Sliding Window Counter algorithm
- Make algorithm configurable per key (existing fixed_window keys unchanged)
- Document the algorithm upgrade in DECISIONS.md
- **Learning focus:** Algorithm comparison, trade-offs, in-place upgrades

### Phase 8: Nginx
- Write `nginx.conf`
- Configure Nginx to proxy to backend and gateway
- Serve React build as static files
- **Learning focus:** Reverse proxy, static file serving, configuration syntax

### Phase 9: Polish and Interview Prep
- Comprehensive error handling
- Input validation
- API documentation
- Security hardening checklist
- Practice explaining every component

---

*Last updated: Phase 0 — Architecture & Documentation*
