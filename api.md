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

### Authentication Header
The Registry API requires an API key for write operations and protected endpoints:

| Header | Type | Required | Description | Example |
| :--- | :--- | :--- | :--- | :--- |
| `x-api-key` | `string` | **Yes** (Except public `GET`) | API Authentication key | `cg_secret_key_123` |

> [!NOTE]
> Unauthenticated `GET` requests (such as `GET /services`, `GET /services/:name/contracts`, and `GET /checks`) are allowed to support public UI dashboard access without exposing write capabilities.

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
| `GET` | [`/health`](#31-get-health) | No | System health check |
| `POST` | [`/services`](#32-post-services) | Yes | Register or update a service |
| `GET` | [`/services`](#33-get-services) | Optional | List all registered services |
| `POST` | [`/contracts`](#34-post-contracts) | Yes | Publish a contract schema version |
| `GET` | [`/services/:name/contracts`](#35-get-servicesnamecontracts) | Optional | Get contract history for a service |
| `POST` | [`/consumers`](#36-post-consumers) | Yes | Report/update consumer field usage |
| `POST` | [`/check`](#37-post-check) | Yes | Run usage-aware contract check |
| `GET` | [`/checks`](#38-get-checks) | Optional | Retrieve recent check results |

---

### 3.1 `GET /health`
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

### 3.2 `POST /services`
Registers a new microservice in ContractGuard or updates its repository URL.

- **Authentication:** Required (`x-api-key`)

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

### 3.3 `GET /services`
Retrieves all microservices currently registered in the system.

- **Authentication:** Optional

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

### 3.4 `POST /contracts`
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

### 3.5 `GET /services/:name/contracts`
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

### 3.6 `POST /consumers`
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

### 3.7 `POST /check`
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

### 3.8 `GET /checks`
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
