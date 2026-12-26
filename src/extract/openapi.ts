import { load as loadYaml } from "js-yaml";
import type { ContractSchema, FieldType, SchemaField } from "../types.js";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

const VALID_FIELD_TYPES = new Set<string>([
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "null",
]);

interface OpenApiSchemaNode {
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
  properties?: Record<string, OpenApiSchemaNode>;
  required?: string[];
  items?: OpenApiSchemaNode;
  allOf?: OpenApiSchemaNode[];
  oneOf?: OpenApiSchemaNode[];
  anyOf?: OpenApiSchemaNode[];
}

interface OpenApiParameter {
  in?: string;
  schema?: OpenApiSchemaNode;
}

interface OpenApiResponse {
  content?: Record<string, { schema?: OpenApiSchemaNode }>;
  schema?: OpenApiSchemaNode;
}

interface OpenApiOperation {
  requestBody?: {
    content?: Record<string, { schema?: OpenApiSchemaNode }>;
  };
  parameters?: OpenApiParameter[];
  responses?: Record<string, OpenApiResponse>;
}

export interface OpenApiDocument {
  openapi?: string;
  swagger?: string;
  info?: {
    title?: string;
    version?: string;
  };
  paths?: Record<string, Record<string, OpenApiOperation>>;
  [key: string]: unknown;
}

export interface ExtractOpenApiOptions {
  service?: string;
  version?: string;
}

/**
 * Parses a JSON or YAML OpenAPI / contracts document safely.
 */
export function parseSpecText(text: string): unknown {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Empty specification content");
  }
  const parsed = loadYaml(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Specification did not parse to an object or array");
  }
  return parsed;
}

function resolveRef(doc: OpenApiDocument, ref: string): OpenApiSchemaNode | null {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return null;
  const parts = ref.slice(2).split("/");
  let current: unknown = doc;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  return current as OpenApiSchemaNode;
}

function normalizeSingleType(raw: string | undefined): FieldType | null {
  if (!raw || raw === "null") return null;
  if (raw === "integer") return "number";
  return VALID_FIELD_TYPES.has(raw) ? (raw as FieldType) : null;
}

function normalizeSchemaType(
  schema: OpenApiSchemaNode,
  doc?: OpenApiDocument
): {
  type: FieldType;
  nullable: boolean;
  unionTypes?: FieldType[];
} {
  let type = schema.type;
  let nullable = Boolean(schema.nullable);
  const collectedTypes: FieldType[] = [];

  if (Array.isArray(type)) {
    nullable = nullable || type.includes("null");
    for (const t of type) {
      const normalized = normalizeSingleType(t);
      if (normalized && !collectedTypes.includes(normalized)) {
        collectedTypes.push(normalized);
      }
    }
    type = collectedTypes[0] || "string";
  }

  const unionList = schema.oneOf || schema.anyOf;
  if (Array.isArray(unionList) && unionList.length > 0) {
    for (const variant of unionList) {
      const resolved = variant.$ref && doc ? resolveRef(doc, variant.$ref) || variant : variant;
      if (resolved.type === "null" || resolved.nullable) nullable = true;
      const candidate = Array.isArray(resolved.type)
        ? resolved.type.find((t) => t !== "null")
        : resolved.type || (resolved.properties ? "object" : resolved.items ? "array" : undefined);
      const normalized = normalizeSingleType(candidate);
      if (normalized && !collectedTypes.includes(normalized)) {
        collectedTypes.push(normalized);
      }
    }
    if (!type && collectedTypes.length > 0) {
      type = collectedTypes[0];
    }
  }

  if (!type && schema.properties) type = "object";
  if (!type && schema.items) type = "array";
  if (type === "integer") type = "number";

  if (!type || !VALID_FIELD_TYPES.has(type)) {
    type = "string";
  }

  return {
    type: type as FieldType,
    nullable,
    ...(collectedTypes.length > 1 ? { unionTypes: collectedTypes } : {}),
  };
}

