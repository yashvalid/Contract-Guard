const PRIMITIVE_TYPES = new Set(["string", "number", "boolean", "object", "array", "null"]);

function resolveRef(ref, rootSpec) {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return null;
  const parts = ref.slice(2).split("/");
  let current = rootSpec;
  for (const part of parts) {
    if (!current || typeof current !== "object") return null;
    current = current[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  return current || null;
}

function normalizeType(schema) {
  let nullable = Boolean(schema.nullable);
  let rawType = schema.type;

  if (Array.isArray(rawType)) {
    if (rawType.includes("null")) nullable = true;
    rawType = rawType.find((t) => t !== "null") || "string";
  }

  const union = schema.anyOf || schema.oneOf;
  if (!rawType && Array.isArray(union)) {
    if (union.some((u) => u.type === "null")) nullable = true;
    const nonNull = union.find((u) => u.type && u.type !== "null");
    if (nonNull) return { ...normalizeType(nonNull), nullable, resolvedSchema: nonNull };
  }

  if (rawType === "integer") rawType = "number";
  if (!rawType && schema.properties) rawType = "object";
  if (!rawType && schema.items) rawType = "array";
  if (!PRIMITIVE_TYPES.has(rawType)) rawType = "string";

  return { type: rawType, nullable, resolvedSchema: schema };
}

function convertProperty(name, propSchema, required, rootSpec, seenRefs = new Set()) {
  let schema = propSchema || {};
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

  const { type, nullable, resolvedSchema } = normalizeType(schema);
  const field = { name, type, required };
  if (nullable) field.nullable = true;

  if (type === "object" && resolvedSchema.properties) {
    const reqSet = new Set(resolvedSchema.required || []);
    field.children = Object.entries(resolvedSchema.properties).map(([childName, childSchema]) =>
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
export function fromJsonSchema(jsonSchema, rootSpec = jsonSchema) {
  let schema = jsonSchema || {};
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
export function fromOpenApi(spec, { service, version } = {}) {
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
  const contracts = [];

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

function toPascalCase(str) {
  return String(str)
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
}

function fieldToTsType(field, indent = "  ") {
  let base;
  if (field.type === "object") {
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
export function toTypeScript(contract) {
  const schema = contract.schema || contract;
  const typeName = `${toPascalCase(schema.service || "Service")}${toPascalCase(schema.endpoint || "Contract")}`;
  const lines = (schema.fields || []).map((field) => {
    const opt = field.required ? "" : "?";
    return `  ${field.name}${opt}: ${fieldToTsType(field, "  ")};`;
  });

  return [
    `// Generated by ContractGuard (${schema.service} · ${schema.endpoint} · v${schema.version})`,
    `export interface ${typeName} {`,
    ...lines,
    `}`,
  ].join("\n");
}

function fieldToZodExpr(field, indent = "  ") {
  let expr;
  if (field.type === "object") {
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
export function toZod(contract) {
  const schema = contract.schema || contract;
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
