import { flattenSchema } from "./flatten.js";
import { getAffectedConsumers } from "./engine.js";

/**
 * Analyzes latest contracts against recorded consumer usage to identify
 * unused ("dead") fields that can be safely removed.
 */
export function analyzeUnusedFields(latestContracts = [], consumers = []) {
  const endpoints = [];
  let totalFields = 0;
  let unusedFields = 0;

  for (const contract of latestContracts) {
    const schema = contract.schema || contract;
    const service = schema.service || contract.service_name;
    const endpoint = schema.endpoint || contract.endpoint;
    const version = schema.version || contract.version;
    const interactionType = schema.interactionType || contract.interaction_type || "http_response";

    const relevantConsumers = consumers.filter(
      (c) => c.producerService === service && c.endpoint === endpoint
    );

    const flat = flattenSchema(schema.fields || []);
    const fields = [];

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
    endpoints.push({
      service,
      endpoint,
      version,
      interactionType,
      consumerCount: relevantConsumers.length,
      totalFields: fields.length,
      unusedCount: endpointUnused,
      fields,
    });
  }

  return {
    summary: {
      totalEndpoints: endpoints.length,
      totalFields,
      usedFields: totalFields - unusedFields,
      unusedFields,
      unusedPercent: totalFields > 0 ? Math.round((unusedFields / totalFields) * 100) : 0,
    },
    endpoints,
  };
}
