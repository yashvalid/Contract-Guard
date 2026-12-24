import { flattenSchema } from "./flatten.js";
import { parseContractEndpoint } from "../mock/generator.js";
import type {
  ConsumerUsage,
  ContractSchema,
  DiffChange,
  DiffResult,
} from "../types.js";

function isParamSegment(seg: string): boolean {
  return (seg.startsWith(":") && seg.length > 1) || (seg.startsWith("{") && seg.endsWith("}") && seg.length > 2);
}

/**
 * Matches two contract/consumer endpoints across formatting variants:
 * e.g. "GET /users/{id}", "GET /users/:id", and "/users/:id".
 */
export function endpointsMatch(a: string, b: string): boolean {
  const trimA = (a || "").trim();
  const trimB = (b || "").trim();
  if (!trimA || !trimB) return false;
  if (trimA === trimB) return true;

  // Non-HTTP event topics (no "/" and no HTTP method prefix) require exact match
  if (!trimA.includes("/") && !trimB.includes("/")) return false;

  const parsedA = parseContractEndpoint(trimA);
  const parsedB = parseContractEndpoint(trimB);

  if (parsedA.method && parsedB.method && parsedA.method !== parsedB.method) {
    return false;
  }

  if (parsedA.path === parsedB.path) return true;

  const segsA = parsedA.path.split("/").filter(Boolean);
  const segsB = parsedB.path.split("/").filter(Boolean);
  if (segsA.length !== segsB.length) return false;

  return segsA.every((segA, i) => {
    const segB = segsB[i];
    if (segA === segB) return true;
    return isParamSegment(segA) || isParamSegment(segB);
  });
}

export function normalizeFieldPath(fieldPath: string): string {
  if (!fieldPath) return "";
  return fieldPath
    .replace(/\.items(?=\.|$)/g, ".*")
    .replace(/\.\d+(?=\.|$)/g, ".*");
}

export function getAffectedConsumers(
  path: string,
  consumers: ConsumerUsage[] = []
): string[] {
  const affected = new Set<string>();
  const normalizedPath = normalizeFieldPath(path);

  for (const consumer of consumers) {
    const rawUsed = consumer.fieldsUsed || [];
    const normalizedUsedList = rawUsed.map(normalizeFieldPath);

    // If a consumer recorded both a parent ("address") and a child ("address.city"),
    // treat the parent as a traversal step rather than a wildcard read of all siblings.
    const leafUsedList = normalizedUsedList.filter(
      (u) => !normalizedUsedList.some((other) => other !== u && other.startsWith(`${u}.`))
    );

    const matches = leafUsedList.some((used) => {
      if (used === normalizedPath) return true;
      // Consumer reads a child of the changed/removed parent path
      if (used.startsWith(`${normalizedPath}.`)) return true;
      // Consumer explicitly reads the whole parent object (with no narrower child paths)
      if (normalizedPath.startsWith(`${used}.`)) return true;
      return false;
    });

    if (matches) {
      affected.add(consumer.consumerService);
    }
  }
  return Array.from(affected);
}

