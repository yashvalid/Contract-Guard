import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { analyzeUnusedFields, detectStaleConsumers } from "../src/diff/unused.js";
import { detectRuntimeDrift } from "../sdk/drift.js";
import { ContractGuardEventSdk, ContractGuardHttpSdk, ContractGuardProducerSdk } from "../sdk/index.js";
import type { ConsumerUsage, ContractSchema, SchemaField } from "../src/types.js";

const mockGetLatestContract = vi.fn();
const mockGetConsumerUsageForProducer = vi.fn();
const mockListServices = vi.fn();
const mockRecordCheck = vi.fn();
const mockRecordRuntimeDrifts = vi.fn();
const mockListRuntimeDrifts = vi.fn();
const mockDeleteRuntimeDrift = vi.fn();

vi.mock("../src/registry/service.js", async () => {
  const actual = await vi.importActual<typeof import("../src/registry/service.js")>(
    "../src/registry/service.js"
  );
  return {
    ...actual,
    getLatestContract: (...args: unknown[]) => mockGetLatestContract(...args),
    getConsumerUsageForProducer: (...args: unknown[]) =>
      mockGetConsumerUsageForProducer(...args),
    listServices: (...args: unknown[]) => mockListServices(...args),
    recordCheck: (...args: unknown[]) => mockRecordCheck(...args),
    recordRuntimeDrifts: (...args: unknown[]) => mockRecordRuntimeDrifts(...args),
    listRuntimeDrifts: (...args: unknown[]) => mockListRuntimeDrifts(...args),
    deleteRuntimeDrift: (...args: unknown[]) => mockDeleteRuntimeDrift(...args),
  };
});

import { contractRouter } from "../src/routes/contracts.js";

describe("Stale Consumer Telemetry Detection", () => {
  it("flags consumers whose lastReportedAt exceeds threshold and excludes fresh consumers", () => {
    const nowMs = Date.parse("2026-06-30T00:00:00Z");
    const consumers: ConsumerUsage[] = [
      {
        consumerService: "legacy-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        fieldsUsed: ["id"],
        lastReportedAt: "2026-06-05T00:00:00Z", // 25 days ago
      },
      {
        consumerService: "fresh-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        fieldsUsed: ["id", "email"],
        lastReportedAt: "2026-06-28T00:00:00Z", // 2 days ago
      },
    ];

    const stale = detectStaleConsumers(consumers, 14, nowMs);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatchObject({
      consumerService: "legacy-service",
      daysSinceLastReport: 25,
      thresholdDays: 14,
    });

    const report = analyzeUnusedFields(
      [
        {
          service: "user-service",
          endpoint: "GET /users/:id",
          version: "1.0.0",
          fields: [
            { name: "id", type: "string", required: true },
            { name: "email", type: "string", required: true },
          ],
        },
      ],
      consumers,
      { staleThresholdDays: 14, nowMs }
    );

    expect(report.summary.staleConsumerCount).toBe(1);
    expect(report.staleConsumers[0].consumerService).toBe("legacy-service");
    expect(report.endpoints[0].staleConsumers).toHaveLength(1);
  });
});

describe("Runtime Schema Drift Detector", () => {
  const fields: SchemaField[] = [
    { name: "id", type: "string", required: true },
    { name: "email", type: "string", required: true },
    { name: "age", type: "number", required: false, nullable: true },
    { name: "code", type: "string", unionTypes: ["string", "number"], required: true },
    {
      name: "address",
      type: "object",
      required: true,
      children: [{ name: "zip", type: "string", required: true }],
    },
  ];

  it("detects undeclared fields, unexpected null, type mismatch, and missing required fields", () => {
    const drifts = detectRuntimeDrift(fields, {
      id: 12345, // type_mismatch
      email: null, // unexpected_null (not nullable)
      age: null, // allowed (nullable: true)
      code: 99, // allowed (unionTypes)
      address: {}, // missing_required: address.zip
      shadowField: "surprise", // undeclared_field
    });

    const byKey = new Map(drifts.map((d) => [`${d.kind}:${d.path}`, d]));
    expect(byKey.has("type_mismatch:id")).toBe(true);
    expect(byKey.has("unexpected_null:email")).toBe(true);
    expect(byKey.has("missing_required:address.zip")).toBe(true);
    expect(byKey.has("undeclared_field:shadowField")).toBe(true);
    expect(drifts).toHaveLength(4);
  });

  it("detects enum mismatches, format violations, and drift in later array elements", () => {
    const richFields: SchemaField[] = [
      { name: "status", type: "string", enum: ["active", "paused"], required: true },
      { name: "email", type: "string", format: "email", required: true },
      {
        name: "items",
        type: "array",
        required: true,
        items: {
          name: "items",
          type: "object",
          required: true,
          children: [{ name: "sku", type: "string", required: true }],
        },
      },
    ];

    const drifts = detectRuntimeDrift(richFields, {
      status: "archived",
      email: "not-an-email",
      items: [{ sku: "A1" }, { sku: 999 }],
    });

    const keys = drifts.map((d) => `${d.kind}:${d.path}`).sort();
    expect(keys).toEqual([
      "type_mismatch:email",
      "type_mismatch:items.items.sku",
      "type_mismatch:status",
    ]);
  });
});

