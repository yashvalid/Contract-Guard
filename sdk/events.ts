import { UsageTracker } from "./proxy.js";

export interface EventSdkOptions {
  consumerService?: string;
  registryUrl?: string;
  apiKey?: string;
  flushIntervalMs?: number;
}

interface UsageBufferEntry {
  producerService: string;
  endpoint: string;
  paths: Set<string>;
}

export class ContractGuardEventSdk {
  consumerService: string | undefined;
  registryUrl: string;
  apiKey: string;
  usageBuffer: Map<string, UsageBufferEntry>;
  timer: ReturnType<typeof setInterval> | null = null;
  private _onBeforeExit: (() => Promise<void>) | null = null;

  constructor(options: EventSdkOptions = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.usageBuffer = new Map();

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
   * Wraps an async event consumer processor (e.g. BullMQ worker handler or RabbitMQ listener).
   * Buffers accessed fields and flushes them in batches to the registry.
   */
  wrapEventProcessor<T, R>(
    producerService: string,
    eventName: string,
    handler: (payload: T) => Promise<R> | R
  ): (payload: T) => Promise<R> {
    const endpoint = eventName.startsWith("event:") ? eventName : `event:${eventName}`;
    const key = `${producerService}:${endpoint}`;

    return async (payload: T): Promise<R> => {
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

  async flush(): Promise<void> {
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
          console.warn(
            `[ContractGuard SDK] Event flush failed with status ${res.status}`
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[ContractGuard SDK] Fail open - event usage flush failed:`,
          message
        );
      }
    }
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
