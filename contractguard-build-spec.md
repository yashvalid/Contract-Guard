# ContractGuard — Full Build Specification

## What this is

A contract-testing / schema-drift-detection platform for microservices. Services
register the schemas they produce (HTTP responses, request bodies, and async
event payloads). Consumer services report which fields they actually read.
On every deploy/PR, ContractGuard diffs the proposed schema against the last
known version and blocks the change **only if it actually breaks a real
consumer** — not on every cosmetic schema change. This is the core
differentiator: usage-aware breaking-change detection, not naive schema diffing.

Build this as a TypeScript monorepo. Target stack: Node.js, Express,
PostgreSQL, Redis, BullMQ, Docker, GitHub Actions, React (dashboard only).

---

## 1. Goals / non-goals

**Goals:**
- Detect breaking changes to REST endpoints (response + request shape) before merge.
- Detect breaking changes to async event payloads (message queue / event bus) before merge.
- Distinguish "technically different schema" from "actually breaks a consumer" using real field-usage data, not manual annotation.
- Block merges via a GitHub Actions check when a breaking change is detected.
- Notify affected consumer teams asynchronously without slowing down the CI check.
- Provide a dashboard to browse registered services, contract history, and check results.

**Non-goals (explicitly skip these — don't scope-creep):**
- Full JSON Schema / OpenAPI spec compliance — support a simplified schema shape (see §2).
- Multi-region / multi-cluster deployment — single Postgres + single Redis instance is fine.
- Auth/RBAC beyond a single shared API key for the registry API — this is a portfolio project, not a product.
- GraphQL schema diffing — REST + events only, unless you have leftover time.

---

## 2. Core data model

### TypeScript types (already built and tested — reuse as-is)

```ts
export type FieldType = "string" | "number" | "boolean" | "object" | "array" | "null";

export interface SchemaField {
  name: string;
  type: FieldType;
  required: boolean;
  nullable?: boolean;
  children?: SchemaField[]; // for type: "object"
  items?: SchemaField;      // for type: "array"
}

export type InteractionType = "http_response" | "http_request" | "event";

export interface ContractSchema {
  service: string;
  endpoint: string;          // "GET /users/:id" OR "event:order.created"
  interactionType: InteractionType;
  version: string;           // semver or content hash
  fields: SchemaField[];
}

export interface ConsumerUsage {
  consumerService: string;
  producerService: string;
  endpoint: string;
  interactionType: InteractionType;
  fieldsUsed: string[];      // dot-paths, e.g. "user.address.zip"
}

export type ChangeSeverity = "breaking" | "non_breaking" | "additive";

export interface FieldChange {
  path: string;
  kind: "field_removed" | "field_added" | "type_changed" | "required_added" | "nullable_removed";
  severity: ChangeSeverity;
  affectedConsumers: string[];
  detail: string;
}

export interface DiffResult {
  service: string;
  endpoint: string;
  fromVersion: string;
  toVersion: string;
  changes: FieldChange[];
  verdict: "pass" | "fail";
}
```

### Postgres schema

```sql
CREATE TABLE services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  repo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id),
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('http_response','http_request','event')),
  version TEXT NOT NULL,
  schema JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (service_id, endpoint, version)
);
CREATE INDEX idx_contracts_lookup ON contracts (service_id, endpoint, created_at DESC);

CREATE TABLE consumer_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consumer_service_id UUID REFERENCES services(id),
  producer_service_id UUID REFERENCES services(id),
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL,
  fields_used TEXT[] NOT NULL,
  last_reported_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (consumer_service_id, producer_service_id, endpoint)
);

CREATE TABLE checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id),
  endpoint TEXT NOT NULL,
  from_version TEXT,
  to_version TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('pass','fail')),
  diff_result JSONB NOT NULL,
  triggered_by TEXT, -- e.g. "PR#42"
  created_at TIMESTAMPTZ DEFAULT now()
);
```

---

## 3. Diff engine (build first, already spec'd and tested)

Implement `diffContracts(oldSchema, newSchema, consumers): DiffResult` with these rules:

1. **Field removed:**
   - If ≥1 consumer's `fieldsUsed` includes this path → `breaking`.
   - If no consumer reads it (or no usage data exists) → `non_breaking`.
2. **Field type changed:** breaking if any consumer reads that path, else non_breaking.
3. **New field added, `required: true`:** always `breaking` for `http_request`/`event` interaction types (existing producers of the request/event won't include it). For `http_response`, treat as `additive` (server adding a field to a response never breaks a reader).
4. **New field added, `required: false`:** always `additive`.
5. **Nullable removed** (field was nullable, now isn't) on a field a consumer reads: `non_breaking` — consumers only ever get *more* certainty, never less.
6. Support nested `object` and `array` fields via dot-path flattening (`address.zip`, `items.items.sku` for arrays of objects).
7. `verdict = "fail"` if any change has `severity: "breaking"`, else `"pass"`.

Write these as actual unit tests, not just described behavior:
- Removed field, consumer reads it → fail
- Removed field, no consumer reads it → pass
- New required field on a request/event → fail
- New optional field → pass, additive
- New field on a response → pass, additive (not breaking even if required)
- Nested object field removed, consumer reads nested path → fail
- Type change on a field with no consumers → pass

---

## 4. Registry API (Express)

Endpoints, all under a shared `x-api-key` header check:

- `POST /services` — register a service `{ name, repoUrl }`
- `POST /contracts` — publish a new schema version `{ service, endpoint, interactionType, version, fields }`. Store in `contracts`.
- `POST /consumers` — report/update field usage `{ consumerService, producerService, endpoint, interactionType, fieldsUsed }`. Upsert into `consumer_usage`.
- `POST /check` — run a check: `{ service, endpoint, newVersion, fields }`. Looks up the most recent stored contract for that service+endpoint as `oldSchema`, pulls all rows from `consumer_usage` where `producerService` matches, calls `diffContracts`, stores the result in `checks`, enqueues a BullMQ notification job if verdict is `fail`, and returns the `DiffResult` as JSON.
- `GET /services/:name/contracts` — contract history for the dashboard.
- `GET /checks?service=&endpoint=` — recent check results for the dashboard.

Validate all request bodies with `zod`.

---

## 5. Consumer field-usage SDK

Two variants, both published as one small npm package (`@contractguard/sdk`) with two entry points.

### 5a. HTTP variant (`sdk/http.ts`)
Wrap the consumer's HTTP client. When a response is received, wrap the parsed JSON in a `Proxy` that records every property path accessed (recursively, for nested access too). On an interval (e.g. every 60s) or on process exit, POST accumulated `fieldsUsed` per producer/endpoint to `/consumers`.

### 5b. Event variant (`sdk/events.ts`)
Same Proxy-based tracking, but wrapped around the message payload inside a BullMQ `Worker`'s processor function (or whatever queue client is used) before the consumer's actual handler runs.

Both variants should fail open: if the SDK can't reach the registry API, log a warning and do not block the consumer's normal operation.

---

## 6. BullMQ async notification worker

- Queue: `contractguard-notifications`.
- Job enqueued by `POST /check` when verdict is `fail`. Job payload: the `DiffResult` plus a list of affected consumer service names.
- Worker: sends a Slack webhook message (or console/email stub if no real Slack workspace) per affected consumer team, listing the specific breaking fields and the PR/version that caused it.
- Add basic retry (3 attempts, exponential backoff) in case the Slack webhook call fails.
- This keeps `POST /check` fast — it returns as soon as the job is enqueued, not after notifications are delivered.

---

## 7. GitHub Actions integration

- A GitHub Action (or a plain Node CLI script triggered from a workflow YAML) that:
  1. On `pull_request`, extracts the service's current schema definitions (either from OpenAPI/TS type annotations you parse, or from a checked-in `contracts.json` file per service — the checked-in file is simpler and fine for a portfolio project).
  2. POSTs each changed endpoint/event to `/check`.
  3. If any check returns `verdict: "fail"`, the Action fails the check and posts a PR comment listing each breaking change and which consumer it affects (use the GitHub API to post the comment, or `actions/github-script`).
  4. If all checks pass, the Action succeeds silently (or posts a small "no breaking changes" comment).

---

## 8. Dashboard (React, minimal)

Three views, no auth needed for a portfolio demo:
- **Services list** — all registered services.
- **Service detail** — contract version history for each endpoint, with a version-to-version diff view (reuse `DiffResult` rendering).
- **Recent checks** — table of recent `checks` rows, verdict badge (pass/fail), expandable to see the full `FieldChange[]` list.

Keep this thin — it exists to make the project demoable in an interview, not to be a polished product.

---

## 9. Repo structure

```
contract-guard/
  src/
    diff/           # engine.ts, flatten.ts, types.ts (done)
    registry/        # db access layer
    routes/           # Express route handlers
    workers/          # BullMQ notification worker
    db/               # migrations, pg client
  sdk/
    http.ts
    events.ts
  test/
    diff-engine.test.ts   # done
    registry.test.ts
  ci/
    check-contracts.ts     # the GitHub Action's script
  dashboard/           # separate React app (Vite)
  docker-compose.yml    # postgres + redis for local dev
  .github/workflows/contract-check.yml
```

---

## 10. Build order (do it in this sequence, each step demoable on its own)

1. **Diff engine + tests** — done, don't touch again unless a bug surfaces.
2. **Postgres schema + Express registry API** (`/services`, `/contracts`, `/consumers`, `/check`) — get this fully working and manually testable with `curl` before touching the SDK.
3. **Consumer field-usage SDK** — HTTP variant first, event variant second.
4. **GitHub Actions integration** — even a simplified checked-in-JSON version is enough to demo "blocks a PR."
5. **BullMQ notification worker** — async fan-out on fail.
6. **Dashboard** — last, since it's the least technically interesting part but the most visually demoable.

---

