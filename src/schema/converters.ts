import type { ContractSchema, FieldType, SchemaField } from "../types.js";

const PRIMITIVE_TYPES = new Set<string>([
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "null",
]);

export interface JsonSchemaNode {
  $ref?: string;
  type?: string | string[];
  nullable?: boolean;
  deprecated?: boolean;
  sunsetDate?: string;
  "x-sunset"?: string;
  replacementField?: string;
  "x-replacement"?: string;
  enum?: unknown[];
  format?: string;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  items?: JsonSchemaNode;
  anyOf?: JsonSchemaNode[];
  oneOf?: JsonSchemaNode[];
  [key: string]: unknown;
}

export interface OpenApiSpec {
  openapi?: string;
  swagger?: string;
  info?: {
    title?: string;
    version?: string;
  };
  paths?: Record<
    string,
    Record<
      string,
      {
        requestBody?: {
          content?: Record<string, { schema?: JsonSchemaNode }>;
        };
        responses?: Record<
          string,
          {
            content?: Record<string, { schema?: JsonSchemaNode }>;
            schema?: JsonSchemaNode;
          }
        >;
      }
    >
  >;
  [key: string]: unknown;
}

function resolveRef(ref: string, rootSpec: unknown): JsonSchemaNode | null {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return null;
  const parts = ref.slice(2).split("/");
  let current: unknown = rootSpec;
  for (const part of parts) {
    if (!current || typeof current !== "object") return null;
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    current = (current as Record<string, unknown>)[key];
  }
  return (current as JsonSchemaNode) || null;
}

function normalizeType(
  schema: JsonSchemaNode,
  rootSpec?: unknown
): {
  type: FieldType;
  nullable: boolean;
  unionTypes?: FieldType[];
  resolvedSchema: JsonSchemaNode;
} {
  let nullable = Boolean(schema.nullable);
  let rawType = schema.type;
  const collected: FieldType[] = [];

  if (Array.isArray(rawType)) {
    if (rawType.includes("null")) nullable = true;
    for (const t of rawType) {
      if (t === "null") continue;
      const mapped = t === "integer" ? "number" : t;
      if (PRIMITIVE_TYPES.has(mapped) && !collected.includes(mapped as FieldType)) {
        collected.push(mapped as FieldType);
      }
    }
    rawType = collected[0] || "string";
  }

  const union = schema.anyOf || schema.oneOf;
  if (!rawType && Array.isArray(union)) {
    let firstNonNull: JsonSchemaNode | undefined;
    for (const u of union) {
      const resolved = u.$ref && rootSpec ? resolveRef(u.$ref, rootSpec) || u : u;
      if (resolved.type === "null" || resolved.nullable) nullable = true;
      const sub = normalizeType(resolved, rootSpec);
      if (resolved.type !== "null") {
        if (!firstNonNull) firstNonNull = sub.resolvedSchema;
        const candidates = sub.unionTypes || [sub.type];
        for (const c of candidates) {
          if (c !== "null" && !collected.includes(c)) collected.push(c);
        }
      }
    }
    if (firstNonNull) {
      return {
        type: collected[0] || "string",
        nullable,
        ...(collected.length > 1 ? { unionTypes: collected } : {}),
        resolvedSchema: firstNonNull,
      };
    }
  }

  if (rawType === "integer") rawType = "number";
  if (!rawType && schema.properties) rawType = "object";
  if (!rawType && schema.items) rawType = "array";
  if (!rawType || !PRIMITIVE_TYPES.has(rawType)) rawType = "string";

  return {
    type: rawType as FieldType,
    nullable,
    ...(collected.length > 1 ? { unionTypes: collected } : {}),
    resolvedSchema: schema,
  };
}

