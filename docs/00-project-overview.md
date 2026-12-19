# docs/00-project-overview.md
# Project Overview — Rate-Limited API Gateway / Developer Platform

> **Reading time:** ~20 minutes
> **Who this is for:** The developer building this project — you should be able to explain every section here in an interview.

---

## What Are We Building?

Imagine you are Stripe, Twilio, or OpenAI. You expose an API that developers use to send texts, process payments, or generate AI responses. You need to:
- Give each developer their own **API key** (so you know who is making requests)
- Limit how many requests they make per minute/hour (so one bad actor cannot overload your system)
- Show developers a **dashboard** with their usage statistics

That is exactly what we are building — a self-hosted version of that entire system.

**In simple terms:**
- Developers sign up on our platform
- They create "projects" and get API keys
- They send their API requests to OUR gateway instead of directly to their target API
- Our gateway checks their key, checks if they have exceeded their limit, and forwards the request
- The developer can see all their usage data in a dashboard

---

## Component-by-Component Explanation

### 1. React (Frontend Dashboard)

**What it is:**
React is a JavaScript library for building user interfaces. It lets you build a web page that updates dynamically without refreshing the entire page (called a "Single Page Application" or SPA).

**What it does in our project:**
- Login / Registration page for developers
- Dashboard: shows projects, API keys, usage stats, charts
- Forms to create projects and generate API keys
- Real-time usage charts (using Recharts library)

**Why we chose React:**
- Industry standard — used by Facebook, Netflix, Airbnb
- Component-based: write small, reusable pieces (a `Button` component, a `Chart` component, a `KeyCard` component)
- Huge ecosystem and job market demand

**Alternative we considered:**
- Vue.js: Simpler learning curve, but smaller job market
- Angular: Full framework from Google. Opinionated and more complex
- Plain HTML/JS: Too much manual work for a complex dashboard

**Tailwind CSS:** A "utility-first" CSS framework. Instead of writing `.card { border: 1px solid gray; border-radius: 8px; }`, you write `class="border border-gray-200 rounded-lg"` directly in HTML. Faster for prototyping, no CSS file to maintain.

**Recharts:** A React charting library that wraps D3.js. Lets us draw line charts, bar charts, and area charts for usage analytics.

**Interview questions you should be able to answer:**
1. What is the difference between a SPA and a traditional server-rendered page?
2. What is the virtual DOM and why does React use it?
3. What is the difference between state and props in React?

---

### 2. Node.js + Express (Backend API and Gateway)

**What Node.js is:**
Node.js is a JavaScript runtime that lets you run JavaScript on the SERVER (not just in the browser). It is built on Chrome's V8 engine and uses an event-driven, non-blocking I/O model.

**What "non-blocking" means (this is important for interviews):**
Traditional servers handle one request at a time per thread. If you make a database query (which takes 10ms), the thread WAITS and does nothing. Node.js does NOT wait — while one request is waiting for a database response, it starts processing another request. This makes Node.js excellent for I/O-heavy workloads like API gateways.

**What Express is:**
Express is a minimal web framework for Node.js. It gives you routing (`app.get('/users', ...)`) and middleware (`app.use(authMiddleware)`). It is the most popular Node.js framework.

**What we have in our project:**
We have TWO separate Express servers:
- `backend/` — The Developer API: handles sign-up, login, project CRUD, API key management
- `gateway/` — The Gateway: receives external API requests, validates keys, enforces rate limits, proxies to target API

