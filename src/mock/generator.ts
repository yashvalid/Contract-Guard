import type { SchemaField } from "../types.js";

export interface MockGeneratorOptions {
  includeOptional?: boolean;
  nullifyNullable?: boolean;
  arrayLength?: number;
  rootType?: "object" | "array";
}

const MAX_DEPTH = 10;

function sampleString(fieldName: string, index: number): string {
  const lower = fieldName.toLowerCase();
  const suffix = index > 0 ? `_${index + 1}` : "";

  if (lower === "email" || lower.endsWith("_email") || lower.endsWith("email")) {
    return index > 0 ? `user${index + 1}@example.com` : "user@example.com";
  }
  if (
    lower === "url" ||
    lower === "uri" ||
    lower === "href" ||
    lower === "website" ||
    lower.endsWith("_url") ||
    lower.endsWith("url")
  ) {
    return index > 0 ? `https://example.com/${index + 1}` : "https://example.com";
  }
  if (lower.includes("phone") || lower.includes("mobile") || lower === "tel") {
    return `+1-555-010${index}`;
  }
  if (lower.includes("uuid") || lower.includes("guid")) {
    return `550e8400-e29b-41d4-a716-44665544000${index}`;
  }
  if (lower === "id" || lower.endsWith("_id") || /Id$/.test(fieldName)) {
    const prefix =
      lower === "id"
        ? "id"
        : fieldName
            .replace(/(_id|Id)$/i, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_") || "id";
    return `${prefix}_${String(index + 1).padStart(3, "0")}`;
  }
  if (
    lower === "date" ||
    lower === "timestamp" ||
    lower.endsWith("_at") ||
    /At$/.test(fieldName) ||
    lower.endsWith("date")
  ) {
    return "2026-01-15T10:30:00.000Z";
  }
  if (lower === "currency") return "USD";
  if (lower === "country" || lower === "country_code" || lower === "countrycode") return "US";
  if (lower === "city") return "San Francisco";
  if (lower === "zip" || lower === "zipcode" || lower === "zip_code" || lower.includes("postal")) {
    return "94107";
  }
  if (lower === "status" || lower === "state") return "active";
  if (lower === "role") return "member";
  if (lower === "name" || lower === "fullname" || lower === "full_name" || lower === "username") {
    return index > 0 ? `Alex Rivera ${index + 1}` : "Alex Rivera";
  }
  if (
    lower.includes("token") ||
    lower.includes("secret") ||
    lower === "apikey" ||
    lower === "api_key"
  ) {
    return `tok_sample_12345${suffix}`;
  }
  if (lower === "ip" || lower === "ip_address" || lower === "ipaddress") {
    return `192.0.2.${index + 1}`;
  }

  return `sample_${fieldName}${suffix}`;
}

function sampleNumber(fieldName: string, index: number): number {
  const lower = fieldName.toLowerCase();

  if (
    lower.includes("price") ||
    lower.includes("amount") ||
    lower.includes("total") ||
    lower.includes("cost") ||
    lower.includes("balance") ||
    lower.includes("fee")
  ) {
    return 49.99 + index;
  }
  if (lower === "age") return 30 + index;
  if (lower.includes("count") || lower === "qty" || lower.includes("quantity")) {
    return 3 + index;
  }
  if (lower === "port") return 8080 + index;
  if (lower === "lat" || lower === "latitude") return 37.7749;
  if (lower === "lng" || lower === "lon" || lower === "longitude") return -122.4194;
  if (lower.includes("rate") || lower.includes("percent") || lower.includes("ratio")) {
    return 0.85;
  }
  if (lower === "id" || lower.endsWith("_id") || /Id$/.test(fieldName)) {
    return 1001 + index;
  }

  return 42 + index;
}

function sampleBoolean(fieldName: string): boolean {
  return !/^(is_?)?(deleted|disabled|archived|expired|revoked|blocked)/i.test(fieldName);
}

function singularizeHint(parentName: string): string {
  if (parentName.length > 3 && parentName.endsWith("s") && !parentName.endsWith("ss")) {
    return parentName.slice(0, -1);
  }
  return parentName;
}

function sampleStringByFormat(format: string, index: number): string | null {
  switch (format.toLowerCase()) {
    case "email":
      return index > 0 ? `user${index + 1}@example.com` : "user@example.com";
    case "uuid":
      return `550e8400-e29b-41d4-a716-44665544000${index}`;
    case "uri":
    case "url":
      return index > 0 ? `https://example.com/${index + 1}` : "https://example.com";
    case "date-time":
      return "2026-01-15T10:30:00.000Z";
    case "date":
      return "2026-01-15";
    case "ipv4":
      return `192.0.2.${index + 1}`;
    case "ipv6":
      return `2001:db8::${index + 1}`;
    default:
      return null;
  }
}

export function generateMockValue(
  field: SchemaField,
  options: MockGeneratorOptions = {},
  depth = 0,
  index = 0
): unknown {
  if (field.type === "null") return null;
  if (field.nullable && options.nullifyNullable) return null;
  if (field.enum && field.enum.length > 0) {
    return field.enum[index % field.enum.length];
  }

  switch (field.type) {
    case "string":
      if (field.format) {
        const formatted = sampleStringByFormat(field.format, index);
        if (formatted !== null) return formatted;
      }
      return sampleString(field.name, index);
    case "number":
      return sampleNumber(field.name, index);
    case "boolean":
      return sampleBoolean(field.name);
    case "object": {
      if (depth >= MAX_DEPTH) return {};
      return buildObject(field.children || [], options, depth + 1);
    }
    case "array": {
      if (depth >= MAX_DEPTH || !field.items) return [];
      const count = Math.max(0, Math.min(20, options.arrayLength ?? 1));
      const itemField: SchemaField =
        field.items.name === "items"
          ? { ...field.items, name: singularizeHint(field.name) }
          : field.items;
      return Array.from({ length: count }, (_, i) =>
        generateMockValue(itemField, options, depth + 1, i)
      );
    }
    default:
      return sampleString(field.name, index);
  }
}

function buildObject(
  fields: SchemaField[],
  options: MockGeneratorOptions,
  depth: number
): Record<string, unknown> {
  const includeOptional = options.includeOptional !== false;
  const result: Record<string, unknown> = {};

  for (const field of fields) {
    if (!includeOptional && !field.required) continue;
    result[field.name] = generateMockValue(field, options, depth, 0);
  }

  return result;
}

export function generateMockPayload(
  fields: SchemaField[],
  options: MockGeneratorOptions & { rootType: "array" }
): Record<string, unknown>[];
export function generateMockPayload(
  fields: SchemaField[],
  options?: MockGeneratorOptions & { rootType?: "object" }
): Record<string, unknown>;
export function generateMockPayload(
  fields: SchemaField[],
  options?: MockGeneratorOptions
): Record<string, unknown> | Record<string, unknown>[];
export function generateMockPayload(
  fields: SchemaField[],
  options: MockGeneratorOptions = {}
): Record<string, unknown> | Record<string, unknown>[] {
  if (options.rootType === "array") {
    const count = Math.max(0, Math.min(20, options.arrayLength ?? 1));
    return Array.from({ length: count }, () => buildObject(fields || [], options, 0));
  }
  return buildObject(fields || [], options, 0);
}

function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0].trim();
  const withLeadingSlash = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, "") : withLeadingSlash;
}

export function parseContractEndpoint(endpoint: string): { method: string | null; path: string } {
  const trimmed = endpoint.trim();
  const match = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i.exec(trimmed);
  if (match) {
    return { method: match[1].toUpperCase(), path: normalizePath(match[2]) };
  }
  return { method: null, path: normalizePath(trimmed) };
}

export function matchEndpointPath(
  contractEndpoint: string,
  requestPath: string,
  method?: string
): boolean {
  const parsed = parseContractEndpoint(contractEndpoint);
  if (method && parsed.method && parsed.method !== method.toUpperCase()) {
    return false;
  }

  const normalizedRequest = normalizePath(requestPath);
  if (parsed.path === normalizedRequest) return true;

  const contractSegments = parsed.path.split("/").filter(Boolean);
  const requestSegments = normalizedRequest.split("/").filter(Boolean);
  if (contractSegments.length !== requestSegments.length) return false;

  return contractSegments.every((seg, i) => {
    if (seg === requestSegments[i]) return true;
    if (seg.startsWith(":") && seg.length > 1) return true;
    if (seg.startsWith("{") && seg.endsWith("}") && seg.length > 2) return true;
    return false;
  });
}
