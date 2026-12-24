import { flattenSchema } from "../diff/flatten.js";
import { inferFieldsFromSamples, normalizeRoutePath } from "./infer.js";
import type { ConsumerUsage, ContractSchema, InteractionType } from "../types.js";

export interface HarEntry {
  request?: {
    method?: string;
    url?: string;
    postData?: {
      mimeType?: string;
      text?: string;
    };
  };
  response?: {
    status?: number;
    content?: {
      mimeType?: string;
      text?: string;
      encoding?: string;
    };
  };
}

export interface HarDocument {
  log?: {
    entries?: HarEntry[];
  };
}

export interface ExtractHarOptions {
  service?: string;
  consumerService?: string;
  version?: string;
  environment?: string;
  hostToService?: Record<string, string>;
}

export interface HarExtractionResult {
  contracts: ContractSchema[];
  consumerUsage: ConsumerUsage[];
}

function tryParseJson(text: string | undefined, encoding?: string): unknown {
  if (!text || !text.trim()) return undefined;
  try {
    const raw = encoding === "base64" ? Buffer.from(text, "base64").toString("utf-8") : text;
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function deriveServiceName(
  hostname: string,
  options: ExtractHarOptions
): string {
  if (options.hostToService && options.hostToService[hostname]) {
    return options.hostToService[hostname];
  }
  if (options.service) return options.service;
  return (
    hostname
      .replace(/^www\./i, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "imported-service"
  );
}

interface Bucket {
  service: string;
  endpoint: string;
  interactionType: InteractionType;
  samples: Record<string, unknown>[];
  sawArrayRoot: boolean;
}

function pushPayloadSamples(bucket: Bucket, payload: unknown): void {
  if (Array.isArray(payload)) {
    bucket.sawArrayRoot = true;
    for (const item of payload) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        bucket.samples.push(item as Record<string, unknown>);
      }
    }
  } else if (payload && typeof payload === "object") {
    bucket.samples.push(payload as Record<string, unknown>);
  }
}

/**
 * Extracts ContractGuard producer contracts (and optional consumer field usage)
 * from a standard HAR 1.2 traffic capture (Chrome DevTools, Playwright, Cypress, Envoy).
 */
export function extractFromHar(
  harDoc: HarDocument,
  options: ExtractHarOptions = {}
): HarExtractionResult {
  const entries = harDoc?.log?.entries;
  if (!Array.isArray(entries)) {
    throw new Error("Invalid HAR document: missing 'log.entries' array.");
  }

  const version = options.version || "1.0.0";
  const environment = options.environment || "production";
  const buckets = new Map<string, Bucket>();

  const getBucket = (
    service: string,
    endpoint: string,
    interactionType: InteractionType
  ): Bucket => {
    const key = `${service}::${interactionType}::${endpoint}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { service, endpoint, interactionType, samples: [], sawArrayRoot: false };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  for (const entry of entries) {
    const reqUrl = entry.request?.url;
    if (!reqUrl) continue;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(reqUrl);
    } catch {
      continue;
    }

    const method = (entry.request?.method || "GET").toUpperCase();
    const service = deriveServiceName(parsedUrl.hostname, options);
    const endpoint = `${method} ${normalizeRoutePath(parsedUrl.pathname)}`;

    // 1. Extract JSON request bodies for write methods
    const reqMime = entry.request?.postData?.mimeType || "";
    if (
      ["POST", "PUT", "PATCH"].includes(method) &&
      entry.request?.postData?.text &&
      (!reqMime || reqMime.toLowerCase().includes("json"))
    ) {
      const parsedReq = tryParseJson(entry.request.postData.text);
      if (parsedReq !== undefined) {
        pushPayloadSamples(getBucket(service, endpoint, "http_request"), parsedReq);
      }
    }

    // 2. Extract 2xx JSON responses
    const status = entry.response?.status ?? 0;
    const resMime = entry.response?.content?.mimeType || "";
    if (
      status >= 200 &&
      status < 300 &&
      entry.response?.content?.text &&
      (!resMime || resMime.toLowerCase().includes("json"))
    ) {
      const parsedRes = tryParseJson(
        entry.response.content.text,
        entry.response.content.encoding
      );
      if (parsedRes !== undefined) {
        pushPayloadSamples(getBucket(service, endpoint, "http_response"), parsedRes);
      }
    }
  }

  const contracts: ContractSchema[] = [];
  const consumerUsage: ConsumerUsage[] = [];

  for (const bucket of buckets.values()) {
    const fields = inferFieldsFromSamples(bucket.samples);
    if (fields.length === 0) continue;

    contracts.push({
      service: bucket.service,
      endpoint: bucket.endpoint,
      interactionType: bucket.interactionType,
      ...(bucket.sawArrayRoot ? { rootType: "array" } : {}),
      environment,
      version,
      fields,
    });

    if (options.consumerService && bucket.interactionType === "http_response") {
      const flat = flattenSchema(fields);
      const leafPaths: string[] = [];
      for (const [path, field] of flat.entries()) {
        const isContainer =
          field.type === "object" && Array.isArray(field.children) && field.children.length > 0;
        if (!isContainer) leafPaths.push(path);
      }
      if (leafPaths.length > 0) {
        consumerUsage.push({
          consumerService: options.consumerService,
          producerService: bucket.service,
          endpoint: bucket.endpoint,
          interactionType: "http_response",
          environment,
          fieldsUsed: leafPaths,
        });
      }
    }
  }

  return { contracts, consumerUsage };
}