export function diffContracts(
  oldSchema: ContractSchema | null | undefined,
  newSchema: ContractSchema,
  consumers: ConsumerUsage[] = []
): DiffResult {
  const changes: DiffChange[] = [];
  const interactionType =
    newSchema.interactionType || oldSchema?.interactionType || "http_response";
  const isInboundRequest = interactionType === "http_request";

  const relevantConsumers = consumers.filter(
    (c) =>
      c.producerService === newSchema.service &&
      endpointsMatch(c.endpoint, newSchema.endpoint) &&
      (!c.interactionType || c.interactionType === interactionType)
  );

  const newFlat = flattenSchema(newSchema.fields || []);

  if (!oldSchema) {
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

  const oldRootType = oldSchema.rootType || "object";
  const newRootType = newSchema.rootType || "object";
  if (oldRootType !== newRootType) {
    const allConsumerNames = Array.from(
      new Set(relevantConsumers.map((c) => c.consumerService))
    );
    const isBreakingRoot = isInboundRequest || allConsumerNames.length > 0;
    changes.push({
      path: "$root",
      kind: "root_type_changed",
      severity: isBreakingRoot ? "breaking" : "non_breaking",
      affectedConsumers: allConsumerNames,
      detail: `Top-level payload shape changed from '${oldRootType}' to '${newRootType}'.`,
    });
  }

  for (const [path, oldField] of oldFlat.entries()) {
    const newField = newFlat.get(path);

    if (!newField) {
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
      continue;
    }

    const affectedConsumers = getAffectedConsumers(path, relevantConsumers);

    const oldUnion =
      oldField.unionTypes && oldField.unionTypes.length > 1
        ? oldField.unionTypes
        : [oldField.type];
    const newUnion =
      newField.unionTypes && newField.unionTypes.length > 1
        ? newField.unionTypes
        : [newField.type];
    const hasUnion =
      (oldField.unionTypes && oldField.unionTypes.length > 1) ||
      (newField.unionTypes && newField.unionTypes.length > 1);

    if (hasUnion) {
      const oldSet = new Set(oldUnion);
      const newSet = new Set(newUnion);
      const removedTypes = oldUnion.filter((t) => !newSet.has(t));
      const addedTypes = newUnion.filter((t) => !oldSet.has(t));

      if (removedTypes.length > 0) {
        changes.push({
          path,
          kind: "union_type_removed",
          severity: isInboundRequest ? "breaking" : "non_breaking",
          affectedConsumers,
          detail: `Union type(s) [${removedTypes.join(", ")}] removed from '${path}'.`,
        });
      }
      if (addedTypes.length > 0) {
        changes.push({
          path,
          kind: "union_type_added",
          severity: isInboundRequest
            ? "additive"
            : affectedConsumers.length > 0
              ? "breaking"
              : "non_breaking",
          affectedConsumers,
          detail: `Union type(s) [${addedTypes.join(", ")}] added to '${path}'.`,
        });
      }
    } else if (oldField.type !== newField.type) {
      const severity = affectedConsumers.length > 0 ? "breaking" : "non_breaking";
      changes.push({
        path,
        kind: "type_changed",
        severity,
        affectedConsumers,
        detail: `Field '${path}' type changed from '${oldField.type}' to '${newField.type}'.`,
      });
    }

    // Requiredness changes depend on direction (request vs response/event)
    if (oldField.required && !newField.required && !isInboundRequest) {
      const severity = affectedConsumers.length > 0 ? "breaking" : "non_breaking";
      changes.push({
        path,
        kind: "required_removed",
        severity,
        affectedConsumers,
        detail: `Field '${path}' changed from required to optional in ${interactionType}.`,
      });
    } else if (!oldField.required && newField.required && isInboundRequest) {
      changes.push({
        path,
        kind: "required_added",
        severity: "breaking",
        affectedConsumers,
        detail: `Field '${path}' became required in http_request. Existing callers may omit it.`,
      });
    }

    // Nullability changes depend on direction (request vs response/event)
    const wasNullable = Boolean(oldField.nullable);
    const isNullable = Boolean(newField.nullable);

    if (!wasNullable && isNullable && !isInboundRequest) {
      const severity = affectedConsumers.length > 0 ? "breaking" : "non_breaking";
      changes.push({
        path,
        kind: "nullable_added",
        severity,
        affectedConsumers,
        detail: `Field '${path}' became nullable in ${interactionType}. Consumers may not handle null.`,
      });
    } else if (wasNullable && !isNullable) {
      if (isInboundRequest) {
        changes.push({
          path,
          kind: "nullable_removed",
          severity: "breaking",
          affectedConsumers,
          detail: `Field '${path}' is no longer nullable in http_request. Existing callers may send null.`,
        });
      } else {
        changes.push({
          path,
          kind: "nullable_removed",
          severity: "non_breaking",
          affectedConsumers,
          detail: `Field '${path}' is no longer nullable (consumers receive stricter guarantee).`,
        });
      }
    }

    if (oldField.type === newField.type) {
      const oldFormat = oldField.format || undefined;
      const newFormat = newField.format || undefined;
      if (oldFormat !== newFormat) {
        const isBreakingFormat = isInboundRequest
          ? Boolean(newFormat)
          : Boolean(oldFormat) && affectedConsumers.length > 0;
        changes.push({
          path,
          kind: "format_changed",
          severity: isBreakingFormat ? "breaking" : "non_breaking",
          affectedConsumers,
          detail: `Field '${path}' format changed from '${oldFormat || "none"}' to '${newFormat || "none"}'.`,
        });
      }

      const oldEnum = oldField.enum || [];
      const newEnum = newField.enum || [];
      if (oldEnum.length > 0 && newEnum.length > 0) {
        const oldSet = new Set(oldEnum);
        const newSet = new Set(newEnum);
        const removed = oldEnum.filter((v) => !newSet.has(v));
        const added = newEnum.filter((v) => !oldSet.has(v));

        if (removed.length > 0) {
          changes.push({
            path,
            kind: "enum_value_removed",
            severity: isInboundRequest ? "breaking" : "non_breaking",
            affectedConsumers,
            detail: `Enum values [${removed.map((v) => JSON.stringify(v)).join(", ")}] removed from '${path}'.`,
          });
        }
        if (added.length > 0) {
          changes.push({
            path,
            kind: "enum_value_added",
            severity: isInboundRequest
              ? "additive"
              : affectedConsumers.length > 0
                ? "breaking"
                : "non_breaking",
            affectedConsumers,
            detail: `Enum values [${added.map((v) => JSON.stringify(v)).join(", ")}] added to '${path}'.`,
          });
        }
      } else if (oldEnum.length === 0 && newEnum.length > 0) {
        changes.push({
          path,
          kind: "enum_value_removed",
          severity: isInboundRequest ? "breaking" : "non_breaking",
          affectedConsumers,
          detail: `Field '${path}' restricted to enum [${newEnum.map((v) => JSON.stringify(v)).join(", ")}].`,
        });
      } else if (oldEnum.length > 0 && newEnum.length === 0) {
        changes.push({
          path,
          kind: "enum_value_added",
          severity: isInboundRequest
            ? "additive"
            : affectedConsumers.length > 0
              ? "breaking"
              : "non_breaking",
          affectedConsumers,
          detail: `Enum constraint removed from '${path}' (arbitrary ${newField.type} values now allowed).`,
        });
      }
    }
  }

  for (const [path, newField] of newFlat.entries()) {
    if (!oldFlat.has(path)) {
      if (newField.required && isInboundRequest) {
        changes.push({
          path,
          kind: "required_added",
          severity: "breaking",
          affectedConsumers: [],
          detail: `New required field '${path}' added to http_request. Existing callers won't supply it.`,
        });
      } else {
        changes.push({
          path,
          kind: "field_added",
          severity: "additive",
          affectedConsumers: [],
          detail: `New ${newField.required ? "required" : "optional"} field '${path}' added to ${interactionType} (additive).`,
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

export function buildExpandContractSteps(changes: DiffChange[] = []): string[] {
  const breaking = changes.filter((c) => c.severity === "breaking");
  if (breaking.length === 0) return [];

  const steps: string[] = [];
  for (const change of breaking) {
    const consumers =
      change.affectedConsumers.length > 0
        ? change.affectedConsumers.join(", ")
        : "downstream consumers";

    switch (change.kind) {
      case "field_removed":
        steps.push(
          `Expand: keep '${change.path}' alongside any replacement field while migrating ${consumers}; Contract: remove '${change.path}' once active usage drops to zero.`
        );
        break;
      case "type_changed":
        steps.push(
          `Expand: introduce a new field (e.g. '${change.path}V2') with the target type while continuing to serve '${change.path}' for ${consumers}; Contract: drop '${change.path}' after consumers migrate.`
        );
        break;
      case "required_removed":
      case "nullable_added":
        steps.push(
          `Expand: update ${consumers} to handle missing or null values for '${change.path}' before relaxing the producer guarantee.`
        );
        break;
      case "required_added":
      case "nullable_removed":
        steps.push(
          `Expand: accept '${change.path}' as optional/nullable with a server-side default while updating ${consumers} to always send it; Contract: enforce the stricter requirement once all callers comply.`
        );
        break;
      case "enum_value_added":
        steps.push(
          `Expand: update ${consumers} to gracefully handle unknown/new enum values on '${change.path}' before emitting the new variant.`
        );
        break;
      case "enum_value_removed":
        steps.push(
          `Expand: continue accepting legacy enum values on '${change.path}' while migrating ${consumers}; Contract: reject legacy values once callers stop sending them.`
        );
        break;
      case "format_changed":
        steps.push(
          `Expand: expose the new format under a new field or version while keeping '${change.path}' compatible for ${consumers}; Contract: remove the old format after migration.`
        );
        break;
      case "union_type_added":
        steps.push(
          `Expand: update ${consumers} to handle the additional union type(s) on '${change.path}' before emitting them.`
        );
        break;
      case "union_type_removed":
        steps.push(
          `Expand: continue accepting legacy union type(s) on '${change.path}' while migrating ${consumers}; Contract: remove legacy types once callers migrate.`
        );
        break;
      case "root_type_changed":
        steps.push(
          `Expand: expose the new top-level payload shape under a new versioned route (e.g. /v2) while keeping the existing endpoint live for ${consumers}; Contract: retire the legacy route once usage drops to zero.`
        );
        break;
    }
  }
  return steps;
}
