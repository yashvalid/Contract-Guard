import React, { useState, useEffect, useMemo } from "react";
import {
  Share2,
  Play,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import type {
  ContractItem,
  DiffChange,
  FieldType,
  SchemaField,
  ServiceItem,
  ToastType,
} from "./types.ts";

const FIELD_TYPES: FieldType[] = ["string", "number", "boolean", "object", "array", "null"];

interface GraphNode {
  id: string;
  repoUrl?: string | null;
  ownerTeam?: string | null;
  contactEmail?: string | null;
  slackChannel?: string | null;
  contractCount?: number;
}

interface GraphEdge {
  source: string;
  target: string;
  endpoint: string;
  interactionType?: string;
  fieldsUsed?: string[];
  lastReportedAt?: string;
}

interface SimFieldItem {
  path: string;
  type: FieldType;
  required: boolean;
}

interface SimResult {
  verdict: "pass" | "fail";
  changes?: DiffChange[];
  migrationSteps?: string[];
  impactedServices?: {
    name: string;
    repoUrl?: string | null;
    ownerTeam?: string | null;
    contactEmail?: string | null;
    slackChannel?: string | null;
  }[];
}

interface GraphSimulatorTabProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
  services: ServiceItem[];
  showToast: (message: string, type?: ToastType) => void;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function applyEditsToFields(
  fields: SchemaField[],
  removedSet: Set<string>,
  typeOverrides: Record<string, FieldType>,
  parentPath = ""
): SchemaField[] {
  const result: SchemaField[] = [];
  for (const field of fields || []) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name;
    if (removedSet.has(path)) continue;

    const next: SchemaField = {
      ...field,
      type: typeOverrides[path] || field.type,
    };

    if (next.type === "object" && Array.isArray(field.children)) {
      next.children = applyEditsToFields(field.children, removedSet, typeOverrides, path);
    } else if (next.type !== "object") {
      delete next.children;
    }

    result.push(next);
  }
  return result;
}

function flattenForSimulator(fields: SchemaField[], parentPath = ""): SimFieldItem[] {
  const list: SimFieldItem[] = [];
  for (const field of fields || []) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name;
    list.push({ path, type: field.type, required: field.required });
    if (field.type === "object" && Array.isArray(field.children)) {
      list.push(...flattenForSimulator(field.children, path));
    }
  }
  return list;
}

