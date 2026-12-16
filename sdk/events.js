import { UsageTracker } from "./proxy.js";

export class ContractGuardEventSdk {
  constructor(options = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || "cg_secret_key_123";
  }

  /**
   * Wraps an async event consumer processor (e.g. BullMQ worker handler or RabbitMQ listener).
   * Tracks accessed fields during handler execution and flushes usage to registry.
   */
  wrapEventProcessor(producerService, eventName, handler) {
    const { consumerService, registryUrl, apiKey } = this;
    const endpoint = eventName.startsWith("event:") ? eventName : `event:${eventName}`;

    return async (payload) => {
      if (typeof payload !== "object" || payload === null) {
        return await handler(payload);
      }

      const tracker = new UsageTracker();
      const proxyPayload = tracker.createProxy(payload);

      let result;
      try {
        result = await handler(proxyPayload);
      } finally {
        const fieldsUsed = tracker.getPaths();
        if (fieldsUsed.length > 0) {
          fetch(`${registryUrl}/consumers`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
            },
            body: JSON.stringify({
              consumerService,
              producerService,
              endpoint,
              interactionType: "event",
              fieldsUsed,
            }),
          }).catch((err) => {
            console.warn(`[ContractGuard SDK] Fail open - event usage report failed:`, err.message);
          });
        }
      }

      return result;
    };
  }
}
