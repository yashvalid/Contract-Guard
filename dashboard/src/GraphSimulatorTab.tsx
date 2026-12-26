import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Share2,
  Play,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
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
  initialService?: string;
  initialEndpoint?: string;
}

const NODE_W = 164;
const NODE_H = 54;
const COL_GAP = 86;
const ROW_GAP = 26;
const PAD = 32;

function computeLayeredDagLayout(nodes: GraphNode[], edges: GraphEdge[]) {
  const incoming = new Map<string, Set<string>>();
  const outgoing = new Map<string, Set<string>>();
  for (const n of nodes) {
    incoming.set(n.id, new Set());
    outgoing.set(n.id, new Set());
  }
  for (const e of edges) {
    if (incoming.has(e.target) && outgoing.has(e.source) && e.source !== e.target) {
      incoming.get(e.target)!.add(e.source);
      outgoing.get(e.source)!.add(e.target);
    }
  }

  // Kahn-style topological layering with cycle fallback
  const rank = new Map<string, number>();
  const inDegree = new Map<string, number>();
  for (const n of nodes) inDegree.set(n.id, incoming.get(n.id)!.size);

  const queue: string[] = [];
  for (const n of nodes) {
    if (inDegree.get(n.id) === 0) {
      rank.set(n.id, 0);
      queue.push(n.id);
    }
  }

  while (queue.length > 0) {
    const id = queue.shift()!;
    const currentRank = rank.get(id) || 0;
    for (const next of outgoing.get(id) || []) {
      rank.set(next, Math.max(rank.get(next) || 0, currentRank + 1));
      const deg = (inDegree.get(next) || 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  for (const n of nodes) {
    if (!rank.has(n.id)) rank.set(n.id, 0);
  }

  const columns = new Map<number, GraphNode[]>();
  for (const n of nodes) {
    const col = rank.get(n.id) || 0;
    const list = columns.get(col) || [];
    list.push(n);
    columns.set(col, list);
  }

  const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
  const maxRows = Math.max(1, ...sortedCols.map((c) => columns.get(c)!.length));
  const width = Math.max(
    640,
    PAD * 2 + sortedCols.length * NODE_W + Math.max(0, sortedCols.length - 1) * COL_GAP
  );
  const height = Math.max(
    320,
    PAD * 2 + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP
  );

  const positions: Record<string, { x: number; y: number }> = {};
  sortedCols.forEach((col, colIdx) => {
    const colNodes = columns.get(col)!;
    const colHeight = colNodes.length * NODE_H + Math.max(0, colNodes.length - 1) * ROW_GAP;
    const startY = (height - colHeight) / 2;
    const x = PAD + colIdx * (NODE_W + COL_GAP);
    colNodes.forEach((node, rowIdx) => {
      positions[node.id] = {
        x,
        y: startY + rowIdx * (NODE_H + ROW_GAP),
      };
    });
  });

  return { width, height, positions };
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
  initialService,
  initialEndpoint,
}: GraphSimulatorTabProps) {
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[] }>({
    nodes: [],
    edges: [],
  });
  const [loadingGraph, setLoadingGraph] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(initialService || null);
  const [nodeSearch, setNodeSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // What-If Simulator state
  const [simService, setSimService] = useState(initialService || "");
  const [serviceContracts, setServiceContracts] = useState<ContractItem[]>([]);
  const [simEndpoint, setSimEndpoint] = useState(initialEndpoint || "");
  const [removedPaths, setRemovedPaths] = useState<Set<string>>(new Set());
  const [typeOverrides, setTypeOverrides] = useState<Record<string, FieldType>>({});
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    if (initialService) {
      setSelectedNode(initialService);
      setSimService(initialService);
    }
    if (initialEndpoint) {
      setSimEndpoint(initialEndpoint);
    }
  }, [initialService, initialEndpoint]);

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
        const preferredEndpoint =
          initialEndpoint && latestByEndpoint.some((c) => c.endpoint === initialEndpoint)
            ? initialEndpoint
            : latestByEndpoint[0]?.endpoint || "";
        setSimEndpoint(preferredEndpoint);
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

  // Layered DAG layout (consumers on the left -> producers on the right)
  const layout = useMemo(
    () => computeLayeredDagLayout(graph.nodes || [], graph.edges || []),
    [graph.nodes, graph.edges]
  );

  const normalizedSearch = nodeSearch.trim().toLowerCase();

  function resetViewport() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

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
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Share2 size={14} className="text-indigo-600" />
              Service Dependency DAG (consumer → producer)
              <span className="font-normal text-slate-400">
                · {graph.nodes.length} services · {graph.edges.length} links
              </span>
            </span>

            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <div className="relative min-w-0 flex-1 sm:flex-none">
                <Search
                  size={12}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Find service..."
                  value={nodeSearch}
                  onChange={(e) => setNodeSearch(e.target.value)}
                  className="cg-input w-full py-1 pl-7 text-xs sm:w-36"
                />
              </div>
              <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
                  title="Zoom out"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <ZoomOut size={13} />
                </button>
                <span className="px-1.5 font-mono text-[10px] text-slate-600">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  title="Zoom in"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  onClick={resetViewport}
                  title="Reset view"
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <Maximize2 size={13} />
                </button>
              </div>
            </div>
          </div>

          {graph.nodes.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Register services and consumer usage to visualize dependencies.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setZoom((z) => Math.max(0.4, Math.min(2, Number((z + delta).toFixed(2)))));
              }}
              onPointerDown={(e) => {
                dragState.current = {
                  dragging: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }}
              onPointerMove={(e) => {
                if (!dragState.current.dragging) return;
                setPan({
                  x: dragState.current.origX + (e.clientX - dragState.current.startX) / zoom,
                  y: dragState.current.origY + (e.clientY - dragState.current.startY) / zoom,
                });
              }}
              onPointerUp={() => {
                dragState.current.dragging = false;
              }}
              onPointerCancel={() => {
                dragState.current.dragging = false;
              }}
              onPointerLeave={() => {
                dragState.current.dragging = false;
              }}
              className="cg-dot-grid h-64 w-full cursor-grab touch-none rounded-lg bg-slate-50/70 ring-1 ring-slate-200 active:cursor-grabbing sm:h-88"
            >
              <defs>
                <marker
                  id="arrow-default"
                  viewBox="0 0 10 10"
                  refX="8"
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
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f46e5" />
                </marker>
              </defs>

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {graph.edges.map((edge, idx) => {
                  const from = layout.positions[edge.source];
                  const to = layout.positions[edge.target];
                  if (!from || !to) return null;
                  const isHighlighted =
                    selectedNode && (edge.source === selectedNode || edge.target === selectedNode);
                  const x1 = from.x + NODE_W;
                  const y1 = from.y + NODE_H / 2;
                  const x2 = to.x;
                  const y2 = to.y + NODE_H / 2;
                  const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                  const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  return (
                    <path
                      key={`${edge.source}-${edge.target}-${edge.endpoint}-${idx}`}
                      d={pathD}
                      fill="none"
                      stroke={isHighlighted ? "#4f46e5" : "#cbd5e1"}
                      strokeWidth={isHighlighted ? 2.2 : 1.4}
                      opacity={normalizedSearch && !isHighlighted ? 0.35 : 1}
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
                  const matchesSearch =
                    !normalizedSearch ||
                    node.id.toLowerCase().includes(normalizedSearch) ||
                    (node.ownerTeam && node.ownerTeam.toLowerCase().includes(normalizedSearch));

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      opacity={matchesSearch ? 1 : 0.28}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNode(node.id);
                        setSimService(node.id);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        width={NODE_W}
                        height={NODE_H}
                        rx={10}
                        fill={isSelected ? "#4f46e5" : isImpacted ? "#fef2f2" : "#ffffff"}
                        stroke={isSelected ? "#312e81" : isImpacted ? "#ef4444" : "#cbd5e1"}
                        strokeWidth={isSelected || isImpacted ? 2 : 1.2}
                      />
                      <text
                        x={12}
                        y={23}
                        fontSize="11.5"
                        fontWeight="600"
                        fontFamily="var(--font-mono)"
                        fill={isSelected ? "#ffffff" : "#0f172a"}
                      >
                        {node.id.length > 18 ? `${node.id.slice(0, 17)}…` : node.id}
                      </text>
                      <text
                        x={12}
                        y={40}
                        fontSize="10"
                        fill={isSelected ? "#c7d2fe" : "#64748b"}
                      >
                        {node.ownerTeam
                          ? node.ownerTeam.slice(0, 16)
                          : `${node.contractCount || 0} contract(s)`}
                      </text>
                      <rect
                        x={NODE_W - 30}
                        y={15}
                        width={20}
                        height={20}
                        rx={6}
                        fill={isSelected ? "rgba(255,255,255,0.2)" : "#f1f5f9"}
                      />
                      <text
                        x={NODE_W - 20}
                        y={29}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="600"
                        fontFamily="var(--font-mono)"
                        fill={isSelected ? "#ffffff" : "#334155"}
                      >
                        {node.contractCount || 0}
                      </text>
                    </g>
                  );
                })}
              </g>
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
      <div className="cg-card p-4 sm:p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              What-If Blast-Radius Simulator
            </h2>
            <p className="text-xs text-slate-500">
              Dry-run field removals or type changes — does not record CI checks or trigger Slack alerts.
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              value={simService}
              onChange={(e) => setSimService(e.target.value)}
              className="cg-input w-full py-1.5 font-mono text-xs sm:w-auto"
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
              className="cg-input w-full py-1.5 font-mono text-xs sm:w-auto sm:max-w-[260px]"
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
              className="cg-btn-secondary flex-1 py-1.5 text-xs sm:flex-none"
            >
              <RotateCcw size={13} />
              Reset
            </button>

            <button
              type="button"
              onClick={runSimulation}
              disabled={!activeContract || simulating}
              className="cg-btn-primary flex-1 py-1.5 text-xs sm:flex-none"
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
            <div className="overflow-x-auto rounded-lg border border-slate-200">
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
                          className={`break-all px-3 py-2 font-mono ${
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                          <div className="break-all font-mono font-semibold">{ch.path}</div>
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
