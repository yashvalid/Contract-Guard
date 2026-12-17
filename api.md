# ContractGuard Registry API Documentation

Welcome to the **ContractGuard Registry API** reference. ContractGuard provides a usage-aware contract-testing and schema-drift detection platform for microservices.

The Registry API is responsible for managing service registrations, storing contract schema versions, recording active consumer field usage, executing contract diff checks, and emitting notifications when breaking schema changes are detected.

---

## 1. General API Information

### Base URL
```
http://localhost:4000
```
*(Default port is `4000`, configurable via the `PORT` environment variable)*

### Content Type
All requests and responses use standard `application/json` format unless explicitly noted otherwise.

### Authentication & Security
The Registry API supports multi-tenant user isolation. Each user registers their own account and receives an isolated workspace, personal API key, and JWT session. All microservices, contracts, checks, and consumer dependencies are scoped strictly to the authenticated user.

#### 1. HttpOnly Cookie Authentication (Browser Dashboard)
For web applications and browsers, authentication uses a secure **`httpOnly` cookie** named `token`.
- **Cookie Security:** Flags include `HttpOnly; Path=/; SameSite=Lax; Max-Age=7d`.
- **XSS Protection:** Client-side JavaScript cannot read or modify the token cookie, safeguarding credentials against cross-site scripting (XSS) attacks.
- **Gated Access:** Anyone visiting the app without a valid authenticated session automatically lands on the **Landing / Sign In** page. Unauthenticated visitors cannot access the registry dashboard. Once signed in, the session cookie is saved and grants full access to the user's isolated workspace.
- **Usage:** In client fetch requests, pass `credentials: "include"`.

#### 2. Header Authentication (CI/CD & Headless SDK)
For CLI scripts (`ci/check-contracts.js`), automated GitHub Actions, or headless backend SDK telemetry flushes, authentication is accepted via either of the following headers:

| Header / Cookie | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `token` (Cookie) | `httpOnly cookie` | Recommended (Web) | Secure session cookie automatically issued upon login/register | `Cookie: token=eyJhbGci...` |
| `Authorization` | `string` (Header) | Optional | Bearer JWT token from login/registration | `Bearer eyJhbGciOiJIUzI1NiIsInR5...` |
| `x-api-key` | `string` (Header) | Optional | User personal API key (for CI/CD & SDK) | `cg_live_9b4e1f72c3d8a1e2049b817f` |

*\* At least one valid authentication credential (`httpOnly` session cookie, `Authorization` Bearer token, or `x-api-key`) is required for protected operations. Public routes include `GET /health`, `POST /auth/register`, and `POST /auth/login`.*

> [!NOTE]
> For backwards compatibility, the legacy default key `cg_secret_key_123` maps automatically to the pre-seeded Demo User (`demo@contractguard.io`).


---

## 2. Core Data Models & Schemas

### 2.1 Field Types (`FieldType`)
Represents supported primitive and complex JSON field types:
- `"string"`
- `"number"`
- `"boolean"`
- `"object"`
- `"array"`
- `"null"`

### 2.2 Schema Field (`SchemaField`)
Recursive structure describing a schema field:
```typescript
interface SchemaField {
  name: string;
  type: FieldType;
  required: boolean;
  nullable?: boolean;
  children?: SchemaField[]; // Mandatory for type: "object"
  items?: SchemaField;      // Mandatory for type: "array"
}
```

### 2.3 Interaction Types (`InteractionType`)
Defines the communication context for a contract:
- `"http_response"`: REST HTTP response body
- `"http_request"`: REST HTTP request body / path params
- `"event"`: Asynchronous message queue / event bus payload

### 2.4 Change Severity (`ChangeSeverity`)
- `"breaking"`: Directly impacts at least one active consumer or breaks request/event input requirements. Causes check failure (`verdict: "fail"`).
- `"non_breaking"`: Schema structure changed (e.g. field removed or type changed), but no active consumers access this path.
- `"additive"`: Schema safely expanded (e.g. optional field added, or response field added).

---

## 3. API Endpoint Reference

