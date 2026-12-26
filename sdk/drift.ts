import type { FieldType, RuntimeDriftEvent, SchemaField } from "../src/types.js";

function runtimeTypeOf(value: unknown): FieldType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean" || t === "object") {
    return t;
  }
  return "string";
}

function validateValue(
  field: SchemaField,
  value: unknown,
  path: string,
  drifts: RuntimeDriftEvent[]
): void {
  if (value === null) {
    if (!field.nullable && field.type !== "null") {
      drifts.push({
        kind: "unexpected_null",
        path,
        expected: field.unionTypes?.length ? field.unionTypes.join(" | ") : field.type,
        actual: "null",
      });
    }
    return;
  }

  const actualType = runtimeTypeOf(value);
  const allowed = field.unionTypes && field.unionTypes.length > 1 ? field.unionTypes : [field.type];
  if (!allowed.includes(actualType)) {
    drifts.push({
      kind: "type_mismatch",
      path,
      expected: allowed.join(" | "),
      actual: actualType,
    });
    return;
  }

  if (actualType === "object" && field.children && field.children.length > 0) {
    validateObject(field.children, value as Record<string, unknown>, path, drifts);
  } else if (actualType === "array" && field.items) {
    const arr = value as unknown[];
    if (arr.length > 0 && arr[0] !== undefined) {
      validateValue(field.items, arr[0], `${path}.${field.items.name || "items"}`, drifts);
    }
  }
}

function validateObject(
  fields: SchemaField[],
  obj: Record<string, unknown>,
  parentPath: string,
  drifts: RuntimeDriftEvent[]
): void {
  const byName = new Map(fields.map((f) => [f.name, f]));

  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (!byName.has(key)) {
      const path = parentPath ? `${parentPath}.${key}` : key;
      drifts.push({
        kind: "undeclared_field",
        path,
        expected: "declared field",
        actual: runtimeTypeOf(val),
      });
    }
  }

  for (const field of fields) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name;
    const hasKey = Object.prototype.hasOwnProperty.call(obj, field.name) && obj[field.name] !== undefined;
    if (!hasKey) {
      if (field.required) {
        drifts.push({
          kind: "missing_required",
          path,
          expected: field.type,
          actual: "undefined",
        });
      }
      continue;
    }

    validateValue(field, obj[field.name], path, drifts);
  }
}

/**
 * Compares a live runtime payload against a registered contract schema to detect
 * undeclared fields, unexpected nulls, type mismatches, and missing required fields.
 */
export function detectRuntimeDrift(
  fields: SchemaField[],
  payload: unknown,
  options: { rootType?: "object" | "array" } = {}
): RuntimeDriftEvent[] {
  const drifts: RuntimeDriftEvent[] = [];
  if (payload === null || payload === undefined || typeof payload !== "object") {
    return drifts;
  }

  if (options.rootType === "array") {
    if (!Array.isArray(payload)) {
      drifts.push({
        kind: "type_mismatch",
        path: "$root",
        expected: "array",
        actual: runtimeTypeOf(payload),
      });
      return drifts;
    }
    const first = payload.find(
      (el): el is Record<string, unknown> =>
        typeof el === "object" && el !== null && !Array.isArray(el)
    );
    if (first) {
      validateObject(fields, first, "", drifts);
    }
    return drifts;
  }

  if (Array.isArray(payload)) {
    drifts.push({
      kind: "type_mismatch",
      path: "$root",
      expected: "object",
      actual: "array",
    });
    return drifts;
  }

  validateObject(fields, payload as Record<string, unknown>, "", drifts);
  return drifts;
}
