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
  GitBranch,
  Download,
  Trash2,
  Bell,
  Share2,
  LayoutDashboard,
  Link2,
} from "lucide-react";
import FeatureChecklist from "./FeatureChecklist.tsx";
import InsightsTab from "./InsightsTab.tsx";
import GraphSimulatorTab from "./GraphSimulatorTab.tsx";
import OverviewTab from "./OverviewTab.tsx";
import AuthLandingView from "./AuthLandingView.tsx";
import ServicesTab from "./ServicesTab.tsx";
import ChecksTab from "./ChecksTab.tsx";
import CommandPalette from "./components/CommandPalette.tsx";
import {
  BrandMark,
  Modal,
  SchemaFieldsEditor,
  Toast,
  endpointsMatchUi,
  errorMessage,
  flattenSchemaRows,
  normalizeUsagePath,
} from "./components/ui.tsx";
import {
  buildDashboardPath,
  parseDashboardPath,
  pushDashboardRoute,
  type DashboardRoute,
  type DashboardTab,
} from "./lib/router.ts";
import type {
  CheckItem,
  ConsumerUsageItem,
  ContractItem,
  DashboardUser,
  GitHubRepoItem,
  GitHubStatus,
  InteractionType,
  SchemaField,
  ServiceItem,
  ToastState,
  ToastType,
} from "./types.ts";

const INTERACTION_LABELS: Record<string, string> = {
  http_response: "Response",
  http_request: "Request",
  event: "Event",
};