### Summary of Endpoints

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :---: | :--- |
| `POST` | [`/auth/register`](#31-post-authregister) | No | Create user account, isolated workspace & set httpOnly cookie |
| `POST` | [`/auth/login`](#32-post-authlogin) | No | Authenticate user & set httpOnly session cookie |
| `POST` | [`/auth/logout`](#33-post-authlogout) | No | Clear httpOnly session cookie and terminate session |
| `GET` | [`/auth/me`](#34-get-authme) | Yes | Get active user profile and API key |
| `POST` | [`/auth/regenerate-api-key`](#35-post-authregenerate-api-key) | Yes | Generate a new personal API key |
| `PUT` | [`/auth/checklist`](#36-put-authchecklist) | Yes | Update user platform guide & checklist progress |
| `GET` | [`/health`](#37-get-health) | No | System health check |
| `POST` | [`/services`](#37-post-services) | Yes | Register or update a service |
| `GET` | [`/services`](#38-get-services) | Yes | List all registered services for active user |
| `POST` | [`/contracts`](#39-post-contracts) | Yes | Publish a contract schema version |
| `GET` | [`/services/:name/contracts`](#310-get-servicesnamecontracts) | Yes | Get contract history for a service |
| `POST` | [`/consumers`](#311-post-consumers) | Yes | Report/update consumer field usage |
| `POST` | [`/check`](#312-post-check) | Yes | Run usage-aware contract check |
| `GET` | [`/checks`](#313-get-checks) | Yes | Retrieve recent check results for active user |

---

### 3.1 `POST /auth/register`
Creates a new user account with its own isolated workspace and generates a personal API key and JWT session token. Also sets a secure `httpOnly` cookie (`token`).

- **Authentication:** None (Public)
- **Cookies Set:** `token=<JWT>; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`

#### Request Body
```json
{
  "name": "Alice Developer",
  "email": "alice@company.com",
  "password": "securepassword123"
}
```

#### Response (201 Created)
```json
{
  "user": {
    "id": "761d7658-0051-4096-857c-611ff6031267",
    "name": "Alice Developer",
    "email": "alice@company.com",
    "apiKey": "cg_live_9b4e1f72c3d8a1e2049b817fa6b782c1",
    "createdAt": "2026-10-10T21:00:00.000Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

### 3.2 `POST /auth/login`
Authenticates an existing user and returns their profile, personal API key, and JWT token. Also sets a secure `httpOnly` cookie (`token`).

- **Authentication:** None (Public)
- **Cookies Set:** `token=<JWT>; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`

#### Request Body
```json
{
  "email": "alice@company.com",
  "password": "securepassword123"
}
```

#### Response (200 OK)
```json
{
  "user": {
    "id": "761d7658-0051-4096-857c-611ff6031267",
    "name": "Alice Developer",
    "email": "alice@company.com",
    "apiKey": "cg_live_9b4e1f72c3d8a1e2049b817fa6b782c1",
    "createdAt": "2026-10-10T21:00:00.000Z"
  },
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

---

### 3.3 `POST /auth/logout`
Clears the `httpOnly` session cookie on the browser, signing the user out and redirecting them to the landing page.

- **Authentication:** None (Public)
- **Cookies Cleared:** `token=; Path=/; HttpOnly; Expires=Thu, 01 Jan 1970 00:00:00 GMT`

#### Response (200 OK)
```json
{
  "message": "Signed out successfully"
}
```

---

### 3.4 `GET /auth/me`
Retrieves the currently authenticated user's profile and API key.

- **Authentication:** Required (`Authorization: Bearer <token>` or `x-api-key`)

#### Response (200 OK)
```json
{
  "user": {
    "id": "761d7658-0051-4096-857c-611ff6031267",
    "name": "Alice Developer",
    "email": "alice@company.com",
    "apiKey": "cg_live_9b4e1f72c3d8a1e2049b817fa6b782c1"
  }
}
```

---

### 3.5 `POST /auth/regenerate-api-key`
Regenerates the user's personal API key.

- **Authentication:** Required (`Authorization: Bearer <token>`, `x-api-key`, or `httpOnly` cookie)

#### Response (200 OK)
```json
{
  "apiKey": "cg_live_f8931b67c8230ea19018bc9a87163ef2"
}
```

---

### 3.6 `PUT /auth/checklist`
Persists the user's onboarding guide and feature navigation checklist state in PostgreSQL. Ensures progress syncs across login sessions and prevents the checklist from popping up again once fully completed.

- **Authentication:** Required (`httpOnly` cookie, Bearer token, or `x-api-key`)
- **Content-Type:** `application/json`

#### Request Body
```json
{
  "items": {
    "register_service": true,
    "publish_contract": true,
    "map_consumer_usage": true,
    "inspect_diff": true
  },
  "completed": false
}
```

#### Response (200 OK)
```json
{
  "success": true,
  "checklistProgress": {
    "register_service": true,
    "publish_contract": true,
    "map_consumer_usage": true,
    "inspect_diff": true
  },
  "checklistCompleted": false
}
```

---

### 3.7 `GET /health`

Returns the operational health status of the Registry API.

- **Authentication:** None (Public)
- **Headers:** None required

#### Response (200 OK)
```json
{
  "status": "ok",
  "service": "contract-guard-registry",
  "timestamp": "2026-08-30T15:43:40.000Z"
}
```

#### Example cURL
```bash
curl -X GET http://localhost:4000/health
```

---

### 3.7 `POST /services`
Registers a new microservice in ContractGuard or updates its repository URL.

- **Authentication:** Required (`httpOnly` cookie, `x-api-key`, or Bearer token)

#### Request Body
```json
{
  "name": "user-service",
  "repoUrl": "https://github.com/my-org/user-service"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `name` | `string` | **Yes** | Unique service name identifier |
| `repoUrl` | `string` | Optional | Service repository URL |

#### Response (201 Created)
```json
{
  "id": "s-11111111-1111-1111-1111-111111111111",
  "name": "user-service",
  "repo_url": "https://github.com/my-org/user-service",
  "created_at": "2026-08-30T12:00:00.000Z"
}
```

#### Example cURL
```bash
curl -X POST http://localhost:4000/services \
  -H "Content-Type: application/json" \
  -H "x-api-key: cg_secret_key_123" \
  -d '{
    "name": "user-service",
    "repoUrl": "https://github.com/my-org/user-service"
  }'
```

---

### 3.8 `GET /services`
Retrieves all microservices currently registered for the authenticated user.

- **Authentication:** Required (`httpOnly` cookie, `x-api-key`, or Bearer token)

#### Response (200 OK)
```json
[
  {
    "id": "s-11111111-1111-1111-1111-111111111111",
    "name": "user-service",
    "repo_url": "https://github.com/my-org/user-service",
    "created_at": "2026-08-30T12:00:00.000Z"
  },
  {
    "id": "s-22222222-2222-2222-2222-222222222222",
    "name": "order-service",
    "repo_url": "https://github.com/my-org/order-service",
    "created_at": "2026-08-30T12:05:00.000Z"
  }
]
```

#### Example cURL
```bash
curl -X GET http://localhost:4000/services \
  -H "x-api-key: cg_secret_key_123"
```

---

### 3.9 `POST /contracts`
Publishes a new schema version for a specific service endpoint or async event.

- **Authentication:** Required (`x-api-key`)

#### Request Body
```json
{
  "service": "user-service",
  "endpoint": "GET /users/:id",
  "interactionType": "http_response",
  "version": "1.0.0",
  "fields": [
    { "name": "id", "type": "string", "required": true },
    { "name": "email", "type": "string", "required": true },
    { "name": "name", "type": "string", "required": true },
    {
      "name": "address",
      "type": "object",
      "required": true,
      "children": [
        { "name": "street", "type": "string", "required": true },
        { "name": "city", "type": "string", "required": true },
        { "name": "zip", "type": "string", "required": true }
      ]
    }
  ]
}
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `service` | `string` | **Yes** | Producer service name |
| `endpoint` | `string` | **Yes** | Endpoint path (e.g. `GET /users/:id`) or event topic (e.g. `event:order.created`) |
| `interactionType` | `string` | **Yes** | One of `"http_response"`, `"http_request"`, `"event"` |
| `version` | `string` | **Yes** | Schema version (SemVer or Git SHA) |
| `fields` | `SchemaField[]` | **Yes** | Array of schema fields |

#### Response (201 Created)
```json
{
  "id": "c-101",
  "service_id": "s-11111111-1111-1111-1111-111111111111",
  "service_name": "user-service",
  "endpoint": "GET /users/:id",
  "interaction_type": "http_response",
  "version": "1.0.0",
  "schema": {
    "service": "user-service",
    "endpoint": "GET /users/:id",
    "interactionType": "http_response",
    "version": "1.0.0",
    "fields": [...]
  },
  "created_at": "2026-08-30T12:10:00.000Z"
}
```

#### Example cURL
```bash
curl -X POST http://localhost:4000/contracts \
  -H "Content-Type: application/json" \
  -H "x-api-key: cg_secret_key_123" \
  -d '{
    "service": "user-service",
    "endpoint": "GET /users/:id",
    "interactionType": "http_response",
    "version": "1.0.0",
    "fields": [
      { "name": "id", "type": "string", "required": true },
      { "name": "email", "type": "string", "required": true }
    ]
  }'
```

---

### 3.10 `GET /services/:name/contracts`
Retrieves historical contract versions published by a given service.

- **Authentication:** Optional
- **URL Parameters:**
  - `name` (string): Producer service name (e.g., `user-service`)

#### Response (200 OK)
```json
[
  {
    "id": "c-102",
    "service_id": "s-11111111-1111-1111-1111-111111111111",
    "service_name": "user-service",
    "endpoint": "GET /users/:id",
    "interaction_type": "http_response",
    "version": "1.1.0",
    "schema": { ... },
    "created_at": "2026-08-30T14:00:00.000Z"
  },
  {
    "id": "c-101",
    "service_id": "s-11111111-1111-1111-1111-111111111111",
    "service_name": "user-service",
    "endpoint": "GET /users/:id",
    "interaction_type": "http_response",
    "version": "1.0.0",
    "schema": { ... },
    "created_at": "2026-08-30T12:10:00.000Z"
  }
]
```

#### Example cURL
```bash
curl -X GET http://localhost:4000/services/user-service/contracts
```

---

### 3.11 `POST /consumers`
Reports active consumer field usage collected at runtime by SDK proxies. Upserts field usage for the `(consumerService, producerService, endpoint)` tuple.

- **Authentication:** Required (`x-api-key`)

#### Request Body
```json
{
  "consumerService": "order-service",
  "producerService": "user-service",
  "endpoint": "GET /users/:id",
  "interactionType": "http_response",
  "fieldsUsed": [
    "id",
    "email",
    "address.zip"
  ]
}
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `consumerService` | `string` | **Yes** | Service consuming the API/event |
| `producerService` | `string` | **Yes** | Service publishing the API/event |
| `endpoint` | `string` | **Yes** | Endpoint path or event topic |
| `interactionType` | `string` | **Yes** | `"http_response"`, `"http_request"`, or `"event"` |
| `fieldsUsed` | `string[]` | **Yes** | Dot-separated property paths actually accessed by consumer code |

#### Response (200 OK)
```json
{
  "id": "u-201",
  "consumer_service_id": "s-22222222-2222-2222-2222-222222222222",
  "consumer_service_name": "order-service",
  "producer_service_id": "s-11111111-1111-1111-1111-111111111111",
  "producer_service_name": "user-service",
  "endpoint": "GET /users/:id",
  "interaction_type": "http_response",
  "fields_used": ["id", "email", "address.zip"],
  "last_reported_at": "2026-08-30T15:00:00.000Z"
}
```

#### Example cURL
```bash
curl -X POST http://localhost:4000/consumers \
  -H "Content-Type: application/json" \
  -H "x-api-key: cg_secret_key_123" \
  -d '{
    "consumerService": "order-service",
    "producerService": "user-service",
    "endpoint": "GET /users/:id",
    "interactionType": "http_response",
    "fieldsUsed": ["id", "email", "address.zip"]
  }'
```

---

### 3.12 `POST /check`
Performs a usage-aware contract diff check for a proposed schema version against the last stored version and active consumer usage data.

If breaking changes are detected (`verdict: "fail"`), a background notification job is enqueued to BullMQ / Slack.

- **Authentication:** Required (`x-api-key`)

#### Request Body
```json
{
  "service": "user-service",
  "endpoint": "GET /users/:id",
  "interactionType": "http_response",
  "newVersion": "2.0.0",
  "fields": [
    { "name": "id", "type": "string", "required": true },
    { "name": "email", "type": "string", "required": true },
    {
      "name": "address",
      "type": "object",
      "required": true,
      "children": [
        { "name": "street", "type": "string", "required": true },
        { "name": "city", "type": "string", "required": true }
      ]
    }
  ],
  "triggeredBy": "PR #88"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `service` | `string` | **Yes** | Producer service name |
| `endpoint` | `string` | **Yes** | Endpoint path or event topic |
| `interactionType` | `string` | Optional | Interaction type (defaults to latest contract type or `"http_response"`) |
| `newVersion` | `string` | **Yes** | Proposed schema version |
| `fields` | `SchemaField[]` | **Yes** | Proposed schema field array |
| `triggeredBy` | `string` | Optional | Trigger identifier (e.g. `PR #88`, `CI Runner`, `Local CLI`) |

#### Response (200 OK - Passing Check)
```json
{
  "service": "user-service",
  "endpoint": "GET /users/:id",
  "fromVersion": "1.0.0",
  "toVersion": "1.1.0",
  "changes": [
    {
      "path": "address.country",
      "kind": "field_added",
      "severity": "additive",
      "affectedConsumers": [],
      "detail": "New optional field 'address.country' added."
    }
  ],
  "verdict": "pass"
}
```

#### Response (200 OK - Failing Check)
```json
{
  "service": "user-service",
  "endpoint": "GET /users/:id",
  "fromVersion": "1.1.0",
  "toVersion": "2.0.0",
  "changes": [
    {
      "path": "address.zip",
      "kind": "field_removed",
      "severity": "breaking",
      "affectedConsumers": ["order-service"],
      "detail": "Field 'address.zip' was removed. Breaks consumers: order-service."
    }
  ],
  "verdict": "fail"
}
```

#### Example cURL
```bash
curl -X POST http://localhost:4000/check \
  -H "Content-Type: application/json" \
  -H "x-api-key: cg_secret_key_123" \
  -d '{
    "service": "user-service",
    "endpoint": "GET /users/:id",
    "interactionType": "http_response",
    "newVersion": "1.1.0",
    "fields": [
      { "name": "id", "type": "string", "required": true },
      { "name": "email", "type": "string", "required": true }
    ],
    "triggeredBy": "PR #42"
  }'
```

---

### 3.13 `GET /checks`
Retrieves recent contract evaluation check records.

- **Authentication:** Optional
- **Query Parameters:**
  - `service` (string, optional): Filter checks by producer service name
  - `endpoint` (string, optional): Filter checks by endpoint path or event name

#### Response (200 OK)
```json
[
  {
    "id": "chk-301",
    "service_id": "s-11111111-1111-1111-1111-111111111111",
    "service_name": "user-service",
    "endpoint": "GET /users/:id",
    "from_version": "1.0.0",
    "to_version": "1.1.0",
    "verdict": "pass",
    "diff_result": {
      "service": "user-service",
      "endpoint": "GET /users/:id",
      "fromVersion": "1.0.0",
      "toVersion": "1.1.0",
      "changes": [ ... ],
      "verdict": "pass"
    },
    "triggered_by": "PR #42",
    "created_at": "2026-08-30T15:15:00.000Z"
  }
]
```

#### Example cURL
```bash
curl -X GET "http://localhost:4000/checks?service=user-service"
```

---

## 4. Common Error Responses

### 4.1 Bad Request (400 Bad Request)
Occurs when the request body fails Zod validation:
```json
{
  "error": "Invalid request body",
  "details": {
    "service": {
      "_errors": ["Required"]
    }
  }
}
```

### 4.2 Unauthorized (401 Unauthorized)
Occurs when `x-api-key` is missing or invalid on protected endpoints:
```json
{
  "error": "Unauthorized: Invalid or missing x-api-key header"
}
```

### 4.3 Internal Server Error (500 Internal Server Error)
Occurs during unhandled runtime or database exceptions:
```json
{
  "error": "Database error connection failed"
}
```


---

## Workspace Settings, Consumer Management & GitHub OAuth

### `PUT /auth/settings`
Update per-workspace alert webhook URL (Slack or Discord) and consumer field retention TTL (`1–365` days).
- **Body**: `{ "alertWebhookUrl": "https://hooks.slack.com/...", "consumerTtlDays": 30 }`
- **Response**: `{ "user": { ... } }`

### `GET /consumers`
List active consumer dependencies for the authenticated workspace (stale fields past `consumerTtlDays` are pruned automatically).
- **Query**: `?producer=<serviceName>` (optional)
- **Response**: `[{ "id", "consumerService", "producerService", "endpoint", "interactionType", "fieldsUsed", "lastReportedAt" }]`

### `DELETE /consumers/:id`
Remove a consumer usage dependency record by ID.
- **Response**: `{ "deleted": true }`

### `GET /auth/github` & `GET /auth/github/callback`
Public GitHub OAuth 2.0 sign-up / sign-in flow (`scope=repo read:user user:email`). Creates or links a user account, encrypts the GitHub token at rest with AES-256-GCM, sets the session cookie, and redirects to `FRONTEND_URL`.

### `GET /github/status`, `GET /github/connect`, `POST /github/disconnect`
Check GitHub OAuth configuration/connection status, link GitHub to an existing workspace, or disconnect.

### `GET /github/repos`
List the connected user's GitHub repositories (`id`, `name`, `fullName`, `owner`, `htmlUrl`, `private`, `defaultBranch`).

### `POST /github/repos/scan`
Import a GitHub repository as a service and auto-scan `contracts.json` or OpenAPI/Swagger specs (`.yaml`, `.yml`, `.json`, or an explicit `specPath`).
- **Body**: `{ "owner": "org", "repo": "user-service", "branch": "main", "specPath": "docs/openapi.yaml", "mode": "publish" | "check" }`
- **Response**: `{ "service", "specFile", "importedCount", "checkedCount", "checks", "message" }`
