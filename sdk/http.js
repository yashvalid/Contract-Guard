import { UsageTracker } from "./proxy.js";

export class ContractGuardHttpSdk {
  constructor(options = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.usageBuffer = new Map();

    const flushInterval = options.flushIntervalMs ?? 60000;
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
   * Wraps an HTTP response JSON payload in a tracking proxy.
   * Access to any property is recorded directly into the buffer (no per-request timers).
   */
  trackResponse(producerService, endpoint, responseData) {
    if (typeof responseData !== "object" || responseData === null) {
      return responseData;
    }

    const key = `${producerService}:${endpoint}`;
    let bufferItem = this.usageBuffer.get(key);
    if (!bufferItem) {
      bufferItem = { producerService, endpoint, paths: new Set() };
      this.usageBuffer.set(key, bufferItem);
    }

    const tracker = new UsageTracker(bufferItem.paths);
    return tracker.createProxy(responseData);
  }

  /**
   * Flushes accumulated field usage data to the ContractGuard registry API.
   * Fails open if registry is unreachable.
   */
  async flush() {
    if (this.usageBuffer.size === 0) return;

    const entries = Array.from(this.usageBuffer.entries());

    for (const [key, item] of entries) {
      const fieldsUsed = Array.from(item.paths);
      if (fieldsUsed.length === 0) continue;

      try {
        const res = await fetch(`${this.registryUrl}/consumers`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
          },
          body: JSON.stringify({
            consumerService: this.consumerService,
            producerService: item.producerService,
            endpoint: item.endpoint,
            interactionType: "http_response",
            fieldsUsed,
          }),
        });

        if (res.ok) {
          item.paths.clear();
        } else {
          console.warn(`[ContractGuard SDK] Flush failed with status ${res.status}`);
        }
      } catch (err) {
        console.warn(`[ContractGuard SDK] Fail open - could not flush usage to registry:`, err.message);
      }
    }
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
