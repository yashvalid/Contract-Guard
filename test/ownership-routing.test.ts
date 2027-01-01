import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { buildExpandContractSteps } from "../src/diff/engine.js";
import {
  buildAlertPayload,
  processNotification,
  resolveNotificationRoutes,
  type NotificationJobData,
} from "../src/workers/notificationWorker.js";
import {
  formatPullRequestComment,
  postPullRequestComment,
  PR_COMMENT_MARKER,
} from "../ci/check-contracts.js";
import type { ContractSchema, DiffResult } from "../src/types.js";

const mockRegisterService = vi.fn();
const mockGetServicesByNames = vi.fn();
const mockGetLatestContract = vi.fn();
const mockGetConsumerUsageForProducer = vi.fn();
const mockRecordCheck = vi.fn();
const mockEnqueueNotificationJob = vi.fn();

vi.mock("../src/registry/service.js", async () => {
  const actual = await vi.importActual<typeof import("../src/registry/service.js")>(
    "../src/registry/service.js"
  );
  return {
    ...actual,
    registerService: (...args: unknown[]) => mockRegisterService(...args),
    getServicesByNames: (...args: unknown[]) => mockGetServicesByNames(...args),
    getLatestContract: (...args: unknown[]) => mockGetLatestContract(...args),
    getConsumerUsageForProducer: (...args: unknown[]) =>
      mockGetConsumerUsageForProducer(...args),
    recordCheck: (...args: unknown[]) => mockRecordCheck(...args),
  };
});

vi.mock("../src/workers/notificationWorker.js", async () => {
  const actual = await vi.importActual<typeof import("../src/workers/notificationWorker.js")>(
    "../src/workers/notificationWorker.js"
  );
  return {
    ...actual,
    enqueueNotificationJob: (...args: unknown[]) => mockEnqueueNotificationJob(...args),
  };
});

import { contractRouter } from "../src/routes/contracts.js";

describe("Expand-and-Contract Migration Guidance", () => {
  it("generates actionable steps for breaking changes and ignores non-breaking ones", () => {
    const steps = buildExpandContractSteps([
      {
        path: "address.zip",
        kind: "field_removed",
        severity: "breaking",
        affectedConsumers: ["shipping-service"],
        detail: "Field removed",
      },
      {
        path: "price",
        kind: "type_changed",
        severity: "breaking",
        affectedConsumers: ["billing-service"],
        detail: "Type changed",
      },
      {
        path: "notes",
        kind: "field_added",
        severity: "additive",
        affectedConsumers: [],
        detail: "Added",
      },
    ]);

    expect(steps).toHaveLength(2);
    expect(steps[0]).toContain("address.zip");
    expect(steps[0]).toContain("shipping-service");
    expect(steps[1]).toContain("price");
    expect(steps[1]).toContain("billing-service");
  });
});

describe("Targeted Team Notification Fan-Out", () => {
  const sampleDiff: DiffResult = {
    service: "user-service",
    endpoint: "GET /users/:id",
    fromVersion: "1.0.0",
    toVersion: "2.0.0",
    verdict: "fail",
    changes: [
      {
        path: "email",
        kind: "field_removed",
        severity: "breaking",
        affectedConsumers: ["checkout-service", "receipt-service"],
        detail: "Field 'email' was removed.",
      },
      {
        path: "address.zip",
        kind: "field_removed",
        severity: "breaking",
        affectedConsumers: ["shipping-service"],
        detail: "Field 'address.zip' was removed.",
      },
    ],
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fans out to distinct team webhooks, deduplicates shared webhooks, and falls back to workspace webhook", () => {
    const job: NotificationJobData = {
      diffResult: sampleDiff,
      affectedConsumers: ["checkout-service", "receipt-service", "shipping-service"],
      webhookUrl: "https://hooks.slack.com/services/T00/WORKSPACE/FALLBACK",
      consumerTargets: [
        {
          service: "checkout-service",
          ownerTeam: "Checkout Team",
          slackChannel: "#checkout-alerts",
          slackWebhookUrl: "https://hooks.slack.com/services/T00/CHECKOUT/AAA",
        },
        {
          service: "receipt-service",
          ownerTeam: "Checkout Team",
          slackChannel: "#checkout-alerts",
          slackWebhookUrl: "https://hooks.slack.com/services/T00/CHECKOUT/AAA",
        },
        {
          service: "shipping-service",
          ownerTeam: "Fulfillment Team",
          contactEmail: "fulfillment@acme.com",
          slackWebhookUrl: null,
        },
      ],
    };

    const routes = resolveNotificationRoutes(job, "");
    expect(routes).toHaveLength(2);

    const teamRoute = routes.find((r) => !r.isFallback)!;
    expect(teamRoute.webhookUrl).toBe("https://hooks.slack.com/services/T00/CHECKOUT/AAA");
    expect(teamRoute.consumers.map((c) => c.service)).toEqual([
      "checkout-service",
      "receipt-service",
    ]);

    const fallbackRoute = routes.find((r) => r.isFallback)!;
    expect(fallbackRoute.webhookUrl).toBe(
      "https://hooks.slack.com/services/T00/WORKSPACE/FALLBACK"
    );
    expect(fallbackRoute.consumers.map((c) => c.service)).toEqual(["shipping-service"]);

    const teamPayload = buildAlertPayload(job, teamRoute);
    expect(teamPayload.channel).toBe("#checkout-alerts");
    const teamJson = JSON.stringify(teamPayload);
    expect(teamJson).toContain("email");
    expect(teamJson).not.toContain("address.zip");
    expect(teamJson).toContain("Checkout Team");
  });

  it("delivers alerts to each resolved webhook in processNotification", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("ok", { status: 200 }));

    await processNotification({
      diffResult: sampleDiff,
      affectedConsumers: ["checkout-service", "shipping-service"],
      triggeredBy: "PR #55",
      webhookUrl: "https://hooks.slack.com/services/T00/WORKSPACE/FALLBACK",
      consumerTargets: [
        {
          service: "checkout-service",
          ownerTeam: "Checkout Team",
          slackChannel: "#checkout",
          slackWebhookUrl: "https://hooks.slack.com/services/T00/CHECKOUT/AAA",
        },
        {
          service: "shipping-service",
          ownerTeam: "Logistics Team",
          slackChannel: "#logistics",
          slackWebhookUrl: "https://hooks.slack.com/services/T00/LOGISTICS/BBB",
        },
      ],
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const urls = fetchSpy.mock.calls.map(([url]) => String(url));
    expect(urls).toContain("https://hooks.slack.com/services/T00/CHECKOUT/AAA");
    expect(urls).toContain("https://hooks.slack.com/services/T00/LOGISTICS/BBB");
    for (const [, init] of fetchSpy.mock.calls) {
      expect(init?.redirect).toBe("error");
    }
  });
});

