import React, { useMemo } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Plus,
  Send,
  Server,
  Share2,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import type { CheckItem, ServiceItem } from "./types.ts";

interface OverviewTabProps {
  services: ServiceItem[];
  checks: CheckItem[];
  loading: boolean;
  onOpenService: (serviceName: string) => void;
  onOpenCheck: (checkId: string) => void;
  onOpenTab: (tab: "services" | "checks" | "insights" | "graph") => void;
  onAddService: () => void;
  onPublishContract: () => void;
  onRunCheck: () => void;
}

export default function OverviewTab({
  services,
  checks,
  loading,
  onOpenService,
  onOpenCheck,
  onOpenTab,
  onAddService,
  onPublishContract,
  onRunCheck,
}: OverviewTabProps) {
  const stats = useMemo(() => {
    const totalContracts = services.reduce(
      (sum, s) => sum + (s.contract_count ?? s.contractCount ?? 0),
      0
    );
    const totalConsumers = services.reduce(
      (sum, s) => sum + (s.consumer_count ?? s.consumerCount ?? 0),
      0
    );
    const failedChecks = checks.filter((c) => c.verdict === "fail").length;
    const passedChecks = checks.length - failedChecks;
    const passRate = checks.length > 0 ? Math.round((passedChecks / checks.length) * 100) : null;
    return {
      totalContracts,
      totalConsumers,
      failedChecks,
      passedChecks,
      passRate,
    };
  }, [services, checks]);

  const recentChecks = checks.slice(0, 6);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            Workspace contract health, recent checks, and active services.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button type="button" onClick={onAddService} className="cg-btn-primary">
            <Plus size={14} />
            Add Service
          </button>
          <button type="button" onClick={onPublishContract} className="cg-btn-secondary">
            <Send size={13} />
            Publish Contract
          </button>
          <button
            type="button"
            onClick={onRunCheck}
            className="cg-btn-accent col-span-2 sm:col-span-1"
          >
            <Zap size={13} />
            Run Check
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onOpenTab("services")}
          className="cg-card cg-card-hover p-3.5 text-left sm:p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Services</span>
            <Server size={14} className="shrink-0 text-slate-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900">
            {loading ? "—" : services.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.totalContracts} published contract(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab("graph")}
          className="cg-card cg-card-hover p-3.5 text-left sm:p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Consumer Links</span>
            <Users size={14} className="shrink-0 text-slate-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900">
            {loading ? "—" : stats.totalConsumers}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Active tracked dependencies</div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab("checks")}
          className="cg-card cg-card-hover p-3.5 text-left sm:p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Check Pass Rate</span>
            <Activity size={14} className="shrink-0 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700">
            {stats.passRate !== null ? `${stats.passRate}%` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.passedChecks} passed of {checks.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTab("checks")}
          className="cg-card cg-card-hover p-3.5 text-left sm:p-4"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Breaking Checks</span>
            <XCircle size={14} className="shrink-0 text-rose-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-rose-700">
            {loading ? "—" : stats.failedChecks}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Recent checks blocked</div>
        </button>
      </div>

      {/* Main 2-column Activity & Services Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Recent Checks */}
        <div className="cg-card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Checks</h2>
            <button
              type="button"
              onClick={() => onOpenTab("checks")}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View all
              <ArrowRight size={12} />
            </button>
          </div>

          {recentChecks.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 sm:px-5">
              No checks recorded yet. Run a check to verify schema compatibility.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentChecks.map((chk) => {
                const isFail = chk.verdict === "fail";
                const breakingCount = (chk.diff_result?.changes || []).filter(
                  (c) => c.severity === "breaking"
                ).length;
                return (
                  <button
                    key={chk.id}
                    type="button"
                    onClick={() => onOpenCheck(chk.id)}
                    className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5"
                  >
                    <div className="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          isFail
                            ? "border border-rose-200 bg-rose-50 text-rose-700"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {isFail ? <XCircle size={11} /> : <CheckCircle2 size={11} />}
                        {chk.verdict.toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {chk.service_name || chk.service_id}{" "}
                          <code className="font-normal text-slate-500">{chk.endpoint}</code>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                          {chk.from_version || "none"} → {chk.to_version}
                          {chk.triggered_by ? ` · ${chk.triggered_by}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-2">
                      {breakingCount > 0 && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                          {breakingCount} breaking
                        </span>
                      )}
                      <ArrowRight size={13} className="text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Services Quick List */}
        <div className="cg-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5 sm:py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Services</h2>
            <button
              type="button"
              onClick={() => onOpenTab("graph")}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              <Share2 size={12} />
              Graph
            </button>
          </div>

          {services.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 sm:px-5">
              No services registered yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {services.slice(0, 8).map((svc) => {
                const ownerTeam = svc.ownerTeam ?? svc.owner_team;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => onOpenService(svc.name)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50 sm:px-5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-slate-900">
                        {svc.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        {ownerTeam && (
                          <span className="text-indigo-600">{ownerTeam}</span>
                        )}
                        <span>{svc.contract_count ?? 0} contracts</span>
                        <span>·</span>
                        <span>{svc.consumer_count ?? 0} consumers</span>
                      </div>
                    </div>
                    <ArrowRight size={13} className="shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
