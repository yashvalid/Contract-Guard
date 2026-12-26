import React, { useEffect, useId, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { FieldType, SchemaField, ToastState } from "../types.ts";

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function BrandMark({ size = 32 }: { size?: number }) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 shadow-xs"
      style={{ borderRadius: Math.max(5, Math.round(size * 0.25)) }}
    >
      <defs>
        <linearGradient id={gradId} x1="16" y1="6" x2="27" y2="26" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818cf8" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="#0f172a" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" stroke="#ffffff" strokeOpacity="0.1" />
      <path
        d="M14.5 7.5L7.5 11.5V20.5L14.5 24.5"
        stroke="#f8fafc"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.2 7.8L24.5 11.5V12.2M24.5 16H17.8M24.5 16V20.5L17.5 24.5"
        stroke={`url(#${gradId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="13.5" cy="16" r="2" fill="#34d399" />
    </svg>
  );
}

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  maxWidth?: string;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  maxWidth = "max-w-lg",
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cg-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className={`cg-modal-panel ${maxWidth}`}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                <Icon size={18} />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900">{title}</h3>
              {subtitle && <p className="mt-0.5 break-words text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="px-4 py-4 sm:px-6 sm:py-5">{children}</div>
      </div>
    </div>
  );
}

export function Toast({ toast, onDismiss }: { toast: ToastState; onDismiss: () => void }) {
  if (!toast.visible) return null;

  const styles =
    toast.type === "danger"
      ? "border-rose-200 bg-rose-50 text-rose-900"
      : toast.type === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : toast.type === "info"
      ? "border-slate-200 bg-white text-slate-800"
      : "border-emerald-200 bg-emerald-50 text-emerald-900";

  const Icon =
    toast.type === "danger" || toast.type === "warning" ? AlertTriangle : CheckCircle2;

  const iconColor =
    toast.type === "danger"
      ? "text-rose-600"
      : toast.type === "warning"
      ? "text-amber-600"
      : toast.type === "info"
      ? "text-indigo-600"
      : "text-emerald-600";

  return (
    <div
      className={`fixed inset-x-3 bottom-[70px] z-500 flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium shadow-lg md:inset-x-auto md:right-5 md:bottom-5 md:max-w-md ${styles}`}
    >
      <Icon size={16} className={`shrink-0 ${iconColor}`} />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="ml-1 rounded p-0.5 opacity-60 hover:opacity-100"
        aria-label="Dismiss notification"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export interface FlattenedSchemaRow {
  path: string;
  label: string;
  depth: number;
  field: SchemaField;
}

export function flattenSchemaRows(
  fields: SchemaField[] | undefined,
  parentPath = "",
  depth = 0
): FlattenedSchemaRow[] {
  const rows: FlattenedSchemaRow[] = [];
  for (const field of fields || []) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name;
    rows.push({ path, label: field.name, depth, field });
    if (field.type === "object" && Array.isArray(field.children) && field.children.length > 0) {
      rows.push(...flattenSchemaRows(field.children, path, depth + 1));
    }
    if (field.type === "array" && field.items) {
      const itemName = field.items.name || "items";
      const itemPath = `${path}.${itemName}`;
      rows.push({ path: itemPath, label: `[${itemName}]`, depth: depth + 1, field: field.items });
      if (Array.isArray(field.items.children) && field.items.children.length > 0) {
        rows.push(...flattenSchemaRows(field.items.children, itemPath, depth + 2));
      }
    }
  }
  return rows;
}

export function normalizeUsagePath(path: string): string {
  return path.replace(/\.items(?=\.|$)/g, ".*").replace(/\.\d+(?=\.|$)/g, ".*");
}

export function endpointsMatchUi(a: string, b: string): boolean {
  const trimA = a.trim();
  const trimB = b.trim();
  if (trimA === trimB) return true;
  if (!trimA.includes("/") && !trimB.includes("/")) return false;
  const parse = (val: string) => {
    const m = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i.exec(val);
    const raw = (m ? m[2] : val).split("?")[0].trim();
    const path = raw.startsWith("/") ? raw.replace(/\/+$/, "") || "/" : `/${raw}`;
    return { method: m ? m[1].toUpperCase() : null, path };
  };
  const pa = parse(trimA);
  const pb = parse(trimB);
  if (pa.method && pb.method && pa.method !== pb.method) return false;
  if (pa.path === pb.path) return true;
  const sa = pa.path.split("/").filter(Boolean);
  const sb = pb.path.split("/").filter(Boolean);
  if (sa.length !== sb.length) return false;
  const isParam = (s: string) => s.startsWith(":") || (s.startsWith("{") && s.endsWith("}"));
  return sa.every((seg, i) => seg === sb[i] || isParam(seg) || isParam(sb[i]));
}

function inferFieldNode(name: string, value: unknown): SchemaField {
  if (value === null) return { name, type: "null", required: true, nullable: true };
  if (Array.isArray(value)) {
    const first = value.find((v) => v !== undefined);
    return {
      name,
      type: "array",
      required: true,
      ...(first !== undefined ? { items: inferFieldNode("items", first) } : {}),
    };
  }
  const t = typeof value;
  if (t === "object") {
    const children = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => inferFieldNode(k, v));
    return { name, type: "object", required: true, ...(children.length ? { children } : {}) };
  }
  return {
    name,
    type: (["string", "number", "boolean"].includes(t) ? t : "string") as FieldType,
    required: true,
  };
}

function inferSchemaFieldsFromSample(payload: unknown): SchemaField[] {
  const target = Array.isArray(payload)
    ? payload.find((el) => el && typeof el === "object" && !Array.isArray(el))
    : payload;
  if (!target || typeof target !== "object" || Array.isArray(target)) return [];
  return Object.entries(target as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => inferFieldNode(k, v));
}

export interface SchemaFieldsEditorProps {
  mode: string;
  setMode: (mode: string) => void;
  fields: SchemaField[];
  setFields: React.Dispatch<React.SetStateAction<SchemaField[]>>;
  jsonText: string;
  setJsonText: (text: string) => void;
  label: string;
  addLabel: string;
}

export function SchemaFieldsEditor({
  mode,
  setMode,
  fields,
  setFields,
  jsonText,
  setJsonText,
  label,
  addLabel,
}: SchemaFieldsEditorProps) {
  const [sampleInput, setSampleInput] = useState(
    '{\n  "id": "usr_123",\n  "email": "alex@company.com",\n  "plan": "pro",\n  "active": true\n}'
  );
  const [inferError, setInferError] = useState("");

  const addRow = () => setFields((prev) => [...prev, { name: "", type: "string", required: true }]);
  const updateRow = <K extends keyof SchemaField>(idx: number, key: K, val: SchemaField[K]) =>
    setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item)));
  const removeRow = (idx: number) => setFields((prev) => prev.filter((_, i) => i !== idx));

  const handleInfer = () => {
    setInferError("");
    try {
      const parsed: unknown = JSON.parse(sampleInput);
      const inferred = inferSchemaFieldsFromSample(parsed);
      if (inferred.length === 0) {
        setInferError("Paste a JSON object (or array of objects) with at least one field.");
        return;
      }
      const hasNested = inferred.some((f) => f.children || f.items);
      setFields(inferred);
      setJsonText(JSON.stringify(inferred, null, 2));
      setMode(hasNested ? "json" : "builder");
    } catch (err) {
      setInferError(`Invalid JSON: ${errorMessage(err)}`);
    }
  };

  return (
    <div>
      <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="cg-label mb-0">{label}</label>
        <div className="grid w-full grid-cols-3 rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:inline-flex sm:w-auto">
          <button
            type="button"
            onClick={() => setMode("builder")}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:px-2.5 sm:text-xs ${
              mode === "builder"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Field Builder
          </button>
          <button
            type="button"
            onClick={() => setMode("sample")}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:px-2.5 sm:text-xs ${
              mode === "sample"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            From Sample
          </button>
          <button
            type="button"
            onClick={() => setMode("json")}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:px-2.5 sm:text-xs ${
              mode === "json"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Raw JSON
          </button>
        </div>
      </div>

      {mode === "sample" ? (
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs text-slate-500">
            Paste any real API response JSON and ContractGuard will infer the schema fields automatically.
          </p>
          <textarea
            rows={5}
            value={sampleInput}
            onChange={(e) => setSampleInput(e.target.value)}
            className="cg-input font-mono text-xs leading-relaxed"
          />
          {inferError && <p className="text-xs font-medium text-rose-600">{inferError}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleInfer}
              className="cg-btn-accent px-3 py-1.5 text-xs"
            >
              <Sparkles size={13} />
              Infer Schema
            </button>
          </div>
        </div>
      ) : mode === "builder" ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          {fields.map((field, idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <input
                  type="text"
                  placeholder="Field name (e.g. id)"
                  value={field.name}
                  onChange={(e) => updateRow(idx, "name", e.target.value)}
                  className="cg-input w-full min-w-0 font-mono text-xs sm:w-auto sm:flex-[2]"
                />
                <select
                  value={field.type}
                  onChange={(e) => updateRow(idx, "type", e.target.value as FieldType)}
                  className="cg-input flex-1 font-mono text-xs sm:w-28 sm:flex-none sm:shrink-0"
                >
                  <option value="string">string</option>
                  <option value="number">number</option>
                  <option value="boolean">boolean</option>
                  <option value="object">object</option>
                  <option value="array">array</option>
                </select>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) => updateRow(idx, "required", e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
                  />
                  Req
                </label>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs font-medium text-amber-700">
                  <input
                    type="checkbox"
                    checked={Boolean(field.deprecated)}
                    onChange={(e) => updateRow(idx, "deprecated", e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-amber-600"
                  />
                  Dep
                </label>
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  aria-label="Remove field"
                >
                  <X size={14} />
                </button>
              </div>
              {field.deprecated && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:pl-2">
                  <input
                    type="date"
                    aria-label="Sunset date"
                    value={field.sunsetDate || ""}
                    onChange={(e) => updateRow(idx, "sunsetDate", e.target.value || undefined)}
                    className="cg-input py-1 font-mono text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Replacement field (e.g. postalCode)"
                    value={field.replacementField || ""}
                    onChange={(e) =>
                      updateRow(idx, "replacementField", e.target.value || undefined)
                    }
                    className="cg-input py-1 font-mono text-xs"
                  />
                </div>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addRow}
            className="cg-btn-secondary mt-1 px-2.5 py-1.5 text-xs"
          >
            <Plus size={13} />
            {addLabel}
          </button>
        </div>
      ) : (
        <textarea
          rows={6}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          className="cg-input font-mono text-xs leading-relaxed"
        />
      )}
    </div>
  );
}