function convertProperty(
  name: string,
  propSchema: JsonSchemaNode | undefined,
  required: boolean,
  rootSpec: unknown,
  seenRefs: Set<string> = new Set()
): SchemaField {
  let schema: JsonSchemaNode = propSchema || {};
  if (schema.$ref) {
    if (seenRefs.has(schema.$ref)) {
      return { name, type: "object", required };
    }
    const resolved = resolveRef(schema.$ref, rootSpec);
    if (resolved) {
      seenRefs = new Set(seenRefs);
      seenRefs.add(schema.$ref);
      schema = resolved;
    }
  }

  const { type, nullable: baseNullable, unionTypes, resolvedSchema } = normalizeType(
    schema,
    rootSpec
  );
  const rawEnum = Array.isArray(resolvedSchema.enum) ? resolvedSchema.enum : undefined;
  const nullable = baseNullable || Boolean(rawEnum?.includes(null));
  const enumValues = rawEnum?.filter(
    (v): v is string | number | boolean =>
      typeof v === "string" || typeof v === "number" || typeof v === "boolean"
  );
  const field: SchemaField = { name, type, required };
  if (nullable) field.nullable = true;
  if (unionTypes && unionTypes.length > 1) field.unionTypes = unionTypes;
  if (enumValues && enumValues.length > 0) field.enum = enumValues;
  if (typeof resolvedSchema.format === "string" && resolvedSchema.format.trim()) {
    field.format = resolvedSchema.format.trim();
  }
  if (resolvedSchema.deprecated) field.deprecated = true;
  const rawSunset = resolvedSchema.sunsetDate || resolvedSchema["x-sunset"];
  if (typeof rawSunset === "string" && rawSunset.trim()) {
    field.sunsetDate = rawSunset.trim();
  }
  const rawReplacement = resolvedSchema.replacementField || resolvedSchema["x-replacement"];
  if (typeof rawReplacement === "string" && rawReplacement.trim()) {
    field.replacementField = rawReplacement.trim();
  }

  if (type === "object" && resolvedSchema.properties) {
    const reqSet = new Set(resolvedSchema.required || []);
    field.children = Object.entries(resolvedSchema.properties).map(
      ([childName, childSchema]) =>
        convertProperty(childName, childSchema, reqSet.has(childName), rootSpec, seenRefs)
    );
  }

  if (type === "array" && resolvedSchema.items) {
    field.items = convertProperty("items", resolvedSchema.items, true, rootSpec, seenRefs);
  }

  return field;
}

/**
 * Converts a JSON Schema object into ContractGuard's `fields[]` array.
 */
export function fromJsonSchema(
  jsonSchema: JsonSchemaNode,
  rootSpec: unknown = jsonSchema
): SchemaField[] {
  let schema: JsonSchemaNode = jsonSchema || {};
  if (schema.$ref) {
    schema = resolveRef(schema.$ref, rootSpec) || {};
  }
  if (!schema.properties || typeof schema.properties !== "object") {
    return [];
  }
  const reqSet = new Set(schema.required || []);
  return Object.entries(schema.properties).map(([name, propSchema]) =>
    convertProperty(name, propSchema, reqSet.has(name), rootSpec)
  );
}

/**
 * Extracts ContractGuard contracts from an OpenAPI 3.x (or Swagger 2.0) JSON document.
 */