**Why two separate servers?**
Because they have completely different jobs and traffic patterns. The developer API gets maybe 10-20 requests per minute (a developer logging in, creating a key). The gateway might get 10,000 requests per minute (all traffic from all developers' apps). They should not compete for resources.

**Interview questions:**
1. What is the event loop in Node.js?
2. What is the difference between synchronous and asynchronous code?
3. What is middleware in Express and how does it work?

---

### 3. PostgreSQL (Database)

**What it is:**
PostgreSQL is a relational database — it stores data in tables (like spreadsheets) with rows and columns. Tables can be linked together using foreign keys.

**What it stores in our project:**
- `users` table: developer accounts
- `projects` table: each developer's projects (linked to users)
- `api_keys` table: generated keys (linked to projects)
- `rate_limit_configs` table: rules per key (max requests per window)
- `request_logs` table: every request that passed through the gateway

**Why relational?**
Our data has clear relationships. A user HAS MANY projects. A project HAS MANY API keys. An API key HAS ONE rate limit config. These relationships are natural to express with foreign keys and JOIN queries.

**What is ACID?**
ACID is a set of properties that guarantee database transactions are processed reliably:
- **A**tomicity: Either ALL operations in a transaction succeed, or NONE do
- **C**onsistency: The database always moves from one valid state to another
- **I**solation: Concurrent transactions do not interfere with each other
- **D**urability: Once committed, data survives crashes

PostgreSQL is fully ACID-compliant, which is critical for API key management (you cannot partially create a key).

**Interview questions:**
1. What is a foreign key and why is it important?
2. What is the difference between an INNER JOIN and a LEFT JOIN?
3. What is database normalization?
4. What are indexes and when would you add one?

---

### 4. Redis (Rate Limiting State Store)

**What it is:**
Redis is an in-memory key-value store. Think of it as a giant, shared dictionary that lives in RAM and is accessible by multiple processes.

**Why "in-memory" matters:**
RAM access is about 100,000x faster than disk access. A Redis operation takes microseconds. A PostgreSQL query takes milliseconds. For rate limiting (which must run on EVERY request), speed is critical.

**What it stores in our project:**
Rate limit counters. For example:
- Key: `rl:key_abc123:1725926400` (API key ID + window start timestamp)
- Value: `47` (number of requests made in this window so far)

**Why not use PostgreSQL for this?**
You could, but:
- PostgreSQL queries add 5-20ms latency per request. Multiply by 10,000 requests/minute = significant overhead
- Redis is designed for this: atomic INCR (increment), TTL (automatic expiry), microsecond latency
- Redis is shared across all gateway instances (in-memory variables are per-process)

**Atomic operations:**
"Atomic" means: the operation completes fully without any other operation interrupting it. Redis's INCR command is atomic — if two requests arrive at exactly the same time, Redis will process them one after the other, not simultaneously. This prevents the "two requests both see count=4, both get through, both increment to 5" race condition.

**Lua scripts in Redis:**
Sometimes we need to do multiple Redis operations atomically. For example: "check the count, if under limit then increment, else reject." Redis lets you run Lua scripts that execute atomically as a single unit.

**Interview questions:**
1. What is the difference between Redis and PostgreSQL? When would you use each?
2. What does "atomic" mean in the context of Redis?
3. What is a Lua script in Redis and why do we use them for rate limiting?
4. What happens to Redis data when the server restarts?

---

### 5. The API Gateway

**What an API gateway is:**
An API gateway is a server that sits BETWEEN the client and your backend services. Every request goes through the gateway first. The gateway can:
- Authenticate the request
- Enforce rate limits
- Route to the correct service
- Add/remove headers
- Log requests
- Handle errors

**Real-world examples:**
- AWS API Gateway
- Kong
- Nginx (used as a gateway)
- Cloudflare (acts as a global gateway)

**What OUR gateway does:**
1. Receive the request (with an `X-API-Key` header)
2. Look up the API key in Redis (for fast O(1) lookup) or PostgreSQL (as fallback)
3. Check the rate limit counter in Redis
4. If over limit: return `429 Too Many Requests`
5. If under limit: increment counter, forward request to target API
6. Return the target API's response to the client
7. Log the request (asynchronously, so it does not slow down the response)

**Why build our own instead of using Kong/AWS?**
Because this is a learning and portfolio project. Building it yourself means you understand every line. That is infinitely more valuable in an interview than "I used AWS API Gateway."

**Interview questions:**
1. What is an API gateway and what problems does it solve?
2. How does your gateway handle high traffic without becoming a bottleneck?
3. What headers does your gateway add to responses and why?

---

### 6. JWT (JSON Web Tokens)

**What it is:**
A JWT is a compact, self-contained token that contains information (called "claims") and is cryptographically signed. It has three parts separated by dots:

```
header.payload.signature
```

- **Header**: algorithm used to sign (e.g., HS256)
- **Payload**: the actual data (user ID, email, role, expiry time)
- **Signature**: HMAC of header + payload using a secret key

**How it works in our project:**
1. Developer logs in with email + password
2. Backend verifies credentials, creates a JWT containing `{ userId: 123, email: "dev@example.com", exp: <24h from now> }`
3. JWT is signed with our server's secret key
4. JWT is returned to the frontend
5. Frontend stores it (in memory or localStorage) and sends it with every request: `Authorization: Bearer <token>`
6. Backend middleware verifies the signature — if valid, the request is allowed

**Why stateless?**
The server does NOT need to store sessions in a database. The token itself contains all the information. Any server with the same secret key can verify the token. This scales horizontally — add more servers without a shared session store.

**The one big weakness of JWT:**
You cannot revoke a JWT before it expires. If a user logs out, the token is still valid until expiry. Solutions: short expiry + refresh tokens, token revocation list (Redis blacklist).

**Interview questions:**
1. What are the three parts of a JWT?
2. What is the difference between authentication and authorization?
3. Can you revoke a JWT? How would you implement that?
4. What is the difference between signing and encrypting a JWT?
5. Why is storing JWT in localStorage a potential security issue?

---

### 7. API Keys

**What they are:**
API keys are long, random strings that act as credentials for programmatic access. Example: `gw_live_abc123def456ghi789...` (64 random hex characters).

**How they differ from JWT:**
- JWT is for HUMAN users (your developers, logged into the dashboard)
- API keys are for MACHINES/PROGRAMS (your developer's app, calling the gateway)
- JWT is short-lived (hours). API keys are long-lived (until revoked)
- JWT contains identity information. API keys are just a random identifier

**How we store them (critical security point):**
We NEVER store the raw API key in the database. We store a HASH of the key (using SHA-256 or bcrypt). This way:
- If the database is compromised, attackers get hashes, not real keys
- The user sees the key ONCE when it is created. They must save it.
- On each request, we hash the incoming key and compare to the stored hash

This is identical to how passwords should be stored.

**Interview questions:**
1. Why do we hash API keys before storing them?
2. What is the difference between JWT and API keys?
3. How do you allow a user to "rotate" an API key safely?
4. What is "key prefix" and why is it useful for identifying keys?

---

### 8. Nginx

**What it is:**
Nginx (pronounced "engine-x") is a high-performance web server and reverse proxy. It can:
- Serve static files (HTML, CSS, JS) extremely efficiently
- Act as a reverse proxy (receive requests and forward them to Node.js servers)
- Load balance across multiple Node.js instances
- Handle SSL/TLS termination (HTTPS)
- Cache responses

**What it does in our project (Phase 8):**
- Sits in front of ALL our services
- Routes `/api/` traffic to the backend Node.js server
- Routes `/gateway/` traffic to the gateway Node.js server
- Serves the React frontend's static files
- Handles HTTPS

**Why not just use Node.js directly for everything?**
Nginx is much more efficient at handling static files and concurrent connections than Node.js. It is written in C and designed for this. It also protects Node.js from slow clients (Slowloris attacks).

**Interview questions:**
1. What is a reverse proxy and how is it different from a forward proxy?
2. What is SSL termination and who should handle it?
3. Why would you put Nginx in front of Node.js instead of exposing Node.js directly?

---

### 9. Demo API

**What it is:**
A simple Node.js + Express server that acts as the "target API" — the service that our gateway proxies requests TO. It has a few simple endpoints:

```
GET  /api/hello          ? { message: "Hello, World!" }
GET  /api/users          ? [ list of fake users ]
GET  /api/data/random    ? { value: <random number> }
POST /api/echo           ? returns back whatever you sent it
```

**Why do we need it?**
To test the gateway end-to-end without relying on a real external API. We control both ends, so we can test: slow responses, errors, different status codes, etc.

**Interview questions:**
1. In production, what would the "demo API" be replaced with?
2. How would you configure the gateway to route to different target APIs per project?

---

## How Everything Connects (Big Picture)

```
[Developer's Browser]
       |
       | (HTTPS — developer manages their account)
       v
[Nginx] ----------------------? [React Frontend] (static files)
       |
       | (routes /api/* to backend)
       v
[Backend Node.js] ?--? [PostgreSQL] (users, projects, keys, configs)
       |
       | (JWT auth, key management, project CRUD)

[Developer's App / Curl / Postman]
       |
       | (API request with X-API-Key header)
       v
[Nginx] ----------------------? [Gateway Node.js]
                                        |
                                        | (1. validate key via Redis/PostgreSQL)
                                        | (2. check rate limit counter in Redis)
                                        | (3. if allowed, proxy to Demo API)
                                        | (4. log request to PostgreSQL)
                                        v
                                 [Demo API] (or real target API)
```

---

## Data Relationships Summary

```
User
  +-- has many Projects
         +-- has many API Keys
                +-- has one Rate Limit Config
                +-- has many Request Logs
```

Think of it like a company structure:
- A **user** is the CEO
- **Projects** are departments (Payment API project, SMS project)
- **API keys** are employee badges for those departments
- **Rate limit config** is the rule "employees in this department can make 100 requests/hour"
- **Request logs** are the entry/exit records

---

## Development Phases Summary

| Phase | What You Build | Core Learning |
|---|---|---|
| 0 | Documentation & Architecture | System design thinking |
| 1 | Database schema | SQL, relational modeling |
| 2 | Backend API | Express, JWT, bcrypt, CRUD |
| 3 | Redis + rate limiting | In-memory data stores, atomic operations |
| 4 | Gateway | Reverse proxy, request lifecycle |
| 5 | Frontend | React, Tailwind, forms, auth flow |
| 6 | Analytics | Logging, aggregation, charting |
| 7 | Sliding window upgrade | Algorithm improvement, trade-offs |
| 8 | Nginx | Production infrastructure |
| 9 | Polish | Error handling, security hardening |

---

*Last updated: Phase 0 — Architecture & Documentation*
