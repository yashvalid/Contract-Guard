import { describe, it, expect } from "vitest";
import {
  buildDashboardPath,
  parseDashboardPath,
} from "../dashboard/src/lib/router.js";
import { buildAlertPayload } from "../src/workers/notificationWorker.js";
import { formatPullRequestComment } from "../ci/check-contracts.js";

describe("Dashboard URL Router", () => {
  it("parses overview, services, contracts, checks, insights, and graph deep links", () => {
    expect(parseDashboardPath("/")).toEqual({ tab: "overview" });
    expect(parseDashboardPath("/overview")).toEqual({ tab: "overview" });
    expect(parseDashboardPath("/services")).toEqual({ tab: "services" });
    expect(parseDashboardPath("/services/user-service")).toEqual({
      tab: "contracts",
      service: "user-service",
    });
    expect(parseDashboardPath("/contracts/order-service")).toEqual({
      tab: "contracts",
      service: "order-service",
    });
    expect(parseDashboardPath("/checks/chk-123", "?service=user-service")).toEqual({
      tab: "checks",
      checkId: "chk-123",
      service: "user-service",
    });
    expect(parseDashboardPath("/graph", "?service=user-service&endpoint=GET+%2Fusers%2F%3Aid")).toEqual({
      tab: "graph",
      service: "user-service",
      endpoint: "GET /users/:id",
    });
  });

  it("builds canonical URLs matching parseDashboardPath round-trips", () => {
    expect(buildDashboardPath({ tab: "overview" })).toBe("/overview");
    expect(buildDashboardPath({ tab: "contracts", service: "user-service" })).toBe(
      "/contracts/user-service"
    );
    expect(
      buildDashboardPath({ tab: "checks", checkId: "chk-42", service: "user-service" })
    ).toBe("/checks/chk-42?service=user-service");
    expect(
      buildDashboardPath({ tab: "graph", service: "user-service", endpoint: "GET /users/:id" })
    ).toBe("/graph?service=user-service&endpoint=GET+%2Fusers%2F%3Aid");
  });
});

describe("Check Deep Links in Alerts & PR Comments", () => {
  it("includes direct dashboard check URL in Slack alert and PR comment when configured", () => {
    const diffResult = {
      checkId: "chk-999",
      service: "user-service",
      endpoint: "GET /users/:id",
      fromVersion: "1.0.0",
      toVersion: "2.0.0",
      verdict: "fail" as const,
      changes: [
        {
          path: "email",
          kind: "field_removed" as const,
          severity: "breaking" as const,
          affectedConsumers: ["checkout-service"],
          detail: "Field removed",
        },
      ],
    };

    const slackPayload = buildAlertPayload(
      {
        diffResult,
        checkId: "chk-999",
        dashboardUrl: "https://contracts.acme.dev",
        affectedConsumers: ["checkout-service"],
      },
      { consumers: [{ service: "checkout-service" }], isFallback: true }
    );
    expect(JSON.stringify(slackPayload)).toContain(
      "https://contracts.acme.dev/checks/chk-999"
    );

    const prComment = formatPullRequestComment(
      [
        {
          contract: {
            service: "user-service",
            endpoint: "GET /users/:id",
            version: "2.0.0",
            fields: [],
          },
          diffResult,
        },
      ],
      true,
      "https://contracts.acme.dev"
    );
    expect(prComment).toContain(
      "[**FAIL**](https://contracts.acme.dev/checks/chk-999)"
    );
  });
});