export function fromOpenApi(
  spec: OpenApiSpec,
  { service, version }: { service?: string; version?: string } = {}
): ContractSchema[] {
  if (!spec || typeof spec !== "object" || !spec.paths) {
    throw new Error("Invalid OpenAPI specification: missing 'paths' object.");
  }

  const serviceName =
    service ||
    (spec.info?.title || "imported-service")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const contractVersion = version || spec.info?.version || "1.0.0";
  const httpMethods = ["get", "post", "put", "patch", "delete"];
  const contracts: ContractSchema[] = [];

  for (const [routePath, pathItem] of Object.entries(spec.paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;

    for (const method of httpMethods) {
      const op = pathItem[method];
      if (!op || typeof op !== "object") continue;

      const endpoint = `${method.toUpperCase()} ${routePath}`;

      // Extract requestBody if present (OpenAPI 3.x)
      const reqSchema = op.requestBody?.content?.["application/json"]?.schema;
      if (reqSchema) {
        const fields = fromJsonSchema(reqSchema, spec);
        if (fields.length > 0) {
          contracts.push({
            service: serviceName,
            endpoint,
            interactionType: "http_request",
            version: contractVersion,
            fields,
          });
        }
      }

      // Extract first 2xx JSON response
      const responses = op.responses || {};
      const successCode = Object.keys(responses).find((c) => /^2\d\d$/.test(c));
      if (successCode) {
        const resp = responses[successCode];
        const respSchema =
          resp?.content?.["application/json"]?.schema || resp?.schema;
        if (respSchema) {
          const fields = fromJsonSchema(respSchema, spec);
          if (fields.length > 0) {
            contracts.push({
              service: serviceName,
              endpoint,
              interactionType: "http_response",
              version: contractVersion,
              fields,
            });
          }
        }
      }
    }
  }

  return contracts;
}

function toPascalCase(str: string): string {
  return String(str)
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
}

function fieldToTsType(field: SchemaField, indent = "  "): string {
  let base: string;
  if (field.enum && field.enum.length > 0) {
    base = field.enum.map((v) => JSON.stringify(v)).join(" | ");
  } else if (field.unionTypes && field.unionTypes.length > 1) {
    base = field.unionTypes
      .map((t) => (t === "object" ? "Record<string, unknown>" : t === "array" ? "unknown[]" : t))
      .join(" | ");
  } else if (field.type === "object") {
    if (field.children && field.children.length > 0) {
      const lines = field.children.map((child) => {
        const opt = child.required ? "" : "?";
        return `${indent}  ${child.name}${opt}: ${fieldToTsType(child, indent + "  ")};`;
      });
      base = `{\n${lines.join("\n")}\n${indent}}`;
    } else {
      base = "Record<string, unknown>";
    }
  } else if (field.type === "array") {
    const itemType = field.items ? fieldToTsType(field.items, indent) : "unknown";
    base = `Array<${itemType}>`;
  } else {
    base = field.type;
  }
  return field.nullable ? `${base} | null` : base;
}

/**
 * Generates a TypeScript interface from a ContractGuard contract schema.
 */
export function toTypeScript(
  contract: ContractSchema | { schema: ContractSchema }
): string {
  const schema = "schema" in contract && contract.schema ? contract.schema : (contract as ContractSchema);
  const typeName = `${toPascalCase(schema.service || "Service")}${toPascalCase(schema.endpoint || "Contract")}`;
  const lines = (schema.fields || []).map((field) => {
    const opt = field.required ? "" : "?";
    const depComment = field.deprecated
      ? `  /** @deprecated${field.replacementField ? ` Use '${field.replacementField}' instead.` : ""}${field.sunsetDate ? ` Sunset: ${field.sunsetDate}.` : ""} */\n`
      : "";
    return `${depComment}  ${field.name}${opt}: ${fieldToTsType(field, "  ")};`;
  });

  return [
    `// Generated by ContractGuard (${schema.service} · ${schema.endpoint} · v${schema.version})`,
    `export interface ${typeName} {`,
    ...lines,
    `}`,
  ].join("\n");
}

function fieldToZodExpr(field: SchemaField, indent = "  "): string {
  let expr: string;
  if (field.enum && field.enum.length > 0) {
    if (field.enum.every((v): v is string => typeof v === "string")) {
      expr = `z.enum([${field.enum.map((v) => JSON.stringify(v)).join(", ")}])`;
    } else if (field.enum.length === 1) {
      expr = `z.literal(${JSON.stringify(field.enum[0])})`;
    } else {
      expr = `z.union([${field.enum.map((v) => `z.literal(${JSON.stringify(v)})`).join(", ")}])`;
    }
  } else if (field.unionTypes && field.unionTypes.length > 1) {
    const parts = field.unionTypes.map((t) =>
      t === "object"
        ? "z.record(z.unknown())"
        : t === "array"
          ? "z.array(z.unknown())"
          : t === "null"
            ? "z.null()"
            : `z.${t}()`
    );
    expr = `z.union([${parts.join(", ")}])`;
  } else if (field.type === "object") {
    if (field.children && field.children.length > 0) {
      const lines = field.children.map(
        (child) => `${indent}  ${child.name}: ${fieldToZodExpr(child, indent + "  ")},`
      );
      expr = `z.object({\n${lines.join("\n")}\n${indent}})`;
    } else {
      expr = "z.record(z.unknown())";
    }
  } else if (field.type === "array") {
    const itemExpr = field.items ? fieldToZodExpr(field.items, indent) : "z.unknown()";
    expr = `z.array(${itemExpr})`;
  } else if (field.type === "null") {
    expr = "z.null()";
  } else {
    expr = `z.${field.type}()`;
  }

  if (field.nullable) expr += ".nullable()";
  if (!field.required) expr += ".optional()";
  return expr;
}

/**
 * Generates a Zod validation schema from a ContractGuard contract schema.
 */
export function toZod(
  contract: ContractSchema | { schema: ContractSchema }
): string {
  const schema = "schema" in contract && contract.schema ? contract.schema : (contract as ContractSchema);
  const varName = `${toPascalCase(schema.service || "Service")}${toPascalCase(schema.endpoint || "Contract")}Schema`;
  const lines = (schema.fields || []).map(
    (field) => `  ${field.name}: ${fieldToZodExpr(field, "  ")},`
  );

  return [
    `// Generated by ContractGuard (${schema.service} · ${schema.endpoint} · v${schema.version})`,
    `import { z } from "zod";`,
    ``,
    `export const ${varName} = z.object({`,
    ...lines,
    `});`,
  ].join("\n");
}
