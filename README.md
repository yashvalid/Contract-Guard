# ContractGuard

Usage-aware contract testing and schema-drift detection platform for microservices.

Instead of flagging every schema change as breaking, ContractGuard tracks which response and event fields downstream consumers actually read at runtime. Pull requests and deployments are only blocked when a proposed schema change breaks an active consumer.

---

## Core Capabilities

- **Usage-Aware Diff Engine (`src/diff/engine.ts`)**: Compares proposed schemas against recorded consumer field usage (with configurable consumer TTL pruning). Removing or changing an unused field passes; breaking a field an active consumer reads fails.
- **Runtime SDK (`sdk/`)**: Lightweight JavaScript `Proxy` trackers for HTTP consumers (`sdk/http.ts`), event workers (`sdk/events.ts`), and producer middleware (`sdk/producer.ts`) that batch and report `fieldsUsed` fail-open.
- **Automated CI Gate (`ci/`)**: CLI scripts to extract OpenAPI specs (`npm run ci:extract`), infer schemas from sample payloads (`npm run ci:infer`), and gate PRs with optional PR comments (`npm run ci:check`).
- **Multi-Tenant Registry & Auth**: Email/password and GitHub OAuth sign-in, `httpOnly` JWT cookies, per-user `cg_live_*` API keys, encrypted GitHub tokens (AES-256-GCM), and GitHub repo scanning for `contracts.json` / OpenAPI specs.
- **Insights, Converters & What-If Simulator**: Unused-field detection (`/insights/unused-fields`), OpenAPI / JSON Schema import (`/contracts/import`), TypeScript & Zod codegen export, dependency graph export, and dry-run blast-radius simulation (`/simulate`).
- **Async Alerts**: BullMQ + Redis notification worker delivering Slack and Discord webhooks with SSRF protection (falls back to inline delivery if Redis is offline).
- **Dashboard (`dashboard/`)**: React + Vite + Tailwind UI for services, contract history, checks, consumer matrix, insights, and interactive dependency graph simulation.

---

## Architecture

```mermaid
flowchart TB
    subgraph Producer ["Producer Service"]
        P_PR["GitHub PR / CI"]
        P_CI["ci/check-contracts.ts"]
    end

    subgraph Consumer ["Consumer Services"]
        C_SDK["sdk/ Proxy Tracker"]
    end

    subgraph Core ["ContractGuard Platform"]
        API["Registry API (Express + TypeScript + Zod)"]
        DIFF["Diff Engine (diffContracts)"]
        DB[(PostgreSQL 16)]
        REDIS[(Redis 7)]
        BULL["BullMQ Worker (notificationWorker.ts)"]
    end

    subgraph UI ["UI & Alerts"]
        DASH["React Dashboard (Vite)"]
        HOOK["Slack / Discord Webhooks"]
    end

    C_SDK -- "POST /consumers (x-api-key)" --> API
    P_CI -- "POST /check (x-api-key)" --> API
    API -- "Schemas & usage" --> DB
    API -- "Evaluate diff" --> DIFF
    DIFF -- "pass / fail" --> API
    API -- "Enqueue alert on fail" --> REDIS
    REDIS --> BULL
    BULL --> HOOK
    DASH -- "/api/* (cookie auth)" --> API
```

---

## Diff Engine Rules

| Schema Change | Interaction Type | Consumer Impact | Severity | Verdict |
| :--- | :--- | :--- | :--- | :---: |
| **Field Removed** | Any | ≥ 1 consumer reads path | `breaking` | **FAIL** |
| **Field Removed** | Any | 0 consumers read path | `non_breaking` | **PASS** |
| **Field Type Changed** | Any | ≥ 1 consumer reads path | `breaking` | **FAIL** |
| **Field Type Changed** | Any | 0 consumers read path | `non_breaking` | **PASS** |
| **New Required Field** | `http_request`, `event` | Existing callers affected | `breaking` | **FAIL** |
| **New Required Field** | `http_response` | Response field added | `additive` | **PASS** |
| **New Optional Field** | Any | Optional field added | `additive` | **PASS** |
| **Nullable Removed** | Any | ≥ 1 consumer reads path | `non_breaking` | **PASS** |

---

## Repository Structure

```text
contract-guard/
├── Dockerfile                  # Multi-stage production build (API + dashboard)
├── docker-compose.yml          # Local PostgreSQL 16 + Redis 7
├── package.json                # Backend, CI, worker, and build scripts
├── contracts.json              # Sample contracts file for local CI checks
├── api.md                      # Full REST API reference
├── ci/
│   ├── check-contracts.ts      # CI contract verification & PR comment script
│   ├── extract-contracts.ts    # OpenAPI -> contracts.json extractor
│   └── infer-contracts.ts      # Sample JSON payload -> schema inference
├── dashboard/                  # React 19 + Vite 6 + Tailwind v4 frontend
│   ├── vite.config.ts          # Dev server on :3000 with /api proxy -> :4000
│   └── src/
│       ├── App.tsx
│       ├── InsightsTab.tsx
│       ├── GraphSimulatorTab.tsx
│       └── FeatureChecklist.tsx
├── sdk/                        # Consumer & producer tracking SDK
│   ├── http.ts                 # HTTP response Proxy tracker
│   ├── events.ts               # Async event handler wrapper
│   ├── producer.ts             # Express producer schema middleware
│   ├── proxy.ts                # Recursive Proxy field tracker
│   └── index.ts
├── scripts/
│   └── demo-e2e.ts             # End-to-end demo script
├── src/
│   ├── server.ts               # Express server (serves /api/*, /*, and dashboard/dist)
│   ├── auth/service.ts         # JWT, bcrypt, API keys, AES-256-GCM token encryption
│   ├── db/                     # PostgreSQL pool & schema.sql
│   ├── diff/                   # engine.ts, flatten.ts, unused.ts
│   ├── extract/                # openapi.ts, infer.ts
│   ├── registry/service.ts     # PostgreSQL persistence & TTL pruning
│   ├── routes/                 # auth.ts, contracts.ts, github.ts
│   ├── schema/converters.ts    # OpenAPI/JSON Schema import & TS/Zod export
│   ├── security/webhook.ts     # Webhook SSRF validation
│   └── workers/notificationWorker.ts
└── test/                       # Vitest unit test suites
```

