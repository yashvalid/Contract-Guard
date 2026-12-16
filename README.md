# 🛡️ ContractGuard

> **Usage-Aware Contract Testing & Schema Drift Detection Platform for Microservices**

ContractGuard is an automated, usage-aware contract testing system that prevents breaking changes across REST APIs and async event payloads in microservice architectures.

Unlike traditional schema diff tools that flag *every* schema modification as breaking, ContractGuard records **real runtime field usage** from consumer services. It only blocks pull requests or deployments when a proposed schema change **actually breaks an active consumer service**.

---

## 💡 Why ContractGuard?

### The Problem
In modern microservices architectures:
- **Naive Schema Diffing** creates false positives: removing a field that no downstream consumer service uses blocks valid refactoring.
- **Manual Contract Annotation** (e.g. Pact) requires extensive boilerplate, consumer maintenance overhead, and frequent drift from actual application code.
- **Undetected Breaking Changes** silently break downstream production consumers when fields are renamed, removed, or type-casted.

### The Solution: Usage-Aware Schema Diffing
ContractGuard connects active consumer usage tracing with automated CI contract diffing:
1. **Zero-Overhead Runtime SDK (`@contractguard/sdk`)**: Uses lightweight JavaScript proxies to capture property accesses (`fieldsUsed`) in HTTP clients and event consumers in real-time, buffer them, and asynchronously report usage to the registry.
2. **Usage-Aware Diff Engine**: Diffs proposed schemas against recorded consumer usage. If a field is removed or its type is altered **and no consumer reads it**, the change **passes** (`verdict: "pass"`). If an active consumer reads the field, it **fails** (`verdict: "fail"`).
3. **Automated CI/CD Gate**: Integrates into GitHub Actions workflows (`npm run ci:check`), preventing PR merges when breaking changes affect active consumer services.
4. **Async Fan-Out Notifications**: Enqueues background jobs to BullMQ & Redis to instantly notify affected teams via Slack webhooks without slowing down CI check responses.
5. **Real-Time Visual Dashboard**: React + Vite dashboard displaying service contracts, historical diffs, active consumers, and recent check evaluation results.

---

## 🏗️ Architecture & Component Flow

```mermaid
flowchart TB
    subgraph Producer ["Producer Service (e.g., user-service)"]
        P_PR["GitHub PR / CI Workflow"]
        P_CI["ci/check-contracts.js"]
    end

    subgraph Consumer ["Consumer Services (e.g., order-service, shipping-service)"]
        C_SDK["@contractguard/sdk Proxy"]
    end

    subgraph Core ["ContractGuard Core Platform"]
        API["Registry API (Express + Zod)"]
        DIFF["Diff Engine (diffContracts)"]
        DB[(PostgreSQL Database)]
        REDIS[(Redis Server)]
        BULL["BullMQ Worker (notificationWorker.js)"]
    end

    subgraph UI ["Monitoring & Notifications"]
        DASH["React Dashboard (Vite)"]
        SLACK["Slack Webhook Alerts"]
    end

    C_SDK -- "POST /consumers (fieldsUsed)" --> API
    P_CI -- "POST /check (new version)" --> API
    API -- "Lookup Schema & Usage" --> DB
    API -- "Run Diff Engine" --> DIFF
    DIFF -- "Verdict: PASS / FAIL" --> API
    API -- "Record Result" --> DB
    API -- "Enqueue Alert (if FAIL)" --> REDIS
    REDIS -- "Process Job" --> BULL
    BULL -- "Send Notification" --> SLACK
    DASH -- "GET /services, /checks" --> API
```

---

## 📊 Diff Engine Evaluation Matrix

The core diffing logic (`src/diff/engine.js`) evaluates field changes according to the following decision matrix:

