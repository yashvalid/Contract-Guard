import { Router } from "express";
import { z } from "zod";
import {
  registerService,
  publishContract,
  getLatestContract,
  reportConsumerUsage,
  getConsumerUsageForProducer,
  listConsumerUsage,
  deleteConsumerUsage,
  recordCheck,
  listServices,
  getContractHistory,
  getRecentChecks,
  getServiceGraph,
  getConsumersMatrix,
} from "../registry/service.js";
import { diffContracts } from "../diff/engine.js";
import { enqueueNotificationJob } from "../workers/notificationWorker.js";
import type { ContractSchema, SchemaField } from "../types.js";

export const contractRouter = Router();

const schemaFieldZod: z.ZodType<SchemaField> = z.lazy(() =>
  z.object({
    name: z.string().min(1),
    type: z.enum(["string", "number", "boolean", "object", "array", "null"]),
    required: z.boolean(),
    nullable: z.boolean().optional(),
    children: z.array(schemaFieldZod).optional(),
    items: schemaFieldZod.optional(),
  })
);

const serviceSchema = z.object({
  name: z.string().min(1),
  repoUrl: z.string().url().optional().or(z.literal("")),
});

const contractPublishSchema = z.object({
  service: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]),
  version: z.string().min(1),
  fields: z.array(schemaFieldZod),
});

const consumerUsageSchema = z.object({
  consumerService: z.string().min(1),
  producerService: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]),
  fieldsUsed: z.array(z.string()),
});

const checkSchema = z.object({
  service: z.string().min(1),
  endpoint: z.string().min(1),
  interactionType: z.enum(["http_response", "http_request", "event"]).optional(),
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
    const service = await registerService(req.user!.id, parse.data.name, parse.data.repoUrl);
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
    const { service, endpoint, interactionType, version, fields } = parse.data;
    const contract = await publishContract(
      req.user!.id,
      service,
      endpoint,
      interactionType,
      version,
      fields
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
    const history = await getContractHistory(req.user!.id, serviceName);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /consumers
contractRouter.post("/consumers", async (req, res) => {
  try {
    const parse = consumerUsageSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Invalid request body", details: parse.error.format() });
      return;
    }
    const { consumerService, producerService, endpoint, interactionType, fieldsUsed } =
      parse.data;
    const usage = await reportConsumerUsage(
      req.user!.id,
      consumerService,
      producerService,
      endpoint,
      interactionType,
      fieldsUsed,
      req.user!.consumerTtlDays || 30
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
    const rows = await listConsumerUsage(
      req.user!.id,
      producer,
      req.user!.consumerTtlDays || 30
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
    const { service, endpoint, interactionType, newVersion, fields, triggeredBy } =
      parse.data;

    const oldSchema = await getLatestContract(
      req.user!.id,
      service,
      endpoint,
      interactionType
    );
    const consumers = await getConsumerUsageForProducer(
      req.user!.id,
      service,
      req.user!.consumerTtlDays || 30
    );

    const actualInteractionType =
      interactionType || oldSchema?.interactionType || "http_response";

    const newSchema: ContractSchema = {
      service,
      endpoint,
      interactionType: actualInteractionType,
      version: newVersion,
      fields,
    };

    const diffResult = diffContracts(oldSchema, newSchema, consumers);

    await recordCheck(
      req.user!.id,
      service,
      endpoint,
      oldSchema?.version || null,
      newVersion,
      diffResult.verdict,
      diffResult,
      triggeredBy
    );

    if (diffResult.verdict === "fail") {
      const affectedConsumers = Array.from(
        new Set(diffResult.changes.flatMap((c) => c.affectedConsumers))
      );
      await enqueueNotificationJob({
        diffResult,
        affectedConsumers,
        triggeredBy,
        webhookUrl: req.user!.alertWebhookUrl || undefined,
      });
    }

    res.json(diffResult);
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
    const checks = await getRecentChecks(req.user!.id, service, endpoint);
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
