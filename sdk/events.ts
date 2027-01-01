import { UsageTracker } from "./proxy.js";
import { ContractGuardConsumerSdk, type ConsumerSdkOptions } from "./base.js";
import type { InteractionType } from "../src/types.js";

export type EventSdkOptions = ConsumerSdkOptions;

export class ContractGuardEventSdk extends ContractGuardConsumerSdk {
  protected readonly interactionType: InteractionType = "event";
  protected readonly defaultFlushIntervalMs = 30000;

  constructor(options: EventSdkOptions = {}) {
    super(options, 30000);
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

      if (this.detectDrift) {
        this.scheduleDriftCheck(producerService, endpoint, payload);
      }

      const tracker = new UsageTracker(bufferItem.paths);
      const proxyPayload = tracker.createProxy(payload);

      return await handler(proxyPayload);
    };
  }
}
