import { detectRuntimeDrift } from "./drift.js";
import { endpointsMatch } from "../src/diff/engine.js";
import { pickLatestContractRow } from "../src/registry/semver.js";
import type { ContractSchema, InteractionType, RuntimeDriftEvent } from "../src/types.js";

export interface ConsumerSdkOptions {
  consumerService?: string;
  registryUrl?: string;
  apiKey?: string;
  environment?: string;
  flushIntervalMs?: number;
  detectDrift?: boolean;
  contractCacheTtlMs?: number;
  contracts?: ContractSchema[];
}

export interface UsageBufferEntry {
  producerService: string;
  endpoint: string;
  paths: Set<string>;
}

export interface DriftBufferEntry {
  producerService: string;
  endpoint: string;
  contractVersion?: string;
  events: Map<string, RuntimeDriftEvent>;
}

interface CachedContracts {
  contracts: ContractSchema[];
  fetchedAt: number;
}

export abstract class ContractGuardConsumerSdk {
  protected abstract readonly interactionType: InteractionType;
  protected abstract readonly defaultFlushIntervalMs: number;

  consumerService: string | undefined;
  registryUrl: string;
  apiKey: string;
  environment: string;
  detectDrift: boolean;
  contractCacheTtlMs: number;
  usageBuffer: Map<string, UsageBufferEntry>;
  driftBuffer: Map<string, DriftBufferEntry>;
  private contractCache: Map<string, CachedContracts>;
  private pendingFetches: Set<string>;
  timer: ReturnType<typeof setInterval> | null = null;
  private _onBeforeExit: (() => Promise<void>) | null = null;

  constructor(options: ConsumerSdkOptions = {}, defaultFlushIntervalMs = 60000) {
    this.consumerService = options.consumerService;
    this.registryUrl = options.registryUrl || "http://localhost:4000";
    this.apiKey = options.apiKey || process.env.API_KEY || "";
    this.environment = options.environment || "production";
    this.detectDrift = Boolean(options.detectDrift);
    this.contractCacheTtlMs = options.contractCacheTtlMs ?? 5 * 60 * 1000;
    this.usageBuffer = new Map();
    this.driftBuffer = new Map();
    this.contractCache = new Map();
    this.pendingFetches = new Set();

    if (Array.isArray(options.contracts)) {
      const grouped = new Map<string, ContractSchema[]>();
      for (const c of options.contracts) {
        const list = grouped.get(c.service) || [];
        list.push(c);
        grouped.set(c.service, list);
      }
      for (const [service, contracts] of grouped.entries()) {
        this.contractCache.set(service, { contracts, fetchedAt: Number.POSITIVE_INFINITY });
      }
    }

    const flushInterval = options.flushIntervalMs ?? defaultFlushIntervalMs;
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

  protected async ensureProducerContracts(producerService: string): Promise<ContractSchema[]> {
    const cached = this.contractCache.get(producerService);
    if (cached && Date.now() - cached.fetchedAt < this.contractCacheTtlMs) {
      return cached.contracts;
    }
    if (this.pendingFetches.has(producerService)) {
      return cached ? cached.contracts : [];
    }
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
        const rows = (await res.json()) as Array<
          { schema?: ContractSchema } & Partial<ContractSchema>
        >;
        const schemas: ContractSchema[] = rows
          .map((r) => (r.schema ? r.schema : (r as ContractSchema)))
          .filter((s) => Array.isArray(s?.fields));
        this.contractCache.set(producerService, { contracts: schemas, fetchedAt: Date.now() });
        return schemas;
      }
    } catch {
      // Fail open on contract cache refresh
    } finally {
      this.pendingFetches.delete(producerService);
    }
    return cached ? cached.contracts : [];
  }

  protected scheduleDriftCheck(
    producerService: string,
    endpoint: string,
    payload: unknown
  ): void {
    queueMicrotask(() => {
      void (async () => {
        try {
          const contracts = await this.ensureProducerContracts(producerService);
          const matching = contracts.filter(
            (c) =>
              endpointsMatch(c.endpoint, endpoint) &&
              (!c.interactionType || c.interactionType === this.interactionType)
          );
          const contract = pickLatestContractRow(
            matching.map((c) => ({ version: c.version, schema: c }))
          )?.schema;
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
          // Fail open — never impact caller
        }
      })();
    });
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
            interactionType: this.interactionType,
            ...(this.environment !== "production" ? { environment: this.environment } : {}),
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
        console.warn(`[ContractGuard SDK] Fail open - could not flush usage to registry:`, message);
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
            interactionType: this.interactionType,
            environment: this.environment,
            contractVersion: drift.contractVersion,
            drifts: events,
          }),
        });

        if (res.ok) {
          drift.events.clear();
        } else {
          console.warn(`[ContractGuard SDK] Drift flush failed with status ${res.status}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[ContractGuard SDK] Fail open - could not flush runtime drift:`, message);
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