export default function GraphSimulatorTab({
  apiFetch,
  services,
  showToast,
}: GraphSimulatorTabProps) {
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({
    nodes: [],
    edges: [],
  });
  const [loadingGraph, setLoadingGraph] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  // What-If Simulator state
  const [simService, setSimService] = useState("");
  const [serviceContracts, setServiceContracts] = useState<ContractItem[]>([]);
  const [simEndpoint, setSimEndpoint] = useState("");
  const [removedPaths, setRemovedPaths] = useState<Set<string>>(new Set());
  const [typeOverrides, setTypeOverrides] = useState<Record<string, FieldType>>({});
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simulating, setSimulating] = useState(false);

  async function fetchGraph() {
    setLoadingGraph(true);
    try {
      const res = await apiFetch("/api/services/export-graph");
      if (!res.ok) throw new Error("Failed to load service graph");
      const data = (await res.json()) as { nodes: GraphNode[]; edges: GraphEdge[] };
      setGraph(data);
      setSelectedNode((prev) => prev || data.nodes?.[0]?.id || null);
    } catch (err) {
      showToast(errorMessage(err), "danger");
    } finally {
      setLoadingGraph(false);
    }
  }

  useEffect(() => {
    fetchGraph();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!simService && services.length > 0) {
      setSimService(services[0].name);
    }
  }, [services, simService]);

  useEffect(() => {
    if (!simService) return;
    let cancelled = false;
    async function loadContracts() {
      try {
        const res = await apiFetch(`/api/services/${encodeURIComponent(simService)}/contracts`);
        if (!res.ok) return;
        const rows = (await res.json()) as ContractItem[];
        if (cancelled) return;
        // Deduplicate to latest contract per endpoint
        const latestByEndpoint: ContractItem[] = [];
        const seen = new Set<string>();
        for (const r of rows) {
          if (!seen.has(r.endpoint)) {
            seen.add(r.endpoint);
            latestByEndpoint.push(r);
          }
        }
        setServiceContracts(latestByEndpoint);
        setSimEndpoint(latestByEndpoint[0]?.endpoint || "");
        setRemovedPaths(new Set());
        setTypeOverrides({});
        setSimResult(null);
      } catch {
        // ignore transient error
      }
    }
    loadContracts();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simService]);

  const activeContract = useMemo(
    () => serviceContracts.find((c) => c.endpoint === simEndpoint) || null,
    [serviceContracts, simEndpoint]
  );

  const simFields = useMemo(
    () => flattenForSimulator(activeContract?.schema?.fields || []),
    [activeContract]
  );

  // Circular layout for SVG graph
  const layout = useMemo(() => {
    const nodes = graph.nodes || [];
    const width = 640;
    const height = 340;
    const cx = width / 2;
    const cy = height / 2;
    const r = nodes.length <= 1 ? 0 : Math.min(180, 95 + nodes.length * 14);
    const positions: Record<string, { x: number; y: number }> = {};

    nodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(nodes.length, 1) - Math.PI / 2;
      positions[n.id] = {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    });

    return { width, height, positions };
  }, [graph.nodes]);

  const downstreamEdges = useMemo(
    () => (graph.edges || []).filter((e) => e.target === selectedNode),
    [graph.edges, selectedNode]
  );

  const upstreamEdges = useMemo(
    () => (graph.edges || []).filter((e) => e.source === selectedNode),
    [graph.edges, selectedNode]
  );

  const selectedNodeInfo = useMemo(
    () => (graph.nodes || []).find((n) => n.id === selectedNode) || null,
    [graph.nodes, selectedNode]
  );

  function toggleRemoveField(path: string) {
    setRemovedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    setSimResult(null);
  }

  function changeFieldType(path: string, originalType: FieldType, newType: FieldType) {
    setTypeOverrides((prev) => {
      const next = { ...prev };
      if (newType === originalType) delete next[path];
      else next[path] = newType;
      return next;
    });
    setSimResult(null);
  }

  async function runSimulation() {
    if (!activeContract) return;
    setSimulating(true);
    try {
      const mutatedFields = applyEditsToFields(
        activeContract.schema?.fields || [],
        removedPaths,
        typeOverrides
      );
      const res = await apiFetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: simService,
          endpoint: simEndpoint,
          interactionType: activeContract.interaction_type || activeContract.schema?.interactionType,
          newVersion: `${activeContract.version}-whatif`,
          fields: mutatedFields,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Simulation failed");
      setSimResult(data as SimResult);
    } catch (err) {
      showToast(errorMessage(err), "danger");
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Dependency Graph & What-If Simulator
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Click any service to inspect its blast radius, or simulate schema edits before opening a PR.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchGraph}
          disabled={loadingGraph}
          className="cg-btn-secondary self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loadingGraph ? "animate-spin" : ""} />
          Refresh Graph
        </button>
      </div>

      {/* Dependency Graph + Node Inspector */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="cg-card flex flex-col p-4 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Share2 size={14} className="text-indigo-600" />
              Service Dependency Topology (consumer → producer)
            </span>
            <span>
              {graph.nodes.length} services · {graph.edges.length} links
            </span>
          </div>

          {graph.nodes.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Register services and consumer usage to visualize dependencies.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="h-80 w-full rounded-lg bg-slate-50/70 ring-1 ring-slate-100"
            >
              <defs>
                <marker
                  id="arrow-default"
                  viewBox="0 0 10 10"
                  refX="24"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
                </marker>
                <marker
                  id="arrow-active"
                  viewBox="0 0 10 10"
                  refX="24"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f46e5" />
                </marker>
              </defs>

              {graph.edges.map((edge, idx) => {
                const from = layout.positions[edge.source];
                const to = layout.positions[edge.target];
                if (!from || !to) return null;
                const isHighlighted =
                  selectedNode && (edge.source === selectedNode || edge.target === selectedNode);
                return (
                  <line
                    key={`${edge.source}-${edge.target}-${edge.endpoint}-${idx}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={isHighlighted ? "#4f46e5" : "#cbd5e1"}
                    strokeWidth={isHighlighted ? 2.2 : 1.4}
                    markerEnd={isHighlighted ? "url(#arrow-active)" : "url(#arrow-default)"}
                  />
                );
              })}

              {graph.nodes.map((node) => {
                const pos = layout.positions[node.id];
                if (!pos) return null;
                const isSelected = selectedNode === node.id;
                const isImpacted =
                  selectedNode &&
                  downstreamEdges.some((e) => e.source === node.id);

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => {
                      setSelectedNode(node.id);
                      setSimService(node.id);
                    }}
                    className="cursor-pointer"
                  >
                    <circle
                      r={isSelected ? 22 : 18}
                      fill={isSelected ? "#4f46e5" : isImpacted ? "#fef2f2" : "#ffffff"}
                      stroke={isSelected ? "#312e81" : isImpacted ? "#ef4444" : "#94a3b8"}
                      strokeWidth={isSelected || isImpacted ? 2.5 : 1.5}
                    />
                    <text
                      textAnchor="middle"
                      dy="4"
                      fontSize="10"
                      fontWeight="600"
                      fill={isSelected ? "#ffffff" : "#334155"}
                    >
                      {node.contractCount || 0}
                    </text>
                    <text
                      textAnchor="middle"
                      dy="34"
                      fontSize="11"
                      fontWeight={isSelected ? "700" : "500"}
                      fill="#1e293b"
                    >
                      {node.id}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Selected Node Blast Radius Panel */}
        <div className="cg-card flex flex-col justify-between p-5">
          {selectedNodeInfo ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-mono text-sm font-semibold text-slate-900">
                    {selectedNodeInfo.id}
                  </h2>
                  {selectedNodeInfo.repoUrl && (
                    <a
                      href={selectedNodeInfo.repoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                    >
                      Repo <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedNodeInfo.contractCount || 0} published endpoint(s)
                </p>
                {(selectedNodeInfo.ownerTeam ||
                  selectedNodeInfo.slackChannel ||
                  selectedNodeInfo.contactEmail) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {selectedNodeInfo.ownerTeam && (
                      <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200">
                        {selectedNodeInfo.ownerTeam}
                      </span>
                    )}
                    {selectedNodeInfo.slackChannel && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-600">
                        {selectedNodeInfo.slackChannel}
                      </span>
                    )}
                    {selectedNodeInfo.contactEmail && (
                      <span className="text-slate-500">{selectedNodeInfo.contactEmail}</span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Downstream Blast Radius ({downstreamEdges.length})
                </div>
                {downstreamEdges.length === 0 ? (
                  <p className="text-xs text-slate-400">No recorded downstream consumers.</p>
                ) : (
                  <div className="space-y-2">
                    {downstreamEdges.map((e, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-rose-100 bg-rose-50/50 p-2.5 text-xs"
                      >
                        <div className="font-mono font-semibold text-rose-900">{e.source}</div>
                        <div className="font-mono text-[11px] text-slate-600">{e.endpoint}</div>
                        {e.fieldsUsed && e.fieldsUsed.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {e.fieldsUsed.map((f) => (
                              <span
                                key={f}
                                className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 ring-1 ring-rose-200"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Calls Upstream ({upstreamEdges.length})
                </div>
                {upstreamEdges.length === 0 ? (
                  <p className="text-xs text-slate-400">Does not consume other services.</p>
                ) : (
                  <div className="space-y-1.5">
                    {upstreamEdges.map((e, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700"
                      >
                        {e.target} <span className="text-slate-400">· {e.endpoint}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Select a service node to inspect dependencies.</p>
          )}
        </div>
      </div>

      {/* What-If Blast Radius Simulator */}
      <div className="cg-card p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              What-If Blast-Radius Simulator
            </h2>
            <p className="text-xs text-slate-500">
              Dry-run field removals or type changes — does not record CI checks or trigger Slack alerts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={simService}
              onChange={(e) => setSimService(e.target.value)}
              className="cg-input w-auto py-1.5 font-mono text-xs"
            >
              {services.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={simEndpoint}
              onChange={(e) => {
                setSimEndpoint(e.target.value);
                setRemovedPaths(new Set());
                setTypeOverrides({});
                setSimResult(null);
              }}
              className="cg-input w-auto py-1.5 font-mono text-xs"
              disabled={serviceContracts.length === 0}
            >
              {serviceContracts.length === 0 ? (
                <option value="">No contracts</option>
              ) : (
                serviceContracts.map((c) => (
                  <option key={c.endpoint} value={c.endpoint}>
                    {c.endpoint} (v{c.version})
                  </option>
                ))
              )}
            </select>

            <button
              type="button"
              onClick={() => {
                setRemovedPaths(new Set());
                setTypeOverrides({});
                setSimResult(null);
              }}
              className="cg-btn-secondary py-1.5 text-xs"
            >
              <RotateCcw size={13} />
              Reset
            </button>

            <button
              type="button"
              onClick={runSimulation}
              disabled={!activeContract || simulating}
              className="cg-btn-primary py-1.5 text-xs"
            >
              <Play size={13} />
              {simulating ? "Simulating..." : "Simulate Impact"}
            </button>
          </div>
        </div>

        {simFields.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Select a service with a published contract to simulate schema changes.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <th className="px-3 py-2 font-medium">Field</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {simFields.map((f) => {
                    const isRemoved = removedPaths.has(f.path);
                    const currentType = typeOverrides[f.path] || f.type;
                    return (
                      <tr key={f.path} className={isRemoved ? "bg-rose-50/40" : ""}>
                        <td
                          className={`px-3 py-2 font-mono ${
                            isRemoved ? "text-rose-600 line-through" : "text-slate-800"
                          }`}
                        >
                          {f.path}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            disabled={isRemoved}
                            value={currentType}
                            onChange={(e) => changeFieldType(f.path, f.type, e.target.value as FieldType)}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                          >
                            {FIELD_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => toggleRemoveField(f.path)}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              isRemoved
                                ? "bg-slate-200 text-slate-700"
                                : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                            }`}
                          >
                            {isRemoved ? "Restore" : "Remove"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Simulation Result */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              {!simResult ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Toggle removals or change types on the left, then click Simulate Impact.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        simResult.verdict === "pass"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {simResult.verdict === "pass" ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertTriangle size={14} />
                      )}
                      {simResult.verdict === "pass"
                        ? "SAFE — No consumers broken"
                        : `BREAKING — ${simResult.impactedServices?.length || 0} consumer(s) affected`}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">Dry run</span>
                  </div>

                  {simResult.impactedServices && simResult.impactedServices.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {simResult.impactedServices.map((svc) => {
                        const meta = [svc.ownerTeam, svc.slackChannel, svc.contactEmail].filter(
                          Boolean
                        );
                        return (
                          <span
                            key={svc.name}
                            className="inline-flex flex-wrap items-center gap-1 rounded-md bg-rose-50 px-2 py-1 font-mono text-xs font-medium text-rose-800 ring-1 ring-rose-200"
                          >
                            <span>{svc.name}</span>
                            {meta.length > 0 && (
                              <span className="font-sans text-[11px] font-normal text-rose-600">
                                ({meta.join(" · ")})
                              </span>
                            )}
                            {svc.repoUrl && (
                              <a
                                href={svc.repoUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-rose-600 hover:text-rose-800"
                              >
                                <ExternalLink size={11} />
                              </a>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {simResult.migrationSteps && simResult.migrationSteps.length > 0 && (
                    <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3">
                      <div className="mb-1 text-[11px] font-semibold tracking-wider text-indigo-700 uppercase">
                        Suggested Migration (Expand & Contract)
                      </div>
                      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
                        {simResult.migrationSteps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!simResult.changes || simResult.changes.length === 0 ? (
                    <p className="text-xs text-slate-500">No differences from the current contract.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {simResult.changes.map((ch, idx) => (
                        <div
                          key={idx}
                          className={`rounded-md border px-3 py-2 text-xs ${
                            ch.severity === "breaking"
                              ? "border-rose-200 bg-rose-50 text-rose-900"
                              : "border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <div className="font-mono font-semibold">{ch.path}</div>
                          <div className="mt-0.5 text-[11px]">{ch.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
