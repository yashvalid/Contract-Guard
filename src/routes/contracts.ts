import { Router } from "express";
import { z } from "zod";
import {
  registerService,
  publishContract,
  getLatestContract,
  getContractForMock,
  reportConsumerUsage,
  getConsumerUsageForProducer,
  listConsumerUsage,
  deleteConsumerUsage,
  recordCheck,
  listServices,
  getServicesByNames,
  getContractHistory,
  getRecentChecks,
  getServiceGraph,
  getConsumersMatrix,
  getUnusedFieldsReport,
  getDeprecationsReport,
  recordRuntimeDrifts,
  listRuntimeDrifts,
  deleteRuntimeDrift,
} from "../registry/service.js";
import { findApproachingSunsets } from "../diff/deprecations.js";
import { buildExpandContractSteps, diffContracts, endpointsMatch } from "../diff/engine.js";
import { detectStaleConsumers } from "../diff/unused.js";
import { extractFromHar } from "../extract/har.js";
import { generateMockPayload } from "../mock/generator.js";
import { fromJsonSchema, fromOpenApi, toTypeScript, toZod } from "../schema/converters.js";
import { assertSafeWebhookUrl } from "../security/webhook.js";
import {
  enqueueNotificationJob,
  enqueueSunsetReminderJob,
} from "../workers/notificationWorker.js";
import { createRateLimiter } from "./auth.js";
import type { ContractSchema, SchemaField, ServiceOwnership } from "../types.js";

export const contractRouter = Router();

const ingestRateLimit = createRateLimiter(
  300,
  60 * 1000,
  "Ingestion rate limit exceeded. Please retry shortly."
);

const fieldTypeEnum = z.enum(["string", "number", "boolean", "object", "array", "null"]);

const schemaFieldZod: z.ZodType<SchemaField> = z.lazy(() =>
  z.object({
    name: z.string().min(1),
    type: fieldTypeEnum,
    required: z.boolean(),
    nullable: z.boolean().optional(),
    unionTypes: z.array(fieldTypeEnum).min(2).optional(),
    enum: z.array(z.union([z.string(), z.number(), z.boolean()])).optional(),
    format: z.string().min(1).optional(),
    deprecated: z.boolean().optional(),
    sunsetDate: z.string().min(1).optional(),
    replacementField: z.string().min(1).optional(),
    children: z.array(schemaFieldZod).optional(),
    items: schemaFieldZod.optional(),
  })
);

const serviceSchema = z.object({
  name: z.string().min(1),
  repoUrl: z.string().url().optional().or(z.literal("")),
  ownerTeam: z.string().max(120).optional().or(z.literal("")),
  contactEmail: z.string().email().optional().or(z.literal("")),
  slackWebhookUrl: z.string().url().optional().or(z.literal("")),
  slackChannel: z.string().max(120).optional().or(z.literal("")),
});

const contractPublishSchema = z.object({
  service: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]),
  rootType: z.enum(["object", "array"]).optional(),
  environment: z.string().min(1).max(40).optional(),
  version: z.string().min(1),
  fields: z.array(schemaFieldZod),
});

const consumerUsageSchema = z.object({
  consumerService: z.string().min(1),
  producerService: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]),
  environment: z.string().min(1).max(40).optional(),
  fieldsUsed: z.array(z.string()),
});