---

## Environment Variables

Copy `.env.example` to `.env`:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Set to `production` for strict secret/CORS checks and secure cookies |
| `PORT` | `4000` | HTTP port for the Registry API (and built dashboard in production) |
| `JWT_SECRET` | *(required in prod)* | Secret used to sign session JWTs and GitHub OAuth state |
| `ENCRYPTION_KEY` | *(falls back to `JWT_SECRET`)* | Key used to AES-256-GCM encrypt stored GitHub access tokens |
| `DATABASE_URL` | `postgres://contractguard:password@localhost:5432/contractguard` | PostgreSQL connection string (required) |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection string for BullMQ (falls back to inline delivery if offline) |
| `CORS_ORIGIN` | `http://localhost:3000` (dev) | Comma-separated allowlist of browser origins (required in production) |
| `FRONTEND_URL` | `http://localhost:3000` | Frontend base URL used for GitHub OAuth redirects |
| `SLACK_WEBHOOK_URL` | *(optional)* | Default Slack/Discord webhook URL when a user hasn't set one in workspace settings |
| `GITHUB_CLIENT_ID` | *(optional)* | GitHub OAuth App client ID (enables GitHub login & repo scanning) |
| `GITHUB_CLIENT_SECRET` | *(optional)* | GitHub OAuth App client secret |
| `GITHUB_CALLBACK_URL` | `http://localhost:4000/auth/github/callback` | GitHub OAuth callback URL |

---

## Local Development

### Prerequisites
- Node.js 20+ and npm 10+
- Docker & Docker Compose (for PostgreSQL 16 and Redis 7)

### 1. Install Dependencies
```bash
npm install
npm --prefix dashboard install
```

### 2. Start PostgreSQL & Redis
```bash
docker compose up -d
```

### 3. Start Dev Services
In separate terminals:
```bash
# Registry API (http://localhost:4000)
npm run dev

# BullMQ notification worker
npm run worker

# Dashboard UI (http://localhost:3000, proxies /api -> :4000)
npm --prefix dashboard run dev
```

---

## Production Deployment

### Build & Run Locally
```bash
npm run build:all

# Start Registry API + static dashboard on $PORT
NODE_ENV=production npm run start:prod

# Start background notification worker (separate process)
NODE_ENV=production npm run worker:prod
```

### Docker
```bash
docker build -t contract-guard .

docker run -p 4000:4000 \
  -e NODE_ENV=production \
  -e JWT_SECRET="<strong-random-secret>" \
  -e ENCRYPTION_KEY="<strong-random-key>" \
  -e DATABASE_URL="postgres://user:pass@host:5432/contractguard" \
  -e REDIS_URL="redis://host:6379" \
  -e CORS_ORIGIN="https://your-domain.com" \
  -e FRONTEND_URL="https://your-domain.com" \
  contract-guard
```

To run the notification worker from the same image, override the command to `npm run worker:prod`.

---

## Testing & CLI Commands

```bash
# Typecheck backend & dashboard
npm run typecheck
npm --prefix dashboard run typecheck

# Run unit tests (Vitest)
npm test

# Run E2E demo against a running registry
npx tsx scripts/demo-e2e.ts

# Run local CI contract check
REGISTRY_URL=http://localhost:4000 API_KEY=cg_live_... npm run ci:check
```

---

## Consumer SDK Usage

Get your per-user API key (`cg_live_...`) from the dashboard after signing in.

### HTTP Response Tracking (`sdk/http.ts`)
```ts
import { ContractGuardHttpSdk } from "./sdk/http.js";

const guard = new ContractGuardHttpSdk({
  consumerService: "order-service",
  registryUrl: "http://localhost:4000",
  apiKey: process.env.CONTRACTGUARD_API_KEY!,
  flushIntervalMs: 60_000,
});

async function getUser(userId: string) {
  const res = await fetch(`http://user-service/users/${userId}`);
  const data = await res.json();
  const user = guard.trackResponse("user-service", "GET /users/:id", data);

  console.log(user.id, user.email); // tracked automatically
  return user;
}
```

### Event Consumer Tracking (`sdk/events.ts`)
```ts
import { ContractGuardEventSdk } from "./sdk/events.js";

const eventGuard = new ContractGuardEventSdk({
  consumerService: "notification-service",
  registryUrl: "http://localhost:4000",
  apiKey: process.env.CONTRACTGUARD_API_KEY!,
});

const handleOrderCreated = eventGuard.wrapEventProcessor(
  "order-service",
  "order.created",
  async (payload: { orderId: string; customer: { email: string } }) => {
    sendEmail(payload.customer.email, payload.orderId);
  }
);
```

Both SDKs are fail-open: registry outages never throw or block application traffic.

---

## GitHub Actions

See [.github/workflows/contract-check.yml](./.github/workflows/contract-check.yml) for the full workflow. Set `CONTRACTGUARD_REGISTRY_URL` (repository variable) and `CONTRACTGUARD_API_KEY` (secret) to run checks against a hosted registry; if unset, the workflow spins up a local registry against GitHub Actions Postgres/Redis services.

---

## API Reference

See [api.md](./api.md) for endpoint payloads, auth options, and cURL examples.

## License

MIT
