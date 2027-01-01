import type { NextFunction, Request, Response } from "express";
import { inferFieldsFromSamples, normalizeRoutePath } from "../src/extract/infer.js";
import type { ContractSchema, InteractionType } from "../src/types.js";

export interface ProducerSdkOptions {
  service?: string;
  version?: string;
  environment?: string;
  registryUrl?: string;
  apiKey?: string;
  mode?: "publish" | "check";
  maxSamplesPerEndpoint?: number;
  captureRequests?: boolean;
  triggeredBy?: string;
  flushIntervalMs?: number;
}

interface SampleBufferEntry {
  endpoint: string;
  interactionType: InteractionType;
  rootType?: "object" | "array";
  samples: Record<string, unknown>[];
  dirty: boolean;
}

export class ContractGuardProducerSdk {
  service: string | undefined;
  version: string;
  environment: string;
  registryUrl: string;
  apiKey: string;
  mode: "publish" | "check";
  maxSamplesPerEndpoint: number;
  captureRequests: boolean;
  triggeredBy: string;
  sampleBuffer: Map<string, SampleBufferEntry>;
  timer: ReturnType<typeof setInterval> | null = null;
  private _onBeforeExit: (() => Promise<void>) | null = null;

  constructor(options: ProducerSdkOptions = {}) {
    this.service = options.service;
    this.version = options.version || "1.0.0";
    this.environment = options.environment || "production";
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.mode = options.mode === "check" ? "check" : "publish";
    this.maxSamplesPerEndpoint = options.maxSamplesPerEndpoint || 50;
    this.captureRequests = Boolean(options.captureRequests);
    this.triggeredBy = options.triggeredBy || "Producer SDK";
    this.sampleBuffer = new Map();

    const flushInterval = options.flushIntervalMs ?? 30000;
    if (flushInterval > 0) {
      this.timer = setInterval(() => {
        void this.flush();
      }, flushInterval);
      if (this.timer.unref) this.timer.unref();
    }

    this._onBeforeExit = async () => {
      await this.flush();
    };
    process.on("beforeExit", this._onBeforeExit);
  }

  /**
   * Records a single observed JSON payload for an endpoint.
   */
  recordSample(
    endpoint: string,
    interactionType: InteractionType,
    payload: unknown
  ): void {
    if (typeof payload !== "object" || payload === null) return;
    const isArrayPayload = Array.isArray(payload);
    const sampleObj = isArrayPayload
      ? payload.find(
          (el): el is Record<string, unknown> =>
            typeof el === "object" && el !== null && !Array.isArray(el)
        )
      : (payload as Record<string, unknown>);
    if (!sampleObj || Array.isArray(sampleObj)) return;

    const key = `${interactionType}:${endpoint}`;
    let entry = this.sampleBuffer.get(key);
    if (!entry) {
      entry = {
        endpoint,
        interactionType,
        ...(isArrayPayload ? { rootType: "array" } : {}),
        samples: [],
        dirty: false,
      };
      this.sampleBuffer.set(key, entry);
    } else if (isArrayPayload) {
      entry.rootType = "array";
    }

    if (entry.samples.length >= this.maxSamplesPerEndpoint) {
      entry.samples.shift();
    }
    entry.samples.push(sampleObj);
    entry.dirty = true;
  }

  /**
   * Express middleware that automatically observes 2xx JSON responses
   * (and optionally request bodies) to infer contracts without manual schema files.
   */
  expressMiddleware() {
    const sdk = this;
    return function contractGuardProducerMiddleware(
      req: Request,
      res: Response,
      next: NextFunction
    ): void {
      const originalJson = res.json.bind(res);

      res.json = function patchedJson(body: unknown) {
        try {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const rawRoute = req.route?.path
              ? `${req.baseUrl || ""}${req.route.path}`
              : normalizeRoutePath(req.originalUrl || req.url);
            const endpoint = `${(req.method || "GET").toUpperCase()} ${rawRoute}`;

            sdk.recordSample(endpoint, "http_response", body);

            if (
              sdk.captureRequests &&
              req.body &&
              typeof req.body === "object" &&
              ["POST", "PUT", "PATCH"].includes((req.method || "").toUpperCase())
            ) {
              sdk.recordSample(endpoint, "http_request", req.body);
            }
          }
        } catch {
          // Never interfere with producer responses
        }
        return originalJson(body);
      };

      next();
    };
  }

  /**
   * Builds ContractGuard contract objects from all buffered payload samples.
   */
  buildContracts(): ContractSchema[] {
    const contracts: ContractSchema[] = [];
    for (const [, entry] of this.sampleBuffer.entries()) {
      const fields = inferFieldsFromSamples(entry.samples);
      if (fields.length === 0) continue;
      contracts.push({
        service: this.service || "",
        endpoint: entry.endpoint,
        interactionType: entry.interactionType,
        ...(entry.rootType ? { rootType: entry.rootType } : {}),
        ...(this.environment !== "production" ? { environment: this.environment } : {}),
        version: this.version,
        fields,
      });
    }
    return contracts;
  }

  /**
   * Flushes inferred contracts to the ContractGuard registry (/contracts or /check).
   * Fails open if the registry is unreachable.
   */
  async flush(): Promise<unknown[]> {
    const dirtyEntries = Array.from(this.sampleBuffer.values()).filter((e) => e.dirty);
    if (dirtyEntries.length === 0) return [];

    const results: unknown[] = [];
    for (const entry of dirtyEntries) {
      const fields = inferFieldsFromSamples(entry.samples);
      if (fields.length === 0) continue;

      const contract: ContractSchema = {
        service: this.service || "",
        endpoint: entry.endpoint,
        interactionType: entry.interactionType,
        ...(entry.rootType ? { rootType: entry.rootType } : {}),
        ...(this.environment !== "production" ? { environment: this.environment } : {}),
        version: this.version,
        fields,
      };

      try {
        const url =
          this.mode === "check"
            ? `${this.registryUrl}/check`
            : `${this.registryUrl}/contracts`;

        const body =
          this.mode === "check"
            ? {
                service: contract.service,
                endpoint: contract.endpoint,
                interactionType: contract.interactionType,
                ...(contract.rootType ? { rootType: contract.rootType } : {}),
                ...(this.environment !== "production" ? { environment: this.environment } : {}),
                newVersion: contract.version,
                fields: contract.fields,
                triggeredBy: this.triggeredBy,
              }
            : contract;

        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
          },
          body: JSON.stringify(body),
        });

        if (res.ok) {
          entry.dirty = false;
          results.push(await res.json());
        } else {
          console.warn(
            `[ContractGuard Producer SDK] Flush failed (HTTP ${res.status})`
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[ContractGuard Producer SDK] Fail open:`, message);
      }
    }
    return results;
  }

  destroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this._onBeforeExit) {
      process.off("beforeExit", this._onBeforeExit);
      this._onBeforeExit = null;
    }
  }
}