const checkSchema = z.object({
  service: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]).optional(),
  rootType: z.enum(["object", "array"]).optional(),
  environment: z.string().min(1).max(40).optional(),
  newVersion: z.string().min(1),
  fields: z.array(schemaFieldZod),
  triggeredBy: z.string().optional(),
});

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// POST /services
contractRouter.post("/services", async (req, res) => {
  try {
    const parse = serviceSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid request body", details: parse.error.format() });
      return;
    }
    const { name, repoUrl, ownerTeam, contactEmail, slackWebhookUrl, slackChannel } = parse.data;
    if (slackWebhookUrl && slackWebhookUrl.trim()) {
      try {
        await assertSafeWebhookUrl(slackWebhookUrl, {
          resolveDns: process.env.NODE_ENV !== "test",
        });
      } catch (err) {
        res.status(400).json({ error: errorMessage(err) });
        return;
      }
    }
    const service = await registerService(req.user!.id, name, repoUrl, {
      ownerTeam,
      contactEmail,
      slackWebhookUrl,
      slackChannel,
    });
    res.status(201).json(service);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /services
contractRouter.get("/services", async (req, res) => {
  try {
    const services = await listServices(req.user!.id);
    res.json(services);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /contracts
contractRouter.post("/contracts", async (req, res) => {
  try {
    const parse = contractPublishSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid request body", details: parse.error.format() });
      return;
    }
    const { service, endpoint, interactionType, rootType, environment, version, fields } =
      parse.data;
    const contract = await publishContract(
      req.user!.id,
      service,
      endpoint,
      interactionType,
      version,
      fields,
      { rootType, environment }
    );
    res.status(201).json(contract);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /services/:name/contracts
contractRouter.get("/services/:name/contracts", async (req, res) => {
  try {
    const serviceName = req.params.name;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const history = await getContractHistory(req.user!.id, serviceName, environment);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /consumers
contractRouter.post("/consumers", ingestRateLimit, async (req, res) => {
  try {
    const parse = consumerUsageSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid request body", details: parse.error.format() });
      return;
    }
    const {
      consumerService,
      producerService,
      endpoint,
      interactionType,
      environment,
      fieldsUsed,
    } = parse.data;
    const usage = await reportConsumerUsage(
      req.user!.id,
      consumerService,
      producerService,
      endpoint,
      interactionType,
      fieldsUsed,
      req.user!.consumerTtlDays || 30,
      environment
    );
    res.status(200).json(usage);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /consumers
contractRouter.get("/consumers", async (req, res) => {
  try {
    const producer =
      typeof req.query.producer === "string" ? req.query.producer : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const rows = await listConsumerUsage(
      req.user!.id,
      producer,
      req.user!.consumerTtlDays || 30,
      environment
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// DELETE /consumers/:id
contractRouter.delete("/consumers/:id", async (req, res) => {
  try {
    const deleted = await deleteConsumerUsage(req.user!.id, req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Consumer usage record not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /check
contractRouter.post("/check", async (req, res) => {
  try {
    const parse = checkSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid request body", details: parse.error.format() });
      return;
    }
    const {
      service,
      endpoint,
      interactionType,
      rootType,
      environment,
      newVersion,
      fields,
      triggeredBy,
    } = parse.data;

    const oldSchema = await getLatestContract(
      req.user!.id,
      service,
      endpoint,
      interactionType,
      environment
    );
    const consumers = await getConsumerUsageForProducer(
      req.user!.id,
      service,
      req.user!.consumerTtlDays || 30,
      environment
    );

    const actualInteractionType =
      interactionType || oldSchema?.interactionType || "http_response";

    const newSchema: ContractSchema = {
      service,
      endpoint,
      interactionType: actualInteractionType,
      ...(rootType ? { rootType } : {}),
      ...(environment ? { environment } : {}),
      version: newVersion,
      fields,
    };

    const diffResult = diffContracts(oldSchema, newSchema, consumers);
    const affectedConsumers = Array.from(
      new Set(diffResult.changes.flatMap((c) => c.affectedConsumers))
    );
    const services =
      affectedConsumers.length > 0
        ? await getServicesByNames(req.user!.id, affectedConsumers)
        : [];
    const serviceMap = new Map(services.map((s) => [s.name, s]));

    const affectedConsumerDetails: ServiceOwnership[] = affectedConsumers.map((name) => {
      const svc = serviceMap.get(name);
      return {
        service: name,
        ownerTeam: svc?.owner_team ?? null,
        contactEmail: svc?.contact_email ?? null,
        slackChannel: svc?.slack_channel ?? null,
        repoUrl: svc?.repo_url ?? null,
      };
    });
    const migrationSteps = buildExpandContractSteps(diffResult.changes);
    const matchingConsumers = consumers.filter(
      (c) =>
        endpointsMatch(c.endpoint, endpoint) &&
        (!c.interactionType || c.interactionType === actualInteractionType)
    );
    const staleConsumers = detectStaleConsumers(
      matchingConsumers,
      req.user!.staleTelemetryDays || 14
    );
    const enrichedDiffResult = {
      ...diffResult,
      ...(affectedConsumerDetails.length > 0 ? { affectedConsumerDetails } : {}),
      ...(migrationSteps.length > 0 ? { migrationSteps } : {}),
      ...(staleConsumers.length > 0 ? { staleConsumers } : {}),
    };

    const savedCheck = await recordCheck(
      req.user!.id,
      service,
      endpoint,
      oldSchema?.version || null,
      newVersion,
      enrichedDiffResult.verdict,
      enrichedDiffResult,
      triggeredBy,
      environment
    );
    const responseDiffResult = {
      ...enrichedDiffResult,
      ...(savedCheck?.id ? { checkId: savedCheck.id } : {}),
    };

    if (responseDiffResult.verdict === "fail") {
      const consumerTargets = affectedConsumers.map((name) => {
        const svc = serviceMap.get(name);
        return {
          service: name,
          ownerTeam: svc?.owner_team ?? null,
          contactEmail: svc?.contact_email ?? null,
          slackWebhookUrl: svc?.slack_webhook_url ?? null,
          slackChannel: svc?.slack_channel ?? null,
        };
      });
      try {
        await enqueueNotificationJob({
          diffResult: responseDiffResult,
          checkId: savedCheck?.id,
          affectedConsumers,
          consumerTargets,
          migrationSteps,
          triggeredBy,
          webhookUrl: req.user!.alertWebhookUrl || undefined,
        });
      } catch (notifyErr) {
        console.error(
          "Failed to dispatch breaking change notification:",
          errorMessage(notifyErr)
        );
      }
    }

    res.json(responseDiffResult);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /checks
contractRouter.get("/checks", async (req, res) => {
  try {
    const service = typeof req.query.service === "string" ? req.query.service : undefined;
    const endpoint =
      typeof req.query.endpoint === "string" ? req.query.endpoint : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const checks = await getRecentChecks(req.user!.id, service, endpoint, environment);
    res.json(checks);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /services/sync
contractRouter.post("/services/sync", async (req, res) => {
  try {
    const services = await listServices(req.user!.id);
    res.status(200).json({
      message: "Repos synchronized successfully",
      syncedCount: services.length,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /services/export-graph
contractRouter.get("/services/export-graph", async (req, res) => {
  try {
    const graph = await getServiceGraph(req.user!.id);
    res.status(200).json(graph);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /consumers/matrix
contractRouter.get("/consumers/matrix", async (req, res) => {
  try {
    const matrix = await getConsumersMatrix(req.user!.id);
    res.status(200).json(matrix);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /insights/unused-fields
contractRouter.get("/insights/unused-fields", async (req, res) => {
  try {
    const service = req.query.service ? String(req.query.service) : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const rawStaleDays =
      typeof req.query.staleDays === "string" ? Number.parseInt(req.query.staleDays, 10) : NaN;
    const staleThresholdDays =
      !Number.isNaN(rawStaleDays) && rawStaleDays > 0
        ? rawStaleDays
        : req.user!.staleTelemetryDays || 14;
    const report = await getUnusedFieldsReport(
      req.user!.id,
      service,
      environment,
      staleThresholdDays,
      req.user!.consumerTtlDays || 30
    );
    res.status(200).json(report);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

const importSchema = z.object({
  format: z.enum(["openapi", "json_schema"]),
  spec: z.record(z.any()),
  service: z.string().min(1).optional(),
  endpoint: z.string().min(1).optional(),
  interactionType: z.enum(["http_response", "http_request", "event"]).optional(),
  version: z.string().min(1).optional(),
  publish: z.boolean().optional(),
});

// POST /contracts/import
contractRouter.post("/contracts/import", async (req, res) => {
  try {
    const parse = importSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid import payload", details: parse.error.format() });
      return;
    }

    const { format, spec, service, endpoint, interactionType, version, publish } = parse.data;
    let extracted: ContractSchema[] = [];

    if (format === "openapi") {
      extracted = fromOpenApi(spec, { service, version });
    } else {
      if (!service || !endpoint) {
        res.status(400).json({
          error: "JSON Schema import requires both 'service' and 'endpoint'.",
        });
        return;
      }
      const fields = fromJsonSchema(spec);
      extracted = [
        {
          service,
          endpoint,
          interactionType: interactionType || "http_response",
          version: version || "1.0.0",
          fields,
        },
      ];
    }

    if (extracted.length === 0) {
      res
        .status(400)
        .json({ error: "No contract fields could be extracted from the provided specification." });
      return;
    }

    const published = [];
    if (publish) {
      for (const c of extracted) {
        const saved = await publishContract(
          req.user!.id,
          c.service,
          c.endpoint,
          c.interactionType || "http_response",
          c.version,
          c.fields
        );
        published.push(saved);
      }
    }

    res.status(publish ? 201 : 200).json({
      count: extracted.length,
      published: Boolean(publish),
      contracts: extracted,
      savedCount: published.length,
    });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

// GET /services/:name/contracts/export
contractRouter.get("/services/:name/contracts/export", async (req, res) => {
  try {
    const serviceName = req.params.name;
    const endpoint = req.query.endpoint ? String(req.query.endpoint) : "";
    const format = String(req.query.format || "typescript").toLowerCase();

    if (!endpoint) {
      res.status(400).json({ error: "Query parameter 'endpoint' is required." });
      return;
    }

    const latest = await getLatestContract(req.user!.id, serviceName, endpoint);
    if (!latest) {
      res.status(404).json({ error: `No contract found for ${serviceName} (${endpoint}).` });
      return;
    }

    if (format !== "typescript" && format !== "zod") {
      res.status(400).json({ error: "Supported formats are 'typescript' and 'zod'." });
      return;
    }

    const code = format === "zod" ? toZod(latest) : toTypeScript(latest);
    res.status(200).json({
      service: serviceName,
      endpoint,
      version: latest.version,
      format,
      code,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /simulate (dry-run what-if blast-radius check; does not persist or send alerts)
contractRouter.post("/simulate", async (req, res) => {
  try {
    const parse = checkSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid simulation payload", details: parse.error.format() });
      return;
    }
    const { service, endpoint, interactionType, rootType, environment, newVersion, fields } =
      parse.data;

    const oldSchema = await getLatestContract(
      req.user!.id,
      service,
      endpoint,
      interactionType,
      environment
    );
    const consumers = await getConsumerUsageForProducer(
      req.user!.id,
      service,
      req.user!.consumerTtlDays || 30,
      environment
    );

    const actualInteractionType =
      interactionType || oldSchema?.interactionType || "http_response";

    const newSchema: ContractSchema = {
      service,
      endpoint,
      interactionType: actualInteractionType,
      ...(rootType ? { rootType } : {}),
      ...(environment ? { environment } : {}),
      version: newVersion,
      fields,
    };

    const diffResult = diffContracts(oldSchema, newSchema, consumers);
    const impactedNames = Array.from(
      new Set(
        diffResult.changes
          .filter((c) => c.severity === "breaking")
          .flatMap((c) => c.affectedConsumers)
      )
    );
    const services =
      impactedNames.length > 0 ? await getServicesByNames(req.user!.id, impactedNames) : [];
    const serviceMap = new Map(services.map((s) => [s.name, s]));
    const migrationSteps = buildExpandContractSteps(diffResult.changes);

    res.status(200).json({
      ...diffResult,
      dryRun: true,
      migrationSteps,
      impactedServices: impactedNames.map((name) => {
        const svc = serviceMap.get(name);
        return {
          name,
          repoUrl: svc?.repo_url || null,
          ownerTeam: svc?.owner_team || null,
          contactEmail: svc?.contact_email || null,
          slackChannel: svc?.slack_channel || null,
        };
      }),
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

const mockRequestSchema = z.object({
  service: z.string().min(1),
  endpoint: z.string().min(1),
  version: z.string().min(1).optional(),
  interactionType: z.enum(["http_response", "http_request", "event"]).optional(),
  environment: z.string().min(1).max(40).optional(),
  includeOptional: z.boolean().optional(),
  nullifyNullable: z.boolean().optional(),
  arrayLength: z.number().int().min(0).max(20).optional(),
});

// POST /mock (generate realistic sample JSON payload for a registered contract)
contractRouter.post("/mock", async (req, res) => {
  try {
    const parse = mockRequestSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid mock request body", details: parse.error.format() });
      return;
    }

    const {
      service,
      endpoint,
      version,
      interactionType,
      environment,
      includeOptional,
      nullifyNullable,
      arrayLength,
    } = parse.data;

    const contract = await getContractForMock(req.user!.id, service, endpoint, {
      version,
      interactionType,
      ...(environment ? { environment } : {}),
    });
    if (!contract) {
      res.status(404).json({
        error: `No contract found for ${service} (${endpoint}${version ? ` v${version}` : ""}).`,
      });
      return;
    }

    const payload = generateMockPayload(contract.fields, {
      includeOptional,
      nullifyNullable,
      arrayLength,
      rootType: contract.rootType,
    });

    res.status(200).json({
      service: contract.service,
      endpoint: contract.endpoint,
      version: contract.version,
      interactionType: contract.interactionType || "http_response",
      payload,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /mock/:service/* (drop-in mock server endpoint returning generated sample JSON)
contractRouter.get("/mock/:service/*", async (req, res) => {
  try {
    const service = req.params.service;
    const rawWildcard = (req.params as Record<string, string | string[] | undefined>)[0];
    const wildcard = Array.isArray(rawWildcard) ? rawWildcard.join("/") : rawWildcard || "";
    const requestPath = `/${wildcard}`;
    const version =
      typeof req.query.version === "string" && req.query.version.trim()
        ? req.query.version.trim()
        : undefined;
    const rawInteraction =
      typeof req.query.interactionType === "string" ? req.query.interactionType : undefined;
    const interactionType =
      rawInteraction === "http_response" ||
      rawInteraction === "http_request" ||
      rawInteraction === "event"
        ? rawInteraction
        : undefined;
    const method =
      typeof req.query.method === "string" && req.query.method.trim()
        ? req.query.method.trim().toUpperCase()
        : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;

    const contract = await getContractForMock(req.user!.id, service, requestPath, {
      version,
      interactionType,
      method,
      ...(environment ? { environment } : {}),
    });
    if (!contract) {
      res.status(404).json({
        error: `No contract found for ${service} (${requestPath}${version ? ` v${version}` : ""}).`,
      });
      return;
    }

    const includeOptional = req.query.includeOptional !== "false";
    const nullifyNullable = req.query.nullifyNullable === "true";
    const parsedArrayLength =
      typeof req.query.arrayLength === "string" ? Number.parseInt(req.query.arrayLength, 10) : NaN;
    const arrayLength = Number.isNaN(parsedArrayLength) ? undefined : parsedArrayLength;

    const payload = generateMockPayload(contract.fields, {
      includeOptional,
      nullifyNullable,
      arrayLength,
      rootType: contract.rootType,
    });

    res.setHeader("X-ContractGuard-Mock", "true");
    res.setHeader("X-ContractGuard-Version", contract.version);
    res.setHeader("X-ContractGuard-Endpoint", contract.endpoint);
    res.status(200).json(payload);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

const harIngestSchema = z.object({
  har: z.record(z.any()),
  service: z.string().min(1).optional(),
  consumerService: z.string().min(1).optional(),
  version: z.string().min(1).optional(),
  environment: z.string().min(1).max(40).optional(),
  hostToService: z.record(z.string().min(1)).optional(),
  publish: z.boolean().optional(),
});

// POST /ingest/har (zero-code HAR 1.2 traffic ingestion for polyglot/frontend teams)
contractRouter.post("/ingest/har", ingestRateLimit, async (req, res) => {
  try {
    const parse = harIngestSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid HAR ingest payload", details: parse.error.format() });
      return;
    }

    const { har, service, consumerService, version, environment, hostToService, publish } =
      parse.data;
    const { contracts, consumerUsage } = extractFromHar(har, {
      service,
      consumerService,
      version,
      environment,
      hostToService,
    });

    if (contracts.length === 0) {
      res.status(400).json({
        error: "No JSON API contracts could be inferred from the provided HAR capture.",
      });
      return;
    }

    let savedContracts = 0;
    let savedUsage = 0;
    if (publish) {
      for (const c of contracts) {
        await publishContract(
          req.user!.id,
          c.service,
          c.endpoint,
          c.interactionType || "http_response",
          c.version,
          c.fields,
          { rootType: c.rootType, environment: c.environment }
        );
        savedContracts += 1;
      }
      for (const u of consumerUsage) {
        await reportConsumerUsage(
          req.user!.id,
          u.consumerService,
          u.producerService,
          u.endpoint,
          u.interactionType || "http_response",
          u.fieldsUsed,
          req.user!.consumerTtlDays || 30,
          u.environment
        );
        savedUsage += 1;
      }
    }

    res.status(publish ? 201 : 200).json({
      count: contracts.length,
      savedCount: savedContracts,
      consumerUsageCount: consumerUsage.length,
      savedUsageCount: savedUsage,
      published: Boolean(publish),
      contracts,
      consumerUsage,
    });
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

const driftReportSchema = z.object({
  consumerService: z.string().min(1),
  producerService: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]).optional(),
  environment: z.string().min(1).max(40).optional(),
  contractVersion: z.string().min(1).optional(),
  drifts: z
    .array(
      z.object({
        kind: z.enum([
          "undeclared_field",
          "type_mismatch",
          "unexpected_null",
          "missing_required",
        ]),
        path: z.string().min(1),
        expected: z.string().optional(),
        actual: z.string().optional(),
        occurrences: z.number().int().min(1).optional(),
      })
    )
    .min(1),
});

// POST /drift (ingest runtime schema drift events from consumer SDKs)
contractRouter.post("/drift", ingestRateLimit, async (req, res) => {
  try {
    const parse = driftReportSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid drift payload", details: parse.error.format() });
      return;
    }
    const recorded = await recordRuntimeDrifts(req.user!.id, parse.data);
    res.status(201).json({ recorded });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /drift (list recorded production runtime schema drift events)
contractRouter.get("/drift", async (req, res) => {
  try {
    const producer =
      typeof req.query.producer === "string" && req.query.producer.trim()
        ? req.query.producer.trim()
        : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const rows = await listRuntimeDrifts(req.user!.id, { producer, environment });
    res.status(200).json(rows);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// DELETE /drift/:id (dismiss / resolve a runtime drift record)
contractRouter.delete("/drift/:id", async (req, res) => {
  try {
    const deleted = await deleteRuntimeDrift(req.user!.id, req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Drift record not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /deprecations & GET /insights/deprecations
contractRouter.get(["/deprecations", "/insights/deprecations"], async (req, res) => {
  try {
    const service =
      typeof req.query.service === "string" && req.query.service.trim()
        ? req.query.service.trim()
        : undefined;
    const environment =
      typeof req.query.environment === "string" && req.query.environment.trim()
        ? req.query.environment.trim()
        : undefined;
    const report = await getDeprecationsReport(req.user!.id, service, environment);
    res.status(200).json(report);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /deprecations/remind (send sunset reminders for approaching/overdue deprecated fields)
contractRouter.post("/deprecations/remind", async (req, res) => {
  try {
    const { windowDays, service, environment } = (req.body || {}) as {
      windowDays?: number;
      service?: string;
      environment?: string;
    };
    const days = typeof windowDays === "number" && windowDays >= 0 ? windowDays : 14;
    const report = await getDeprecationsReport(req.user!.id, service, environment);
    const approaching = findApproachingSunsets(report, days);

    if (approaching.length > 0) {
      const services = await listServices(req.user!.id);
      const serviceMap = new Map(services.map((s) => [s.name, s]));

      for (const field of approaching) {
        const consumerTargets = field.remainingConsumers.map((name) => {
          const svc = serviceMap.get(name);
          return {
            service: name,
            ownerTeam: svc?.owner_team ?? null,
            contactEmail: svc?.contact_email ?? null,
            slackWebhookUrl: svc?.slack_webhook_url ?? null,
            slackChannel: svc?.slack_channel ?? null,
          };
        });
        await enqueueSunsetReminderJob({
          field,
          consumerTargets,
          webhookUrl: req.user!.alertWebhookUrl || undefined,
        });
      }
    }

    res.status(200).json({
      notifiedFields: approaching.length,
      windowDays: days,
      reminders: approaching,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});
