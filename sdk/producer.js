import { inferFieldsFromSamples, normalizeRoutePath } from "../src/extract/infer.js";

export class ContractGuardProducerSdk {
  constructor(options = {}) {
    this.service = options.service;
    this.version = options.version || "1.0.0";
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.mode = options.mode === "check" ? "check" : "publish";
    this.maxSamplesPerEndpoint = options.maxSamplesPerEndpoint || 50;
    this.captureRequests = Boolean(options.captureRequests);
    this.triggeredBy = options.triggeredBy || "Producer SDK";
    this.sampleBuffer = new Map();

    const flushInterval = options.flushIntervalMs ?? 30000;
    if (flushInterval > 0) {
      this.timer = setInterval(() => this.flush(), flushInterval);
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
  recordSample(endpoint, interactionType, payload) {
    if (typeof payload !== "object" || payload === null) return;
    const sampleObj = Array.isArray(payload)
      ? payload.find((el) => typeof el === "object" && el !== null && !Array.isArray(el))
      : payload;
    if (!sampleObj || Array.isArray(sampleObj)) return;

    const key = `${interactionType}:${endpoint}`;
    let entry = this.sampleBuffer.get(key);
    if (!entry) {
      entry = { endpoint, interactionType, samples: [] };
      this.sampleBuffer.set(key, entry);
    }

    if (entry.samples.length < this.maxSamplesPerEndpoint) {
      entry.samples.push(sampleObj);
    }
  }

  /**
   * Express middleware that automatically observes 2xx JSON responses
   * (and optionally request bodies) to infer contracts without manual schema files.
   */
  expressMiddleware() {
    const sdk = this;
    return function contractGuardProducerMiddleware(req, res, next) {
      const originalJson = res.json.bind(res);

      res.json = function patchedJson(body) {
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
  buildContracts() {
    const contracts = [];
    for (const [, entry] of this.sampleBuffer.entries()) {
      const fields = inferFieldsFromSamples(entry.samples);
      if (fields.length === 0) continue;
      contracts.push({
        service: this.service,
        endpoint: entry.endpoint,
        interactionType: entry.interactionType,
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
  async flush() {
    const contracts = this.buildContracts();
    if (contracts.length === 0) return [];

    const results = [];
    for (const contract of contracts) {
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
          results.push(await res.json());
        } else {
          console.warn(`[ContractGuard Producer SDK] Flush failed (HTTP ${res.status})`);
        }
      } catch (err) {
        console.warn(`[ContractGuard Producer SDK] Fail open:`, err.message);
      }
    }
    return results;
  }

  destroy() {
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