describe("GitHub PR Comment Formatting", () => {
  it("renders owner team, channel, contact email, and expand-and-contract steps", () => {
    const contract: ContractSchema = {
      service: "user-service",
      endpoint: "GET /users/:id",
      version: "2.0.0",
      fields: [],
    };
    const diffResult: DiffResult = {
      service: "user-service",
      endpoint: "GET /users/:id",
      fromVersion: "1.0.0",
      toVersion: "2.0.0",
      verdict: "fail",
      changes: [
        {
          path: "email",
          kind: "field_removed",
          severity: "breaking",
          affectedConsumers: ["checkout-service"],
          detail: "Field 'email' removed",
        },
      ],
      affectedConsumerDetails: [
        {
          service: "checkout-service",
          ownerTeam: "Checkout Team",
          contactEmail: "checkout@acme.com",
          slackChannel: "#checkout-alerts",
        },
      ],
      migrationSteps: [
        "Expand: keep 'email' alongside any replacement field while migrating checkout-service.",
      ],
    };

    const markdown = formatPullRequestComment([{ contract, diffResult }], true);
    expect(markdown).toContain(PR_COMMENT_MARKER);
    expect(markdown).toContain("FAIL (Breaking Changes)");
    expect(markdown).toContain(
      "`checkout-service` (Checkout Team · #checkout-alerts · checkout@acme.com)"
    );
    expect(markdown).toContain("### Suggested Migration Steps (Expand & Contract)");
    expect(markdown).toContain("Expand: keep 'email'");
  });

  it("updates existing sticky PR comment via PATCH instead of creating duplicates", async () => {
    const prevToken = process.env.GITHUB_TOKEN;
    const prevRepo = process.env.GITHUB_REPOSITORY;
    const prevPr = process.env.GITHUB_PR_NUMBER;
    process.env.GITHUB_TOKEN = "ghp_test";
    process.env.GITHUB_REPOSITORY = "acme/repo";
    process.env.GITHUB_PR_NUMBER = "42";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: 999, body: `${PR_COMMENT_MARKER}\nold report` }]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 999 }), { status: 200 }));

    try {
      await postPullRequestComment(
        [
          {
            contract: {
              service: "user-service",
              endpoint: "GET /users/:id",
              version: "2.0.0",
              fields: [],
            },
            diffResult: {
              service: "user-service",
              endpoint: "GET /users/:id",
              fromVersion: "1.0.0",
              toVersion: "2.0.0",
              verdict: "pass",
              changes: [],
            },
          },
        ],
        false
      );

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const [patchUrl, patchInit] = fetchSpy.mock.calls[1];
      expect(String(patchUrl)).toBe("https://api.github.com/repos/acme/repo/issues/comments/999");
      expect(patchInit?.method).toBe("PATCH");
    } finally {
      process.env.GITHUB_TOKEN = prevToken;
      process.env.GITHUB_REPOSITORY = prevRepo;
      process.env.GITHUB_PR_NUMBER = prevPr;
      vi.restoreAllMocks();
    }
  });
});

