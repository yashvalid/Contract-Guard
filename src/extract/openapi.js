import { load as loadYaml } from "js-yaml";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

/**
 * Parses a JSON or YAML OpenAPI / contracts document safely.
 */
export function parseSpecText(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Empty specification content");
  }
  const parsed = loadYaml(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Specification did not parse to an object or array");
  }
  return parsed;
}

function resolveRef(doc, ref) {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return null;
  const parts = ref.slice(2).split("/");
  let current = doc;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = current[part];
    } else {
      return null;
    }
  }
  return current;
}

function normalizeSchemaType(schema) {
  let type = schema.type;
  let nullable = Boolean(schema.nullable);

  if (Array.isArray(type)) {
    nullable = nullable || type.includes("null");
    type = type.find((t) => t !== "null") || "string";
  }

  if (!type && schema.properties) type = "object";
  if (!type && schema.items) type = "array";
  if (type === "integer") type = "number";

  if (!["string", "number", "boolean", "object", "array", "null"].includes(type)) {
    type = "string";
  }

  return { type, nullable };
}

function convertSchemaNode(doc, rawNode, name, required, visited = new Set()) {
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
    const mergedProps = {};
    const mergedRequired = new Set();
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

  const { type, nullable } = normalizeSchemaType(node);
  const field = {
    name,
    type,
    required: Boolean(required),
    ...(nullable ? { nullable: true } : {}),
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

function extractFieldsFromObjectSchema(doc, rawSchema) {
  if (!rawSchema || typeof rawSchema !== "object") return [];
  const root = convertSchemaNode(doc, rawSchema, "root", true);
  if (root.type === "object" && Array.isArray(root.children)) {
    return root.children;
  }
  if (root.type === "array" && root.items) {
    return [root];
  }
  return [];
}

/**
 * Extracts ContractGuard contract definitions from an OpenAPI 3.x / Swagger 2.0 JSON document.
 */
export function extractContractsFromOpenApi(doc, options = {}) {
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
  const contracts = [];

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
        const fields = extractFieldsFromObjectSchema(doc, reqSchema);
        if (fields.length > 0) {
          contracts.push({
            service: serviceName,
            endpoint,
            interactionType: "http_request",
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
          const fields = extractFieldsFromObjectSchema(doc, resSchema);
          if (fields.length > 0) {
            contracts.push({
              service: serviceName,
              endpoint,
              interactionType: "http_response",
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
