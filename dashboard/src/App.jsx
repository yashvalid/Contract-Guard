import React, { useState, useEffect, useMemo } from "react";
import {
  Shield,
  Server,
  FileCode,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  GitPullRequest,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  Activity,
  Zap,
  ArrowRight,
  RefreshCw,
  Inbox,
  Plus,
  Send,
  Users,
  X,
  SlidersHorizontal,
  Check,
  User,
  LogIn,
  LogOut,
  Copy,
  Lock,
  Mail,
  Sparkles,
  Compass,
  Search,
  Key,
  Code2,
  Table2,
  ShieldCheck,
  GitCompare,
  Terminal,
} from "lucide-react";
import FeatureChecklist from "./FeatureChecklist.jsx";

function BrandMark({ size = 32 }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs"
      style={{ width: size, height: size }}
    >
      <Shield size={Math.round(size * 0.56)} className="text-indigo-400" strokeWidth={2.2} />
    </div>
  );
}

function Modal({ open, onClose, title, subtitle, icon: Icon, maxWidth = "max-w-lg", children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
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
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            {Icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                <Icon size={18} />
              </div>
            )}
            <div>
              <h3 className="text-base font-semibold text-slate-900">{title}</h3>
              {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

function Toast({ toast, onDismiss }) {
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
      className={`fixed right-5 bottom-5 z-500 flex max-w-md items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${styles}`}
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

function SchemaFieldsEditor({
  mode,
  setMode,
  fields,
  setFields,
  jsonText,
  setJsonText,
  label,
  addLabel,
}) {
  const addRow = () => setFields((prev) => [...prev, { name: "", type: "string", required: true }]);
  const updateRow = (idx, key, val) =>
    setFields((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item)));
  const removeRow = (idx) => setFields((prev) => prev.filter((_, i) => i !== idx));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label className="cg-label mb-0">{label}</label>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          <button
            type="button"
            onClick={() => setMode("builder")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === "builder"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Field Builder
          </button>
          <button
            type="button"
            onClick={() => setMode("json")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === "json"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Raw JSON
          </button>
        </div>
      </div>

      {mode === "builder" ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          {fields.map((field, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <input
                type="text"
                placeholder="Field name (e.g. id)"
                value={field.name}
                onChange={(e) => updateRow(idx, "name", e.target.value)}
                className="cg-input min-w-0 flex-[2] font-mono text-xs"
              />
              <select
                value={field.type}
                onChange={(e) => updateRow(idx, "type", e.target.value)}
                className="cg-input w-28 shrink-0 font-mono text-xs"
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
              <button
                type="button"
                onClick={() => removeRow(idx)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                aria-label="Remove field"
              >
                <X size={14} />
              </button>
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

export default function App() {
  // Authentication State (HttpOnly Cookie + User profile)
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authMode, setAuthMode] = useState("login"); // "login" | "register"
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);

  // Navigation & Data States
  const [activeTab, setActiveTab] = useState("services");
  const [services, setServices] = useState([]);
  const [serviceSearch, setServiceSearch] = useState("");
  const [checks, setChecks] = useState([]);
  const [selectedService, setSelectedService] = useState("");
  const [contracts, setContracts] = useState([]);
  const [selectedContractIndex, setSelectedContractIndex] = useState(0);
  const [schemaViewMode, setSchemaViewMode] = useState("table"); // "table" | "json"
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [expandedCheckId, setExpandedCheckId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkServiceFilter, setCheckServiceFilter] = useState("");

  // Modal Visibility States
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showConsumerModal, setShowConsumerModal] = useState(false);
  const [showCheckModal, setShowCheckModal] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [checklistProgress, setChecklistProgress] = useState({});
  const [checklistCompleted, setChecklistCompleted] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);

  // Toast Notification State
  const [toast, setToast] = useState({ visible: false, message: "", type: "info" });

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => {
      setToast((prev) => (prev.message === message ? { visible: false, message: "", type: "info" } : prev));
    }, 4000);
  };

  // Form States - Register Service
  const [regName, setRegName] = useState("");
  const [regRepoUrl, setRegRepoUrl] = useState("");

  // Form States - Publish Contract
  const [pubService, setPubService] = useState("");
  const [pubEndpoint, setPubEndpoint] = useState("/users/:id");
  const [pubType, setPubType] = useState("http_response");
  const [pubVersion, setPubVersion] = useState("1.0.0");
  const [pubFieldsMode, setPubFieldsMode] = useState("builder");
  const [pubFields, setPubFields] = useState([
    { name: "id", type: "string", required: true },
    { name: "email", type: "string", required: true },
    { name: "role", type: "string", required: false },
  ]);
  const [pubJsonText, setPubJsonText] = useState(
    JSON.stringify(
      [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
      ],
      null,
      2
    )
  );

  // Form States - Consumer Usage
  const [conConsumer, setConConsumer] = useState("");
  const [conProducer, setConProducer] = useState("");
  const [conEndpoint, setConEndpoint] = useState("/users/:id");
  const [conType, setConType] = useState("http_response");
  const [conFieldsUsed, setConFieldsUsed] = useState("id, email");

  // Form States - Run CI Check
  const [chkService, setChkService] = useState("");
  const [chkEndpoint, setChkEndpoint] = useState("/users/:id");
  const [chkType, setChkType] = useState("http_response");
  const [chkVersion, setChkVersion] = useState("1.1.0");
  const [chkTriggeredBy, setChkTriggeredBy] = useState("PR #102 (feature/user-v2)");
  const [chkFieldsMode, setChkFieldsMode] = useState("builder");
  const [chkFields, setChkFields] = useState([
    { name: "id", type: "string", required: true },
    { name: "email", type: "string", required: true },
  ]);
  const [chkJsonText, setChkJsonText] = useState(
    JSON.stringify(
      [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
      ],
      null,
      2
    )
  );

  // Authenticated API Fetch Helper
  async function apiFetch(url, options = {}) {
    const headers = {
      ...(currentUser?.apiKey ? { "x-api-key": currentUser.apiKey } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, {
      ...options,
      headers,
      credentials: "include",
    });
    if (res.status === 401 && !url.includes("/auth/")) {
      setIsLiveConnected(false);
      setCurrentUser(null);
      showToast("Session expired. Please sign in again.", "warning");
    }
    return res;
  }

  // Authentication Handlers
  async function handleLogin(emailToUse, passwordToUse) {
    const email = emailToUse || authEmail;
    const password = passwordToUse || authPassword;
    if (!email || !password) {
      setAuthError("Email and password are required.");
      return;
    }
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setCurrentUser(data.user);
        setChecklistProgress(data.user?.checklistProgress || {});
        setChecklistCompleted(Boolean(data.user?.checklistCompleted));
        setShowAccountModal(false);
        setAuthEmail("");
        setAuthPassword("");
        setSelectedService("");
        showToast(`Signed in as ${data.user.name}.`, "success");
      } else {
        setAuthError(data.error || "Failed to sign in.");
      }
    } catch (err) {
      setAuthError(`Connection error: ${err.message}`);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRegister(e) {
    if (e) e.preventDefault();
    if (!authName.trim() || !authEmail.trim() || !authPassword) {
      setAuthError("Please fill in all registration fields.");
      return;
    }
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: authName.trim(),
          email: authEmail.trim(),
          password: authPassword,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setCurrentUser(data.user);
        setChecklistProgress({});
        setChecklistCompleted(false);
        setShowAccountModal(false);
        setAuthName("");
        setAuthEmail("");
        setAuthPassword("");
        setSelectedService("");
        showToast(`Account created. Welcome, ${data.user.name}.`, "success");
      } else {
        setAuthError(data.error || "Registration failed.");
      }
    } catch (err) {
      setAuthError(`Connection error: ${err.message}`);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch (err) {
      console.error("Logout error:", err);
    }
    setCurrentUser(null);
    setChecklistProgress({});
    setChecklistCompleted(false);
    setShowChecklist(false);
    setServices([]);
    setContracts([]);
    setChecks([]);
    setSelectedService("");
    setShowAccountModal(false);
    showToast("Signed out.", "info");
  }

  async function handleRegenerateKey() {
    if (
      !window.confirm(
        "Regenerate your API key? CI scripts or SDKs using the previous key will need to be updated."
      )
    ) {
      return;
    }
    try {
      const res = await apiFetch("/api/auth/regenerate-api-key", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.apiKey) {
        setCurrentUser((prev) => ({ ...prev, apiKey: data.apiKey }));
        showToast("API key regenerated.", "success");
      } else {
        showToast(`Failed to regenerate API key: ${data.error}`, "danger");
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, "danger");
    }
  }

  const copyApiKey = () => {
    if (!currentUser?.apiKey) return;
    navigator.clipboard.writeText(currentUser.apiKey);
    setCopiedKey(true);
    showToast("API key copied to clipboard.", "success");
    setTimeout(() => setCopiedKey(false), 3000);
  };

  async function fetchChecklist() {
    if (!currentUser) return;
    try {
      const res = await apiFetch("/api/auth/checklist");
      if (res.ok) {
        const data = await res.json();
        setChecklistProgress(data.checklistProgress || {});
        setChecklistCompleted(Boolean(data.checklistCompleted));
      }
    } catch (err) {
      console.warn("Could not fetch checklist:", err);
    }
  }

  async function saveChecklistToDb(items, completed) {
    if (!currentUser) return;
    try {
      const res = await apiFetch("/api/auth/checklist", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, completed }),
      });
      if (res.ok) {
        const data = await res.json();
        const nextProgress = data.checklistProgress !== undefined ? data.checklistProgress : items;
        const nextCompleted = Boolean(
          data.checklistCompleted !== undefined ? data.checklistCompleted : completed
        );
        setChecklistProgress(nextProgress);
        setChecklistCompleted(nextCompleted);
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                checklistProgress: nextProgress,
                checklistCompleted: nextCompleted,
              }
            : prev
        );
        if (nextCompleted) {
          setShowChecklist(false);
        }
      }
    } catch (err) {
      console.warn("Could not save checklist:", err);
    }
  }

  async function resetChecklistInDb() {
    if (!currentUser) return;
    try {
      const res = await apiFetch("/api/auth/checklist/reset", { method: "POST" });
      if (res.ok) {
        setChecklistProgress({});
        setChecklistCompleted(false);
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                checklistProgress: {},
                checklistCompleted: false,
              }
            : prev
        );
      }
    } catch (err) {
      console.warn("Could not reset checklist:", err);
    }
  }

  async function fetchData() {
    setLoading(true);
    try {
      const res = await apiFetch("/api/services");
      if (res.ok) {
        const data = await res.json();
        setServices(Array.isArray(data) ? data : []);
        if (data.length > 0 && !selectedService) {
          setSelectedService(data[0].name);
        } else if (data.length === 0) {
          setSelectedService("");
          setContracts([]);
        }
        setIsLiveConnected(true);
      } else if (res.status === 401) {
        setIsLiveConnected(false);
      }

      fetchChecks(checkServiceFilter);
    } catch (err) {
      console.error("API Fetch Error:", err);
      setIsLiveConnected(false);
    } finally {
      setLoading(false);
    }
  }

  async function fetchChecks(serviceFilter = "") {
    try {
      const url = serviceFilter
        ? `/api/checks?service=${encodeURIComponent(serviceFilter)}`
        : "/api/checks";
      const checksRes = await apiFetch(url);
      if (checksRes.ok) {
        const checksData = await checksRes.json();
        setChecks(Array.isArray(checksData) ? checksData : []);
      }
    } catch (err) {
      console.error("Checks fetch error:", err);
    }
  }

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setCurrentUser(data.user);
          setChecklistProgress(data.user?.checklistProgress || {});
          setChecklistCompleted(Boolean(data.user?.checklistCompleted));
        } else {
          setCurrentUser(null);
          setChecklistProgress({});
          setChecklistCompleted(false);
        }
      } catch (err) {
        console.error("Auth check failed:", err);
        setCurrentUser(null);
        setChecklistProgress({});
        setChecklistCompleted(false);
      } finally {
        setAuthChecking(false);
      }
    }
    checkAuth();
  }, []);

  useEffect(() => {
    if (currentUser) {
      fetchData();
      fetchChecklist();
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) {
      fetchChecks(checkServiceFilter);
    }
  }, [checkServiceFilter, currentUser]);

  useEffect(() => {
    if (!selectedService || !isLiveConnected || !currentUser) return;
    apiFetch(`/api/services/${selectedService}/contracts`)
      .then((res) => res.json())
      .then((data) => {
        setContracts(Array.isArray(data) ? data : []);
        setSelectedContractIndex(0);
      })
      .catch((err) => console.error("Contracts fetch error:", err));
  }, [selectedService, isLiveConnected, currentUser]);

  // Handlers for API submissions
  async function handleRegisterService(e) {
    e.preventDefault();
    if (!regName.trim()) return;
    try {
      const res = await apiFetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: regName.trim(), repoUrl: regRepoUrl.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Registered service "${data.name}".`, "success");
        setShowRegisterModal(false);
        setRegName("");
        setRegRepoUrl("");
        fetchData();
      } else {
        showToast(data.error || "Failed to register service.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${err.message}`, "danger");
    }
  }

  async function handlePublishContract(e) {
    e.preventDefault();
    const serviceName = pubService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !pubEndpoint.trim() || !pubVersion.trim()) {
      showToast("Please complete all required fields.", "warning");
      return;
    }

    let parsedFields = [];
    try {
      parsedFields = pubFieldsMode === "builder" ? pubFields : JSON.parse(pubJsonText);
    } catch (err) {
      showToast(`Invalid Fields JSON: ${err.message}`, "danger");
      return;
    }

    try {
      const res = await apiFetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: serviceName,
          endpoint: pubEndpoint.trim(),
          interactionType: pubType,
          version: pubVersion.trim(),
          fields: parsedFields,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Published v${data.version} for ${serviceName}.`, "success");
        setShowPublishModal(false);
        setSelectedService(serviceName);
        fetchData();
      } else {
        showToast(data.error || "Failed to publish contract.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${err.message}`, "danger");
    }
  }

  async function handleReportConsumerUsage(e) {
    e.preventDefault();
    const producer = conProducer || selectedService || (services[0] && services[0].name);
    if (!conConsumer.trim() || !producer || !conEndpoint.trim()) {
      showToast("Please complete all required consumer fields.", "warning");
      return;
    }

    const fieldsArr = conFieldsUsed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await apiFetch("/api/consumers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consumerService: conConsumer.trim(),
          producerService: producer,
          endpoint: conEndpoint.trim(),
          interactionType: conType,
          fieldsUsed: fieldsArr,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(
          `Logged usage: ${conConsumer} -> ${producer} (${fieldsArr.length} fields).`,
          "success"
        );
        setShowConsumerModal(false);
        setConConsumer("");
        fetchData();
      } else {
        showToast(data.error || "Failed to report consumer usage.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${err.message}`, "danger");
    }
  }

  async function handleRunCheck(e) {
    e.preventDefault();
    const serviceName = chkService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !chkEndpoint.trim() || !chkVersion.trim()) {
      showToast("Please complete all required CI check fields.", "warning");
      return;
    }

    let parsedFields = [];
    try {
      parsedFields = chkFieldsMode === "builder" ? chkFields : JSON.parse(chkJsonText);
    } catch (err) {
      showToast(`Invalid Check Schema JSON: ${err.message}`, "danger");
      return;
    }

    try {
      const res = await apiFetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: serviceName,
          endpoint: chkEndpoint.trim(),
          interactionType: chkType,
          newVersion: chkVersion.trim(),
          fields: parsedFields,
          triggeredBy: chkTriggeredBy.trim() || "CI Check",
        }),
      });
      const diffResult = await res.json();
      if (res.ok) {
        const isPass = diffResult.verdict === "pass";
        showToast(
          `CI check ${diffResult.verdict.toUpperCase()} (${diffResult.changes?.length || 0} changes).`,
          isPass ? "success" : "danger"
        );
        setShowCheckModal(false);
        setActiveTab("checks");
        fetchData();
      } else {
        showToast(diffResult.error || "Failed to execute CI check.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${err.message}`, "danger");
    }
  }

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.repo_url && s.repo_url.toLowerCase().includes(q))
    );
  }, [services, serviceSearch]);

  const checkStats = useMemo(() => {
    let passed = 0;
    let failed = 0;
    for (const c of checks) {
      if (c.verdict === "fail") failed += 1;
      else passed += 1;
    }
    return { total: checks.length, passed, failed };
  }, [checks]);

  const selectedContract = contracts[selectedContractIndex];
  const selectedContractFields = Array.isArray(selectedContract?.schema?.fields)
    ? selectedContract.schema.fields
    : [];

  const copySelectedSchema = () => {
    if (!selectedContract) return;
    navigator.clipboard.writeText(
      JSON.stringify(selectedContract.schema || selectedContract, null, 2)
    );
    setCopiedSchema(true);
    showToast("Schema JSON copied.", "success");
    setTimeout(() => setCopiedSchema(false), 2500);
  };

  // 1. Auth Loading Skeleton
  if (authChecking) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50 p-6">
        <div className="cg-card w-full max-w-sm p-8 text-center">
          <div className="mb-4 flex justify-center">
            <BrandMark size={44} />
          </div>
          <h1 className="text-base font-semibold text-slate-900">ContractGuard</h1>
          <p className="mt-1 mb-5 text-xs text-slate-500">Checking session...</p>
          <div className="cg-skeleton mx-auto mb-2 h-2.5 w-full" />
          <div className="cg-skeleton mx-auto h-2.5 w-2/3" />
        </div>
      </div>
    );
  }

  // 2. Unauthenticated Landing & Sign-In View
  if (!currentUser) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-slate-50">
        <Toast
          toast={toast}
          onDismiss={() => setToast({ visible: false, message: "", type: "info" })}
        />

        {/* Minimal Top Header */}
        <header className="sticky top-0 z-100 border-b border-slate-200 bg-white/90 backdrop-blur-xs">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <BrandMark size={32} />
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-slate-900">
                  ContractGuard
                </span>
                <span className="hidden rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 sm:inline-block">
                  PostgreSQL
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
                <Lock size={12} />
                HttpOnly Cookie Auth
              </span>
              <button
                type="button"
                onClick={() => setShowChecklist(true)}
                className="cg-btn-secondary py-1.5 text-xs"
                data-tour="landing-guide-btn"
              >
                <Compass size={14} />
                Interactive Guide
              </button>
            </div>
          </div>
        </header>

        {/* Main Split Layout */}
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-10 sm:px-6 lg:py-16">
          <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* Left: Crisp Technical Overview */}
            <div className="lg:col-span-7">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                <ShieldCheck size={14} />
                Usage-Aware Contract Testing
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.6rem] lg:leading-[1.15]">
                Catch breaking API changes before they reach production.
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                ContractGuard diffs proposed schema versions against actual downstream consumer
                field usage—blocking real breaking changes in CI without noisy false positives.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  {
                    icon: GitCompare,
                    title: "Usage-Aware Diffs",
                    desc: "Removing an unused field passes. Removing a field read by a consumer fails.",
                  },
                  {
                    icon: Users,
                    title: "Consumer Telemetry",
                    desc: "Track exactly which downstream services depend on each response field.",
                  },
                  {
                    icon: Terminal,
                    title: "CI/CD Gate",
                    desc: "Run automated schema checks on every PR with per-workspace API keys.",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="cg-card p-4">
                      <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Icon size={16} />
                      </div>
                      <h2 className="text-sm font-semibold text-slate-900">{item.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                    </div>
                  );
                })}
              </div>

              {/* Compact terminal preview */}
              <div className="mt-6 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2 text-[11px] text-slate-400">
                  <span className="font-mono">ci/check-contracts.js</span>
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                    FAIL · 1 BREAKING
                  </span>
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-300">
{`POST /check  user-service  /users/:id  v1.0.0 -> v1.1.0
  ✗ BREAKING  email  field removed
    Affected consumers: order-service, billing-service
  ✓ SAFE      legacy_flag  field removed (0 consumers)`}
                </pre>
              </div>
            </div>

            {/* Right: Focused Auth Card */}
            <div className="lg:col-span-5">
              <div className="cg-card p-6 sm:p-7">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {authMode === "login" ? "Sign in" : "Create workspace"}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Isolated registry per account
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        authMode === "login"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("register");
                        setAuthError("");
                      }}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        authMode === "register"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                {/* 1-Click Demo Login */}
                <div
                  data-tour="landing-demo-login"
                  className="mb-5 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Instant Demo Workspace
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => handleLogin("demo@contractguard.io", "password123")}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
                    >
                      <div className="text-xs font-semibold text-slate-900">Demo User</div>
                      <div className="text-[11px] text-slate-500">Preloaded services</div>
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => handleLogin("bob@contractguard.io", "password123")}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
                    >
                      <div className="text-xs font-semibold text-slate-900">Bob Developer</div>
                      <div className="text-[11px] text-slate-500">Clean workspace</div>
                    </button>
                  </div>
                </div>

                <div className="relative mb-5 flex items-center">
                  <div className="flex-1 border-t border-slate-200" />
                  <span className="px-3 text-[11px] font-medium text-slate-400 uppercase">
                    or email
                  </span>
                  <div className="flex-1 border-t border-slate-200" />
                </div>

                {authError && (
                  <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                <form
                  className="space-y-4"
                  onSubmit={
                    authMode === "login"
                      ? (e) => {
                          e.preventDefault();
                          handleLogin();
                        }
                      : handleRegister
                  }
                >
                  {authMode === "register" && (
                    <div>
                      <label className="cg-label">Full Name / Team</label>
                      <div className="relative">
                        <User
                          size={15}
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Alice Smith"
                          value={authName}
                          onChange={(e) => setAuthName(e.target.value)}
                          className="cg-input pl-9"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="cg-label">Email Address</label>
                    <div className="relative">
                      <Mail
                        size={15}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="email"
                        required
                        placeholder="engineer@company.com"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        className="cg-input pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="cg-label">Password</label>
                    <div className="relative">
                      <Lock
                        size={15}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="password"
                        required
                        placeholder="Min 6 characters"
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        className="cg-input pl-9"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="cg-btn-primary w-full py-2.5 text-sm"
                  >
                    {authLoading ? (
                      "Signing in..."
                    ) : authMode === "login" ? (
                      <>
                        <LogIn size={15} />
                        Sign In
                      </>
                    ) : (
                      <>
                        <ArrowRight size={15} />
                        Create Workspace
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </main>

        <FeatureChecklist
          isOpen={showChecklist}
          onToggle={() => setShowChecklist((prev) => !prev)}
          tourActive={tourActive}
          setTourActive={setTourActive}
          tourStepIndex={tourStepIndex}
          setTourStepIndex={setTourStepIndex}
          currentUser={null}
          onDemoLogin={() => handleLogin("demo@contractguard.io", "password123")}
          showToast={showToast}
        />
      </div>
    );
  }

  // 3. Authenticated Workspace Dashboard
  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-50">
      <Toast
        toast={toast}
        onDismiss={() => setToast({ visible: false, message: "", type: "info" })}
      />

      {/* Shared datalist for service autocomplete in modals */}
      <datalist id="registered-services-list">
        {services.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>

      {/* Clean Sticky Top Navigation */}
      <header className="sticky top-0 z-100 border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          {/* Top Row: Brand, Quick Actions, Workspace Controls */}
          <div className="flex h-14 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <BrandMark size={30} />
              <span className="text-sm font-semibold tracking-tight text-slate-900">
                ContractGuard
              </span>

              <div
                data-tour="refresh-telemetry"
                className="hidden items-center gap-1.5 sm:flex"
              >
                <span className="text-slate-300">/</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isLiveConnected
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isLiveConnected ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                  />
                  {isLiveConnected ? "Connected" : "Offline"}
                </span>
                <button
                  type="button"
                  onClick={fetchData}
                  title="Refresh data"
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-tour="register-service-btn"
                onClick={() => setShowRegisterModal(true)}
                className="cg-btn-primary px-2.5 py-1.5 text-xs"
              >
                <Plus size={14} />
                <span className="hidden sm:inline">Service</span>
              </button>

              <button
                type="button"
                data-tour="publish-contract-btn"
                onClick={() => {
                  if (selectedService) setPubService(selectedService);
                  setShowPublishModal(true);
                }}
                className="cg-btn-secondary px-2.5 py-1.5 text-xs"
              >
                <Send size={13} />
                <span className="hidden md:inline">Publish</span>
              </button>

              <button
                type="button"
                data-tour="ci-check-btn"
                onClick={() => {
                  if (selectedService) setChkService(selectedService);
                  setShowCheckModal(true);
                }}
                className="cg-btn-accent px-2.5 py-1.5 text-xs"
              >
                <Zap size={13} />
                <span className="hidden sm:inline">CI Check</span>
              </button>

              <div className="mx-0.5 hidden h-5 w-px bg-slate-200 sm:block" />

              <div data-tour="workspace-api-key" className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={copyApiKey}
                  title="Copy API key"
                  className="cg-btn-ghost hidden px-2 py-1.5 text-xs md:inline-flex"
                >
                  {copiedKey ? (
                    <Check size={13} className="text-emerald-600" />
                  ) : (
                    <Key size={13} />
                  )}
                  <span>{copiedKey ? "Copied" : "API Key"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAccountModal(true)}
                  title="Workspace & account settings"
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white">
                    {currentUser.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">
                    {currentUser.name}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          </div>

          {/* Sub-bar: Clean Tab Navigation */}
          <nav className="-mb-px flex items-center gap-1 overflow-x-auto">
            {[
              {
                id: "services",
                label: "Services",
                icon: Server,
                count: services.length,
                tour: "tab-services",
              },
              {
                id: "contracts",
                label: "Contracts & Diff",
                icon: FileCode,
                count: contracts.length > 0 ? contracts.length : null,
                tour: "tab-contracts",
              },
              {
                id: "checks",
                label: "CI Checks",
                icon: Activity,
                count: checks.length,
                tour: "tab-checks",
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-tour={tab.tour}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                    isActive
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        isActive
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}

            {!checklistCompleted && (
              <button
                type="button"
                onClick={() => setShowChecklist((prev) => !prev)}
                className={`ml-auto inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                  showChecklist
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Compass size={14} />
                <span className="hidden sm:inline">Guide</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-6">
        {/* TAB 1: SERVICES */}
        {activeTab === "services" && (
          <div className="animate-fade-in">
            <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  Microservices Registry
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Manage registered services, inspect contract schemas, and log consumer field usage.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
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

                <button
                  type="button"
                  data-tour="consumer-usage-btn"
                  onClick={() => setShowConsumerModal(true)}
                  className="cg-btn-secondary"
                >
                  <Users size={14} />
                  Report Consumer Usage
                </button>

                <button
                  type="button"
                  onClick={() => setShowRegisterModal(true)}
                  className="cg-btn-primary"
                >
                  <Plus size={14} />
                  Register Service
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
                <h2 className="text-base font-semibold text-slate-900">
                  No services registered yet
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  Register your first microservice in{" "}
                  <span className="font-medium text-slate-700">{currentUser.email}</span> to start
                  publishing contracts and tracking consumer drift.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowRegisterModal(true)}
                    className="cg-btn-primary"
                  >
                    <Plus size={14} />
                    Register First Service
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRegName("checkout-service");
                      setRegRepoUrl("https://github.com/myorg/checkout-service");
                      setShowRegisterModal(true);
                    }}
                    className="cg-btn-secondary"
                  >
                    <Sparkles size={14} />
                    Prefill Sample Service
                  </button>
                </div>
              </div>
            ) : filteredServices.length === 0 ? (
              <div className="cg-card px-6 py-10 text-center">
                <p className="text-sm text-slate-500">
                  No services match <span className="font-mono font-medium text-slate-800">"{serviceSearch}"</span>.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredServices.map((service) => (
                  <div key={service.id} className="cg-card cg-card-hover flex flex-col p-5">
                    <div className="mb-4 flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                        <Server size={17} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-slate-900">
                          {service.name}
                        </h3>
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

                    <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                      <div>
                        <div className="text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                          Service ID
                        </div>
                        <div className="mt-0.5 font-mono text-xs font-medium text-slate-700">
                          {service.id ? service.id.substring(0, 8) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                          Created
                        </div>
                        <div className="mt-0.5 font-mono text-xs font-medium text-slate-700">
                          {new Date(service.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedService(service.name);
                          setActiveTab("contracts");
                        }}
                        className="cg-btn-primary py-2 text-xs"
                      >
                        Contracts
                        <ArrowRight size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConProducer(service.name);
                          setShowConsumerModal(true);
                        }}
                        className="cg-btn-secondary py-2 text-xs"
                      >
                        <Users size={13} />
                        Add Consumer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CONTRACT HISTORY & DIFF */}
        {activeTab === "contracts" && (
          <div className="animate-fade-in">
            <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  Contract History & Schema Inspector
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Browse published schema versions and inspect field definitions.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {services.length > 0 && (
                  <select
                    value={selectedService}
                    onChange={(e) => setSelectedService(e.target.value)}
                    className="cg-input w-auto min-w-[180px] py-2 font-mono text-xs font-medium"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setPubService(selectedService);
                    setShowPublishModal(true);
                  }}
                  className="cg-btn-primary"
                >
                  <Send size={14} />
                  Publish Version
                </button>
              </div>
            </div>

            {contracts.length === 0 ? (
              <div className="cg-card px-6 py-14 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                  <FileCode size={24} />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  No contracts published{selectedService ? ` for ${selectedService}` : ""}
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  Publish a versioned HTTP or event schema via the button below or{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    POST /contracts
                  </code>
                  .
                </p>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      setPubService(selectedService);
                      setShowPublishModal(true);
                    }}
                    className="cg-btn-primary"
                  >
                    <Send size={14} />
                    Publish Contract Version
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr]">
                {/* Left Sidebar: Version History */}
                <div className="cg-card flex flex-col overflow-hidden">
                  <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3">
                    <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                      Versions ({contracts.length})
                    </h2>
                  </div>
                  <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto">
                    {contracts.map((contract, index) => {
                      const isSelected = index === selectedContractIndex;
                      return (
                        <button
                          key={contract.id}
                          type="button"
                          onClick={() => setSelectedContractIndex(index)}
                          className={`flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition-colors ${
                            isSelected
                              ? "border-l-indigo-600 bg-indigo-50/50"
                              : "border-l-transparent hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono text-sm font-semibold ${
                                isSelected ? "text-indigo-700" : "text-slate-900"
                              }`}
                            >
                              v{contract.version}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(contract.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <span className="truncate font-mono text-xs text-slate-500">
                            {contract.endpoint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Panel: Schema Details */}
                <div className="cg-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-sm font-semibold text-indigo-700">
                          v{selectedContract?.version}
                        </span>
                        <code className="text-sm font-medium text-slate-800">
                          {selectedContract?.endpoint}
                        </code>
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                          {selectedContract?.schema?.interactionType || "http_response"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() => setSchemaViewMode("table")}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            schemaViewMode === "table"
                              ? "bg-white text-slate-900 shadow-2xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Table2 size={13} />
                          Fields
                        </button>
                        <button
                          type="button"
                          onClick={() => setSchemaViewMode("json")}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                            schemaViewMode === "json"
                              ? "bg-white text-slate-900 shadow-2xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Code2 size={13} />
                          JSON
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={copySelectedSchema}
                        className="cg-btn-secondary px-2.5 py-1.5 text-xs"
                      >
                        {copiedSchema ? (
                          <Check size={13} className="text-emerald-600" />
                        ) : (
                          <Copy size={13} />
                        )}
                        {copiedSchema ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>

                  <div className="p-5">
                    {schemaViewMode === "table" && selectedContractFields.length > 0 ? (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                              <th className="px-4 py-2.5">Field</th>
                              <th className="px-4 py-2.5">Type</th>
                              <th className="px-4 py-2.5">Requirement</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {selectedContractFields.map((field, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/70">
                                <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">
                                  {field.name}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                                    {field.type}
                                    {field.nullable ? " | null" : ""}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5">
                                  {field.required ? (
                                    <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                      Required
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                                      Optional
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
                        {JSON.stringify(selectedContract?.schema || selectedContract, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECENT CI CHECKS */}
        {activeTab === "checks" && (
          <div className="animate-fade-in">
            <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  CI/CD Contract Checks
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Audit log of schema drift checks and affected downstream consumers.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={14} className="text-slate-400" />
                  <select
                    value={checkServiceFilter}
                    onChange={(e) => setCheckServiceFilter(e.target.value)}
                    className="cg-input w-auto min-w-[170px] py-2 text-xs font-medium"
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
                  onClick={() => {
                    if (selectedService) setChkService(selectedService);
                    setShowCheckModal(true);
                  }}
                  className="cg-btn-accent"
                >
                  <Zap size={14} />
                  Run CI Check
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            {checks.length > 0 && (
              <div className="mb-5 grid grid-cols-3 gap-3 sm:max-w-md">
                <div className="cg-card px-4 py-3">
                  <div className="text-[11px] font-medium text-slate-500">Total</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900">
                    {checkStats.total}
                  </div>
                </div>
                <div className="cg-card px-4 py-3">
                  <div className="text-[11px] font-medium text-emerald-600">Passed</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-emerald-700">
                    {checkStats.passed}
                  </div>
                </div>
                <div className="cg-card px-4 py-3">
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
                <h2 className="text-base font-semibold text-slate-900">
                  No CI checks recorded yet
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  Trigger a check from the dashboard or run{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    node scripts/demo-e2e.js
                  </code>
                  .
                </p>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setShowCheckModal(true)}
                    className="cg-btn-accent"
                  >
                    <Zap size={14} />
                    Run CI Check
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
                                <div className="font-mono text-xs text-slate-500">
                                  {chk.endpoint}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-slate-700">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="text-slate-400">{chk.from_version || "none"}</span>
                                  <ArrowRight size={11} className="text-slate-400" />
                                  <span className="font-semibold text-slate-900">
                                    {chk.to_version}
                                  </span>
                                </span>
                              </td>
                              <td className="hidden px-4 py-3 text-xs text-slate-600 md:table-cell">
                                <div className="inline-flex items-center gap-1.5">
                                  <GitPullRequest size={13} className="text-slate-400" />
                                  <span>{chk.triggered_by || "CI Check"}</span>
                                </div>
                              </td>
                              <td className="hidden px-4 py-3 font-mono text-xs text-slate-500 sm:table-cell">
                                {new Date(chk.created_at).toLocaleTimeString()}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
                                  {isExpanded ? "Hide" : "Diff"}
                                  {isExpanded ? (
                                    <ChevronDown size={14} />
                                  ) : (
                                    <ChevronRight size={14} />
                                  )}
                                </span>
                              </td>
                            </tr>

                            {isExpanded && chk.diff_result?.changes && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="border-t border-slate-200 bg-slate-50/90 px-5 py-4"
                                >
                                  <div className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    Field Diff & Consumer Impact
                                  </div>

                                  {chk.diff_result.changes.length === 0 ? (
                                    <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                                      <Check size={15} />
                                      No breaking changes or field drift detected.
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

                                              {change.affectedConsumers?.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span className="text-xs font-medium text-slate-500">
                                                    Affected:
                                                  </span>
                                                  {change.affectedConsumers.map((c, i) => (
                                                    <span
                                                      key={i}
                                                      className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-xs font-medium text-rose-700"
                                                    >
                                                      {c}
                                                    </span>
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                            <p className="mt-1.5 text-xs text-slate-600">
                                              {change.detail}
                                            </p>
                                          </div>
                                        );
                                      })}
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
        )}
      </main>

      {/* MODAL 1: REGISTER SERVICE */}
      <Modal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        title="Register Microservice"
        subtitle="Add a producer or consumer service to your registry."
        icon={Server}
      >
        <form onSubmit={handleRegisterService} className="space-y-4">
          <div>
            <label className="cg-label">Service Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. user-service"
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              className="cg-input font-mono"
            />
          </div>

          <div>
            <label className="cg-label">Repository URL (optional)</label>
            <input
              type="text"
              placeholder="https://github.com/my-org/user-service"
              value={regRepoUrl}
              onChange={(e) => setRegRepoUrl(e.target.value)}
              className="cg-input"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowRegisterModal(false)}
              className="cg-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="cg-btn-primary">
              Register Service
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: PUBLISH CONTRACT */}
      <Modal
        open={showPublishModal}
        onClose={() => setShowPublishModal(false)}
        title="Publish Contract Schema"
        subtitle="Store a versioned HTTP or event payload contract."
        icon={FileCode}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handlePublishContract} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Microservice *</label>
              <input
                type="text"
                list="registered-services-list"
                required
                placeholder="e.g. user-service"
                value={pubService}
                onChange={(e) => setPubService(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Version *</label>
              <input
                type="text"
                required
                placeholder="e.g. 1.0.0"
                value={pubVersion}
                onChange={(e) => setPubVersion(e.target.value)}
                className="cg-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Endpoint / Topic *</label>
              <input
                type="text"
                required
                placeholder="/users/:id"
                value={pubEndpoint}
                onChange={(e) => setPubEndpoint(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Interaction Type</label>
              <select
                value={pubType}
                onChange={(e) => setPubType(e.target.value)}
                className="cg-input"
              >
                <option value="http_response">HTTP Response</option>
                <option value="http_request">HTTP Request</option>
                <option value="event">Async Event Payload</option>
              </select>
            </div>
          </div>

          <SchemaFieldsEditor
            mode={pubFieldsMode}
            setMode={setPubFieldsMode}
            fields={pubFields}
            setFields={setPubFields}
            jsonText={pubJsonText}
            setJsonText={setPubJsonText}
            label="Schema Fields"
            addLabel="Add Field"
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowPublishModal(false)}
              className="cg-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="cg-btn-primary">
              Publish Contract
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: REPORT CONSUMER USAGE */}
      <Modal
        open={showConsumerModal}
        onClose={() => setShowConsumerModal(false)}
        title="Report Consumer Usage"
        subtitle="Record which fields a downstream service reads."
        icon={Users}
      >
        <form onSubmit={handleReportConsumerUsage} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Consumer Service *</label>
              <input
                type="text"
                list="registered-services-list"
                required
                placeholder="e.g. order-service"
                value={conConsumer}
                onChange={(e) => setConConsumer(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Producer Service *</label>
              <input
                type="text"
                list="registered-services-list"
                required
                placeholder="e.g. user-service"
                value={conProducer}
                onChange={(e) => setConProducer(e.target.value)}
                className="cg-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Endpoint / Route *</label>
              <input
                type="text"
                required
                placeholder="/users/:id"
                value={conEndpoint}
                onChange={(e) => setConEndpoint(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Interaction Type</label>
              <select
                value={conType}
                onChange={(e) => setConType(e.target.value)}
                className="cg-input"
              >
                <option value="http_response">HTTP Response</option>
                <option value="http_request">HTTP Request</option>
                <option value="event">Async Event Payload</option>
              </select>
            </div>
          </div>

          <div>
            <label className="cg-label">Fields Used (comma-separated) *</label>
            <input
              type="text"
              required
              placeholder="id, email, role"
              value={conFieldsUsed}
              onChange={(e) => setConFieldsUsed(e.target.value)}
              className="cg-input font-mono"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Only changes impacting these fields will fail CI checks for this consumer.
            </p>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowConsumerModal(false)}
              className="cg-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="cg-btn-primary">
              Save Consumer Usage
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 4: TRIGGER CI CHECK */}
      <Modal
        open={showCheckModal}
        onClose={() => setShowCheckModal(false)}
        title="Run CI Contract Check"
        subtitle="Diff a proposed schema against the latest version and active consumers."
        icon={Zap}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleRunCheck} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Microservice *</label>
              <input
                type="text"
                list="registered-services-list"
                required
                placeholder="e.g. user-service"
                value={chkService}
                onChange={(e) => setChkService(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Proposed Version *</label>
              <input
                type="text"
                required
                placeholder="e.g. 2.0.0"
                value={chkVersion}
                onChange={(e) => setChkVersion(e.target.value)}
                className="cg-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Endpoint / Route *</label>
              <input
                type="text"
                required
                placeholder="/users/:id"
                value={chkEndpoint}
                onChange={(e) => setChkEndpoint(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Triggered By (PR / Commit)</label>
              <input
                type="text"
                placeholder="PR #42 (refactor/fields)"
                value={chkTriggeredBy}
                onChange={(e) => setChkTriggeredBy(e.target.value)}
                className="cg-input"
              />
            </div>
          </div>

          <SchemaFieldsEditor
            mode={chkFieldsMode}
            setMode={setChkFieldsMode}
            fields={chkFields}
            setFields={setChkFields}
            jsonText={chkJsonText}
            setJsonText={setChkJsonText}
            label="Proposed Contract Schema"
            addLabel="Add Field"
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowCheckModal(false)}
              className="cg-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="cg-btn-accent">
              <Zap size={14} />
              Run CI Check
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 5: WORKSPACE & ACCOUNT */}
      <Modal
        open={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        title="Workspace & API Key"
        subtitle="Manage your isolated registry, API key, and demo accounts."
        icon={SlidersHorizontal}
      >
        <div className="space-y-5">
          {/* Active User Card */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">{currentUser.name}</div>
                  <div className="text-xs text-slate-500">{currentUser.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="cg-btn-secondary border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-100"
              >
                <LogOut size={13} />
                Sign Out
              </button>
            </div>

            {/* API Key */}
            <div className="mt-4 border-t border-slate-200 pt-3.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Personal API Key (SDK & CI/CD)
                </span>
                <button
                  type="button"
                  onClick={handleRegenerateKey}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Regenerate
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={currentUser.apiKey || ""}
                  className="cg-input py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={copyApiKey}
                  className="cg-btn-primary shrink-0 px-3 py-1.5 text-xs"
                >
                  {copiedKey ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            {/* Onboarding Guide Toggle */}
            <div className="mt-3.5 flex items-center justify-between border-t border-slate-200 pt-3.5">
              <div>
                <div className="text-xs font-medium text-slate-700">Interactive Guide</div>
                <div className="text-[11px] text-slate-500">
                  {checklistCompleted ? "Completed" : "In progress"}
                </div>
              </div>
              {checklistCompleted ? (
                <button
                  type="button"
                  onClick={async () => {
                    await resetChecklistInDb();
                    setShowChecklist(true);
                    setShowAccountModal(false);
                    showToast("Guide reset.", "info");
                  }}
                  className="cg-btn-secondary px-2.5 py-1 text-xs"
                >
                  Restart Guide
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowChecklist(true);
                    setShowAccountModal(false);
                  }}
                  className="cg-btn-secondary px-2.5 py-1 text-xs"
                >
                  Open Guide
                </button>
              )}
            </div>
          </div>

          {/* Quick Demo Switcher */}
          <div>
            <div className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Switch Demo Workspace
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleLogin("demo@contractguard.io", "password123")}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  currentUser.email === "demo@contractguard.io"
                    ? "border-indigo-300 bg-indigo-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Demo User</div>
                <div className="text-[11px] text-slate-500">Preloaded services</div>
              </button>

              <button
                type="button"
                onClick={() => handleLogin("bob@contractguard.io", "password123")}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  currentUser.email === "bob@contractguard.io"
                    ? "border-indigo-300 bg-indigo-50/70"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Bob Developer</div>
                <div className="text-[11px] text-slate-500">Isolated workspace</div>
              </button>
            </div>
          </div>

          {/* Switch / Register Form */}
          <div className="border-t border-slate-200 pt-4">
            <div className="mb-3 inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  authMode === "login"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign In Another Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  authMode === "register"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Register New
              </button>
            </div>

            {authError && (
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertTriangle size={14} />
                <span>{authError}</span>
              </div>
            )}

            <form
              className="space-y-3"
              onSubmit={
                authMode === "login"
                  ? (e) => {
                      e.preventDefault();
                      handleLogin();
                    }
                  : handleRegister
              }
            >
              {authMode === "register" && (
                <div>
                  <label className="cg-label">Full Name / Team *</label>
                  <input
                    type="text"
                    required
                    placeholder="Alice Smith"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="cg-input"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="cg-label">Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="name@company.com"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="cg-input"
                  />
                </div>
                <div>
                  <label className="cg-label">Password *</label>
                  <input
                    type="password"
                    required
                    placeholder="Min 6 characters"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="cg-input"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="cg-btn-primary w-full py-2"
              >
                {authLoading
                  ? "Processing..."
                  : authMode === "login"
                  ? "Sign In"
                  : "Create Workspace"}
              </button>
            </form>
          </div>
        </div>
      </Modal>

      {/* INTERACTIVE GUIDE & SPOTLIGHT */}
      <FeatureChecklist
        isOpen={showChecklist}
        onToggle={() => setShowChecklist((prev) => !prev)}
        tourActive={tourActive}
        setTourActive={setTourActive}
        tourStepIndex={tourStepIndex}
        setTourStepIndex={setTourStepIndex}
        services={services}
        contracts={contracts}
        checks={checks}
        currentUser={currentUser}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenRegisterService={() => setShowRegisterModal(true)}
        onOpenPublishContract={() => {
          if (selectedService) setPubService(selectedService);
          setShowPublishModal(true);
        }}
        onOpenConsumerUsage={() => {
          if (selectedService) setConProducer(selectedService);
          setShowConsumerModal(true);
        }}
        onOpenRunCheck={() => {
          if (selectedService) setChkService(selectedService);
          setShowCheckModal(true);
        }}
        onOpenAccountModal={() => setShowAccountModal(true)}
        onRefresh={fetchData}
        isModalOpen={
          showRegisterModal ||
          showPublishModal ||
          showConsumerModal ||
          showCheckModal ||
          showAccountModal
        }
        checklistProgress={checklistProgress}
        checklistCompleted={checklistCompleted}
        onSaveProgress={saveChecklistToDb}
        onResetProgress={resetChecklistInDb}
        isLiveConnected={isLiveConnected}
        copiedKey={copiedKey}
        showToast={showToast}
      />
    </div>
  );
}
