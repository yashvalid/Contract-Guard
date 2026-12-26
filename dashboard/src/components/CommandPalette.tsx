import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  FileCode,
  GitBranch,
  Key,
  LayoutDashboard,
  Plus,
  Search,
  Send,
  Server,
  Share2,
  Sparkles,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CheckItem, ServiceItem } from "../types.ts";
import type { DashboardRoute } from "../lib/router.ts";

interface CommandItem {
  id: string;
  group: "Views" | "Actions" | "Services" | "Recent Checks";
  label: string;
  hint?: string;
  badge?: string;
  badgeTone?: "pass" | "fail";
  icon: LucideIcon;
  keywords: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  services: ServiceItem[];
  checks: CheckItem[];
  onNavigate: (route: DashboardRoute) => void;
  onAddService: () => void;
  onPublishContract: () => void;
  onAddConsumer: () => void;
  onRunCheck: () => void;
  onImportGitHub: () => void;
  onCopyApiKey: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  services,
  checks,
  onNavigate,
  onAddService,
  onPublishContract,
  onAddConsumer,
  onRunCheck,
  onImportGitHub,
  onCopyApiKey,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const viewItems: CommandItem[] = [
      {
        id: "view-overview",
        group: "Views",
        label: "Overview",
        hint: "/overview",
        icon: LayoutDashboard,
        keywords: "overview home health dashboard",
        onSelect: closeAnd(() => onNavigate({ tab: "overview" })),
      },
      {
        id: "view-services",
        group: "Views",
        label: "Services",
        hint: "/services",
        icon: Server,
        keywords: "services microservices catalog",
        onSelect: closeAnd(() => onNavigate({ tab: "services" })),
      },
      {
        id: "view-contracts",
        group: "Views",
        label: "Contracts",
        hint: "/contracts",
        icon: FileCode,
        keywords: "contracts schemas versions diff mock",
        onSelect: closeAnd(() => onNavigate({ tab: "contracts" })),
      },
      {
        id: "view-checks",
        group: "Views",
        label: "Checks",
        hint: "/checks",
        icon: Activity,
        keywords: "checks ci breaking diffs history",
        onSelect: closeAnd(() => onNavigate({ tab: "checks" })),
      },
      {
        id: "view-insights",
        group: "Views",
        label: "Insights & Schema",
        hint: "/insights",
        icon: Sparkles,
        keywords: "insights dead unused fields openapi zod typescript",
        onSelect: closeAnd(() => onNavigate({ tab: "insights" })),
      },
      {
        id: "view-graph",
        group: "Views",
        label: "Graph & Simulator",
        hint: "/graph",
        icon: Share2,
        keywords: "graph topology dependency blast radius simulator what-if",
        onSelect: closeAnd(() => onNavigate({ tab: "graph" })),
      },
    ];

    const actionItems: CommandItem[] = [
      {
        id: "action-service",
        group: "Actions",
        label: "Add Service",
        hint: "Register service & team ownership",
        icon: Plus,
        keywords: "add register service team owner webhook",
        onSelect: closeAnd(onAddService),
      },
      {
        id: "action-publish",
        group: "Actions",
        label: "Publish Contract",
        hint: "Save new schema version",
        icon: Send,
        keywords: "publish contract version schema",
        onSelect: closeAnd(onPublishContract),
      },
      {
        id: "action-consumer",
        group: "Actions",
        label: "Add Consumer Usage",
        hint: "Record fields read by consumer",
        icon: Users,
        keywords: "add consumer dependency usage",
        onSelect: closeAnd(onAddConsumer),
      },
      {
        id: "action-check",
        group: "Actions",
        label: "Run Schema Check",
        hint: "Evaluate breaking changes",
        icon: Zap,
        keywords: "run check diff ci",
        onSelect: closeAnd(onRunCheck),
      },
      {
        id: "action-github",
        group: "Actions",
        label: "Import from GitHub",
        hint: "Scan repository OpenAPI specs",
        icon: GitBranch,
        keywords: "github import scan repository openapi",
        onSelect: closeAnd(onImportGitHub),
      },
      {
        id: "action-key",
        group: "Actions",
        label: "Copy API Key",
        hint: "Copy workspace key to clipboard",
        icon: Key,
        keywords: "copy api key token secret",
        onSelect: closeAnd(onCopyApiKey),
      },
    ];

    const serviceItems: CommandItem[] = services.map((svc) => {
      const ownerTeam = svc.ownerTeam ?? svc.owner_team;
      return {
        id: `svc-${svc.id}`,
        group: "Services",
        label: svc.name,
        hint: ownerTeam || `${svc.contract_count ?? 0} contracts`,
        icon: Server,
        keywords: `${svc.name} ${ownerTeam || ""} ${svc.slackChannel ?? svc.slack_channel ?? ""}`,
        onSelect: closeAnd(() => onNavigate({ tab: "contracts", service: svc.name })),
      };
    });

    const checkItems: CommandItem[] = checks.slice(0, 10).map((chk) => ({
      id: `chk-${chk.id}`,
      group: "Recent Checks",
      label: `${chk.service_name || chk.service_id} · ${chk.endpoint}`,
      hint: `${chk.from_version || "none"} → ${chk.to_version}`,
      badge: chk.verdict.toUpperCase(),
      badgeTone: chk.verdict,
      icon: Activity,
      keywords: `${chk.service_name || ""} ${chk.endpoint} ${chk.verdict} ${chk.triggered_by || ""}`,
      onSelect: closeAnd(() => onNavigate({ tab: "checks", checkId: chk.id })),
    }));

    return [...viewItems, ...actionItems, ...serviceItems, ...checkItems];
  }, [
    services,
    checks,
    onClose,
    onNavigate,
    onAddService,
    onPublishContract,
    onAddConsumer,
    onRunCheck,
    onImportGitHub,
    onCopyApiKey,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="cg-modal-backdrop items-start pt-[8vh] sm:pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cg-modal-panel max-w-xl overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-3 sm:px-4">
          <Search size={16} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a service, check, view, or action..."
            className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline-block">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:hidden"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[65dvh] overflow-y-auto p-2 sm:max-h-96">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              No matching views, services, or checks.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? "bg-indigo-50 text-indigo-900"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        size={14}
                        className={isSelected ? "shrink-0 text-indigo-600" : "shrink-0 text-slate-400"}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.badge && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            item.badgeTone === "fail"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {item.hint && (
                        <span className="hidden max-w-[180px] truncate font-mono text-[11px] text-slate-400 sm:inline">
                          {item.hint}
                        </span>
                      )}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
