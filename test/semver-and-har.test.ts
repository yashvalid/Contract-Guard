import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import {
  compareSemVer,
  normalizeEnvironment,
  pickLatestContractRow,
} from "../src/registry/semver.js";
import { extractFromHar, type HarDocument } from "../src/extract/har.js";

const mockPublishContract = vi.fn();
const mockReportConsumerUsage = vi.fn();

vi.mock("../src/registry/service.js", async () => {
  const actual = await vi.importActual<typeof import("../src/registry/service.js")>(
    "../src/registry/service.js"
  );
  return {
    ...actual,
    publishContract: (...args: unknown[]) => mockPublishContract(...args),
    reportConsumerUsage: (...args: unknown[]) => mockReportConsumerUsage(...args),
  };
});

import { contractRouter } from "../src/routes/contracts.js";

describe("SemVer Ordering & Environment Normalization", () => {
  it("orders versions by SemVer precedence instead of timestamp so hotfixes do not shadow newer majors", () => {
    expect(compareSemVer("2.0.0", "1.0.1")).toBeGreaterThan(0);
    expect(compareSemVer("2.0.0", "2.0.0-beta.1")).toBeGreaterThan(0);
    expect(compareSemVer("2.0.0-beta.10", "2.0.0-beta.2")).toBeGreaterThan(0);
    expect(compareSemVer("1.10.0", "1.2.0")).toBeGreaterThan(0);

    const latest = pickLatestContractRow([
      { version: "2.0.0-beta.1", created_at: "2026-01-01T00:00:00Z" },
      { version: "2.0.0", created_at: "2026-01-05T00:00:00Z" },
      { version: "1.0.1", created_at: "2026-02-01T00:00:00Z" }, // published later as hotfix
    ]);
    expect(latest?.version).toBe("2.0.0");

    expect(normalizeEnvironment(undefined)).toBe("production");
    expect(normalizeEnvironment(" Staging ")).toBe("staging");
  });
});

describe("HAR 1.2 Zero-Code Traffic Extraction", () => {
  const sampleHar: HarDocument = {
    log: {
      entries: [
        {
          request: { method: "GET", url: "https://api.users.internal/users/42" },
          response: {
            status: 200,
            content: {
              mimeType: "application/json",
              text: JSON.stringify({ id: "u_42", code: "A1", address: { city: "NYC" } }),
            },
          },
        },
        {
          request: { method: "GET", url: "https://api.users.internal/users/99" },
          response: {
            status: 200,
            content: {
              mimeType: "application/json",
              text: JSON.stringify({ id: "u_99", code: 100, address: { city: "SF" } }),
            },
          },
        },
        {
          request: {
            method: "POST",
            url: "https://api.orders.internal/orders",
            postData: {
              mimeType: "application/json",
              text: JSON.stringify({ itemId: "item_1", qty: 2 }),
            },
          },
          response: {
            status: 201,
            content: {
              mimeType: "application/json",
              text: JSON.stringify([{ orderId: "o_1", total: 49.99 }]),
            },
          },
        },
        {
          request: { method: "GET", url: "https://api.users.internal/logo.png" },
          response: { status: 200, content: { mimeType: "image/png", text: "binary" } },
        },
        {
          request: { method: "GET", url: "https://api.users.internal/users/404" },
          response: { status: 404, content: { mimeType: "application/json", text: '{"error":"nope"}' } },
        },
      ],
    },
  };

  it("extracts producer contracts (including rootType array and unionTypes) and consumer usage", () => {
    const result = extractFromHar(sampleHar, {
      consumerService: "web-frontend",
      environment: "staging",
      version: "1.2.0",
      hostToService: {
        "api.users.internal": "user-service",
        "api.orders.internal": "order-service",
      },
    });

    expect(result.contracts).toHaveLength(3);
    const getUser = result.contracts.find(
      (c) => c.service === "user-service" && c.endpoint === "GET /users/:id"
    )!;
    expect(getUser.environment).toBe("staging");
    const codeField = getUser.fields.find((f) => f.name === "code")!;
    expect(codeField.unionTypes).toEqual(["string", "number"]);

    const postOrderRes = result.contracts.find(
      (c) => c.service === "order-service" && c.interactionType === "http_response"
    )!;
    expect(postOrderRes.rootType).toBe("array");

    expect(result.consumerUsage).toHaveLength(2);
    const userUsage = result.consumerUsage.find((u) => u.producerService === "user-service")!;
    expect(userUsage.consumerService).toBe("web-frontend");
    expect(userUsage.fieldsUsed.sort()).toEqual(["address.city", "code", "id"]);
  });
});

describe("POST /ingest/har Endpoint", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    mockPublishContract.mockReset();
    mockReportConsumerUsage.mockReset();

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

  it("publishes inferred contracts and records consumer usage when publish=true", async () => {
    mockPublishContract.mockResolvedValue({ id: "c_1" });
    mockReportConsumerUsage.mockResolvedValue({ id: "u_1" });

    const res = await fetch(`${baseUrl}/ingest/har`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "user-service",
        consumerService: "mobile-app",
        environment: "staging",
        publish: true,
        har: {
          log: {
            entries: [
              {
                request: { method: "GET", url: "https://users.internal/users/7" },
                response: {
                  status: 200,
                  content: {
                    mimeType: "application/json",
                    text: JSON.stringify({ id: "u_7", email: "a@b.com" }),
                  },
                },
              },
            ],
          },
        },
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.savedCount).toBe(1);
    expect(body.savedUsageCount).toBe(1);
    expect(mockPublishContract).toHaveBeenCalledTimes(1);
    expect(mockReportConsumerUsage).toHaveBeenCalledTimes(1);
  });
});
