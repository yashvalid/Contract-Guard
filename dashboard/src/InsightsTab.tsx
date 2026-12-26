import React, { useState, useEffect } from "react";
import {
  Trash2,
  CheckCircle2,
  RefreshCw,
  Upload,
  Code2,
  Copy,
  Check,
  X,
  FileJson,
  Sparkles,
  Share2,
  AlertTriangle,
  Bell,
  Clock,
  ArrowRight,
} from "lucide-react";
import type {
  DeprecationsReport,
  RuntimeDriftItem,
  ServiceItem,
  StaleConsumerWarning,
  ToastType,
} from "./types.ts";

interface UnusedFieldEntry {
  path: string;
  type: string;
  required: boolean;
  nullable: boolean;
  activeConsumers: string[];
  status: "unused" | "active";
  safeToRemove: boolean;
}

interface EndpointUnusedReport {
  service: string;
  endpoint: string;
  version: string;
  interactionType: string;
  consumerCount: number;
  totalFields: number;
  unusedCount: number;
  staleConsumers?: StaleConsumerWarning[];
  fields: UnusedFieldEntry[];
}

interface UnusedFieldsReport {
  summary: {
    totalEndpoints: number;
    totalFields: number;
    usedFields: number;
    unusedFields: number;
    unusedPercent: number;
    staleConsumerCount?: number;
  };
  staleThresholdDays?: number;
  staleConsumers?: StaleConsumerWarning[];
  endpoints: EndpointUnusedReport[];
}

