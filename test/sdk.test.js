import { describe, it, expect, vi, afterEach } from "vitest";
import { UsageTracker, ContractGuardHttpSdk, ContractGuardEventSdk } from "../sdk/index.js";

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
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });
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
    expect(JSON.parse(reqInit.body)).toEqual({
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
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true });
    const sdk = new ContractGuardEventSdk({
      consumerService: "billing-service",
      registryUrl: "http://registry.test",
      apiKey: "cg_live_test",
      flushIntervalMs: 0,
    });

    const handler = sdk.wrapEventProcessor("order-service", "order.created", async (evt) => {
      return `${evt.orderId}:${evt.total}`;
    });

    await handler({ orderId: "1", total: 10, extra: true });
    await handler({ orderId: "2", total: 20, extra: false });

    expect(fetchMock).toHaveBeenCalledTimes(0);

    await sdk.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchMock.mock.calls[0];
    expect(JSON.parse(reqInit.body)).toEqual({
      consumerService: "billing-service",
      producerService: "order-service",
      endpoint: "event:order.created",
      interactionType: "event",
      fieldsUsed: ["orderId", "total"],
    });
    sdk.destroy();
  });
});