function convertSchemaNode(
  doc: OpenApiDocument,
  rawNode: OpenApiSchemaNode | null | undefined,
  name: string,
  required: boolean,
  visited: Set<string> = new Set()
): SchemaField {
  if (!rawNode || typeof rawNode !== "object") {
    return { name, type: "string", required: Boolean(required) };
  }

  let node = rawNode;
  if (node.$ref) {
    if (visited.has(node.$ref)) {
      return { name, type: "object", required: Boolean(required) };
    }
    const resolved = resolveRef(doc, node.$ref);
    if (!resolved) {
      return { name, type: "object", required: Boolean(required) };
    }
    const nextVisited = new Set(visited);
    nextVisited.add(node.$ref);
    return convertSchemaNode(doc, resolved, name, required, nextVisited);
  }

  // Merge simple allOf schemas
  if (Array.isArray(node.allOf) && node.allOf.length > 0) {
    const mergedProps: Record<string, OpenApiSchemaNode> = {};
    const mergedRequired = new Set<string>();
    for (const part of node.allOf) {
      const resolved = part.$ref ? resolveRef(doc, part.$ref) : part;
      if (resolved?.properties) Object.assign(mergedProps, resolved.properties);
      if (Array.isArray(resolved?.required)) {
        resolved.required.forEach((r) => mergedRequired.add(r));
      }
    }
    node = {
      type: "object",
      properties: mergedProps,
      required: Array.from(mergedRequired),
      nullable: node.nullable,
    };
  }

  const { type, nullable: baseNullable, unionTypes } = normalizeSchemaType(node, doc);
  const rawEnum = Array.isArray(node.enum) ? node.enum : undefined;
  const nullable = baseNullable || Boolean(rawEnum?.includes(null));
  const enumValues = rawEnum?.filter(
    (v): v is string | number | boolean =>
      typeof v === "string" || typeof v === "number" || typeof v === "boolean"
  );
  const rawSunset = node.sunsetDate || node["x-sunset"];
  const rawReplacement = node.replacementField || node["x-replacement"];
  const field: SchemaField = {
    name,
    type,
    required: Boolean(required),
    ...(nullable ? { nullable: true } : {}),
    ...(unionTypes && unionTypes.length > 1 ? { unionTypes } : {}),
    ...(enumValues && enumValues.length > 0 ? { enum: enumValues } : {}),
    ...(typeof node.format === "string" && node.format.trim()
      ? { format: node.format.trim() }
      : {}),
    ...(node.deprecated ? { deprecated: true } : {}),
    ...(typeof rawSunset === "string" && rawSunset.trim() ? { sunsetDate: rawSunset.trim() } : {}),
    ...(typeof rawReplacement === "string" && rawReplacement.trim()
      ? { replacementField: rawReplacement.trim() }
      : {}),
  };

  if (type === "object" && node.properties && typeof node.properties === "object") {
    const reqSet = new Set(Array.isArray(node.required) ? node.required : []);
    field.children = Object.entries(node.properties).map(([propName, propSchema]) =>
      convertSchemaNode(doc, propSchema, propName, reqSet.has(propName), visited)
    );
  }

  if (type === "array" && node.items) {
    field.items = convertSchemaNode(doc, node.items, "items", true, visited);
  }

  return field;
}

function extractShapeFromRootSchema(
  doc: OpenApiDocument,
  rawSchema: OpenApiSchemaNode | null | undefined
): { rootType: "object" | "array"; fields: SchemaField[] } {
  if (!rawSchema || typeof rawSchema !== "object") {
    return { rootType: "object", fields: [] };
  }
  const root = convertSchemaNode(doc, rawSchema, "root", true);
  if (root.type === "object" && Array.isArray(root.children)) {
    return { rootType: "object", fields: root.children };
  }
  if (root.type === "array" && root.items) {
    if (root.items.type === "object" && Array.isArray(root.items.children)) {
      return { rootType: "array", fields: root.items.children };
    }
    return { rootType: "array", fields: [root] };
  }
  return { rootType: "object", fields: [] };
}

/**
 * Extracts ContractGuard contract definitions from an OpenAPI 3.x / Swagger 2.0 JSON document.
 */
export function extractContractsFromOpenApi(
  doc: OpenApiDocument,
  options: ExtractOpenApiOptions = {}
): ContractSchema[] {
  if (!doc || typeof doc !== "object" || !doc.paths) {
    throw new Error("Invalid OpenAPI/Swagger document: missing 'paths' object");
  }

  const serviceName =
    options.service ||
    (doc.info?.title
      ? doc.info.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
      : "api-service");
  const version = options.version || doc.info?.version || "1.0.0";
  const contracts: ContractSchema[] = [];

  for (const [routePath, pathItem] of Object.entries(doc.paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;

    for (const [method, operation] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method.toLowerCase()) || !operation) continue;
      const endpoint = `${method.toUpperCase()} ${routePath}`;

      // 1. Extract http_request schema (OpenAPI 3 requestBody or Swagger 2 body parameter)
      const reqSchema =
        operation.requestBody?.content?.["application/json"]?.schema ||
        (Array.isArray(operation.parameters)
          ? operation.parameters.find((p) => p.in === "body")?.schema
          : null);

      if (reqSchema) {
        const { rootType, fields } = extractShapeFromRootSchema(doc, reqSchema);
        if (fields.length > 0) {
          contracts.push({
            service: serviceName,
            endpoint,
            interactionType: "http_request",
            ...(rootType === "array" ? { rootType } : {}),
            version,
            fields,
          });
        }
      }

      // 2. Extract http_response schema (first 2xx JSON response)
      const responses = operation.responses || {};
      const successKey = Object.keys(responses).find((k) => /^2\d\d$/.test(k));
      if (successKey) {
        const resp = responses[successKey];
        const resSchema =
          resp?.content?.["application/json"]?.schema || resp?.schema || null;
        if (resSchema) {
          const { rootType, fields } = extractShapeFromRootSchema(doc, resSchema);
          if (fields.length > 0) {
            contracts.push({
              service: serviceName,
              endpoint,
              interactionType: "http_response",
              ...(rootType === "array" ? { rootType } : {}),
              version,
              fields,
            });
          }
        }
      }
    }
  }

  return contracts;
}
