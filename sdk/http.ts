import { UsageTracker } from "./proxy.js";

export interface HttpSdkOptions {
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

export class ContractGuardHttpSdk {
  consumerService: string | undefined;
  registryUrl: string;
  apiKey: string;
  usageBuffer: Map<string, UsageBufferEntry>;
  timer: ReturnType<typeof setInterval> | null = null;
  private _onBeforeExit: (() => Promise<void>) | null = null;

  constructor(options: HttpSdkOptions = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.usageBuffer = new Map();

    const flushInterval = options.flushIntervalMs ?? 60000;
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
   * Wraps an HTTP response JSON payload in a tracking proxy.
   * Access to any property is recorded directly into the buffer (no per-request timers).
   */
  trackResponse<T>(producerService: string, endpoint: string, responseData: T): T {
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
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[ContractGuard SDK] Fail open - could not flush usage to registry:`,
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
