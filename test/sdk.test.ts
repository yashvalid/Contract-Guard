import { describe, it, expect, vi, afterEach } from "vitest";
import type { Request, Response } from "express";
import {
  UsageTracker,
  ContractGuardHttpSdk,
  ContractGuardEventSdk,
  ContractGuardProducerSdk,
} from "../sdk/index.js";
import { inferFieldsFromSamples, normalizeRoutePath } from "../src/extract/infer.js";

describe("ContractGuard SDK", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("UsageTracker records only leaf fields, normalizes array indices, and ignores prototype methods", () => {
    const tracker = new UsageTracker();
    const data = tracker.createProxy({
      id: "u_1",
      address: { city: "NYC", zip: "10001" },
      orders: [
        { orderId: "o_1", price: 50 },
        { orderId: "o_2", price: 75 },
      ],
    });

    const city = data.address.city;
    const prices = data.orders.map((o) => o.price);
    const len = data.orders.length;

    expect(city).toBe("NYC");
    expect(prices).toEqual([50, 75]);
    expect(len).toBe(2);

    const paths = tracker.getPaths().sort();
    expect(paths).toEqual(["address.city", "orders.items.price"]);
  });

  it("ContractGuardHttpSdk flushes immediately without per-request timers", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true } as unknown as globalThis.Response);
    const sdk = new ContractGuardHttpSdk({
      consumerService: "order-service",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
    });

    const user = sdk.trackResponse("user-service", "/users/:id", {
      id: "u_1",
      email: "a@b.com",
      unused: "ignored",
    });

    void user.email;
    await sdk.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(reqInit?.body))).toEqual({
      consumerService: "order-service",
      producerService: "user-service",
      endpoint: "/users/:id",
      interactionType: "http_response",
      fieldsUsed: ["email"],
    });

    // Second flush with no new reads should not send another request
    await sdk.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    sdk.destroy();
  });

  it("ContractGuardEventSdk batches multiple events into one flush", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true } as unknown as globalThis.Response);
    const sdk = new ContractGuardEventSdk({
      consumerService: "billing-service",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
    });

    const handler = sdk.wrapEventProcessor<
      { orderId: string; total: number; extra: boolean },
      string
    >("order-service", "order.created", async (evt) => {
      return `${evt.orderId}:${evt.total}`;
    });

    await handler({ orderId: "1", total: 10, extra: true });
    await handler({ orderId: "2", total: 20, extra: false });

    expect(fetchMock).toHaveBeenCalledTimes(0);

    await sdk.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(reqInit?.body))).toEqual({
      consumerService: "billing-service",
      producerService: "order-service",
      endpoint: "event:order.created",
      interactionType: "event",
      fieldsUsed: ["orderId", "total"],
    });
    sdk.destroy();
  });

  it("inferFieldsFromSamples infers required, optional, nullable, nested objects, and arrays", () => {
    const fields = inferFieldsFromSamples([
      {
        id: "u_1",
        email: "a@b.com",
        nickname: null,
        address: { city: "NYC", zip: "10001" },
        orders: [{ id: "o_1", total: 50 }],
      },
      {
        id: "u_2",
        email: "c@d.com",
        nickname: "cece",
        bio: "hello",
        address: { city: "LA" },
        orders: [{ id: "o_2", total: 20 }],
      },
    ]);

    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
    expect(byName.id).toEqual({ name: "id", type: "string", required: true });
    expect(byName.nickname).toEqual({
      name: "nickname",
      type: "string",
      required: true,
      nullable: true,
    });
    expect(byName.bio).toEqual({ name: "bio", type: "string", required: false });
    expect(byName.address.children!.find((c) => c.name === "zip")!.required).toBe(false);
    expect(byName.orders.items!.children!.map((c) => c.name)).toEqual(["id", "total"]);
    expect(
      normalizeRoutePath("/users/42/orders/550e8400-e29b-41d4-a716-446655440000?a=1")
    ).toBe("/users/:id/orders/:id");
  });

  it("ContractGuardProducerSdk.expressMiddleware auto-infers and publishes contracts", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ id: "c_1", version: "1.0.0" }),
    } as unknown as globalThis.Response);

    const producer = new ContractGuardProducerSdk({
      service: "user-service",
      version: "1.0.0",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
    });

    const mw = producer.expressMiddleware();
    const req = { method: "GET", originalUrl: "/users/99" } as unknown as Request;
    const res = {
      statusCode: 200,
      json: vi.fn((body: unknown) => body),
    } as unknown as Response;
    const next = vi.fn();

    mw(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    res.json({ id: "u_99", email: "user@test.io", active: true });
    await producer.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, reqInit] = fetchMock.mock.calls[0];
    expect(url).toBe("http://registry.test/contracts");
    expect(JSON.parse(String(reqInit?.body))).toEqual({
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
        { name: "active", type: "boolean", required: true },
      ],
    });
    producer.destroy();
  });

  it("UsageTracker does not mark untouched fields when serialized with JSON.stringify", () => {
    const tracker = new UsageTracker();
    const user = tracker.createProxy({
      id: "u_1",
      email: "a@b.com",
      unusedSecret: "ignore-me",
    });

    const serialized = JSON.stringify(user);
    expect(serialized).toContain("unusedSecret");
    expect(tracker.getPaths()).toEqual([]);

    void user.email;
    expect(tracker.getPaths()).toEqual(["email"]);
  });

  it("ContractGuardProducerSdk rotates sample window and skips redundant flushes when clean", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ id: "c_1", version: "1.0.0" }),
    } as unknown as globalThis.Response);

    const producer = new ContractGuardProducerSdk({
      service: "user-service",
      version: "1.0.0",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      maxSamplesPerEndpoint: 2,
      flushIntervalMs: 0,
    });

    producer.recordSample("GET /users/:id", "http_response", { id: "1", legacy: "old" });
    producer.recordSample("GET /users/:id", "http_response", { id: "2", legacy: "old" });
    await producer.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // No new samples -> should not flush again
    await producer.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Sliding window evicts oldest samples and learns new shape
    producer.recordSample("GET /users/:id", "http_response", { id: "3", plan: "pro" });
    producer.recordSample("GET /users/:id", "http_response", { id: "4", plan: "pro" });
    await producer.flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(secondPayload.fields.map((f: { name: string }) => f.name)).toEqual(["id", "plan"]);
    producer.destroy();
  });
});
