import { flattenSchema } from "./flatten.js";
import { endpointsMatch, getAffectedConsumers } from "./engine.js";
import type {
  ConsumerUsage,
  ContractSchema,
  FieldType,
  InteractionType,
  StaleConsumerWarning,
} from "../types.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function detectStaleConsumers(
  consumers: ConsumerUsage[] = [],
  thresholdDays = 14,
  nowMs = Date.now()
): StaleConsumerWarning[] {
  const safeThreshold = Math.max(1, thresholdDays);
  const warnings: StaleConsumerWarning[] = [];

  for (const consumer of consumers) {
    if (!consumer.lastReportedAt) continue;
    const reportedMs =
      consumer.lastReportedAt instanceof Date
        ? consumer.lastReportedAt.getTime()
        : Date.parse(String(consumer.lastReportedAt));
    if (Number.isNaN(reportedMs)) continue;

    const elapsedMs = nowMs - reportedMs;
    const daysSinceLastReport = Math.floor(elapsedMs / MS_PER_DAY);
    if (daysSinceLastReport >= safeThreshold) {
      warnings.push({
        consumerService: consumer.consumerService,
        producerService: consumer.producerService,
        endpoint: consumer.endpoint,
        lastReportedAt: new Date(reportedMs).toISOString(),
        daysSinceLastReport,
        thresholdDays: safeThreshold,
      });
    }
  }

  return warnings.sort((a, b) => b.daysSinceLastReport - a.daysSinceLastReport);
}

export interface UnusedFieldEntry {
  path: string;
  type: FieldType;
  required: boolean;
  nullable: boolean;
  activeConsumers: string[];
  status: "unused" | "active";
  safeToRemove: boolean;
}

export interface EndpointUnusedReport {
  service: string;
  endpoint: string;
  version: string;
  interactionType: InteractionType;
  consumerCount: number;
  totalFields: number;
  unusedCount: number;
  staleConsumers: StaleConsumerWarning[];
  fields: UnusedFieldEntry[];
}

export interface UnusedFieldsReport {
  summary: {
    totalEndpoints: number;
    totalFields: number;
    usedFields: number;
    unusedFields: number;
    unusedPercent: number;
    staleConsumerCount: number;
  };
  staleThresholdDays: number;
  staleConsumers: StaleConsumerWarning[];
  endpoints: EndpointUnusedReport[];
}

type ContractInput =
  | ContractSchema
  | {
      service_name?: string;
      endpoint?: string;
      version?: string;
      interaction_type?: InteractionType;
      schema?: ContractSchema;
    };

/**
 * Analyzes latest contracts against recorded consumer usage to identify
 * unused ("dead") fields that can be safely removed.
 */
export function analyzeUnusedFields(
  latestContracts: ContractInput[] = [],
  consumers: ConsumerUsage[] = [],
  options: { staleThresholdDays?: number; nowMs?: number } = {}
): UnusedFieldsReport {
  const staleThresholdDays = options.staleThresholdDays ?? 14;
  const nowMs = options.nowMs ?? Date.now();
  const endpoints: EndpointUnusedReport[] = [];
  let totalFields = 0;
  let unusedFields = 0;
  const allStale: StaleConsumerWarning[] = [];
  const seenStaleKeys = new Set<string>();

  for (const contract of latestContracts) {
    const wrapped = "schema" in contract && contract.schema ? contract.schema : null;
    const schema = wrapped || (contract as ContractSchema);
    const service =
      schema.service || ("service_name" in contract ? contract.service_name : undefined) || "";
    const endpoint = schema.endpoint || contract.endpoint || "";
    const version = schema.version || contract.version || "";
    const interactionType: InteractionType =
      schema.interactionType ||
      ("interaction_type" in contract ? contract.interaction_type : undefined) ||
      "http_response";

    const relevantConsumers = consumers.filter(
      (c) =>
        c.producerService === service &&
        endpointsMatch(c.endpoint, endpoint) &&
        (!c.interactionType || c.interactionType === interactionType)
    );

    const flat = flattenSchema(schema.fields || []);
    const fields: UnusedFieldEntry[] = [];

    for (const [path, field] of flat.entries()) {
      // Skip container objects when they have children — report leaf/meaningful fields,
      // unless the container itself is empty.
      const isNonEmptyContainer =
        field.type === "object" && Array.isArray(field.children) && field.children.length > 0;
      if (isNonEmptyContainer) continue;

      const activeConsumers = getAffectedConsumers(path, relevantConsumers);
      const isUnused = activeConsumers.length === 0;

      totalFields++;
      if (isUnused) unusedFields++;

      fields.push({
        path,
        type: field.type,
        required: Boolean(field.required),
        nullable: Boolean(field.nullable),
        activeConsumers,
        status: isUnused ? "unused" : "active",
        safeToRemove: isUnused,
      });
    }

    const endpointUnused = fields.filter((f) => f.safeToRemove).length;
    const endpointStale = detectStaleConsumers(relevantConsumers, staleThresholdDays, nowMs);
    for (const s of endpointStale) {
      const key = `${s.consumerService}:${s.producerService}:${s.endpoint}`;
      if (!seenStaleKeys.has(key)) {
        seenStaleKeys.add(key);
        allStale.push(s);
      }
    }
    endpoints.push({
      service,
      endpoint,
      version,
      interactionType,
      consumerCount: relevantConsumers.length,
      totalFields: fields.length,
      unusedCount: endpointUnused,
      staleConsumers: endpointStale,
      fields,
    });
  }

  for (const s of detectStaleConsumers(consumers, staleThresholdDays, nowMs)) {
    const key = `${s.consumerService}:${s.producerService}:${s.endpoint}`;
    if (!seenStaleKeys.has(key)) {
      seenStaleKeys.add(key);
      allStale.push(s);
    }
  }
  allStale.sort((a, b) => b.daysSinceLastReport - a.daysSinceLastReport);

  return {
    summary: {
      totalEndpoints: endpoints.length,
      totalFields,
      usedFields: totalFields - unusedFields,
      unusedFields,
      unusedPercent: totalFields > 0 ? Math.round((unusedFields / totalFields) * 100) : 0,
      staleConsumerCount: allStale.length,
    },
    staleThresholdDays,
    staleConsumers: allStale,
    endpoints,
  };
}