| Schema Change | Interaction Type | Consumer Impact | Change Severity | Check Verdict |
| :--- | :--- | :--- | :--- | :---: |
| **Field Removed** | `http_response`, `http_request`, `event` | $\ge 1$ Consumer reads path | `breaking` | 🛑 **FAIL** |
| **Field Removed** | `http_response`, `http_request`, `event` | $0$ Consumers read path | `non_breaking` | ✅ **PASS** |
| **Field Type Changed** | `http_response`, `http_request`, `event` | $\ge 1$ Consumer reads path | `breaking` | 🛑 **FAIL** |
| **Field Type Changed** | `http_response`, `http_request`, `event` | $0$ Consumers read path | `non_breaking` | ✅ **PASS** |
| **New Field Added** (`required: true`) | `http_request`, `event` | Existing callers affected | `breaking` | 🛑 **FAIL** |
| **New Field Added** (`required: true`) | `http_response` | Server response field added | `additive` | ✅ **PASS** |
| **New Field Added** (`required: false`) | Any | Optional field added | `additive` | ✅ **PASS** |
| **Nullable Removed** | Any | $\ge 1$ Consumer reads path | `non_breaking` | ✅ **PASS** |

---

## 📁 Repository Structure

```
contract-guard/
├── api.md                      # Comprehensive REST API Reference
├── contractguard-build-spec.md # System Design Specification
├── contracts.json              # Sample contract definition file for local CI checks
├── docker-compose.yml          # Local infrastructure (PostgreSQL 16 + Redis 7)
├── package.json                # Project dependencies and script scripts
│
├── ci/
│   └── check-contracts.js      # Node CLI script executed by CI/CD workflows
│
├── dashboard/                  # React + Vite frontend dashboard
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx             # Main Dashboard interface (Services, Diff Viewer, Checks)
│       ├── main.jsx
│       └── index.css           # Glassmorphism design system & styling
│
├── sdk/                        # Consumer Field-Usage SDK (@contractguard/sdk)
│   ├── events.js               # Event consumer payload wrapper (BullMQ, RabbitMQ, etc.)
│   ├── http.js                 # HTTP response proxy wrapper and reporter
│   ├── proxy.js                # Recursive JavaScript Proxy usage tracker
│   └── index.js                # Shared SDK exports
│
├── scripts/
│   └── demo-e2e.js             # End-to-End demonstration script
│
├── src/                        # Core Registry API & Engine
│   ├── server.js               # Express application entry point
│   ├── db/
│   │   ├── index.js            # PostgreSQL pool & in-memory fallback handler
│   │   └── schema.sql          # Relational database schema definition
│   ├── diff/
│   │   ├── engine.js           # Core usage-aware diffing logic
│   │   └── flatten.js          # Dot-path recursive schema flattener
│   ├── registry/
│   │   └── service.js          # Persistence layer (PostgreSQL + Fallback Store)
│   ├── routes/
│   │   ├── auth.js             # API Key authentication middleware
│   │   └── contracts.js        # Express endpoints (/services, /contracts, /check, etc.)
│   └── workers/
│       └── notificationWorker.js # BullMQ notification worker & Slack webhooks
│
└── test/
    └── diff-engine.test.js     # Vitest unit tests for diff engine logic
```

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` or set the following environment variables:

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | Port for the Express Registry API server |
| `API_KEY` | `cg_secret_key_123` | Shared secret key for authenticating write API calls |
| `DATABASE_URL` | `postgres://contractguard:password@localhost:5432/contractguard` | PostgreSQL connection URI |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection URI for BullMQ queues |
| `SLACK_WEBHOOK_URL` | *(Optional)* | Slack Webhook URL for alerting affected consumer teams |

---

## 🚀 Quickstart Guide

### Prerequisites
- **Node.js**: v20 or higher
- **npm**: v10 or higher
- **Docker & Docker Compose**: (Optional, for running local PostgreSQL & Redis)

---

### Step 1: Install Dependencies
Install dependencies for both the core repository and dashboard:

```bash
# Install root workspace dependencies
npm install

# Install dashboard dependencies
cd dashboard && npm install && cd ..
```

---

### Step 2: Start Infrastructure (Postgres + Redis)
Spin up PostgreSQL and Redis using Docker Compose:

```bash
docker compose up -d
```

> [!NOTE]
> If PostgreSQL or Redis are not running, ContractGuard gracefully degrades to an **in-memory database fallback** and **direct console stub logging** so you can test the application without any infrastructure dependencies.

---

### Step 3: Run the Server and Background Worker

In separate terminal tabs:

