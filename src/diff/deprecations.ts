import { flattenSchema } from "./flatten.js";
import { endpointsMatch, getAffectedConsumers } from "./engine.js";
import type {
  ConsumerUsage,
  ContractSchema,
  DeprecatedFieldEntry,
  DeprecationsReport,
  DeprecationStatus,
  InteractionType,
} from "../types.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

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
 * Analyzes latest contracts against recorded consumer usage to track
 * deprecated fields, remaining vs. migrated consumers, and sunset dates.
 */
export function analyzeDeprecatedFields(
  latestContracts: ContractInput[] = [],
  consumers: ConsumerUsage[] = [],
  options: { nowMs?: number } = {}
): DeprecationsReport {
  const nowMs = options.nowMs ?? Date.now();
  const entries: DeprecatedFieldEntry[] = [];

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
    const allEndpointConsumerNames = Array.from(
      new Set(relevantConsumers.map((c) => c.consumerService))
    );

    const flat = flattenSchema(schema.fields || []);
    for (const [path, field] of flat.entries()) {
      if (!field.deprecated) continue;

      const remainingConsumers = getAffectedConsumers(path, relevantConsumers);
      const remainingSet = new Set(remainingConsumers);
      const migratedConsumers = allEndpointConsumerNames.filter(
        (name) => !remainingSet.has(name)
      );

      let daysUntilSunset: number | null = null;
      const sunsetDate = field.sunsetDate?.trim() || null;
      if (sunsetDate) {
        const parsedMs = Date.parse(sunsetDate);
        if (!Number.isNaN(parsedMs)) {
          daysUntilSunset = Math.ceil((parsedMs - nowMs) / MS_PER_DAY);
        }
      }

      const readyToRemove = remainingConsumers.length === 0;
      let status: DeprecationStatus = "in_migration";
      if (readyToRemove) {
        status = "ready_to_remove";
      } else if (daysUntilSunset !== null && daysUntilSunset < 0) {
        status = "overdue";
      }

      entries.push({
        service,
        endpoint,
        interactionType,
        version,
        path,
        type: field.type,
        sunsetDate,
        daysUntilSunset,
        replacementField: field.replacementField?.trim() || null,
        totalEndpointConsumers: allEndpointConsumerNames.length,
        remainingConsumers,
        migratedConsumers,
        activeConsumerCount: remainingConsumers.length,
        migratedCount: migratedConsumers.length,
        status,
        readyToRemove,
      });
    }
  }

  // Sort: overdue first, then approaching sunset, then ready_to_remove
  const priority: Record<DeprecationStatus, number> = {
    overdue: 0,
    in_migration: 1,
    ready_to_remove: 2,
  };
  entries.sort((a, b) => {
    if (priority[a.status] !== priority[b.status]) {
      return priority[a.status] - priority[b.status];
    }
    const aDays = a.daysUntilSunset ?? Number.POSITIVE_INFINITY;
    const bDays = b.daysUntilSunset ?? Number.POSITIVE_INFINITY;
    return aDays - bDays;
  });

  return {
    summary: {
      totalDeprecated: entries.length,
      readyToRemoveCount: entries.filter((e) => e.status === "ready_to_remove").length,
      inMigrationCount: entries.filter((e) => e.status === "in_migration").length,
      overdueCount: entries.filter((e) => e.status === "overdue").length,
    },
    fields: entries,
  };
}

/**
 * Selects deprecated fields whose sunsetDate is within `windowDays` (or already overdue)
 * while active consumers are still reading the field.
 */
export function findApproachingSunsets(
  report: DeprecationsReport,
  windowDays = 14
): DeprecatedFieldEntry[] {
  const safeWindow = Math.max(0, windowDays);
  return report.fields.filter(
    (entry) =>
      entry.remainingConsumers.length > 0 &&
      entry.daysUntilSunset !== null &&
      entry.daysUntilSunset <= safeWindow
  );
}
