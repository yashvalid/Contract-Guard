import { UsageTracker } from "./proxy.js";

export class ContractGuardEventSdk {
  constructor(options = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.usageBuffer = new Map();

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
   * Wraps an async event consumer processor (e.g. BullMQ worker handler or RabbitMQ listener).
   * Buffers accessed fields and flushes them in batches to the registry.
   */
  wrapEventProcessor(producerService, eventName, handler) {
    const endpoint = eventName.startsWith("event:") ? eventName : `event:${eventName}`;
    const key = `${producerService}:${endpoint}`;

    return async (payload) => {
      if (typeof payload !== "object" || payload === null) {
        return await handler(payload);
      }

      let bufferItem = this.usageBuffer.get(key);
      if (!bufferItem) {
        bufferItem = { producerService, endpoint, paths: new Set() };
        this.usageBuffer.set(key, bufferItem);
      }

      const tracker = new UsageTracker(bufferItem.paths);
      const proxyPayload = tracker.createProxy(payload);

      return await handler(proxyPayload);
    };
  }

  async flush() {
    if (this.usageBuffer.size === 0) return;

    const entries = Array.from(this.usageBuffer.entries());

    for (const [, item] of entries) {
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
            interactionType: "event",
            fieldsUsed,
          }),
        });

        if (res.ok) {
          item.paths.clear();
        } else {
          console.warn(`[ContractGuard SDK] Event flush failed with status ${res.status}`);
        }
      } catch (err) {
        console.warn(`[ContractGuard SDK] Fail open - event usage flush failed:`, err.message);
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
