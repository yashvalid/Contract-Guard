import type { FieldType, RuntimeDriftEvent, SchemaField } from "../src/types.js";

const MAX_ARRAY_SAMPLES = 5;

const FORMAT_VALIDATORS: Record<string, (v: string) => boolean> = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  uuid: (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  "date-time": (v) => !Number.isNaN(Date.parse(v)) && /\d{4}-\d{2}-\d{2}T/.test(v),
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  uri: (v) => {
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  },
  url: (v) => {
    try {
      new URL(v);
      return true;
    } catch {
      return false;
    }
  },
};

function runtimeTypeOf(value: unknown): FieldType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean" || t === "object") {
    return t;
  }
  return "string";
}

function recordDrift(
  drifts: RuntimeDriftEvent[],
  seen: Set<string>,
  event: RuntimeDriftEvent
): void {
  const key = `${event.kind}:${event.path}`;
  if (!seen.has(key)) {
    seen.add(key);
    drifts.push(event);
  }
}

function validateValue(
  field: SchemaField,
  value: unknown,
  path: string,
  drifts: RuntimeDriftEvent[],
  seen: Set<string>
): void {
  if (value === null) {
    if (!field.nullable && field.type !== "null") {
      recordDrift(drifts, seen, {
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
    recordDrift(drifts, seen, {
      kind: "type_mismatch",
      path,
      expected: allowed.join(" | "),
      actual: actualType,
    });
    return;
  }

  if (
    field.enum &&
    field.enum.length > 0 &&
    (actualType === "string" || actualType === "number" || actualType === "boolean") &&
    !field.enum.includes(value as string | number | boolean)
  ) {
    recordDrift(drifts, seen, {
      kind: "type_mismatch",
      path,
      expected: `enum(${field.enum.join(" | ")})`,
      actual: String(value),
    });
    return;
  }

  if (actualType === "string" && field.format) {
    const validator = FORMAT_VALIDATORS[field.format.toLowerCase()];
    if (validator && !validator(value as string)) {
      recordDrift(drifts, seen, {
        kind: "type_mismatch",
        path,
        expected: `format:${field.format}`,
        actual: "invalid_format",
      });
    }
  }

  if (actualType === "object" && field.children && field.children.length > 0) {
    validateObject(field.children, value as Record<string, unknown>, path, drifts, seen);
  } else if (actualType === "array" && field.items) {
    const arr = value as unknown[];
    const sampleCount = Math.min(arr.length, MAX_ARRAY_SAMPLES);
    const itemPath = `${path}.${field.items.name || "items"}`;
    for (let i = 0; i < sampleCount; i++) {
      if (arr[i] !== undefined) {
        validateValue(field.items, arr[i], itemPath, drifts, seen);
      }
    }
  }
}

function validateObject(
  fields: SchemaField[],
  obj: Record<string, unknown>,
  parentPath: string,
  drifts: RuntimeDriftEvent[],
  seen: Set<string>
): void {
  const byName = new Map(fields.map((f) => [f.name, f]));

  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (!byName.has(key)) {
      const path = parentPath ? `${parentPath}.${key}` : key;
      recordDrift(drifts, seen, {
        kind: "undeclared_field",
        path,
        expected: "declared field",
        actual: runtimeTypeOf(val),
      });
    }
  }

  for (const field of fields) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name;
    const hasKey =
      Object.prototype.hasOwnProperty.call(obj, field.name) && obj[field.name] !== undefined;
    if (!hasKey) {
      if (field.required) {
        recordDrift(drifts, seen, {
          kind: "missing_required",
          path,
          expected: field.type,
          actual: "undefined",
        });
      }
      continue;
    }

    validateValue(field, obj[field.name], path, drifts, seen);
  }
}

/**
 * Compares a live runtime payload against a registered contract schema to detect
 * undeclared fields, unexpected nulls, type/enum/format mismatches, and missing required fields.
 */
export function detectRuntimeDrift(
  fields: SchemaField[],
  payload: unknown,
  options: { rootType?: "object" | "array" } = {}
): RuntimeDriftEvent[] {
  const drifts: RuntimeDriftEvent[] = [];
  const seen = new Set<string>();
  if (payload === null || payload === undefined || typeof payload !== "object") {
    return drifts;
  }

  if (options.rootType === "array") {
    if (!Array.isArray(payload)) {
      recordDrift(drifts, seen, {
        kind: "type_mismatch",
        path: "$root",
        expected: "array",
        actual: runtimeTypeOf(payload),
      });
      return drifts;
    }
    const objects = payload
      .filter(
        (el): el is Record<string, unknown> =>
          typeof el === "object" && el !== null && !Array.isArray(el)
      )
      .slice(0, MAX_ARRAY_SAMPLES);
    for (const item of objects) {
      validateObject(fields, item, "", drifts, seen);
    }
    return drifts;
  }

  if (Array.isArray(payload)) {
    recordDrift(drifts, seen, {
      kind: "type_mismatch",
      path: "$root",
      expected: "object",
      actual: "array",
    });
    return drifts;
  }

  validateObject(fields, payload as Record<string, unknown>, "", drifts, seen);
  return drifts;
}
