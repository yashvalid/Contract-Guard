import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { analyzeDeprecatedFields, findApproachingSunsets } from "../src/diff/deprecations.js";
import { fromJsonSchema, toTypeScript } from "../src/schema/converters.js";
import { processSunsetReminder } from "../src/workers/notificationWorker.js";
import type { ConsumerUsage, ContractSchema } from "../src/types.js";

const mockGetDeprecationsReport = vi.fn();
const mockListServices = vi.fn();
const mockEnqueueSunsetReminderJob = vi.fn();

vi.mock("../src/registry/service.js", async () => {
  const actual = await vi.importActual<typeof import("../src/registry/service.js")>(
    "../src/registry/service.js"
  );
  return {
    ...actual,
    getDeprecationsReport: (...args: unknown[]) => mockGetDeprecationsReport(...args),
    listServices: (...args: unknown[]) => mockListServices(...args),
  };
});

vi.mock("../src/workers/notificationWorker.js", async () => {
  const actual = await vi.importActual<typeof import("../src/workers/notificationWorker.js")>(
    "../src/workers/notificationWorker.js"
  );
  return {
    ...actual,
    enqueueSunsetReminderJob: (...args: unknown[]) => mockEnqueueSunsetReminderJob(...args),
  };
});

import { contractRouter } from "../src/routes/contracts.js";

describe("Field Deprecation Lifecycle & Migration Analyzer", () => {
  const nowMs = Date.parse("2026-06-15T00:00:00Z");

  const contracts: ContractSchema[] = [
    {
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.2.0",
      fields: [
        { name: "id", type: "string", required: true },
        {
          name: "legacyTier",
          type: "string",
          required: false,
          deprecated: true,
          sunsetDate: "2026-07-01",
          replacementField: "plan",
        },
        {
          name: "address",
          type: "object",
          required: true,
          children: [
            {
              name: "zip",
              type: "string",
              required: true,
              deprecated: true,
              sunsetDate: "2026-06-20",
              replacementField: "address.postalCode",
            },
            {
              name: "postalCode",
              type: "string",
              required: true,
            },
            {
              name: "oldCountryCode",
              type: "string",
              required: false,
              deprecated: true,
              sunsetDate: "2026-06-01",
            },
          ],
        },
      ],
    },
  ];

  const consumers: ConsumerUsage[] = [
    {
      consumerService: "shipping-service",
      producerService: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      fieldsUsed: ["id", "address.zip", "address.oldCountryCode"],
    },
    {
      consumerService: "billing-service",
      producerService: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      fieldsUsed: ["id", "address.postalCode"],
    },
    {
      consumerService: "email-service",
      producerService: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      fieldsUsed: ["id", "address.postalCode"],
    },
  ];

  it("tracks migration progress, ready_to_remove, in_migration, and overdue states", () => {
    const report = analyzeDeprecatedFields(contracts, consumers, { nowMs });

    expect(report.summary).toEqual({
      totalDeprecated: 3,
      readyToRemoveCount: 1,
      inMigrationCount: 1,
      overdueCount: 1,
    });

    const byPath = Object.fromEntries(report.fields.map((f) => [f.path, f]));

    // 2/3 migrated — waiting on shipping-service
    expect(byPath["address.zip"]).toMatchObject({
      status: "in_migration",
      readyToRemove: false,
      totalEndpointConsumers: 3,
      migratedCount: 2,
      activeConsumerCount: 1,
      remainingConsumers: ["shipping-service"],
      replacementField: "address.postalCode",
      daysUntilSunset: 5,
    });

    // 0 active consumers -> Ready to remove
    expect(byPath["legacyTier"]).toMatchObject({
      status: "ready_to_remove",
      readyToRemove: true,
      activeConsumerCount: 0,
      remainingConsumers: [],
    });

    // Past sunset date with remaining consumer -> overdue
    expect(byPath["address.oldCountryCode"]).toMatchObject({
      status: "overdue",
      readyToRemove: false,
      daysUntilSunset: -14,
      remainingConsumers: ["shipping-service"],
    });

    // Approaching sunset reminder filter excludes ready_to_remove fields
    const approaching = findApproachingSunsets(report, 14);
    expect(approaching.map((f) => f.path)).toEqual(["address.oldCountryCode", "address.zip"]);
  });

  it("preserves deprecated/sunset/replacement metadata in JSON Schema converter and TS output", () => {
    const fields = fromJsonSchema({
      type: "object",
      required: ["zip"],
      properties: {
        zip: {
          type: "string",
          deprecated: true,
          "x-sunset": "2026-08-01",
          "x-replacement": "postalCode",
        },
      },
    });
    expect(fields[0]).toMatchObject({
      name: "zip",
      deprecated: true,
      sunsetDate: "2026-08-01",
      replacementField: "postalCode",
    });

    const ts = toTypeScript({
      service: "user-service",
      endpoint: "GET /users/:id",
      version: "1.0.0",
      fields,
    });
    expect(ts).toContain("@deprecated Use 'postalCode' instead. Sunset: 2026-08-01.");
  });
});

