import { flattenSchema } from "./flatten.js";

export function getAffectedConsumers(path, consumers = []) {
  const affected = new Set();
  for (const consumer of consumers) {
    const matches = (consumer.fieldsUsed || []).some((used) => {
      if (used === path) return true;
      if (used.startsWith(`${path}.`)) return true;
      if (path.startsWith(`${used}.`)) return true;

      // Handle array items alias (e.g., items.sku vs items.items.sku)
      const normalizedUsed = used.replace(/\.items\./g, ".");
      const normalizedPath = path.replace(/\.items\./g, ".");
      if (
        normalizedUsed === normalizedPath ||
        normalizedUsed.startsWith(`${normalizedPath}.`) ||
        normalizedPath.startsWith(`${normalizedUsed}.`)
      ) {
        return true;
      }

      return false;
    });

    if (matches) {
      affected.add(consumer.consumerService);
    }
  }
  return Array.from(affected);
}

export function diffContracts(oldSchema, newSchema, consumers = []) {
  const changes = [];

  // Filter consumers relevant to this producer & endpoint
  const relevantConsumers = consumers.filter(
    (c) =>
      c.producerService === newSchema.service &&
      c.endpoint === newSchema.endpoint
  );

  const newFlat = flattenSchema(newSchema.fields || []);

  if (!oldSchema) {
    // Initial schema release - all fields are additive
    for (const [path, field] of newFlat.entries()) {
      changes.push({
        path,
        kind: "field_added",
        severity: "additive",
        affectedConsumers: [],
        detail: `Initial field '${path}' added of type '${field.type}'.`,
      });
    }

    return {
      service: newSchema.service,
      endpoint: newSchema.endpoint,
      fromVersion: "none",
      toVersion: newSchema.version,
      changes,
      verdict: "pass",
    };
  }

  const oldFlat = flattenSchema(oldSchema.fields || []);

  // 1. Check for removed or modified fields from oldSchema
  for (const [path, oldField] of oldFlat.entries()) {
    const newField = newFlat.get(path);

    if (!newField) {
      // Field removed
      const affectedConsumers = getAffectedConsumers(path, relevantConsumers);
      const severity = affectedConsumers.length > 0 ? "breaking" : "non_breaking";

      changes.push({
        path,
        kind: "field_removed",
        severity,
        affectedConsumers,
        detail:
          affectedConsumers.length > 0
            ? `Field '${path}' was removed. Breaks consumers: ${affectedConsumers.join(", ")}.`
            : `Field '${path}' was removed. No active consumers read this field.`,
      });
    } else {
      // Field exists in both - check type change
      if (oldField.type !== newField.type) {
        const affectedConsumers = getAffectedConsumers(path, relevantConsumers);
        const severity = affectedConsumers.length > 0 ? "breaking" : "non_breaking";

        changes.push({
          path,
          kind: "type_changed",
          severity,
          affectedConsumers,
          detail: `Field '${path}' type changed from '${oldField.type}' to '${newField.type}'.`,
        });
      }

      // Check if nullable was removed
      if (oldField.nullable === true && !newField.nullable) {
        const affectedConsumers = getAffectedConsumers(path, relevantConsumers);
        changes.push({
          path,
          kind: "nullable_removed",
          severity: "non_breaking",
          affectedConsumers,
          detail: `Field '${path}' is no longer nullable (consumers receive more certainty).`,
        });
      }
    }
  }

  // 2. Check for newly added fields in newSchema
  for (const [path, newField] of newFlat.entries()) {
    if (!oldFlat.has(path)) {
      if (newField.required) {
        if (
          newSchema.interactionType === "http_request" ||
          newSchema.interactionType === "event"
        ) {
          // Required field added to request or event payload -> breaking
          changes.push({
            path,
            kind: "required_added",
            severity: "breaking",
            affectedConsumers: [],
            detail: `New required field '${path}' added to ${newSchema.interactionType}. Existing callers won't supply it.`,
          });
        } else {
          // http_response -> additive
          changes.push({
            path,
            kind: "field_added",
            severity: "additive",
            affectedConsumers: [],
            detail: `New required field '${path}' added to response (additive).`,
          });
        }
      } else {
        // Optional field added -> additive
        changes.push({
          path,
          kind: "field_added",
          severity: "additive",
          affectedConsumers: [],
          detail: `New optional field '${path}' added (additive).`,
        });
      }
    }
  }

  const hasBreaking = changes.some((c) => c.severity === "breaking");
  const verdict = hasBreaking ? "fail" : "pass";

  return {
    service: newSchema.service,
    endpoint: newSchema.endpoint,
    fromVersion: oldSchema.version,
    toVersion: newSchema.version,
    changes,
    verdict,
  };
}
