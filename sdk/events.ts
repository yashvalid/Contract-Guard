import { UsageTracker } from "./proxy.js";
import { detectRuntimeDrift } from "./drift.js";
import { endpointsMatch } from "../src/diff/engine.js";
import type { ContractSchema, RuntimeDriftEvent } from "../src/types.js";

export interface EventSdkOptions {
  consumerService?: string;
  registryUrl?: string;
  apiKey?: string;
  environment?: string;
  flushIntervalMs?: number;
  detectDrift?: boolean;
  contracts?: ContractSchema[];
}

interface UsageBufferEntry {
  producerService: string;
  endpoint: string;
  paths: Set<string>;
}

interface DriftBufferEntry {
  producerService: string;
  endpoint: string;
  contractVersion?: string;
  events: Map<string, RuntimeDriftEvent>;
}

export class ContractGuardEventSdk {
  consumerService: string | undefined;
  registryUrl: string;
  apiKey: string;
  environment: string;
  detectDrift: boolean;
  usageBuffer: Map<string, UsageBufferEntry>;
  driftBuffer: Map<string, DriftBufferEntry>;
  private contractCache: Map<string, ContractSchema[]>;
  private pendingFetches: Set<string>;
  timer: ReturnType<typeof setInterval> | null = null;
  private _onBeforeExit: (() => Promise<void>) | null = null;

  constructor(options: EventSdkOptions = {}) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.environment = options.environment || "production";
    this.detectDrift = Boolean(options.detectDrift);
    this.usageBuffer = new Map();
    this.driftBuffer = new Map();
    this.contractCache = new Map();
    this.pendingFetches = new Set();

    if (Array.isArray(options.contracts)) {
      for (const c of options.contracts) {
        const list = this.contractCache.get(c.service) || [];
        list.push(c);
        this.contractCache.set(c.service, list);
      }
    }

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

  private async ensureProducerContracts(producerService: string): Promise<ContractSchema[]> {
    const cached = this.contractCache.get(producerService);
    if (cached) return cached;
    if (this.pendingFetches.has(producerService)) return [];
    this.pendingFetches.add(producerService);
    try {
      const res = await fetch(
        `${this.registryUrl}/services/${encodeURIComponent(producerService)}/contracts?environment=${encodeURIComponent(this.environment)}`,
        {
          headers: {
            ...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
          },
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ schema?: ContractSchema } & Partial<ContractSchema>>;
        const schemas: ContractSchema[] = rows
          .map((r) => (r.schema ? r.schema : (r as ContractSchema)))
          .filter((s) => Array.isArray(s?.fields));
        this.contractCache.set(producerService, schemas);
        return schemas;
      }
    } catch {
      // Fail open
    } finally {
      this.pendingFetches.delete(producerService);
    }
    return [];
  }

  private scheduleDriftCheck(producerService: string, endpoint: string, payload: unknown): void {
    queueMicrotask(() => {
      void (async () => {
        try {
          const contracts = await this.ensureProducerContracts(producerService);
          const contract = contracts.find(
            (c) =>
              endpointsMatch(c.endpoint, endpoint) &&
              (!c.interactionType || c.interactionType === "event")
          );
          if (!contract) return;

          const found = detectRuntimeDrift(contract.fields, payload, {
            rootType: contract.rootType,
          });
          if (found.length === 0) return;

          const key = `${producerService}:${endpoint}`;
          let entry = this.driftBuffer.get(key);
          if (!entry) {
            entry = {
              producerService,
              endpoint,
              contractVersion: contract.version,
              events: new Map(),
            };
            this.driftBuffer.set(key, entry);
          }

          for (const ev of found) {
            const evKey = `${ev.kind}:${ev.path}`;
            const existing = entry.events.get(evKey);
            if (existing) {
              existing.occurrences = (existing.occurrences || 1) + 1;
            } else {
              entry.events.set(evKey, { ...ev, occurrences: 1 });
            }
          }
        } catch {
          // Fail open
        }
      })();
    });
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

  async flush(): Promise<void> {
    for (const [, item] of Array.from(this.usageBuffer.entries())) {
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
            ...(this.environment !== "production" ? { environment: this.environment } : {}),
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

    for (const [, drift] of Array.from(this.driftBuffer.entries())) {
      const events = Array.from(drift.events.values());
      if (events.length === 0) continue;

      try {
        const res = await fetch(`${this.registryUrl}/drift`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.apiKey ? { "x-api-key": this.apiKey } : {}),
          },
          body: JSON.stringify({
            consumerService: this.consumerService,
            producerService: drift.producerService,
            endpoint: drift.endpoint,
            interactionType: "event",
            environment: this.environment,
            contractVersion: drift.contractVersion,
            drifts: events,
          }),
        });

        if (res.ok) {
          drift.events.clear();
        } else {
          console.warn(`[ContractGuard SDK] Event drift flush failed with status ${res.status}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[ContractGuard SDK] Fail open - event drift flush failed:`, message);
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