export default function App() {
  // Authentication State (HttpOnly Cookie + User profile)
  const [currentUser, setCurrentUser] = useState<DashboardUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [landingCodeTab, setLandingCodeTab] = useState("producer"); // "producer" | "consumer" | "ci"
  const [showAccountModal, setShowAccountModal] = useState(false);

  // Navigation & Data States (initialized from URL for deep-link support)
  const initialRoute = useMemo(
    () =>
      typeof window !== "undefined"
        ? parseDashboardPath(window.location.pathname, window.location.search)
        : ({ tab: "overview" } as DashboardRoute),
    []
  );
  const [activeTab, setActiveTabState] = useState<DashboardTab>(initialRoute.tab);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [serviceSearch, setServiceSearch] = useState("");
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [selectedService, setSelectedServiceState] = useState(initialRoute.service || "");
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [serviceConsumers, setServiceConsumers] = useState<ConsumerUsageItem[]>([]);
  const [selectedContractIndex, setSelectedContractIndex] = useState(0);
  const [compareContractIndex, setCompareContractIndex] = useState(1);
  const [schemaViewMode, setSchemaViewMode] = useState<"table" | "compare" | "json">("table");
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [expandedCheckId, setExpandedCheckIdState] = useState<string | null>(
    initialRoute.checkId || null
  );
  const [loading, setLoading] = useState(true);
  const [checkServiceFilter, setCheckServiceFilterState] = useState(
    initialRoute.tab === "checks" ? initialRoute.service || "" : ""
  );
  const [environment, setEnvironment] = useState<"production" | "staging" | "development">(
    "production"
  );
  const [graphTarget, setGraphTarget] = useState<{ service?: string; endpoint?: string }>({
    service: initialRoute.tab === "graph" ? initialRoute.service : undefined,
    endpoint: initialRoute.tab === "graph" ? initialRoute.endpoint : undefined,
  });

  function navigateTo(route: DashboardRoute, replace = false) {
    setActiveTabState(route.tab);
    if (route.tab === "contracts" && route.service !== undefined) {
      setSelectedServiceState(route.service);
    }
    if (route.tab === "checks") {
      if (route.checkId !== undefined) setExpandedCheckIdState(route.checkId || null);
      if (route.service !== undefined) setCheckServiceFilterState(route.service);
    }
    if (route.tab === "graph" && (route.service || route.endpoint)) {
      setGraphTarget({ service: route.service, endpoint: route.endpoint });
    }
    pushDashboardRoute(route, replace);
  }

  const setActiveTab = (tab: string) => {
    const nextTab = tab as DashboardTab;
    navigateTo({
      tab: nextTab,
      ...(nextTab === "contracts" && selectedService ? { service: selectedService } : {}),
      ...(nextTab === "checks" && checkServiceFilter ? { service: checkServiceFilter } : {}),
    });
  };

  const setSelectedService = (service: string) => {
    setSelectedServiceState(service);
    if (activeTab === "contracts") {
      pushDashboardRoute({ tab: "contracts", service: service || undefined });
    }
  };

  const setExpandedCheckId = (checkId: string | null) => {
    setExpandedCheckIdState(checkId);
    if (activeTab === "checks") {
      pushDashboardRoute({
        tab: "checks",
        ...(checkId ? { checkId } : {}),
        ...(checkServiceFilter ? { service: checkServiceFilter } : {}),
      });
    }
  };

  const setCheckServiceFilter = (service: string) => {
    setCheckServiceFilterState(service);
    if (activeTab === "checks") {
      pushDashboardRoute({
        tab: "checks",
        ...(expandedCheckId ? { checkId: expandedCheckId } : {}),
        ...(service ? { service } : {}),
      });
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const route = parseDashboardPath(window.location.pathname, window.location.search);
      setActiveTabState(route.tab);
      if (route.tab === "contracts" && route.service) {
        setSelectedServiceState(route.service);
      }
      if (route.tab === "checks") {
        setExpandedCheckIdState(route.checkId || null);
        setCheckServiceFilterState(route.service || "");
      }
      if (route.tab === "graph") {
        setGraphTarget({ service: route.service, endpoint: route.endpoint });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentUser]);

  // Modal Visibility States
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showConsumerModal, setShowConsumerModal] = useState(false);
  const [showCheckModal, setShowCheckModal] = useState(false);
  const [showGitHubModal, setShowGitHubModal] = useState(false);
  const [showMockModal, setShowMockModal] = useState(false);
  const [mockPayload, setMockPayload] = useState<string>("");
  const [mockLoading, setMockLoading] = useState(false);
  const [mockError, setMockError] = useState("");
  const [copiedMock, setCopiedMock] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);

  // GitHub OAuth & Repo Import States
  const [githubStatus, setGithubStatus] = useState<GitHubStatus>({
    configured: false,
    connected: false,
    username: null,
  });
  const [githubRepos, setGithubRepos] = useState<GitHubRepoItem[]>([]);
  const [githubReposLoading, setGithubReposLoading] = useState(false);
  const [githubRepoSearch, setGithubRepoSearch] = useState("");
  const [githubSpecPath, setGithubSpecPath] = useState("");
  const [scanningRepoId, setScanningRepoId] = useState<number | null>(null);

  // Workspace Alert & TTL Settings
  const [settingsWebhookUrl, setSettingsWebhookUrl] = useState("");
  const [settingsTtlDays, setSettingsTtlDays] = useState(30);
  const [settingsStaleDays, setSettingsStaleDays] = useState(14);
  const [savingSettings, setSavingSettings] = useState(false);
  const [checklistProgress, setChecklistProgress] = useState<Record<string, boolean>>({});
  const [checklistCompleted, setChecklistCompleted] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);

  // Toast Notification State
  const [toast, setToast] = useState<ToastState>({ visible: false, message: "", type: "info" });

  const showToast = (message: string, type: ToastType = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => {
      setToast((prev) => (prev.message === message ? { visible: false, message: "", type: "info" } : prev));
    }, 4000);
  };

  // Form States - Register Service
  const [regName, setRegName] = useState("");
  const [regRepoUrl, setRegRepoUrl] = useState("");
  const [regOwnerTeam, setRegOwnerTeam] = useState("");
  const [regContactEmail, setRegContactEmail] = useState("");
  const [regSlackChannel, setRegSlackChannel] = useState("");
  const [regSlackWebhookUrl, setRegSlackWebhookUrl] = useState("");

  // Form States - Publish Contract
  const [pubService, setPubService] = useState("");
  const [pubEndpoint, setPubEndpoint] = useState("/users/:id");
  const [pubType, setPubType] = useState<InteractionType>("http_response");
  const [pubVersion, setPubVersion] = useState("1.0.0");
  const [pubFieldsMode, setPubFieldsMode] = useState("builder");
  const [pubFields, setPubFields] = useState<SchemaField[]>([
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
  const [conType, setConType] = useState<InteractionType>("http_response");
  const [conFieldsUsed, setConFieldsUsed] = useState("id, email");

  // Form States - Run CI Check
  const [chkService, setChkService] = useState("");
  const [chkEndpoint, setChkEndpoint] = useState("/users/:id");
  const [chkType, setChkType] = useState<InteractionType>("http_response");
  const [chkVersion, setChkVersion] = useState("1.1.0");
  const [chkTriggeredBy, setChkTriggeredBy] = useState("PR #102 (feature/user-v2)");
  const [chkFieldsMode, setChkFieldsMode] = useState("builder");
  const [chkFields, setChkFields] = useState<SchemaField[]>([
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
  async function apiFetch(url: string, options: RequestInit = {}) {
    const headers: Record<string, string> = {
      ...(currentUser?.apiKey ? { "x-api-key": currentUser.apiKey } : {}),
      ...((options.headers as Record<string, string> | undefined) || {}),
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
  async function handleLogin(emailToUse?: string, passwordToUse?: string) {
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
      setAuthError(`Connection error: ${errorMessage(err)}`);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRegister(e?: React.FormEvent) {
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
      setAuthError(`Connection error: ${errorMessage(err)}`);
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
        setCurrentUser((prev) => (prev ? { ...prev, apiKey: data.apiKey } : prev));
        showToast("API key regenerated.", "success");
      } else {
        showToast(`Failed to regenerate API key: ${data.error}`, "danger");
      }
    } catch (err) {
      showToast(`Error: ${errorMessage(err)}`, "danger");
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

  async function saveChecklistToDb(items: Record<string, boolean>, completed: boolean) {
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

  async function fetchChecks(serviceFilter = "", env = environment) {
    try {
      const params = new URLSearchParams();
      if (serviceFilter) params.set("service", serviceFilter);
      if (env) params.set("environment", env);
      const qs = params.toString();
      const url = qs ? `/api/checks?${qs}` : "/api/checks";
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

  async function fetchGitHubStatus() {
    try {
      const res = await apiFetch("/api/github/status");
      if (res.ok) {
        setGithubStatus(await res.json());
      }
    } catch (err) {
      console.warn("Could not fetch GitHub status:", err);
    }
  }

  async function fetchGitHubRepos() {
    setGithubReposLoading(true);
    try {
      const res = await apiFetch("/api/github/repos");
      if (res.ok) {
        const data = await res.json();
        setGithubRepos(Array.isArray(data) ? data : []);
      } else {
        const err = await res.json();
        showToast(err.error || "Could not load GitHub repositories.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    } finally {
      setGithubReposLoading(false);
    }
  }

  async function handleScanGitHubRepo(repo: GitHubRepoItem, mode = "publish") {
    setScanningRepoId(repo.id);
    try {
      const res = await apiFetch("/api/github/repos/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: repo.owner,
          repo: repo.name,
          branch: repo.defaultBranch,
          specPath: githubSpecPath.trim() || undefined,
          mode,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const hasFail =
          Array.isArray(data.checks) &&
          data.checks.some((c: { verdict?: string }) => c.verdict === "fail");
        showToast(data.message || `Imported ${repo.name}.`, hasFail ? "warning" : "success");
        setShowGitHubModal(false);
        fetchData();
      } else {
        showToast(data.error || "Failed to scan repository.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    } finally {
      setScanningRepoId(null);
    }
  }

  async function handleDisconnectGitHub() {
    try {
      const res = await apiFetch("/api/github/disconnect", { method: "POST" });
      if (res.ok) {
        setGithubStatus((prev) => ({ ...prev, connected: false, username: null }));
        setGithubRepos([]);
        showToast("GitHub disconnected.", "info");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gh = params.get("github");
    if (gh === "connected") {
      showToast("GitHub connected. You can now import and scan repositories.", "success");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (gh === "signed_in") {
      showToast("Signed in with GitHub.", "success");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("github_error")) {
      const code = params.get("github_error");
      showToast(
        code === "not_configured"
          ? "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env to enable GitHub sign-in."
          : `GitHub sign-in failed (${code}).`,
        "warning"
      );
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (currentUser) {
      fetchData();
      fetchChecklist();
      fetchGitHubStatus();
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) {
      fetchChecks(checkServiceFilter, environment);
    }
  }, [checkServiceFilter, environment, currentUser]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiFetch("/api/auth/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alertWebhookUrl: settingsWebhookUrl.trim(),
          consumerTtlDays: Number(settingsTtlDays) || 30,
          staleTelemetryDays: Number(settingsStaleDays) || 14,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setCurrentUser(data.user);
        showToast("Workspace settings saved.", "success");
      } else {
        showToast(data.error || "Failed to save settings.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleDeleteConsumerUsage(usageId: string) {
    try {
      const res = await apiFetch(`/api/consumers/${usageId}`, { method: "DELETE" });
      if (res.ok) {
        setServiceConsumers((prev) => prev.filter((c) => c.id !== usageId));
        showToast("Consumer dependency removed.", "info");
        fetchData();
      } else {
        const data = await res.json();
        showToast(data.error || "Failed to remove consumer.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    }
  }

  useEffect(() => {
    if (currentUser) {
      setSettingsWebhookUrl(currentUser.alertWebhookUrl || "");
      setSettingsTtlDays(currentUser.consumerTtlDays || 30);
      setSettingsStaleDays(currentUser.staleTelemetryDays || 14);
    }
  }, [
    currentUser?.id,
    currentUser?.alertWebhookUrl,
    currentUser?.consumerTtlDays,
    currentUser?.staleTelemetryDays,
  ]);

  useEffect(() => {
    if (!selectedService || !isLiveConnected || !currentUser) return;
    apiFetch(
      `/api/services/${encodeURIComponent(selectedService)}/contracts?environment=${encodeURIComponent(environment)}`
    )
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setContracts(list);
        setSelectedContractIndex(0);
        setCompareContractIndex(list.length > 1 ? 1 : 0);
      })
      .catch((err) => console.error("Contracts fetch error:", err));

    apiFetch(
      `/api/consumers?producer=${encodeURIComponent(selectedService)}&environment=${encodeURIComponent(environment)}`
    )
      .then((res) => res.json())
      .then((data) => {
        setServiceConsumers(Array.isArray(data) ? data : []);
      })
      .catch((err) => console.error("Consumers fetch error:", err));
  }, [selectedService, environment, isLiveConnected, currentUser]);

  // Handlers for API submissions
  function openServiceModal(service?: ServiceItem) {
    setRegName(service?.name || "");
    setRegRepoUrl(service?.repo_url || "");
    setRegOwnerTeam(service?.ownerTeam ?? service?.owner_team ?? "");
    setRegContactEmail(service?.contactEmail ?? service?.contact_email ?? "");
    setRegSlackChannel(service?.slackChannel ?? service?.slack_channel ?? "");
    setRegSlackWebhookUrl(service?.slackWebhookUrl ?? service?.slack_webhook_url ?? "");
    setShowRegisterModal(true);
  }

  async function handleRegisterService(e: React.FormEvent) {
    e.preventDefault();
    if (!regName.trim()) return;
    try {
      const res = await apiFetch("/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          repoUrl: regRepoUrl.trim(),
          ownerTeam: regOwnerTeam.trim(),
          contactEmail: regContactEmail.trim(),
          slackChannel: regSlackChannel.trim(),
          slackWebhookUrl: regSlackWebhookUrl.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Saved service "${data.name}".`, "success");
        setShowRegisterModal(false);
        setRegName("");
        setRegRepoUrl("");
        setRegOwnerTeam("");
        setRegContactEmail("");
        setRegSlackChannel("");
        setRegSlackWebhookUrl("");
        fetchData();
      } else {
        showToast(data.error || "Failed to save service.", "danger");
      }
    } catch (err) {
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    }
  }

  async function handlePublishContract(e: React.FormEvent) {
    e.preventDefault();
    const serviceName = pubService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !pubEndpoint.trim() || !pubVersion.trim()) {
      showToast("Please complete all required fields.", "warning");
      return;
    }

    let parsedFields: SchemaField[] = [];
    try {
      parsedFields = pubFieldsMode === "builder" ? pubFields : JSON.parse(pubJsonText);
    } catch (err) {
      showToast(`Invalid Fields JSON: ${errorMessage(err)}`, "danger");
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
          environment,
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
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    }
  }

  async function handleReportConsumerUsage(e: React.FormEvent) {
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
          environment,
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
      showToast(`Network error: ${errorMessage(err)}`, "danger");
    }
  }

  async function handleRunCheck(e: React.FormEvent) {
    e.preventDefault();
    const serviceName = chkService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !chkEndpoint.trim() || !chkVersion.trim()) {
      showToast("Please complete all required CI check fields.", "warning");
      return;
    }

    let parsedFields: SchemaField[] = [];
    try {
      parsedFields = chkFieldsMode === "builder" ? chkFields : JSON.parse(chkJsonText);
    } catch (err) {
      showToast(`Invalid Check Schema JSON: ${errorMessage(err)}`, "danger");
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
          environment,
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
      showToast(`Network error: ${errorMessage(err)}`, "danger");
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
  const flattenedSelectedFields = useMemo(
    () => flattenSchemaRows(selectedContractFields),
    [selectedContractFields]
  );

  const endpointConsumers = useMemo(() => {
    if (!selectedContract) return [];
    const type = selectedContract.schema?.interactionType || selectedContract.interaction_type;
    return serviceConsumers.filter(
      (c) =>
        endpointsMatchUi(c.endpoint, selectedContract.endpoint) &&
        (!c.interactionType || !type || c.interactionType === type)
    );
  }, [serviceConsumers, selectedContract]);

  const versionDiffItems = useMemo(() => {
    const base = contracts[compareContractIndex];
    const next = selectedContract;
    if (!base || !next || base.id === next.id) return [];
    const oldFields = new Map(
      flattenSchemaRows(base.schema?.fields || []).map((row) => [row.path, row.field])
    );
    const newFields = new Map(
      flattenSchemaRows(next.schema?.fields || []).map((row) => [row.path, row.field])
    );
    const diffs: { name: string; kind: "added" | "removed" | "changed"; detail: string }[] = [];

    for (const [path, oldF] of oldFields.entries()) {
      const newF = newFields.get(path);
      if (!newF) {
        diffs.push({ name: path, kind: "removed", detail: `Removed (${oldF.type})` });
      } else {
        if (oldF.type !== newF.type) {
          diffs.push({ name: path, kind: "changed", detail: `Type: ${oldF.type} -> ${newF.type}` });
        }
        if (Boolean(oldF.required) !== Boolean(newF.required)) {
          diffs.push({
            name: path,
            kind: "changed",
            detail: newF.required ? "Optional -> Required" : "Required -> Optional",
          });
        }
        if (Boolean(oldF.nullable) !== Boolean(newF.nullable)) {
          diffs.push({
            name: path,
            kind: "changed",
            detail: newF.nullable ? "Non-null -> Nullable" : "Nullable -> Non-null",
          });
        }
        if ((oldF.format || "") !== (newF.format || "")) {
          diffs.push({
            name: path,
            kind: "changed",
            detail: `Format: ${oldF.format || "none"} -> ${newF.format || "none"}`,
          });
        }
        const oldEnumKey = JSON.stringify(oldF.enum || []);
        const newEnumKey = JSON.stringify(newF.enum || []);
        if (oldEnumKey !== newEnumKey) {
          diffs.push({
            name: path,
            kind: "changed",
            detail: `Enum: [${(oldF.enum || []).join(", ")}] -> [${(newF.enum || []).join(", ")}]`,
          });
        }
      }
    }
    for (const [path, newF] of newFields.entries()) {
      if (!oldFields.has(path)) {
        diffs.push({
          name: path,
          kind: "added",
          detail: `Added (${newF.type}, ${newF.required ? "required" : "optional"})`,
        });
      }
    }
    return diffs;
  }, [contracts, selectedContract, compareContractIndex]);

  const copySelectedSchema = () => {
    if (!selectedContract) return;
    navigator.clipboard.writeText(
      JSON.stringify(selectedContract.schema || selectedContract, null, 2)
    );
    setCopiedSchema(true);
    showToast("Schema JSON copied.", "success");
    setTimeout(() => setCopiedSchema(false), 2500);
  };

  async function handlePreviewMockPayload() {
    if (!selectedContract || !selectedService) return;
    setShowMockModal(true);
    setMockLoading(true);
    setMockError("");
    setMockPayload("");
    setCopiedMock(false);
    try {
      const res = await apiFetch("/api/mock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: selectedService,
          endpoint: selectedContract.endpoint,
          version: selectedContract.version,
          environment,
          interactionType:
            selectedContract.schema?.interactionType || selectedContract.interaction_type,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMockPayload(JSON.stringify(data.payload, null, 2));
      } else {
        setMockError(data.error || "Failed to generate mock payload.");
      }
    } catch (err) {
      setMockError(`Network error: ${errorMessage(err)}`);
    } finally {
      setMockLoading(false);
    }
  }

  const copyMockPayload = () => {
    if (!mockPayload) return;
    navigator.clipboard.writeText(mockPayload);
    setCopiedMock(true);
    showToast("Mock payload copied.", "success");
    setTimeout(() => setCopiedMock(false), 2500);
  };

  const selectedMockEndpointPath = useMemo(() => {
    if (!selectedContract || !selectedService) return "";
    const rawPath = selectedContract.endpoint
      .replace(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+/i, "")
      .trim();
    const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    return `/mock/${encodeURIComponent(selectedService)}${normalizedPath}?version=${encodeURIComponent(selectedContract.version)}`;
  }, [selectedContract, selectedService]);

  const renderCheckDiff = (chk: CheckItem) => {
    const isFail = chk.verdict === "fail";
    const changes = chk.diff_result?.changes;
    if (!changes) return null;
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Changes
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {isFail && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const breaking = changes.filter((c) => c.severity === "breaking");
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

        {changes.length === 0 ? (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <Check size={15} />
            No breaking changes found.
          </div>
        ) : (
          <div className="space-y-2.5">
            {changes.map((change, idx) => {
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
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                          isBreaking
                            ? "bg-rose-100 text-rose-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {change.severity}
                      </span>
                      <code className="break-all text-sm font-semibold text-slate-900">
                        {change.path}
                      </code>
                    </div>

                    {change.affectedConsumers && change.affectedConsumers.length > 0 && (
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
                        last reported {s.daysSinceLastReport}d ago
                        (threshold: {s.thresholdDays}d).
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
      </>
    );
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
      <AuthLandingView
        toast={toast}
        onDismissToast={() => setToast({ visible: false, message: "", type: "info" })}
        authMode={authMode}
        setAuthMode={setAuthMode}
        authName={authName}
        setAuthName={setAuthName}
        authEmail={authEmail}
        setAuthEmail={setAuthEmail}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        authError={authError}
        setAuthError={setAuthError}
        authLoading={authLoading}
        onLogin={handleLogin}
        onRegister={handleRegister}
        landingCodeTab={landingCodeTab}
        setLandingCodeTab={setLandingCodeTab}
        showChecklist={showChecklist}
        setShowChecklist={setShowChecklist}
        tourActive={tourActive}
        setTourActive={setTourActive}
        tourStepIndex={tourStepIndex}
        setTourStepIndex={setTourStepIndex}
        showToast={showToast}
      />
    );
  }

  // 3. Authenticated Workspace Dashboard
  const navTabs = [
    {
      id: "overview",
      label: "Overview",
      shortLabel: "Overview",
      icon: LayoutDashboard,
      count: null,
    },
    {
      id: "services",
      label: "Services",
      shortLabel: "Services",
      icon: Server,
      count: services.length,
      tour: "tab-services",
    },
    {
      id: "contracts",
      label: "Contracts",
      shortLabel: "Contracts",
      icon: FileCode,
      count: contracts.length > 0 ? contracts.length : null,
      tour: "tab-contracts",
    },
    {
      id: "checks",
      label: "Checks",
      shortLabel: "Checks",
      icon: Activity,
      count: checks.length,
      tour: "tab-checks",
    },
    {
      id: "insights",
      label: "Insights & Schema",
      shortLabel: "Insights",
      icon: Sparkles,
      count: null,
    },
    {
      id: "graph",
      label: "Graph & Simulator",
      shortLabel: "Graph",
      icon: Share2,
      count: null,
    },
  ];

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
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6">
          {/* Top Row: Brand, Quick Actions, Workspace Controls */}
          <div className="flex h-14 items-center justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <BrandMark size={30} />
              <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
                ContractGuard
              </span>
              <span
                title={isLiveConnected ? "Connected" : "Offline"}
                aria-label={isLiveConnected ? "Connected" : "Offline"}
                className={`h-2 w-2 shrink-0 rounded-full sm:hidden ${
                  isLiveConnected ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />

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
                <select
                  aria-label="Environment"
                  value={environment}
                  onChange={(e) =>
                    setEnvironment(e.target.value as "production" | "staging" | "development")
                  }
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="production">prod</option>
                  <option value="staging">staging</option>
                  <option value="development">dev</option>
                </select>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <select
                aria-label="Environment"
                value={environment}
                onChange={(e) =>
                  setEnvironment(e.target.value as "production" | "staging" | "development")
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none sm:hidden"
              >
                <option value="production">prod</option>
                <option value="staging">staging</option>
                <option value="development">dev</option>
              </select>

              <button
                type="button"
                onClick={fetchData}
                title="Refresh data"
                aria-label="Refresh data"
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 sm:hidden"
              >
                <RefreshCw size={14} />
              </button>

              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                title="Quick search (Ctrl+K / Cmd+K)"
                aria-label="Quick search"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-700 lg:px-2.5 lg:py-1.5"
              >
                <Search size={14} className="lg:h-[13px] lg:w-[13px]" />
                <span className="hidden lg:inline">Jump to...</span>
                <kbd className="hidden rounded border border-slate-200 bg-white px-1 py-0.2 font-mono text-[10px] text-slate-400 lg:inline">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                data-tour="register-service-btn"
                onClick={() => openServiceModal()}
                className="cg-btn-primary hidden px-2.5 py-1.5 text-xs sm:inline-flex"
              >
                <Plus size={14} />
                <span>Service</span>
              </button>

              <button
                type="button"
                data-tour="publish-contract-btn"
                onClick={() => {
                  if (selectedService) setPubService(selectedService);
                  setShowPublishModal(true);
                }}
                className="cg-btn-secondary hidden px-2.5 py-1.5 text-xs sm:inline-flex"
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
                className="cg-btn-accent hidden px-2.5 py-1.5 text-xs sm:inline-flex"
              >
                <Zap size={13} />
                <span>Run Check</span>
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
                  aria-label="Workspace and account settings"
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 sm:px-2.5 sm:py-1.5"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white sm:h-5 sm:w-5 sm:text-[10px]">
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
                  className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 sm:inline-flex"
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          </div>

          {/* Sub-bar: Desktop & Tablet Tab Navigation (mobile uses fixed bottom bar) */}
          <nav className="-mb-px hidden items-center gap-1 md:flex">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-tour={tab.tour}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                    isActive
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  <Icon size={14} />
                  <span className="lg:hidden">{tab.shortLabel}</span>
                  <span className="hidden lg:inline">{tab.label}</span>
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
                <span>Guide</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Mobile Bottom Navigation (zero sideways scrolling) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-100 grid grid-cols-6 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xs md:hidden"
      >
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-tour={tab.tour}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 border-t-2 px-1 py-2 text-[10px] font-medium transition-colors ${
                isActive
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <span className="relative">
                <Icon size={17} />
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[15px] rounded-full px-1 text-center font-mono text-[9px] leading-[15px] font-semibold ${
                      isActive
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {tab.count > 99 ? "99+" : tab.count}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate leading-none">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 pt-5 pb-20 sm:px-6 md:py-7">
        {/* TAB 0: OVERVIEW */}
        {activeTab === "overview" && (
          <OverviewTab
            services={services}
            checks={checks}
            loading={loading}
            onOpenService={(name) => navigateTo({ tab: "contracts", service: name })}
            onOpenCheck={(checkId) => navigateTo({ tab: "checks", checkId })}
            onOpenTab={(tab) => navigateTo({ tab })}
            onAddService={() => openServiceModal()}
            onPublishContract={() => {
              if (selectedService) setPubService(selectedService);
              setShowPublishModal(true);
            }}
            onRunCheck={() => {
              if (selectedService) setChkService(selectedService);
              setShowCheckModal(true);
            }}
          />
        )}

        {/* TAB 1: SERVICES */}
        {activeTab === "services" && (
          <ServicesTab
            services={services}
            filteredServices={filteredServices}
            loading={loading}
            serviceSearch={serviceSearch}
            setServiceSearch={setServiceSearch}
            onOpenGitHubModal={() => {
              setShowGitHubModal(true);
              if (githubStatus.connected) fetchGitHubRepos();
            }}
            onOpenConsumerModal={(producer) => {
              if (producer) setConProducer(producer);
              setShowConsumerModal(true);
            }}
            onOpenServiceModal={openServiceModal}
            onNavigate={navigateTo}
          />
        )}

        {/* TAB 2: CONTRACT HISTORY & DIFF */}
        {activeTab === "contracts" && (
          <div className="animate-fade-in">
            <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  Contracts
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Version history and field definitions for each endpoint.
                </p>
              </div>

              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                {services.length > 0 && (
                  <select
                    value={selectedService}
                    onChange={(e) => setSelectedService(e.target.value)}
                    className="cg-input w-full py-2 font-mono text-xs font-medium sm:w-auto sm:min-w-[180px]"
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
                  data-tour="publish-contract-btn"
                  onClick={() => {
                    setPubService(selectedService);
                    setShowPublishModal(true);
                  }}
                  className="cg-btn-primary w-full sm:w-auto"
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
                  Publish a version to start tracking fields and breaking changes.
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
                  <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto lg:max-h-[540px]">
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
                              {contract.created_at ? new Date(contract.created_at).toLocaleDateString() : ""}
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
                <div className="cg-card min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-sm font-semibold text-indigo-700">
                          v{selectedContract?.version}
                        </span>
                        <code className="break-all text-sm font-medium text-slate-800">
                          {selectedContract?.endpoint}
                        </code>
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {INTERACTION_LABELS[selectedContract?.schema?.interactionType || ""] || "Response"}
                        </span>
                      </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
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
                        {contracts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSchemaViewMode("compare")}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                              schemaViewMode === "compare"
                                ? "bg-white text-slate-900 shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <GitCompare size={13} />
                            Compare
                          </button>
                        )}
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
                        onClick={handlePreviewMockPayload}
                        className="cg-btn-accent px-2.5 py-1.5 text-xs"
                      >
                        <Terminal size={13} />
                        Preview Mock Payload
                      </button>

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

                  <div className="p-4 sm:p-5">
                    {schemaViewMode === "compare" && contracts.length > 1 ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span>Compare</span>
                          <select
                            value={compareContractIndex}
                            onChange={(e) => setCompareContractIndex(Number(e.target.value))}
                            className="cg-input w-full max-w-full py-1 font-mono text-xs sm:w-auto"
                          >
                            {contracts.map((c, idx) => (
                              <option key={c.id} value={idx}>
                                v{c.version} ({c.endpoint})
                              </option>
                            ))}
                          </select>
                          <ArrowRight size={13} className="text-slate-400" />
                          <span className="rounded bg-indigo-50 px-2 py-1 font-mono font-semibold text-indigo-700">
                            v{selectedContract?.version}
                          </span>
                        </div>

                        {versionDiffItems.length === 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                            No field differences between these versions.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {versionDiffItems.map((item, idx) => (
                              <div
                                key={idx}
                                className={`flex flex-col gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
                                  item.kind === "removed"
                                    ? "border-rose-200 bg-rose-50/50 text-rose-800"
                                    : item.kind === "added"
                                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-800"
                                    : "border-amber-200 bg-amber-50/50 text-amber-900"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase">
                                    {item.kind}
                                  </span>
                                  <code className="break-all font-semibold">{item.name}</code>
                                </div>
                                <span className="shrink-0">{item.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : schemaViewMode === "table" && selectedContractFields.length > 0 ? (
                      <>
                      {/* Mobile Stacked Field Cards */}
                      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 sm:hidden">
                        {flattenedSelectedFields.map((row) => {
                          const { field, path, label, depth } = row;
                          const normalizedPath = normalizeUsagePath(path);
                          const readers = endpointConsumers
                            .filter((c) =>
                              (c.fieldsUsed || []).some((u) => {
                                const nu = normalizeUsagePath(u);
                                return (
                                  nu === normalizedPath ||
                                  nu.startsWith(`${normalizedPath}.`)
                                );
                              })
                            )
                            .map((c) => c.consumerService);
                          return (
                            <div key={path} className="space-y-1.5 px-3.5 py-3 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className="inline-flex min-w-0 items-center gap-1 break-all font-mono font-medium text-slate-900"
                                  style={{ paddingLeft: `${depth * 10}px` }}
                                >
                                  {depth > 0 && <span className="text-slate-300">└</span>}
                                  <span title={path}>{label}</span>
                                </span>
                                {field.required ? (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                                    Required
                                  </span>
                                ) : (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                    Optional
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                                  {field.type}
                                  {field.nullable ? " | null" : ""}
                                </span>
                                {field.format && (
                                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700">
                                    {field.format}
                                  </span>
                                )}
                                {field.enum && field.enum.length > 0 && (
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-800">
                                    enum({field.enum.length})
                                  </span>
                                )}
                                {field.deprecated && (
                                  <span
                                    title={[
                                      field.replacementField
                                        ? `Use ${field.replacementField}`
                                        : null,
                                      field.sunsetDate ? `Sunset: ${field.sunsetDate}` : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                    className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                                  >
                                    Deprecated
                                    {field.replacementField
                                      ? ` → ${field.replacementField}`
                                      : ""}
                                  </span>
                                )}
                              </div>
                              {readers.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {readers.map((r) => (
                                    <span
                                      key={r}
                                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700"
                                    >
                                      {r}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden overflow-x-auto rounded-lg border border-slate-200 sm:block">
                        <table className="w-full border-collapse text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                              <th className="px-4 py-2.5">Field</th>
                              <th className="px-4 py-2.5">Type</th>
                              <th className="px-4 py-2.5">Requirement</th>
                              <th className="px-4 py-2.5">Used By</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {flattenedSelectedFields.map((row) => {
                              const { field, path, label, depth } = row;
                              const normalizedPath = normalizeUsagePath(path);
                              const readers = endpointConsumers
                                .filter((c) =>
                                  (c.fieldsUsed || []).some((u) => {
                                    const nu = normalizeUsagePath(u);
                                    return (
                                      nu === normalizedPath ||
                                      nu.startsWith(`${normalizedPath}.`)
                                    );
                                  })
                                )
                                .map((c) => c.consumerService);
                              return (
                                <tr key={path} className="hover:bg-slate-50/70">
                                  <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900">
                                    <span
                                      className="inline-flex items-center gap-1"
                                      style={{ paddingLeft: `${depth * 14}px` }}
                                    >
                                      {depth > 0 && (
                                        <span className="text-slate-300">└</span>
                                      )}
                                      <span title={path}>{label}</span>
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                                        {field.type}
                                        {field.nullable ? " | null" : ""}
                                      </span>
                                      {field.format && (
                                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700">
                                          {field.format}
                                        </span>
                                      )}
                                      {field.enum && field.enum.length > 0 && (
                                        <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-800">
                                          enum({field.enum.length})
                                        </span>
                                      )}
                                      {field.deprecated && (
                                        <span
                                          title={[
                                            field.replacementField
                                              ? `Use ${field.replacementField}`
                                              : null,
                                            field.sunsetDate ? `Sunset: ${field.sunsetDate}` : null,
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                          className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                                        >
                                          Deprecated
                                          {field.replacementField
                                            ? ` → ${field.replacementField}`
                                            : ""}
                                        </span>
                                      )}
                                    </div>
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
                                  <td className="px-4 py-2.5">
                                    {readers.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {readers.map((r) => (
                                          <span
                                            key={r}
                                            className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700"
                                          >
                                            {r}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400">Unused</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </>
                    ) : (
                      <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
                        {JSON.stringify(selectedContract?.schema || selectedContract, null, 2)}
                      </pre>
                    )}

                    {/* Active Consumers for this Service */}
                    {serviceConsumers.length > 0 && (
                      <div className="mt-6 border-t border-slate-200 pt-5">
                        <h3 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                          Active Consumers ({serviceConsumers.length})
                        </h3>
                        <div className="space-y-2">
                          {serviceConsumers.map((c) => {
                            const staleThreshold = currentUser?.staleTelemetryDays || 14;
                            const daysSince = c.lastReportedAt
                              ? Math.floor(
                                  (Date.now() - Date.parse(c.lastReportedAt)) /
                                    (24 * 60 * 60 * 1000)
                                )
                              : 0;
                            const isStale = Boolean(c.lastReportedAt) && daysSince >= staleThreshold;
                            return (
                              <div
                                key={c.id}
                                className={`flex items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs sm:items-center ${
                                  isStale
                                    ? "border-amber-200 bg-amber-50/50"
                                    : "border-slate-200 bg-slate-50/70"
                                }`}
                              >
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <span className="font-semibold text-slate-900">
                                    {c.consumerService}
                                  </span>
                                  {isStale && (
                                    <span
                                      title={`Last reported ${daysSince} days ago (threshold: ${staleThreshold}d)`}
                                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800"
                                    >
                                      <AlertTriangle size={10} />
                                      Stale ({daysSince}d)
                                    </span>
                                  )}
                                  <code className="break-all text-slate-500">{c.endpoint}</code>
                                  <div className="flex flex-wrap gap-1">
                                    {(c.fieldsUsed || []).map((f) => (
                                      <span
                                        key={f}
                                        className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200"
                                      >
                                        {f}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteConsumerUsage(c.id)}
                                  title="Remove consumer usage"
                                  className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECENT CI CHECKS */}
        {activeTab === "checks" && (
          <ChecksTab
            services={services}
            checks={checks}
            checkStats={checkStats}
            checkServiceFilter={checkServiceFilter}
            setCheckServiceFilter={setCheckServiceFilter}
            expandedCheckId={expandedCheckId}
            setExpandedCheckId={setExpandedCheckId}
            onRunCheck={() => {
              if (selectedService) setChkService(selectedService);
              setShowCheckModal(true);
            }}
            showToast={showToast}
          />
        )}

        {/* TAB 4: INSIGHTS & SCHEMA TOOLS */}
        {activeTab === "insights" && (
          <InsightsTab
            apiFetch={apiFetch}
            services={services}
            environment={environment}
            showToast={showToast}
            onContractsImported={fetchData}
            onSimulateEndpoint={(service, endpoint) =>
              navigateTo({ tab: "graph", service, endpoint })
            }
          />
        )}

        {/* TAB 5: DEPENDENCY GRAPH & WHAT-IF SIMULATOR */}
        {activeTab === "graph" && (
          <GraphSimulatorTab
            apiFetch={apiFetch}
            services={services}
            showToast={showToast}
            initialService={graphTarget.service}
            initialEndpoint={graphTarget.endpoint}
          />
        )}
      </main>

      {/* MODAL 1: REGISTER SERVICE */}
      <Modal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        title="Service & Ownership"
        subtitle="Register or update a service's ownership and alert routing."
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Owner Team</label>
              <input
                type="text"
                placeholder="e.g. Checkout Platform"
                value={regOwnerTeam}
                onChange={(e) => setRegOwnerTeam(e.target.value)}
                className="cg-input"
              />
            </div>

            <div>
              <label className="cg-label">Contact Email</label>
              <input
                type="email"
                placeholder="team@company.com"
                value={regContactEmail}
                onChange={(e) => setRegContactEmail(e.target.value)}
                className="cg-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="cg-label">Slack Channel</label>
              <input
                type="text"
                placeholder="#checkout-alerts"
                value={regSlackChannel}
                onChange={(e) => setRegSlackChannel(e.target.value)}
                className="cg-input font-mono"
              />
            </div>

            <div>
              <label className="cg-label">Team Webhook URL</label>
              <input
                type="url"
                placeholder="https://hooks.slack.com/services/..."
                value={regSlackWebhookUrl}
                onChange={(e) => setRegSlackWebhookUrl(e.target.value)}
                className="cg-input"
              />
            </div>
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
              Save Service
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: PUBLISH CONTRACT */}
      <Modal
        open={showPublishModal}
        onClose={() => setShowPublishModal(false)}
        title="Publish Contract"
        subtitle="Save a new schema version for an endpoint."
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
                onChange={(e) => setPubType(e.target.value as InteractionType)}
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
        title="Add Consumer"
        subtitle="Record which fields another service reads."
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
                onChange={(e) => setConType(e.target.value as InteractionType)}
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
        title="Run Schema Check"
        subtitle="Check a proposed update against active consumers."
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
        subtitle="Manage your account, API key, alerts, and retention settings."
        icon={SlidersHorizontal}
      >
        <div className="space-y-5">
          {/* Active User Card */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900">{currentUser.name}</div>
                  <div className="truncate text-xs text-slate-500">{currentUser.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="cg-btn-secondary shrink-0 border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-100"
              >
                <LogOut size={13} />
                Sign Out
              </button>
            </div>

            {/* API Key */}
            <div className="mt-4 border-t border-slate-200 pt-3.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">API Key</span>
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

            {/* Alerts & Consumer TTL Settings */}
            <form
              onSubmit={handleSaveSettings}
              className="mt-3.5 space-y-3 border-t border-slate-200 pt-3.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Bell size={13} className="text-indigo-600" />
                Alerts & Field Retention
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_95px_95px]">
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-[11px] text-slate-500">
                    Alert Webhook URL (Slack / Discord)
                  </label>
                  <input
                    type="url"
                    placeholder="https://hooks.slack.com/services/..."
                    value={settingsWebhookUrl}
                    onChange={(e) => setSettingsWebhookUrl(e.target.value)}
                    className="cg-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">
                    Field TTL (d)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settingsTtlDays}
                    onChange={(e) => setSettingsTtlDays(Number(e.target.value) || 1)}
                    className="cg-input py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">
                    Stale Warn (d)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settingsStaleDays}
                    onChange={(e) => setSettingsStaleDays(Number(e.target.value) || 1)}
                    className="cg-input py-1.5 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="cg-btn-secondary px-3 py-1 text-xs"
                >
                  {savingSettings ? "Saving..." : "Save Settings"}
                </button>
              </div>
            </form>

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

          {/* Switch / Register Form */}
          <div className="border-t border-slate-200 pt-4">
            <div className="mb-3 grid w-full grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:inline-flex sm:w-auto">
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

      {/* MODAL 6: IMPORT FROM GITHUB */}
      <Modal
        open={showGitHubModal}
        onClose={() => setShowGitHubModal(false)}
        title="Import from GitHub"
        subtitle="Connect GitHub to import repositories and auto-scan OpenAPI or contracts.json."
        icon={GitBranch}
        maxWidth="max-w-xl"
      >
        {!githubStatus.connected ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              {githubStatus.configured ? (
                <p>
                  Connect your GitHub account to browse your repositories and automatically extract
                  schemas from <code className="rounded bg-white px-1.5 py-0.5 text-xs">openapi.json</code>,{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 text-xs">swagger.json</code>, or{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 text-xs">contracts.json</code>.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="font-medium text-slate-800">GitHub OAuth is not configured yet.</p>
                  <p className="text-xs leading-relaxed text-slate-500">
                    Create a GitHub OAuth App with callback{" "}
                    <code className="break-all rounded bg-white px-1.5 py-0.5">
                      http://localhost:4000/auth/github/callback
                    </code>{" "}
                    and set <code className="rounded bg-white px-1.5 py-0.5">GITHUB_CLIENT_ID</code>{" "}
                    and <code className="rounded bg-white px-1.5 py-0.5">GITHUB_CLIENT_SECRET</code>{" "}
                    in <code className="rounded bg-white px-1.5 py-0.5">.env</code>, then restart
                    the server.
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowGitHubModal(false)}
                className="cg-btn-secondary"
              >
                Close
              </button>
              {githubStatus.configured && (
                <a href="/api/github/connect" className="cg-btn-primary">
                  <GitBranch size={14} />
                  Connect GitHub
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>
                  Connected as <strong className="font-semibold">@{githubStatus.username}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={fetchGitHubRepos}
                  className="cg-btn-ghost px-2 py-1 text-xs"
                >
                  <RefreshCw size={12} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectGitHub}
                  className="text-xs font-medium text-rose-600 hover:text-rose-700"
                >
                  Disconnect
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  placeholder="Search repositories..."
                  value={githubRepoSearch}
                  onChange={(e) => setGithubRepoSearch(e.target.value)}
                  className="cg-input py-1.5 pl-8 text-xs"
                />
              </div>
              <input
                type="text"
                placeholder="Optional spec path (e.g. docs/openapi.yaml)"
                value={githubSpecPath}
                onChange={(e) => setGithubSpecPath(e.target.value)}
                className="cg-input py-1.5 font-mono text-xs"
              />
            </div>

            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {githubReposLoading ? (
                <div className="space-y-2 p-4">
                  <div className="cg-skeleton h-10 w-full" />
                  <div className="cg-skeleton h-10 w-full" />
                </div>
              ) : (
                githubRepos
                  .filter(
                    (r) =>
                      !githubRepoSearch.trim() ||
                      r.fullName.toLowerCase().includes(githubRepoSearch.trim().toLowerCase())
                  )
                  .map((repo) => {
                    const isScanning = scanningRepoId === repo.id;
                    return (
                      <div
                        key={repo.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-mono text-xs font-semibold text-slate-900">
                              {repo.fullName}
                            </span>
                            {repo.private && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                Private
                              </span>
                            )}
                          </div>
                          {repo.description && (
                            <p className="truncate text-[11px] text-slate-500">{repo.description}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => handleScanGitHubRepo(repo, "publish")}
                          className="cg-btn-primary shrink-0 px-2.5 py-1.5 text-xs"
                        >
                          <Download size={12} />
                          {isScanning ? "Scanning..." : "Import"}
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 7: MOCK PAYLOAD PREVIEW */}
      <Modal
        open={showMockModal}
        onClose={() => setShowMockModal(false)}
        title="Mock Payload"
        subtitle={
          selectedContract
            ? `${selectedService} · ${selectedContract.endpoint} · v${selectedContract.version}`
            : undefined
        }
        icon={Terminal}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          {selectedMockEndpointPath && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <code className="truncate font-mono text-xs text-slate-700">
                GET {selectedMockEndpointPath}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(selectedMockEndpointPath);
                  showToast("Mock endpoint path copied.", "success");
                }}
                className="cg-btn-ghost shrink-0 px-2 py-1 text-xs"
              >
                <Copy size={12} />
                Copy URL
              </button>
            </div>
          )}

          {mockLoading ? (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="cg-skeleton h-4 w-1/3" />
              <div className="cg-skeleton h-28 w-full" />
            </div>
          ) : mockError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {mockError}
            </div>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-lg border border-slate-800 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
              {mockPayload}
            </pre>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMockModal(false)}
              className="cg-btn-secondary"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!mockPayload || mockLoading}
              onClick={copyMockPayload}
              className="cg-btn-primary"
            >
              {copiedMock ? <Check size={14} /> : <Copy size={14} />}
              {copiedMock ? "Copied" : "Copy JSON"}
            </button>
          </div>
        </div>
      </Modal>

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        services={services}
        checks={checks}
        onNavigate={(route) => navigateTo(route)}
        onAddService={() => openServiceModal()}
        onPublishContract={() => {
          if (selectedService) setPubService(selectedService);
          setShowPublishModal(true);
        }}
        onAddConsumer={() => setShowConsumerModal(true)}
        onRunCheck={() => {
          if (selectedService) setChkService(selectedService);
          setShowCheckModal(true);
        }}
        onImportGitHub={() => {
          setShowGitHubModal(true);
          if (githubStatus.connected) fetchGitHubRepos();
        }}
        onCopyApiKey={copyApiKey}
      />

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
        onOpenRegisterService={() => openServiceModal()}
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
          showGitHubModal ||
          showMockModal ||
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