describe("SDK Async Drift Reporting", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ContractGuardHttpSdk detects and flushes runtime drift asynchronously without blocking caller", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true } as unknown as globalThis.Response);

    const contract: ContractSchema = {
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
      ],
    };

    const sdk = new ContractGuardHttpSdk({
      consumerService: "checkout-service",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
      detectDrift: true,
      contracts: [contract],
    });

    const tracked = sdk.trackResponse("user-service", "GET /users/:id", {
      id: "u_1",
      email: null as unknown as string,
      extraProp: true,
    });
    expect(tracked.id).toBe("u_1");

    // Let scheduled microtask complete
    await new Promise((resolve) => setTimeout(resolve, 10));
    await sdk.flush();

    const driftCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/drift"));
    expect(driftCall).toBeDefined();
    const payload = JSON.parse(String(driftCall![1]?.body));
    expect(payload.consumerService).toBe("checkout-service");
    expect(payload.producerService).toBe("user-service");
    expect(payload.drifts.map((d: { kind: string; path: string }) => `${d.kind}:${d.path}`).sort()).toEqual([
      "undeclared_field:extraProp",
      "unexpected_null:email",
    ]);
    sdk.destroy();
  });

  it("ContractGuardEventSdk reports event runtime drift asynchronously", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true } as unknown as globalThis.Response);

    const sdk = new ContractGuardEventSdk({
      consumerService: "billing-service",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
      detectDrift: true,
      contracts: [
        {
          service: "order-service",
          endpoint: "event:order.created",
          interactionType: "event",
          version: "1.0.0",
          fields: [{ name: "total", type: "number", required: true }],
        },
      ],
    });

    const handler = sdk.wrapEventProcessor<{ total: unknown }, unknown>(
      "order-service",
      "order.created",
      (evt) => evt.total
    );
    expect(await handler({ total: "not-a-number" })).toBe("not-a-number");

    await new Promise((resolve) => setTimeout(resolve, 10));
    await sdk.flush();

    const driftCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/drift"));
    expect(driftCall).toBeDefined();
    const payload = JSON.parse(String(driftCall![1]?.body));
    expect(payload.drifts[0]).toMatchObject({
      kind: "type_mismatch",
      path: "total",
      expected: "number",
      actual: "string",
    });
    sdk.destroy();
  });

  it("ContractGuardProducerSdk tracks environment and rootType array payloads", () => {
    const producer = new ContractGuardProducerSdk({
      service: "catalog-service",
      version: "1.2.0",
      environment: "staging",
      flushIntervalMs: 0,
    });
    producer.recordSample("GET /products", "http_response", [
      { id: "p_1", price: 19.99 },
    ]);
    const built = producer.buildContracts();
    expect(built).toHaveLength(1);
    expect(built[0]).toMatchObject({
      service: "catalog-service",
      endpoint: "GET /products",
      environment: "staging",
      rootType: "array",
      version: "1.2.0",
    });
    producer.destroy();
  });
});

describe("Stale Warnings & Drift API Routes", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    mockGetLatestContract.mockReset();
    mockGetConsumerUsageForProducer.mockReset();
    mockListServices.mockReset();
    mockRecordCheck.mockReset();
    mockRecordRuntimeDrifts.mockReset();
    mockListRuntimeDrifts.mockReset();
    mockDeleteRuntimeDrift.mockReset();

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = {
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        apiKey: "cg_test",
        staleTelemetryDays: 14,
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

  it("POST /check includes staleConsumers warning when consumer telemetry is outdated", async () => {
    const staleDate = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    mockGetLatestContract.mockResolvedValueOnce({
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [{ name: "id", type: "string", required: true }],
    });
    mockGetConsumerUsageForProducer.mockResolvedValueOnce([
      {
        consumerService: "old-consumer",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id"],
        lastReportedAt: staleDate,
      },
    ]);
    mockListServices.mockResolvedValueOnce([]);
    mockRecordCheck.mockResolvedValueOnce({ id: "chk-1" });

    const res = await fetch(`${baseUrl}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "user-service",
        endpoint: "GET /users/:id",
        newVersion: "1.1.0",
        fields: [{ name: "id", type: "string", required: true }],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verdict).toBe("pass");
    expect(body.staleConsumers).toHaveLength(1);
    expect(body.staleConsumers[0].consumerService).toBe("old-consumer");
  });

  it("POST /drift, GET /drift, and DELETE /drift/:id manage runtime drift records", async () => {
    mockRecordRuntimeDrifts.mockResolvedValueOnce(1);
    mockListRuntimeDrifts.mockResolvedValueOnce([
      {
        id: "drift-1",
        consumerService: "checkout-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        kind: "unexpected_null",
        path: "email",
        occurrences: 3,
      },
    ]);
    mockDeleteRuntimeDrift.mockResolvedValueOnce(true);

    const postRes = await fetch(`${baseUrl}/drift`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        consumerService: "checkout-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        drifts: [{ kind: "unexpected_null", path: "email", expected: "string", actual: "null" }],
      }),
    });
    expect(postRes.status).toBe(201);
    expect(await postRes.json()).toEqual({ recorded: 1 });

    const getRes = await fetch(`${baseUrl}/drift?producer=user-service`);
    expect(getRes.status).toBe(200);
    const list = await getRes.json();
    expect(list).toHaveLength(1);

    const delRes = await fetch(`${baseUrl}/drift/drift-1`, { method: "DELETE" });
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deleted: true });
  });
});
