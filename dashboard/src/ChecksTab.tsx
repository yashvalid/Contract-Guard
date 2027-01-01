import React from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  GitPullRequest,
  Link2,
  SlidersHorizontal,
  XCircle,
  Zap,
} from "lucide-react";
import { buildDashboardPath } from "./lib/router";
import type { CheckItem, ServiceItem, ToastState } from "./types";

interface ChecksTabProps {
  services: ServiceItem[];
  checks: CheckItem[];
  checkStats: { total: number; passed: number; failed: number };
  checkServiceFilter: string;
  setCheckServiceFilter: (value: string) => void;
  expandedCheckId: string | null;
  setExpandedCheckId: (id: string | null) => void;
  onRunCheck: () => void;
  showToast: (message: string, type?: ToastState["type"]) => void;
}

export default function ChecksTab({
  services,
  checks,
  checkStats,
  checkServiceFilter,
  setCheckServiceFilter,
  expandedCheckId,
  setExpandedCheckId,
  onRunCheck,
  showToast,
}: ChecksTabProps) {
  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Checks</h1>
          <p className="mt-1 text-sm text-slate-500">
            Recent schema checks and any affected consumers.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <SlidersHorizontal size={14} className="shrink-0 text-slate-400" />
            <select
              value={checkServiceFilter}
              onChange={(e) => setCheckServiceFilter(e.target.value)}
              className="cg-input w-full py-2 text-xs font-medium sm:w-auto sm:min-w-[170px]"
            >
              <option value="">All Services</option>
              {services.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            data-tour="ci-check-btn"
            onClick={onRunCheck}
            className="cg-btn-accent w-full sm:w-auto"
          >
            <Zap size={14} />
            Run Check
          </button>
        </div>
      </div>

      {checks.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-2 sm:max-w-md sm:gap-3">
          <div className="cg-card px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11px] font-medium text-slate-500">Total</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900">
              {checkStats.total}
            </div>
          </div>
          <div className="cg-card px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11px] font-medium text-emerald-600">Passed</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-emerald-700">
              {checkStats.passed}
            </div>
          </div>
          <div className="cg-card px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11px] font-medium text-rose-600">Failed</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-rose-700">
              {checkStats.failed}
            </div>
          </div>
        </div>
      )}

      {checks.length === 0 ? (
        <div className="cg-card px-6 py-14 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Activity size={24} />
          </div>
          <h2 className="text-base font-semibold text-slate-900">No checks yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            Run a check to see breaking changes and which consumers are affected.
          </p>
          <div className="mt-6">
            <button type="button" onClick={onRunCheck} className="cg-btn-accent">
              <Zap size={14} />
              Run Check
            </button>
          </div>
        </div>
      ) : (
        <div className="cg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3">Verdict</th>
                  <th className="px-4 py-3">Service / Endpoint</th>
                  <th className="px-4 py-3">Version</th>
                  <th className="hidden px-4 py-3 md:table-cell">Triggered By</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Time</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {checks.map((chk) => {
                  const isFail = chk.verdict === "fail";
                  const isExpanded = expandedCheckId === chk.id;
                  return (
                    <React.Fragment key={chk.id}>
                      <tr
                        onClick={() => setExpandedCheckId(isExpanded ? null : chk.id)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? "bg-slate-50" : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                              isFail
                                ? "border border-rose-200 bg-rose-50 text-rose-700"
                                : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {isFail ? <XCircle size={12} /> : <CheckCircle2 size={12} />}
                            {chk.verdict.toUpperCase()}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm font-medium text-slate-900">
                            {chk.service_name || chk.service_id}
                          </div>
                          <div className="font-mono text-xs text-slate-500">{chk.endpoint}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-slate-400">{chk.from_version || "none"}</span>
                            <ArrowRight size={11} className="text-slate-400" />
                            <span className="font-semibold text-slate-900">{chk.to_version}</span>
                          </span>
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-slate-600 md:table-cell">
                          <div className="inline-flex items-center gap-1.5">
                            <GitPullRequest size={13} className="text-slate-400" />
                            <span>{chk.triggered_by || "CI Check"}</span>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 font-mono text-xs text-slate-500 sm:table-cell">
                          {chk.created_at ? new Date(chk.created_at).toLocaleTimeString() : ""}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                            {isExpanded ? "Hide" : "Diff"}
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && chk.diff_result?.changes && (
                        <tr>
                          <td
                            colSpan={6}
                            className="border-t border-slate-200 bg-slate-50/90 px-5 py-4"
                          >
                            <div className="mb-3 flex items-center justify-between gap-2">
                              <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                Changes
                              </div>
                              <div className="flex items-center gap-1.5">
                                {isFail && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const breaking = (chk.diff_result?.changes || []).filter(
                                        (c) => c.severity === "breaking"
                                      );
                                      const details = chk.diff_result?.affectedConsumerDetails || [];
                                      const affected = Array.from(
                                        new Set(breaking.flatMap((c) => c.affectedConsumers || []))
                                      ).map((name) => {
                                        const d = details.find((x) => x.service === name);
                                        const svc = services.find((s) => s.name === name);
                                        const meta = [
                                          d?.ownerTeam ?? svc?.ownerTeam ?? svc?.owner_team,
                                          d?.slackChannel ?? svc?.slackChannel ?? svc?.slack_channel,
                                          d?.contactEmail ?? svc?.contactEmail ?? svc?.contact_email,
                                        ].filter(Boolean);
                                        return meta.length ? `${name} (${meta.join(" · ")})` : name;
                                      });
                                      const link = `${window.location.origin}${buildDashboardPath({
                                        tab: "checks",
                                        checkId: chk.id,
                                      })}`;
                                      const lines = [
                                        `Breaking contract change on ${chk.service_name || chk.service_id} (${chk.endpoint}, ${chk.from_version || "none"} -> ${chk.to_version})`,
                                        ...(affected.length ? [`Impacted: ${affected.join(", ")}`] : []),
                                        ...breaking.map((c) => `- ${c.path}: ${c.detail}`),
                                        ...(chk.diff_result?.migrationSteps?.length
                                          ? ["Migration:", ...chk.diff_result.migrationSteps.map((s) => `- ${s}`)]
                                          : []),
                                        `Inspect diff: ${link}`,
                                      ];
                                      navigator.clipboard.writeText(lines.join("\n"));
                                      showToast("Team alert summary copied.", "success");
                                    }}
                                    className="cg-btn-ghost px-2 py-1 text-xs"
                                  >
                                    <Copy size={12} />
                                    Copy Team Ping
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const link = `${window.location.origin}${buildDashboardPath({
                                      tab: "checks",
                                      checkId: chk.id,
                                    })}`;
                                    navigator.clipboard.writeText(link);
                                    showToast("Check link copied.", "success");
                                  }}
                                  className="cg-btn-ghost px-2 py-1 text-xs"
                                >
                                  <Link2 size={12} />
                                  Copy Link
                                </button>
                              </div>
                            </div>

                            {chk.diff_result.changes.length === 0 ? (
                              <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                                <Check size={15} />
                                No breaking changes found.
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {chk.diff_result.changes.map((change, idx) => {
                                  const isBreaking = change.severity === "breaking";
                                  return (
                                    <div
                                      key={idx}
                                      className={`rounded-lg border bg-white p-3.5 ${
                                        isBreaking
                                          ? "border-rose-200 border-l-4 border-l-rose-500"
                                          : "border-slate-200 border-l-4 border-l-emerald-500"
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <span
                                            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                              isBreaking
                                                ? "bg-rose-100 text-rose-700"
                                                : "bg-emerald-100 text-emerald-700"
                                            }`}
                                          >
                                            {change.severity}
                                          </span>
                                          <code className="text-sm font-semibold text-slate-900">
                                            {change.path}
                                          </code>
                                        </div>

                                        {change.affectedConsumers &&
                                          change.affectedConsumers.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="text-xs font-medium text-slate-500">
                                                Affected:
                                              </span>
                                              {change.affectedConsumers.map((c, i) => {
                                                const detail =
                                                  chk.diff_result?.affectedConsumerDetails?.find(
                                                    (d) => d.service === c
                                                  );
                                                const svc = services.find((s) => s.name === c);
                                                const ownerTeam =
                                                  detail?.ownerTeam ??
                                                  svc?.ownerTeam ??
                                                  svc?.owner_team;
                                                const slackChannel =
                                                  detail?.slackChannel ??
                                                  svc?.slackChannel ??
                                                  svc?.slack_channel;
                                                const contactEmail =
                                                  detail?.contactEmail ??
                                                  svc?.contactEmail ??
                                                  svc?.contact_email;
                                                const meta = [
                                                  ownerTeam,
                                                  slackChannel,
                                                  contactEmail,
                                                ].filter(Boolean);
                                                return (
                                                  <span
                                                    key={i}
                                                    className="inline-flex flex-wrap items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-xs font-medium text-rose-700"
                                                  >
                                                    <span>{c}</span>
                                                    {meta.length > 0 && (
                                                      <span className="font-sans text-[11px] font-normal text-rose-600">
                                                        ({meta.join(" · ")})
                                                      </span>
                                                    )}
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          )}
                                      </div>
                                      <p className="mt-1.5 text-xs text-slate-600">
                                        {change.detail}
                                      </p>
                                    </div>
                                  );
                                })}

                                {chk.diff_result?.staleConsumers &&
                                  chk.diff_result.staleConsumers.length > 0 && (
                                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-amber-800 uppercase">
                                        <AlertTriangle size={12} />
                                        Stale Telemetry Warning
                                      </div>
                                      <ul className="list-disc space-y-1 pl-4 text-xs text-amber-900">
                                        {chk.diff_result.staleConsumers.map((s, idx) => (
                                          <li key={idx}>
                                            <span className="font-mono font-semibold">
                                              {s.consumerService}
                                            </span>{" "}
                                            last reported {s.daysSinceLastReport}d ago (threshold:{" "}
                                            {s.thresholdDays}d).
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                {chk.diff_result?.migrationSteps &&
                                  chk.diff_result.migrationSteps.length > 0 && (
                                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3.5">
                                      <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-indigo-700 uppercase">
                                        Suggested Migration (Expand & Contract)
                                      </div>
                                      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
                                        {chk.diff_result.migrationSteps.map((step, idx) => (
                                          <li key={idx}>{step}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
