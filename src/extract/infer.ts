import type { FieldType, SchemaField } from "../types.js";

function detectValueType(value: unknown): FieldType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean" || t === "object") {
    return t;
  }
  return "string";
}

function inferFieldFromValues(
  name: string,
  values: unknown[],
  totalParentSamples: number
): SchemaField {
  const presentCount = values.length;
  const required = presentCount === totalParentSamples;
  const hasNull = values.some((v) => v === null);
  const nonNullValues = values.filter((v) => v !== null && v !== undefined);

  if (nonNullValues.length === 0) {
    return {
      name,
      type: "null",
      required,
      ...(hasNull ? { nullable: true } : {}),
    };
  }

  const observedTypes = Array.from(new Set(nonNullValues.map(detectValueType)));
  const primaryType = observedTypes[0];
  const field: SchemaField = {
    name,
    type: primaryType,
    required,
    ...(hasNull ? { nullable: true } : {}),
    ...(observedTypes.length > 1 ? { unionTypes: observedTypes } : {}),
  };

  if (primaryType === "object") {
    const objectSamples = nonNullValues.filter(
      (v): v is Record<string, unknown> =>
        typeof v === "object" && v !== null && !Array.isArray(v)
    );
    const children = inferFieldsFromSamples(objectSamples);
    if (children.length > 0) {
      field.children = children;
    }
  } else if (primaryType === "array") {
    const allElements: unknown[] = [];
    for (const arr of nonNullValues) {
      if (Array.isArray(arr)) {
        for (const el of arr) allElements.push(el);
      }
    }
    if (allElements.length > 0) {
      field.items = inferFieldFromValues("items", allElements, allElements.length);
    }
  }

  return field;
}

/**
 * Infers ContractGuard schema fields from one or more observed JSON object payloads.
 * - A field present in every sample is marked `required: true`; omitted in any sample -> `required: false`.
 * - A field that is `null` in any sample is marked `nullable: true`.
 */
export function inferFieldsFromSamples(samples: unknown): SchemaField[] {
  const validObjects = (Array.isArray(samples) ? samples : [samples]).filter(
    (s): s is Record<string, unknown> =>
      typeof s === "object" && s !== null && !Array.isArray(s)
  );

  if (validObjects.length === 0) return [];

  const valuesByKey = new Map<string, unknown[]>();
  for (const obj of validObjects) {
    for (const [key, val] of Object.entries(obj)) {
      if (val === undefined) continue;
      let list = valuesByKey.get(key);
      if (!list) {
        list = [];
        valuesByKey.set(key, list);
      }
      list.push(val);
    }
  }

  const fields: SchemaField[] = [];
  for (const [key, values] of valuesByKey.entries()) {
    fields.push(inferFieldFromValues(key, values, validObjects.length));
  }
  return fields;
}

export function inferContractShapeFromPayload(payload: unknown): {
  rootType: "object" | "array";
  fields: SchemaField[];
} {
  if (Array.isArray(payload)) {
    const itemObjects = payload.filter(
      (s): s is Record<string, unknown> =>
        typeof s === "object" && s !== null && !Array.isArray(s)
    );
    return {
      rootType: "array",
      fields: itemObjects.length > 0 ? inferFieldsFromSamples(itemObjects) : [],
    };
  }
  return {
    rootType: "object",
    fields: inferFieldsFromSamples([payload]),
  };
}

export function inferFieldsFromPayload(payload: unknown): SchemaField[] {
  return inferContractShapeFromPayload(payload).fields;
}

/**
 * Normalizes concrete URL path segments (UUIDs, numeric IDs) into parameterized routes.
 */
export function normalizeRoutePath(rawPath: string | undefined): string {
  if (!rawPath || typeof rawPath !== "string") return "/";
  const clean = rawPath.split("?")[0];
  return clean
    .replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
      "/:id"
    )
    .replace(/\/\d+(?=\/|$)/g, "/:id");
}