describe("Sunset Reminder Worker & Deprecations API", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    mockGetDeprecationsReport.mockReset();
    mockListServices.mockReset();
    mockEnqueueSunsetReminderJob.mockReset();

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = {
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        apiKey: "cg_test",
        alertWebhookUrl: "https://hooks.slack.com/services/T00/WORKSPACE/FALLBACK",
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
    vi.restoreAllMocks();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("routes sunset reminders to remaining consumers' configured team webhooks", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("ok", { status: 200 }));

    await processSunsetReminder({
      field: {
        service: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        version: "1.2.0",
        path: "address.zip",
        type: "string",
        sunsetDate: "2026-06-20",
        daysUntilSunset: 5,
        replacementField: "address.postalCode",
        totalEndpointConsumers: 3,
        remainingConsumers: ["shipping-service"],
        migratedConsumers: ["billing-service", "email-service"],
        activeConsumerCount: 1,
        migratedCount: 2,
        status: "in_migration",
        readyToRemove: false,
      },
      consumerTargets: [
        {
          service: "shipping-service",
          ownerTeam: "Logistics",
          slackChannel: "#logistics",
          slackWebhookUrl: "https://hooks.slack.com/services/T00/LOGISTICS/AAA",
        },
      ],
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe("https://hooks.slack.com/services/T00/LOGISTICS/AAA");
    expect(String(init?.body)).toContain("address.postalCode");
    expect(String(init?.body)).toContain("Sunset in 5d");
  });

  it("GET /deprecations and POST /deprecations/remind return report and enqueue reminders", async () => {
    const sampleReport = {
      summary: {
        totalDeprecated: 1,
        readyToRemoveCount: 0,
        inMigrationCount: 1,
        overdueCount: 0,
      },
      fields: [
        {
          service: "user-service",
          endpoint: "GET /users/:id",
          interactionType: "http_response",
          version: "1.2.0",
          path: "address.zip",
          type: "string",
          sunsetDate: "2026-06-20",
          daysUntilSunset: 5,
          replacementField: "address.postalCode",
          totalEndpointConsumers: 3,
          remainingConsumers: ["shipping-service"],
          migratedConsumers: ["billing-service", "email-service"],
          activeConsumerCount: 1,
          migratedCount: 2,
          status: "in_migration",
          readyToRemove: false,
        },
      ],
    };

    mockGetDeprecationsReport.mockResolvedValue(sampleReport);
    mockListServices.mockResolvedValueOnce([
      {
        id: "svc-1",
        name: "shipping-service",
        owner_team: "Logistics",
        slack_webhook_url: "https://hooks.slack.com/services/T00/LOGISTICS/AAA",
        slack_channel: "#logistics",
      },
    ]);
    mockEnqueueSunsetReminderJob.mockResolvedValueOnce(undefined);

    const getRes = await fetch(`${baseUrl}/deprecations`);
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual(sampleReport);

    const remindRes = await fetch(`${baseUrl}/deprecations/remind`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ windowDays: 14 }),
    });
    expect(remindRes.status).toBe(200);
    const remindBody = await remindRes.json();
    expect(remindBody.notifiedFields).toBe(1);
    expect(mockEnqueueSunsetReminderJob).toHaveBeenCalledTimes(1);
  });
});
