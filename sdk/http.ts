import { UsageTracker } from "./proxy.js";
import { ContractGuardConsumerSdk, type ConsumerSdkOptions } from "./base.js";
import type { InteractionType } from "../src/types.js";

export type HttpSdkOptions = ConsumerSdkOptions;

export class ContractGuardHttpSdk extends ContractGuardConsumerSdk {
  protected readonly interactionType: InteractionType = "http_response";
  protected readonly defaultFlushIntervalMs = 60000;

  constructor(options: HttpSdkOptions = {}) {
    super(options, 60000);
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

    if (this.detectDrift) {
      this.scheduleDriftCheck(producerService, endpoint, responseData);
    }

    const tracker = new UsageTracker(bufferItem.paths);
    return tracker.createProxy(responseData);
  }
}
