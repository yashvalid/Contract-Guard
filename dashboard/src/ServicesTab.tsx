import {
  ArrowRight,
  Bell,
  ExternalLink,
  GitBranch,
  Inbox,
  Plus,
  Search,
  Server,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import type { DashboardRoute } from "./lib/router";
import type { ServiceItem } from "./types";

interface ServicesTabProps {
  services: ServiceItem[];
  filteredServices: ServiceItem[];
  loading: boolean;
  serviceSearch: string;
  setServiceSearch: (value: string) => void;
  onOpenGitHubModal: () => void;
  onOpenConsumerModal: (producer?: string) => void;
  onOpenServiceModal: (service?: ServiceItem) => void;
  onNavigate: (route: DashboardRoute) => void;
}

export default function ServicesTab({
  services,
  filteredServices,
  loading,
  serviceSearch,
  setServiceSearch,
  onOpenGitHubModal,
  onOpenConsumerModal,
  onOpenServiceModal,
  onNavigate,
}: ServicesTabProps) {
  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Services</h1>
          <p className="mt-1 text-sm text-slate-500">
            Your services, schemas, and consumer dependencies.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          {services.length > 0 && (
            <div className="relative w-full sm:w-56">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="Filter services..."
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                className="cg-input py-1.5 pl-8 text-xs"
              />
            </div>
          )}

          <button type="button" onClick={onOpenGitHubModal} className="cg-btn-secondary">
            <GitBranch size={14} />
            Import from GitHub
          </button>

          <button
            type="button"
            data-tour="consumer-usage-btn"
            onClick={() => onOpenConsumerModal()}
            className="cg-btn-secondary"
          >
            <Users size={14} />
            Add Consumer
          </button>

          <button type="button" onClick={() => onOpenServiceModal()} className="cg-btn-primary">
            <Plus size={14} />
            Add Service
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="cg-card p-5">
              <div className="cg-skeleton mb-4 h-5 w-1/2" />
              <div className="cg-skeleton mb-4 h-12 w-full" />
              <div className="cg-skeleton h-8 w-full" />
            </div>
          ))}
        </div>
      ) : services.length === 0 ? (
        <div className="cg-card px-6 py-14 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Inbox size={24} />
          </div>
          <h2 className="text-base font-semibold text-slate-900">No services yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            Add your first service to start tracking contracts and consumer dependencies.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={() => onOpenServiceModal()} className="cg-btn-primary">
              <Plus size={14} />
              Add First Service
            </button>
            <button type="button" onClick={onOpenGitHubModal} className="cg-btn-secondary">
              <GitBranch size={14} />
              Import from GitHub
            </button>
          </div>
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="cg-card px-6 py-10 text-center">
          <p className="text-sm text-slate-500">
            No services match{" "}
            <span className="font-mono font-medium text-slate-800">"{serviceSearch}"</span>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((service) => {
            const ownerTeam = service.ownerTeam ?? service.owner_team;
            const contactEmail = service.contactEmail ?? service.contact_email;
            const slackChannel = service.slackChannel ?? service.slack_channel;
            const hasWebhook = Boolean(service.slackWebhookUrl ?? service.slack_webhook_url);
            return (
              <div key={service.id} className="cg-card cg-card-hover flex flex-col p-5">
                <div className="mb-3 flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                    <Server size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {service.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onOpenServiceModal(service)}
                        title="Edit ownership & alerts"
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      >
                        <SlidersHorizontal size={13} />
                      </button>
                    </div>
                    {service.repo_url ? (
                      <a
                        href={service.repo_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-slate-500 hover:text-indigo-600"
                      >
                        <span className="truncate">
                          {service.repo_url.replace(/^https?:\/\/(www\.)?github\.com\//, "")}
                        </span>
                        <ExternalLink size={11} className="shrink-0" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">No repository linked</span>
                    )}
                  </div>
                </div>

                {(ownerTeam || slackChannel || contactEmail || hasWebhook) && (
                  <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {ownerTeam && (
                      <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                        {ownerTeam}
                      </span>
                    )}
                    {slackChannel && (
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600">
                        {slackChannel}
                      </span>
                    )}
                    {contactEmail && (
                      <span className="truncate text-slate-500">{contactEmail}</span>
                    )}
                    {hasWebhook && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                        <Bell size={10} />
                        Webhook
                      </span>
                    )}
                  </div>
                )}

                <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                  <div>
                    <div className="text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                      Contracts
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800">
                      {service.contract_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                      Consumers
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800">
                      {service.consumer_count ?? 0}
                    </div>
                  </div>
                </div>

                <div className="mt-auto grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate({ tab: "contracts", service: service.name })}
                    className="cg-btn-primary py-2 text-xs"
                  >
                    Contracts
                    <ArrowRight size={13} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenConsumerModal(service.name)}
                    className="cg-btn-secondary py-2 text-xs"
                  >
                    <Users size={13} />
                    Add Consumer
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
