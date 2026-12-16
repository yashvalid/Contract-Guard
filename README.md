# ContractGuard

Usage-aware contract testing and schema drift protection for APIs and event-driven microservices.

Unlike naive schema diff tools that flag every removal or type change as breaking, ContractGuard tracks which fields downstream consumers actually read at runtime and only blocks PRs when a change breaks an active consumer.

---

## How It Works

1. **Publish contracts** — Extract schemas automatically from OpenAPI 3.x / Swagger 2.0 (`npm run ci:extract`), import & scan a GitHub repository, or publish `contracts.json`.
2. **Track consumer usage** — Wrap HTTP responses or event handlers in downstream services with the lightweight `sdk/` Proxy tracker. It records leaf field reads and batches them to `POST /consumers` (merged via union).
3. **Gate PRs in CI** — Run `npm run ci:check` in GitHub Actions to diff proposed schemas against the latest version and active consumers. On merge to `main`, `--publish` updates the baseline automatically.
4. **Alert affected teams** — Failing checks list the exact affected consumer services and queue Slack alerts via BullMQ + Redis (with a fast fallback when Redis is offline).

---

## Diff Evaluation Matrix

| Change | Interaction Type | Consumer Impact | Severity | Verdict |
| :--- | :--- | :--- | :--- | :---: |
| Field removed | `http_response`, `http_request`, `event` | >= 1 consumer reads path | `breaking` | **FAIL** |
| Field removed | `http_response`, `http_request`, `event` | 0 consumers read path | `non_breaking` | **PASS** |
| Type changed | `http_response`, `http_request`, `event` | >= 1 consumer reads path | `breaking` | **FAIL** |
| Type changed | `http_response`, `http_request`, `event` | 0 consumers read path | `non_breaking` | **PASS** |
| `required: true -> false` | `http_response`, `event` | >= 1 consumer reads path | `breaking` | **FAIL** |
| `nullable: false -> true` | `http_response`, `event` | >= 1 consumer reads path | `breaking` | **FAIL** |
| New field (`required: true`) | `http_request` | Existing callers omit it | `breaking` | **FAIL** |
| Existing field `required: false -> true` | `http_request` | Existing callers omit it | `breaking` | **FAIL** |
| `nullable: true -> false` | `http_request` | Existing callers may send `null` | `breaking` | **FAIL** |
| New field (required or optional) | `http_response`, `event` | Additive for consumers | `additive` | **PASS** |

---

## Quickstart

### Prerequisites
- Node.js 20+
- Docker & Docker Compose (for PostgreSQL 16 and Redis 7)

### 1. Install dependencies

```bash
npm install
cd dashboard && npm install && cd ..
```

### 2. Configure environment

```bash
cp .env.example .env
```

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | Express API port |
| `DATABASE_URL` | `postgres://contractguard:password@localhost:5432/contractguard` | PostgreSQL connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis URL for BullMQ notifications |
| `JWT_SECRET` | *(dev fallback)* | Required in production for signing session cookies |
| `SLACK_WEBHOOK_URL` | *(optional)* | Slack webhook for breaking-change alerts |
| `GITHUB_CLIENT_ID` | *(optional)* | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | *(optional)* | GitHub OAuth App client secret |
| `GITHUB_CALLBACK_URL` | `http://localhost:4000/auth/github/callback` | GitHub OAuth callback URL |
| `FRONTEND_URL` | `http://localhost:3000` | Dashboard URL for OAuth redirects |

### 3. Start PostgreSQL, Redis, API, and Dashboard

```bash
docker compose up -d
```

In separate terminals:

```bash
# Registry API (http://localhost:4000)
npm run dev

# Dashboard UI (http://localhost:3000)
cd dashboard && npm run dev

# Optional: BullMQ notification worker
npm run worker
```

Two demo accounts are seeded locally (`demo@contractguard.io` and `bob@contractguard.io`, password `password123`), or you can sign up with email or GitHub OAuth.

---

## Extracting & Checking Contracts in CI

Extract contracts from an OpenAPI / Swagger JSON spec:

```bash
npm run ci:extract -- openapi.json contracts.json --service user-service
```

Run schema checks against the registry (add `--publish` on merge to `main`):

```bash
REGISTRY_URL=http://localhost:4000 API_KEY=<your-api-key> npm run ci:check
REGISTRY_URL=http://localhost:4000 API_KEY=<your-api-key> npm run ci:check -- --publish
```

See [.github/workflows/contract-check.yml](.github/workflows/contract-check.yml) for the ready-to-use GitHub Actions workflow.

---

## Consumer SDK Usage

### HTTP Responses (`sdk/http.js`)

```javascript
import { ContractGuardHttpSdk } from "./sdk/index.js";

const guard = new ContractGuardHttpSdk({
  consumerService: "order-service",
  registryUrl: "http://localhost:4000",
  apiKey: process.env.CONTRACTGUARD_API_KEY,
  flushIntervalMs: 60000,
});

const raw = await fetch("http://user-service/users/123").then((r) => r.json());
const user = guard.trackResponse("user-service", "GET /users/:id", raw);

// Leaf reads (e.g. "id", "address.zip", "orders.items.price") are buffered automatically
console.log(user.id, user.address.zip);
```

### Async Events (`sdk/events.js`)

```javascript
import { ContractGuardEventSdk } from "./sdk/index.js";

const eventGuard = new ContractGuardEventSdk({
  consumerService: "billing-service",
  registryUrl: "http://localhost:4000",
  apiKey: process.env.CONTRACTGUARD_API_KEY,
  flushIntervalMs: 30000,
});

const handleOrderCreated = eventGuard.wrapEventProcessor(
  "order-service",
  "order.created",
  async (event) => {
    await chargeCustomer(event.orderId, event.total);
  }
);
```

Both SDKs fail open if the registry is unreachable and never block application traffic.

---

## Project Structure

```text
contract-guard/
├── src/
│   ├── server.js                    # Express API entry point
│   ├── auth/service.js              # Email/password, API keys, & GitHub OAuth users
│   ├── db/                          # PostgreSQL pool & schema migrations
│   ├── diff/                        # Usage-aware diff engine & schema flattener
│   ├── extract/openapi.js           # OpenAPI 3.x / Swagger 2.0 contract extractor
│   ├── registry/service.js          # Services, contracts, consumer usage, & checks
│   ├── routes/                      # Auth, contracts, and GitHub OAuth/repo scan routes
│   └── workers/notificationWorker.js # BullMQ Slack alert worker
├── sdk/                             # Consumer runtime tracking SDK (HTTP + Events + Proxy)
├── ci/                              # CLI tools: check-contracts.js & extract-contracts.js
├── dashboard/                       # React + Vite + Tailwind CSS dashboard
├── scripts/demo-e2e.js              # Standalone diff engine demo
├── test/                            # Vitest unit tests (diff, SDK, auth, OpenAPI extractor)
└── api.md                           # REST API reference
```

---

## Testing

```bash
# Run all unit tests
npm test

# Run standalone usage-aware diff demo
node scripts/demo-e2e.js
```

---

## License

MIT
