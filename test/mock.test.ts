import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { generateMockPayload, matchEndpointPath } from "../src/mock/generator.js";
import type { ContractSchema, SchemaField } from "../src/types.js";

const mockGetContractForMock = vi.fn();

vi.mock("../src/registry/service.js", async () => {
  const actual = await vi.importActual<typeof import("../src/registry/service.js")>(
    "../src/registry/service.js"
  );
  return {
    ...actual,
    getContractForMock: (...args: unknown[]) => mockGetContractForMock(...args),
  };
});

import { contractRouter } from "../src/routes/contracts.js";

describe("Mock Payload Generator", () => {
  const sampleFields: SchemaField[] = [
    { name: "id", type: "string", required: true },
    { name: "email", type: "string", required: true },
    { name: "age", type: "number", required: true },
    { name: "active", type: "boolean", required: true },
    { name: "isDeleted", type: "boolean", required: false },
    { name: "nickname", type: "string", required: false, nullable: true },
    { name: "deletedAt", type: "null", required: false, nullable: true },
    {
      name: "address",
      type: "object",
      required: true,
      children: [
        { name: "city", type: "string", required: true },
        { name: "zip", type: "string", required: true },
      ],
    },
    {
      name: "tags",
      type: "array",
      required: true,
      items: { name: "items", type: "string", required: true },
    },
    {
      name: "orders",
      type: "array",
      required: false,
      items: {
        name: "order",
        type: "object",
        required: true,
        children: [
          { name: "orderId", type: "string", required: true },
          { name: "totalPrice", type: "number", required: true },
        ],
      },
    },
  ];

  it("generates deterministic realistic JSON for primitives, nested objects, and arrays", () => {
    const first = generateMockPayload(sampleFields);
    const second = generateMockPayload(sampleFields);

    expect(first).toEqual(second);
    expect(first).toEqual({
      id: "id_001",
      email: "user@example.com",
      age: 30,
      active: true,
      isDeleted: false,
      nickname: "sample_nickname",
      deletedAt: null,
      address: {
        city: "San Francisco",
        zip: "94107",
      },
      tags: ["sample_tag"],
      orders: [
        {
          orderId: "order_001",
          totalPrice: 49.99,
        },
      ],
    });
  });

  it("supports omitting optional fields and nullifying nullable fields", () => {
    const requiredOnly = generateMockPayload(sampleFields, { includeOptional: false });
    expect(requiredOnly).not.toHaveProperty("isDeleted");
    expect(requiredOnly).not.toHaveProperty("nickname");
    expect(requiredOnly).not.toHaveProperty("orders");
    expect(requiredOnly).toHaveProperty("id");

    const nullified = generateMockPayload(sampleFields, { nullifyNullable: true });
    expect(nullified.nickname).toBeNull();
    expect(nullified.deletedAt).toBeNull();
  });

  it("supports custom arrayLength and empty arrays without items", () => {
    const payload = generateMockPayload(
      [
        {
          name: "emails",
          type: "array",
          required: true,
          items: { name: "items", type: "string", required: true },
        },
        { name: "emptyList", type: "array", required: true },
      ],
      { arrayLength: 2 }
    );

    expect(payload).toEqual({
      emails: ["user@example.com", "user2@example.com"],
      emptyList: [],
    });
  });
});

describe("Endpoint Path Matching", () => {
  it("matches literal, colon-param, and brace-param endpoints", () => {
    expect(matchEndpointPath("GET /users/:id", "/users/42", "GET")).toBe(true);
    expect(matchEndpointPath("GET /users/{id}/orders/{orderId}", "/users/42/orders/99")).toBe(true);
    expect(matchEndpointPath("/users/:id", "/users/abc")).toBe(true);
    expect(matchEndpointPath("POST /orders", "/orders", "GET")).toBe(false);
    expect(matchEndpointPath("POST /orders", "/orders", "POST")).toBe(true);
    expect(matchEndpointPath("GET /users/:id", "/users/42/extra")).toBe(false);
  });
});

describe("Mock API Endpoints", () => {
  let server: Server;
  let baseUrl: string;

  const sampleContract: ContractSchema = {
    service: "user-service",
    endpoint: "GET /users/:id",
    interactionType: "http_response",
    version: "2.0.0",
    fields: [
      { name: "id", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "nickname", type: "string", required: false, nullable: true },
    ],
  };

  beforeEach(async () => {
    mockGetContractForMock.mockReset();
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = {
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        apiKey: "cg_test",
        checklistProgress: {},
        checklistCompleted: false,
        createdAt: new Date().toISOString(),
      };
      next();
    });
    app.use("/", contractRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("POST /mock returns generated payload and metadata for a registered contract", async () => {
    mockGetContractForMock.mockResolvedValueOnce(sampleContract);

    const res = await fetch(`${baseUrl}/mock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "user-service",
        endpoint: "GET /users/:id",
        version: "2.0.0",
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(mockGetContractForMock).toHaveBeenCalledWith("user-1", "user-service", "GET /users/:id", {
      version: "2.0.0",
      interactionType: undefined,
    });
    expect(body).toEqual({
      service: "user-service",
      endpoint: "GET /users/:id",
      version: "2.0.0",
      interactionType: "http_response",
      payload: {
        id: "id_001",
        email: "user@example.com",
        nickname: "sample_nickname",
      },
    });
  });

  it("POST /mock returns 404 when no matching contract exists and 400 on invalid input", async () => {
    mockGetContractForMock.mockResolvedValueOnce(null);

    const missing = await fetch(`${baseUrl}/mock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service: "unknown", endpoint: "/missing" }),
    });
    expect(missing.status).toBe(404);

    const invalid = await fetch(`${baseUrl}/mock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service: "" }),
    });
    expect(invalid.status).toBe(400);
  });

  it("GET /mock/:service/* returns raw JSON payload with version headers and query options", async () => {
    mockGetContractForMock.mockResolvedValueOnce(sampleContract);

    const res = await fetch(
      `${baseUrl}/mock/user-service/users/42?version=2.0.0&nullifyNullable=true`
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("x-contractguard-mock")).toBe("true");
    expect(res.headers.get("x-contractguard-version")).toBe("2.0.0");
    expect(res.headers.get("x-contractguard-endpoint")).toBe("GET /users/:id");

    const body = await res.json();
    expect(body).toEqual({
      id: "id_001",
      email: "user@example.com",
      nickname: null,
    });
    expect(mockGetContractForMock).toHaveBeenCalledWith("user-1", "user-service", "/users/42", {
      version: "2.0.0",
      interactionType: undefined,
      method: undefined,
    });
  });
});