interface InsightsTabProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
  services: ServiceItem[];
  environment?: string;
  showToast: (message: string, type?: ToastType) => void;
  onContractsImported?: () => void;
  onSimulateEndpoint?: (service: string, endpoint: string) => void;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const SAMPLE_OPENAPI = JSON.stringify(
  {
    openapi: "3.0.3",
    info: { title: "billing-service", version: "1.0.0" },
    paths: {
      "/invoices/{id}": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["id", "amount", "currency"],
                    properties: {
                      id: { type: "string" },
                      amount: { type: "number" },
                      currency: { type: "string" },
                      legacyTaxCode: { type: "string", nullable: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  null,
  2
);

export default function InsightsTab({
  apiFetch,
  services,
  environment = "production",
  showToast,
  onContractsImported,
  onSimulateEndpoint,
}: InsightsTabProps) {
  const [report, setReport] = useState<UnusedFieldsReport | null>(null);
  const [drifts, setDrifts] = useState<RuntimeDriftItem[]>([]);
  const [deprecations, setDeprecations] = useState<DeprecationsReport | null>(null);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serviceFilter, setServiceFilter] = useState("");
  const [unusedOnly, setUnusedOnly] = useState(false);

  // Import modal state
  const [showImport, setShowImport] = useState(false);
  const [importFormat, setImportFormat] = useState("openapi");
  const [importSpec, setImportSpec] = useState("");
  const [importService, setImportService] = useState("");
  const [importConsumerService, setImportConsumerService] = useState("");
  const [importEndpoint, setImportEndpoint] = useState("");
  const [importVersion, setImportVersion] = useState("1.0.0");
  const [importInteraction, setImportInteraction] = useState("http_response");
  const [importing, setImporting] = useState(false);

  // Export modal state
  const [exportModal, setExportModal] = useState<{ service: string; endpoint: string } | null>(
    null
  );
  const [exportFormat, setExportFormat] = useState("typescript");
  const [exportCode, setExportCode] = useState("");
  const [exportLoading, setExportLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function fetchReport() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (serviceFilter) params.set("service", serviceFilter);
      if (environment) params.set("environment", environment);
      const qs = params.toString() ? `?${params.toString()}` : "";

      const driftParams = new URLSearchParams();
      if (serviceFilter) driftParams.set("producer", serviceFilter);
      if (environment) driftParams.set("environment", environment);
      const driftQs = driftParams.toString() ? `?${driftParams.toString()}` : "";

      const [insightsRes, driftRes, depRes] = await Promise.all([
        apiFetch(`/api/insights/unused-fields${qs}`),
        apiFetch(`/api/drift${driftQs}`),
        apiFetch(`/api/deprecations${qs}`),
      ]);
      if (!insightsRes.ok) throw new Error("Failed to load unused field insights");
      setReport((await insightsRes.json()) as UnusedFieldsReport);
      if (driftRes.ok) {
        const driftData = await driftRes.json();
        setDrifts(Array.isArray(driftData) ? driftData : []);
      }
      if (depRes.ok) {
        setDeprecations((await depRes.json()) as DeprecationsReport);
      }
    } catch (err) {
      showToast(errorMessage(err), "danger");
    } finally {
      setLoading(false);
    }
  }

  async function handleDismissDrift(driftId: string) {
    try {
      const res = await apiFetch(`/api/drift/${driftId}`, { method: "DELETE" });
      if (res.ok) {
        setDrifts((prev) => prev.filter((d) => d.id !== driftId));
        showToast("Runtime drift dismissed.", "info");
      }
    } catch (err) {
      showToast(errorMessage(err), "danger");
    }
  }

  async function handleSendSunsetReminders() {
    setSendingReminders(true);
    try {
      const res = await apiFetch("/api/deprecations/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          windowDays: 14,
          ...(serviceFilter ? { service: serviceFilter } : {}),
          environment,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send sunset reminders");
      showToast(
        data.notifiedFields > 0
          ? `Sent sunset reminders for ${data.notifiedFields} field(s).`
          : "No deprecated fields approaching sunset with active consumers.",
        data.notifiedFields > 0 ? "success" : "info"
      );
    } catch (err) {
      showToast(errorMessage(err), "danger");
    } finally {
      setSendingReminders(false);
    }
  }

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceFilter, environment]);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(importSpec);
    } catch {
      showToast("Specification must be valid JSON.", "danger");
      return;
    }

    setImporting(true);
    try {
      const isHar = importFormat === "har";
      const body: Record<string, unknown> = isHar
        ? {
            har: parsed,
            version: importVersion || "1.0.0",
            publish: true,
            ...(importService.trim() ? { service: importService.trim() } : {}),
            ...(importConsumerService.trim()
              ? { consumerService: importConsumerService.trim() }
              : {}),
          }
        : {
            format: importFormat,
            spec: parsed,
            version: importVersion || "1.0.0",
            publish: true,
            ...(importService.trim() ? { service: importService.trim() } : {}),
            ...(importFormat === "json_schema"
              ? { endpoint: importEndpoint.trim(), interactionType: importInteraction }
              : {}),
          };

      const res = await apiFetch(isHar ? "/api/ingest/har" : "/api/contracts/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");

      const usageNote = data.savedUsageCount
        ? ` and ${data.savedUsageCount} consumer link(s)`
        : "";
      showToast(`Imported & published ${data.savedCount} contract(s)${usageNote}.`, "success");
      setShowImport(false);
      setImportSpec("");
      setImportConsumerService("");
      await fetchReport();
      if (onContractsImported) onContractsImported();
    } catch (err) {
      showToast(errorMessage(err), "danger");
    } finally {
      setImporting(false);
    }
  }

  async function openExport(service: string, endpoint: string, fmt = "typescript") {
    setExportModal({ service, endpoint });
    setExportFormat(fmt);
    setExportLoading(true);
    setCopied(false);
    try {
      const res = await apiFetch(
        `/api/services/${encodeURIComponent(service)}/contracts/export?endpoint=${encodeURIComponent(endpoint)}&format=${fmt}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Export failed");
      setExportCode(data.code);
    } catch (err) {
      showToast(errorMessage(err), "danger");
      setExportModal(null);
    } finally {
      setExportLoading(false);
    }
  }

  function handleCopyCode() {
    navigator.clipboard?.writeText(exportCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const summary = report?.summary || {
    totalEndpoints: 0,
    totalFields: 0,
    usedFields: 0,
    unusedFields: 0,
    unusedPercent: 0,
  };

  const visibleEndpoints = (report?.endpoints || []).filter((ep) =>
    unusedOnly ? ep.unusedCount > 0 : true
  );

  return (
    <>
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Field Insights & Schema Tools
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Identify dead fields safe to delete, import OpenAPI/JSON schemas, and export TypeScript or Zod types.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="cg-input w-full py-2 font-mono text-xs sm:w-auto sm:min-w-[160px]"
          >
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setUnusedOnly((v) => !v)}
            className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:flex-none ${
              unusedOnly
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            Safe-to-remove only
          </button>

          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="cg-btn-primary flex-1 sm:flex-none"
          >
            <Upload size={14} />
            Import Schema
          </button>

          <button
            type="button"
            onClick={fetchReport}
            disabled={loading}
            className="cg-btn-secondary shrink-0"
            aria-label="Refresh insights"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="cg-card p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">Total Contract Fields</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">{summary.totalFields}</div>
        </div>
        <div className="cg-card p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">Active Fields</div>
          <div className="mt-1 text-2xl font-semibold text-indigo-600">{summary.usedFields}</div>
        </div>
        <div className="cg-card p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">Unused (Safe to Delete)</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-600">{summary.unusedFields}</div>
        </div>
        <div className="cg-card p-3.5 sm:p-4">
          <div className="text-xs font-medium text-slate-500">Cleanup Opportunity</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">{summary.unusedPercent}%</div>
        </div>
      </div>

      {/* Stale Telemetry Warnings */}
      {report?.staleConsumers && report.staleConsumers.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle size={14} className="shrink-0 text-amber-600" />
            Stale Consumer Telemetry ({report.staleConsumers.length}) — threshold:{" "}
            {report.staleThresholdDays ?? 14}d
          </div>
          <div className="flex flex-wrap gap-2">
            {report.staleConsumers.map((s) => (
              <span
                key={`${s.consumerService}:${s.producerService}:${s.endpoint}`}
                className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-amber-200 bg-white px-2.5 py-1 text-xs text-amber-900"
              >
                <span className="font-mono font-semibold">{s.consumerService}</span>
                <span className="text-slate-400">→</span>
                <span className="break-all font-mono text-slate-600">{s.endpoint}</span>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                  {s.daysSinceLastReport}d stale
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Runtime Schema Drift Events */}
      {drifts.length > 0 && (
        <div className="cg-card mb-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/60 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-900">
              <AlertTriangle size={14} className="shrink-0 text-rose-600" />
              Production Runtime Schema Drift ({drifts.length})
            </div>
            <span className="font-mono text-[11px] text-rose-700">{environment}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {drifts.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs sm:px-5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 uppercase">
                      {d.kind.replace(/_/g, " ")}
                    </span>
                    <code className="break-all font-semibold text-slate-900">{d.path}</code>
                    <span className="text-slate-500">
                      on <span className="font-mono text-slate-800">{d.producerService}</span>{" "}
                      <code className="break-all text-slate-600">{d.endpoint}</code>
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Reported by <span className="font-mono text-slate-700">{d.consumerService}</span>
                    {d.expected && d.actual ? ` · expected ${d.expected}, got ${d.actual}` : ""}
                    {` · ${d.occurrences}×`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissDrift(d.id)}
                  className="cg-btn-ghost shrink-0 px-2 py-1 text-xs text-slate-500 hover:text-rose-600"
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Deprecation & Consumer Migration Tracker */}
      {deprecations && deprecations.fields.length > 0 && (
        <div className="cg-card mb-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Clock size={14} className="text-amber-600" />
              <span className="text-xs font-semibold text-slate-900">
                Deprecation & Migration Tracker ({deprecations.summary.totalDeprecated})
              </span>
              {deprecations.summary.readyToRemoveCount > 0 && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                  {deprecations.summary.readyToRemoveCount} ready to remove
                </span>
              )}
              {deprecations.summary.overdueCount > 0 && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">
                  {deprecations.summary.overdueCount} overdue
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={sendingReminders}
              onClick={handleSendSunsetReminders}
              className="cg-btn-secondary px-2.5 py-1 text-xs"
            >
              <Bell size={12} />
              {sendingReminders ? "Sending..." : "Send Sunset Reminders"}
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {deprecations.fields.map((dep) => {
              const progressPct =
                dep.totalEndpointConsumers > 0
                  ? Math.round((dep.migratedCount / dep.totalEndpointConsumers) * 100)
                  : 100;
              const statusLabel =
                dep.status === "ready_to_remove"
                  ? "Ready to remove"
                  : dep.status === "overdue"
                    ? "Overdue"
                    : "In migration";
              const statusStyle =
                dep.status === "ready_to_remove"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : dep.status === "overdue"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-800";

              return (
                <div
                  key={`${dep.service}:${dep.endpoint}:${dep.path}`}
                  className="flex flex-col gap-2.5 px-4 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusStyle}`}
                      >
                        {statusLabel}
                      </span>
                      <code className="break-all font-semibold text-slate-900">{dep.path}</code>
                      {dep.replacementField && (
                        <span className="inline-flex items-center gap-1 break-all font-mono text-[11px] text-indigo-700">
                          <ArrowRight size={11} className="shrink-0" />
                          {dep.replacementField}
                        </span>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="break-all font-mono text-slate-600">
                        {dep.service} ({dep.endpoint})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {dep.readyToRemove ? (
                        <span className="font-medium text-emerald-700">
                          0 active consumers — ready to remove
                        </span>
                      ) : (
                        <span>
                          {dep.migratedCount}/{dep.totalEndpointConsumers} consumers migrated —
                          waiting on{" "}
                          {dep.remainingConsumers.map((c, idx) => (
                            <React.Fragment key={c}>
                              {idx > 0 ? ", " : ""}
                              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">
                                {c}
                              </code>
                            </React.Fragment>
                          ))}
                        </span>
                      )}
                      {dep.sunsetDate && (
                        <>
                          <span>·</span>
                          <span
                            className={
                              dep.status === "overdue" ? "font-medium text-rose-600" : ""
                            }
                          >
                            Sunset {dep.sunsetDate}
                            {dep.daysUntilSunset !== null
                              ? dep.daysUntilSunset < 0
                                ? ` (${Math.abs(dep.daysUntilSunset)}d overdue)`
                                : dep.daysUntilSunset === 0
                                  ? " (today)"
                                  : ` (${dep.daysUntilSunset}d left)`
                              : ""}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex w-full shrink-0 items-center gap-2 sm:w-36">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${
                          dep.readyToRemove ? "bg-emerald-500" : "bg-indigo-500"
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-[11px] font-medium text-slate-600">
                      {progressPct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Endpoints list */}
      {visibleEndpoints.length === 0 ? (
        <div className="cg-card px-6 py-14 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Sparkles size={22} />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            {unusedOnly ? "No unused fields found" : "No contracts analyzed yet"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {unusedOnly
              ? "Every field in your contracts has at least one active consumer."
              : "Publish or import a contract to analyze field usage and generate TypeScript or Zod types."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleEndpoints.map((ep) => {
            const fields = unusedOnly ? ep.fields.filter((f) => f.safeToRemove) : ep.fields;
            return (
              <div key={`${ep.service}:${ep.endpoint}`} className="cg-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5 sm:py-3.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {ep.service}
                    </span>
                    <span className="text-slate-300">/</span>
                    <span className="break-all rounded bg-white px-2 py-0.5 font-mono text-xs text-slate-700 ring-1 ring-slate-200">
                      {ep.endpoint}
                    </span>
                    <span className="rounded-full bg-slate-200/70 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                      v{ep.version}
                    </span>
                    {ep.unusedCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                        <Trash2 size={11} />
                        {ep.unusedCount} unused
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onSimulateEndpoint && (
                      <button
                        type="button"
                        onClick={() => onSimulateEndpoint(ep.service, ep.endpoint)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        <Share2 size={13} />
                        Simulate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openExport(ep.service, ep.endpoint, "typescript")}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Code2 size={13} />
                      Export TS / Zod
                    </button>
                  </div>
                </div>

                {/* Mobile Field Cards */}
                <div className="divide-y divide-slate-100 sm:hidden">
                  {fields.map((f) => (
                    <div key={f.path} className="space-y-1.5 px-4 py-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-all font-mono font-medium text-slate-800">
                          {f.path}
                        </span>
                        {f.safeToRemove ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <Trash2 size={11} />
                            Safe to remove
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                            <CheckCircle2 size={11} />
                            In use
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {f.type}
                        {f.nullable ? " | null" : ""}
                      </div>
                      {f.activeConsumers.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {f.activeConsumers.map((c) => (
                            <span
                              key={c}
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="px-5 py-2.5 font-medium">Field Path</th>
                        <th className="px-4 py-2.5 font-medium">Type</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-5 py-2.5 font-medium">Active Consumers</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fields.map((f) => (
                        <tr key={f.path} className="hover:bg-slate-50/50">
                          <td className="px-5 py-2.5 font-mono font-medium text-slate-800">
                            {f.path}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-500">
                            {f.type}
                            {f.nullable ? " | null" : ""}
                          </td>
                          <td className="px-4 py-2.5">
                            {f.safeToRemove ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                <Trash2 size={11} />
                                Safe to remove
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                <CheckCircle2 size={11} />
                                In use
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2.5">
                            {f.activeConsumers.length === 0 ? (
                              <span className="text-slate-400">None</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {f.activeConsumers.map((c) => (
                                  <span
                                    key={c}
                                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                                  >
                                    {c}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>

      {/* Import OpenAPI / JSON Schema Modal */}
      {showImport && (
        <div
          className="cg-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowImport(false);
          }}
        >
          <div className="cg-modal-panel max-w-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                  <FileJson size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900">
                    Import OpenAPI, JSON Schema, or HAR Traffic
                  </h3>
                  <p className="text-xs text-slate-500">
                    Convert specs or browser/E2E HAR captures into published contracts automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleImport} className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="grid w-full grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setImportFormat("openapi")}
                    className={`rounded-md px-2 py-1.5 font-medium sm:px-3 ${
                      importFormat === "openapi"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    OpenAPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportFormat("json_schema")}
                    className={`rounded-md px-2 py-1.5 font-medium sm:px-3 ${
                      importFormat === "json_schema"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    JSON Schema
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportFormat("har")}
                    className={`rounded-md px-2 py-1.5 font-medium sm:px-3 ${
                      importFormat === "har"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    HAR Traffic
                  </button>
                </div>

                {importFormat === "openapi" && (
                  <button
                    type="button"
                    onClick={() => setImportSpec(SAMPLE_OPENAPI)}
                    className="self-start text-xs font-medium text-indigo-600 hover:text-indigo-700 sm:self-auto"
                  >
                    Load sample OpenAPI
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Service Name {importFormat === "json_schema" ? "*" : "(optional override)"}
                  </label>
                  <input
                    type="text"
                    required={importFormat === "json_schema"}
                    value={importService}
                    onChange={(e) => setImportService(e.target.value)}
                    placeholder="billing-service"
                    className="cg-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Version</label>
                  <input
                    type="text"
                    value={importVersion}
                    onChange={(e) => setImportVersion(e.target.value)}
                    placeholder="1.0.0"
                    className="cg-input font-mono text-xs"
                  />
                </div>
              </div>

              {importFormat === "json_schema" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Endpoint *
                    </label>
                    <input
                      type="text"
                      required
                      value={importEndpoint}
                      onChange={(e) => setImportEndpoint(e.target.value)}
                      placeholder="GET /invoices/:id"
                      className="cg-input font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Interaction Type
                    </label>
                    <select
                      value={importInteraction}
                      onChange={(e) => setImportInteraction(e.target.value)}
                      className="cg-input text-xs"
                    >
                      <option value="http_response">http_response</option>
                      <option value="http_request">http_request</option>
                      <option value="event">event</option>
                    </select>
                  </div>
                </div>
              )}

              {importFormat === "har" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Consumer Service (optional — records traffic as consumer usage)
                  </label>
                  <input
                    type="text"
                    value={importConsumerService}
                    onChange={(e) => setImportConsumerService(e.target.value)}
                    placeholder="e.g. web-frontend or mobile-app"
                    className="cg-input font-mono text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {importFormat === "openapi"
                    ? "OpenAPI JSON *"
                    : importFormat === "har"
                      ? "HAR 1.2 JSON *"
                      : "JSON Schema *"}
                </label>
                <textarea
                  required
                  rows={10}
                  value={importSpec}
                  onChange={(e) => setImportSpec(e.target.value)}
                  placeholder='{"openapi": "3.0.3", "paths": { ... }}'
                  className="cg-input font-mono text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="cg-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={importing} className="cg-btn-primary">
                  <Upload size={14} />
                  {importing ? "Importing..." : "Import & Publish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Export TypeScript / Zod Modal */}
      {exportModal && (
        <div
          className="cg-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportModal(null);
          }}
        >
          <div className="cg-modal-panel max-w-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900">
                  Export Consumer Types
                </h3>
                <p className="break-all font-mono text-xs text-slate-500">
                  {exportModal.service} · {exportModal.endpoint}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModal(null)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex items-center justify-between">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => openExport(exportModal.service, exportModal.endpoint, "typescript")}
                    className={`rounded-md px-3 py-1 font-medium ${
                      exportFormat === "typescript"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    TypeScript
                  </button>
                  <button
                    type="button"
                    onClick={() => openExport(exportModal.service, exportModal.endpoint, "zod")}
                    className={`rounded-md px-3 py-1 font-medium ${
                      exportFormat === "zod"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600"
                    }`}
                  >
                    Zod
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCode}
                  disabled={exportLoading}
                  className="cg-btn-secondary py-1.5 text-xs"
                >
                  {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>

              <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-xs text-slate-100">
                {exportLoading ? "Generating..." : exportCode}
              </pre>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