describe("Service Ownership & Check API Endpoints", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    mockRegisterService.mockReset();
    mockGetServicesByNames.mockReset();
    mockGetLatestContract.mockReset();
    mockGetConsumerUsageForProducer.mockReset();
    mockRecordCheck.mockReset();
    mockEnqueueNotificationJob.mockReset();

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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("POST /services saves ownership metadata and rejects private webhook URLs", async () => {
    mockRegisterService.mockResolvedValueOnce({
      id: "svc-1",
      user_id: "user-1",
      name: "checkout-service",
      repo_url: "https://github.com/acme/checkout",
      owner_team: "Checkout Team",
      contact_email: "checkout@acme.com",
      slack_channel: "#checkout-alerts",
      slack_webhook_url: "https://hooks.slack.com/services/T00/B00/XXX",
      ownerTeam: "Checkout Team",
      contactEmail: "checkout@acme.com",
      slackChannel: "#checkout-alerts",
      slackWebhookUrl: "https://hooks.slack.com/services/T00/B00/XXX",
      created_at: new Date().toISOString(),
    });

    const okRes = await fetch(`${baseUrl}/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "checkout-service",
        repoUrl: "https://github.com/acme/checkout",
        ownerTeam: "Checkout Team",
        contactEmail: "checkout@acme.com",
        slackChannel: "#checkout-alerts",
        slackWebhookUrl: "https://hooks.slack.com/services/T00/B00/XXX",
      }),
    });
    expect(okRes.status).toBe(201);
    const saved = await okRes.json();
    expect(saved.ownerTeam).toBe("Checkout Team");
    expect(saved.slackChannel).toBe("#checkout-alerts");

    const blockedRes = await fetch(`${baseUrl}/services`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "checkout-service",
        slackWebhookUrl: "http://127.0.0.1:8080/internal",
      }),
    });
    expect(blockedRes.status).toBe(400);
  });

  it("POST /check attaches ownership details without exposing webhook secrets and passes targets to notifications", async () => {
    mockGetLatestContract.mockResolvedValueOnce({
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
      ],
    });
    mockGetConsumerUsageForProducer.mockResolvedValueOnce([
      {
        consumerService: "checkout-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id", "email"],
      },
    ]);
    mockGetServicesByNames.mockResolvedValueOnce([
      {
        id: "svc-2",
        user_id: "user-1",
        name: "checkout-service",
        repo_url: "https://github.com/acme/checkout",
        owner_team: "Checkout Team",
        contact_email: "checkout@acme.com",
        slack_channel: "#checkout-alerts",
        slack_webhook_url: "https://hooks.slack.com/services/T00/SECRET/TEAM",
        created_at: new Date().toISOString(),
      },
    ]);
    mockRecordCheck.mockResolvedValueOnce({});
    mockEnqueueNotificationJob.mockResolvedValueOnce(undefined);

    const res = await fetch(`${baseUrl}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "user-service",
        endpoint: "GET /users/:id",
        newVersion: "2.0.0",
        fields: [{ name: "id", type: "string", required: true }],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verdict).toBe("fail");
    expect(body.affectedConsumerDetails).toEqual([
      {
        service: "checkout-service",
        ownerTeam: "Checkout Team",
        contactEmail: "checkout@acme.com",
        slackChannel: "#checkout-alerts",
        repoUrl: "https://github.com/acme/checkout",
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("SECRET/TEAM");
    expect(body.migrationSteps.length).toBeGreaterThan(0);

    expect(mockEnqueueNotificationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        consumerTargets: [
          expect.objectContaining({
            service: "checkout-service",
            ownerTeam: "Checkout Team",
            slackWebhookUrl: "https://hooks.slack.com/services/T00/SECRET/TEAM",
          }),
        ],
      })
    );
  });

  it("POST /check still returns 200 diff verdict if notification dispatch fails", async () => {
    mockGetLatestContract.mockResolvedValueOnce({
      service: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
      ],
    });
    mockGetConsumerUsageForProducer.mockResolvedValueOnce([
      {
        consumerService: "checkout-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id", "email"],
      },
    ]);
    mockGetServicesByNames.mockResolvedValueOnce([]);
    mockRecordCheck.mockResolvedValueOnce({ id: "chk-fail-notify" });
    mockEnqueueNotificationJob.mockRejectedValueOnce(new Error("Webhook timeout"));

    const res = await fetch(`${baseUrl}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "user-service",
        endpoint: "GET /users/:id",
        newVersion: "2.0.0",
        fields: [{ name: "id", type: "string", required: true }],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verdict).toBe("fail");
    expect(body.checkId).toBe("chk-fail-notify");
  });
});