```bash
# Terminal 1: Start Registry Server in Development Mode
npm run dev

# Terminal 2: Start BullMQ Async Notification Worker
npm run worker

# Terminal 3: Start Dashboard Frontend
cd dashboard && npm run dev
```

The services will be available at:
- **Registry API**: `http://localhost:4000`
- **Dashboard Web UI**: `http://localhost:5173`

---

## 🧪 Testing & Demos

### 1. Run Unit Tests (Vitest)
Executes unit tests covering all diff engine evaluation rules, nested dot-path resolution, type changes, array handling, and consumer matching:

```bash
# Run unit test suite once
npm test

# Run unit test suite in watch mode
npm run test:watch
```

---

### 2. Run Usage-Aware E2E Demo Script
Demonstrates ContractGuard's core value proposition:
1. Registers `user-service` with `GET /users/:id` endpoint.
2. Registers consumer usages: `order-service` (reads `id`, `email`) and `shipping-service` (reads `id`, `address.zip`).
3. **Scenario A (Additive Change)**: Adds `address.country` field $\rightarrow$ **PASSES**.
4. **Scenario B (Breaking Change)**: Removes `address.zip` field $\rightarrow$ **FAILS & BLOCKS PR** because `shipping-service` reads it.

```bash
node scripts/demo-e2e.js
```

---

### 3. Run Local CI Schema Check
Simulates a GitHub Actions CI check by reading `contracts.json` and checking it against the running registry:

```bash
npm run ci:check
```

---

## 📦 Consumer SDK Integration Guide

ContractGuard provides lightweight SDK handlers for both HTTP services and event-driven microservices.

### HTTP Response Tracking (`sdk/http.js`)

Wrap response data in consumer services. Accessed properties are automatically recorded and flushed to ContractGuard periodically:

```javascript
import { ContractGuardHttpSdk } from "../sdk/http.js";

const contractGuard = new ContractGuardHttpSdk({
  consumerService: "order-service",
  registryUrl: "http://localhost:4000",
  apiKey: "cg_secret_key_123",
  flushIntervalMs: 60000, // Flush usage every 60 seconds
});

// Inside your HTTP client / API call:
async function getUser(userId) {
  const response = await fetch(`http://user-service/users/${userId}`);
  const data = await response.json();

  // Wrap response in usage-tracking proxy
  const user = contractGuard.trackResponse("user-service", "GET /users/:id", data);

  // Application code accesses fields:
  console.log(user.id);
  console.log(user.email);
  // 'id' and 'email' dot-paths are automatically tracked!

  return user;
}
```

---

### Async Event Tracking (`sdk/events.js`)

Wrap message processor handlers in BullMQ or RabbitMQ workers:

```javascript
import { ContractGuardEventSdk } from "../sdk/events.js";

const eventGuard = new ContractGuardEventSdk({
  consumerService: "notification-service",
  registryUrl: "http://localhost:4000",
  apiKey: "cg_secret_key_123",
});

// Wrap event processor function:
const processOrderCreated = eventGuard.wrapEventProcessor(
  "order-service",
  "order.created",
  async (eventPayload) => {
    // Only accessed fields are recorded:
    sendEmail(eventPayload.customer.email, eventPayload.orderId);
  }
);
```

> [!TIP]
> **Fail-Open Architecture:** The ContractGuard SDK never blocks or throws errors in client applications if the ContractGuard Registry API is unreachable. Network calls log a subtle warning and fail open cleanly.

---

## 🛠️ GitHub Actions Integration

To enforce usage-aware contract checks on Pull Requests, add `.github/workflows/contract-check.yml`:

```yaml
name: ContractGuard Schema Check

on:
  pull_request:
    branches: [ main, master ]

jobs:
  check-contracts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install dependencies
        run: npm ci

      - name: Start Registry Server
        env:
          PORT: 4000
          API_KEY: ${{ secrets.CONTRACTGUARD_API_KEY }}
        run: |
          node src/server.js &
          sleep 3

      - name: Execute Contract Check
        run: npm run ci:check
```

---

## 📖 API Documentation Reference

For comprehensive endpoint specifications, Zod schemas, request/response bodies, and cURL examples, see [api.md](file:///c:/Users/Lenovo/Desktop/contract-guard/api.md).

---

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.
