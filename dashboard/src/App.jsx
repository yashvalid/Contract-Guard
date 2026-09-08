import React, { useState, useEffect } from "react";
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
  Layers,
  Activity,
  Zap,
  ArrowRight,
  Database,
  RefreshCw,
  Inbox,
  Plus,
  Send,
  Users,
  Code2,
  X,
  SlidersHorizontal,
  Check,
} from "lucide-react";

export default function App() {
  // Navigation & Data States
  const [activeTab, setActiveTab] = useState("services");
  const [services, setServices] = useState([]);
  const [checks, setChecks] = useState([]);
  const [selectedService, setSelectedService] = useState("");
  const [contracts, setContracts] = useState([]);
  const [selectedContractIndex, setSelectedContractIndex] = useState(0);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [expandedCheckId, setExpandedCheckId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkServiceFilter, setCheckServiceFilter] = useState("");

  // Modal Visibility States
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showConsumerModal, setShowConsumerModal] = useState(false);
  const [showCheckModal, setShowCheckModal] = useState(false);

  // Toast Notification State
  const [toast, setToast] = useState({ visible: false, message: "", type: "info" });

  const showToast = (message, type = "success") => {
    setToast({ visible: true, message, type });
    setTimeout(() => {
      setToast({ visible: false, message: "", type: "info" });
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
  const [pubFieldsMode, setPubFieldsMode] = useState("builder"); // 'builder' | 'json'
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

  // Fetch Services & Checks
  async function fetchData() {
    setLoading(true);
    try {
      const res = await fetch("/api/services", {
        headers: { "x-api-key": "cg_secret_key_123" },
      });
      if (res.ok) {
        const data = await res.json();
        setServices(data);
        if (data.length > 0 && !selectedService) {
          setSelectedService(data[0].name);
        }
        setIsLiveConnected(true);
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
      const url = serviceFilter ? `/api/checks?service=${encodeURIComponent(serviceFilter)}` : "/api/checks";
      const checksRes = await fetch(url, {
        headers: { "x-api-key": "cg_secret_key_123" },
      });
      if (checksRes.ok) {
        const checksData = await checksRes.json();
        setChecks(checksData);
      }
    } catch (err) {
      console.error("Checks fetch error:", err);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    fetchChecks(checkServiceFilter);
  }, [checkServiceFilter]);

  useEffect(() => {
    if (!selectedService || !isLiveConnected) return;
    fetch(`/api/services/${selectedService}/contracts`, {
      headers: { "x-api-key": "cg_secret_key_123" },
    })
      .then((res) => res.json())
      .then((data) => {
        setContracts(data);
        setSelectedContractIndex(0);
      })
      .catch((err) => console.error("Contracts fetch error:", err));
  }, [selectedService, isLiveConnected]);

  // Handlers for API submissions
  async function handleRegisterService(e) {
    e.preventDefault();
    if (!regName.trim()) return;
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "cg_secret_key_123",
        },
        body: JSON.stringify({ name: regName.trim(), repoUrl: regRepoUrl.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Microservice '${data.name}' registered successfully!`, "success");
        setShowRegisterModal(false);
        setRegName("");
        setRegRepoUrl("");
        fetchData();
      } else {
        showToast(`Error: ${data.error || "Failed to register service"}`, "danger");
      }
    } catch (err) {
      showToast(`Network Error: ${err.message}`, "danger");
    }
  }

  async function handlePublishContract(e) {
    e.preventDefault();
    const serviceName = pubService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !pubEndpoint.trim() || !pubVersion.trim()) {
      showToast("Please complete all required fields", "warning");
      return;
    }

    let parsedFields = [];
    try {
      if (pubFieldsMode === "builder") {
        parsedFields = pubFields;
      } else {
        parsedFields = JSON.parse(pubJsonText);
      }
    } catch (err) {
      showToast(`Invalid Fields JSON: ${err.message}`, "danger");
      return;
    }

    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "cg_secret_key_123",
        },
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
        showToast(`Contract version v${data.version} published for ${serviceName}!`, "success");
        setShowPublishModal(false);
        setSelectedService(serviceName);
        fetchData();
      } else {
        showToast(`Error: ${data.error || "Failed to publish contract"}`, "danger");
      }
    } catch (err) {
      showToast(`Network Error: ${err.message}`, "danger");
    }
  }

  async function handleReportConsumerUsage(e) {
    e.preventDefault();
    const producer = conProducer || selectedService || (services[0] && services[0].name);
    if (!conConsumer.trim() || !producer || !conEndpoint.trim()) {
      showToast("Please complete all required consumer fields", "warning");
      return;
    }

    const fieldsArr = conFieldsUsed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch("/api/consumers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "cg_secret_key_123",
        },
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
          `Consumer dependency logged: ${conConsumer} relies on ${producer} (${fieldsArr.length} fields)`,
          "success"
        );
        setShowConsumerModal(false);
        setConConsumer("");
        fetchData();
      } else {
        showToast(`Error: ${data.error || "Failed to report consumer usage"}`, "danger");
      }
    } catch (err) {
      showToast(`Network Error: ${err.message}`, "danger");
    }
  }

  async function handleRunCheck(e) {
    e.preventDefault();
    const serviceName = chkService || selectedService || (services[0] && services[0].name);
    if (!serviceName || !chkEndpoint.trim() || !chkVersion.trim()) {
      showToast("Please complete all required CI check fields", "warning");
      return;
    }

    let parsedFields = [];
    try {
      if (chkFieldsMode === "builder") {
        parsedFields = chkFields;
      } else {
        parsedFields = JSON.parse(chkJsonText);
      }
    } catch (err) {
      showToast(`Invalid Check Schema JSON: ${err.message}`, "danger");
      return;
    }

    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": "cg_secret_key_123",
        },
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
          `CI Check Finished! Verdict: ${diffResult.verdict.toUpperCase()} (${diffResult.changes?.length || 0} field changes)`,
          isPass ? "success" : "danger"
        );
        setShowCheckModal(false);
        setActiveTab("checks");
        fetchData();
      } else {
        showToast(`Error: ${diffResult.error || "Failed to execute CI check"}`, "danger");
      }
    } catch (err) {
      showToast(`Network Error: ${err.message}`, "danger");
    }
  }

  // Field builder helper functions
  const addFieldRow = (setter) => {
    setter((prev) => [...prev, { name: "", type: "string", required: true }]);
  };
  const updateFieldRow = (setter, idx, key, val) => {
    setter((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item))
    );
  };
  const removeFieldRow = (setter, idx) => {
    setter((prev) => prev.filter((_, i) => i !== idx));
  };

  const selectedContract = contracts[selectedContractIndex];

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", position: "relative" }}>
      {/* TOAST NOTIFICATION */}
      {toast.visible && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            zIndex: 999,
            padding: "14px 20px",
            borderRadius: "10px",
            background: toast.type === "danger" ? "rgba(244, 63, 94, 0.95)" : "rgba(16, 185, 129, 0.95)",
            color: "#fff",
            fontWeight: 600,
            fontSize: "0.9rem",
            boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            backdropFilter: "blur(12px)",
            animation: "fadeIn 0.2s ease-out",
          }}
        >
          {toast.type === "danger" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* HEADER BAR */}
      <header
        style={{
          borderBottom: "1px solid var(--border-color)",
          padding: "16px 32px",
          background: "rgba(10, 13, 20, 0.8)",
          backdropFilter: "blur(12px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 20px rgba(99, 102, 241, 0.4)",
            }}
          >
            <Shield size={22} color="#ffffff" />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <h1 style={{ fontSize: "1.25rem", fontWeight: 800 }}>ContractGuard</h1>
              <span
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "20px",
                  background: "var(--primary-light)",
                  color: "var(--primary)",
                  border: "1px solid var(--border-glow)",
                  textTransform: "uppercase",
                }}
              >
                PostgreSQL Engine
              </span>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              Usage-Aware Schema Drift & Breaking Change Guard
            </p>
          </div>
        </div>

        {/* TABS */}
        <nav style={{ display: "flex", gap: "8px" }}>
          {[
            { id: "services", label: "Registered Services", icon: Server },
            { id: "contracts", label: "Contract History & Diff", icon: FileCode },
            { id: "checks", label: "Recent CI Checks", icon: Activity },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 18px",
                  borderRadius: "8px",
                  fontSize: "0.875rem",
                  fontWeight: isActive ? 600 : 500,
                  color: isActive ? "#ffffff" : "var(--text-muted)",
                  background: isActive ? "var(--primary-light)" : "transparent",
                  border: isActive ? "1px solid var(--border-glow)" : "1px solid transparent",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                <Icon size={16} color={isActive ? "var(--primary)" : "var(--text-muted)"} />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* QUICK ACTIONS & STATUS */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <button
            onClick={() => setShowRegisterModal(true)}
            style={{
              background: "var(--primary)",
              color: "#fff",
              border: "none",
              padding: "8px 14px",
              borderRadius: "8px",
              fontWeight: 600,
              fontSize: "0.825rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Plus size={15} />
            Service
          </button>

          <button
            onClick={() => {
              if (selectedService) setPubService(selectedService);
              setShowPublishModal(true);
            }}
            style={{
              background: "rgba(99, 102, 241, 0.15)",
              color: "var(--primary)",
              border: "1px solid var(--border-glow)",
              padding: "8px 14px",
              borderRadius: "8px",
              fontWeight: 600,
              fontSize: "0.825rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Send size={15} />
            Publish
          </button>

          <button
            onClick={() => {
              if (selectedService) setChkService(selectedService);
              setShowCheckModal(true);
            }}
            style={{
              background: "rgba(245, 158, 11, 0.15)",
              color: "var(--warning)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              padding: "8px 14px",
              borderRadius: "8px",
              fontWeight: 600,
              fontSize: "0.825rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Zap size={15} />
            CI Check
          </button>

          <button
            onClick={fetchData}
            title="Refresh Registry Data"
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid var(--border-color)",
              color: "var(--text-muted)",
              padding: "8px",
              borderRadius: "8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <RefreshCw size={16} />
          </button>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.75rem",
              fontWeight: 600,
              padding: "6px 12px",
              borderRadius: "20px",
              background: isLiveConnected ? "var(--success-bg)" : "var(--danger-bg)",
              color: isLiveConnected ? "var(--success)" : "var(--danger)",
              border: `1px solid ${isLiveConnected ? "var(--success-border)" : "var(--danger-border)"}`,
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: isLiveConnected ? "var(--success)" : "var(--danger)",
                boxShadow: `0 0 8px ${isLiveConnected ? "var(--success)" : "var(--danger)"}`,
              }}
            />
            {isLiveConnected ? "PostgreSQL Connected" : "API Offline"}
          </span>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main style={{ flex: 1, padding: "32px", maxWidth: "1400px", margin: "0 auto", width: "100%" }}>
        {/* TAB 1: SERVICES */}
        {activeTab === "services" && (
          <div className="animate-fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Microservices Registry</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Services registered in PostgreSQL with active contract schemas and consumer telemetry.
                </p>
              </div>

              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  onClick={() => setShowConsumerModal(true)}
                  style={{
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid var(--border-color)",
                    color: "#fff",
                    padding: "10px 16px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <Users size={16} />
                  Report Consumer Usage
                </button>

                <button
                  onClick={() => setShowRegisterModal(true)}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <Plus size={16} />
                  Register New Service
                </button>
              </div>
            </div>

            {services.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <Inbox size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Registered Services Found</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", maxWidth: "480px", margin: "0 auto 20px auto" }}>
                  The PostgreSQL registry database is currently empty. Click <strong>Register New Service</strong> above or run <code>node scripts/demo-e2e.js</code>.
                </p>
                <button
                  onClick={() => setShowRegisterModal(true)}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "10px 20px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                    cursor: "pointer",
                  }}
                >
                  Register First Microservice
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "20px" }}>
                {services.map((service) => (
                  <div key={service.id} className="glass-panel" style={{ padding: "24px", transition: "transform 0.2s ease" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <div
                          style={{
                            width: "40px",
                            height: "40px",
                            borderRadius: "10px",
                            background: "rgba(99, 102, 241, 0.12)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--primary)",
                            border: "1px solid var(--border-glow)",
                          }}
                        >
                          <Server size={22} />
                        </div>
                        <div>
                          <h3 style={{ fontSize: "1.1rem", fontWeight: 700 }}>{service.name}</h3>
                          {service.repo_url && (
                            <a
                              href={service.repo_url}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--text-muted)",
                                textDecoration: "none",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                marginTop: "2px",
                              }}
                            >
                              {service.repo_url.replace("https://github.com/", "")}
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "12px",
                        background: "rgba(255, 255, 255, 0.03)",
                        borderRadius: "8px",
                        padding: "12px",
                        marginBottom: "16px",
                      }}
                    >
                      <div>
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Registered ID</span>
                        <strong style={{ fontSize: "0.85rem", color: "#fff", fontFamily: "var(--font-mono)" }}>
                          {service.id ? service.id.substring(0, 8) : "—"}...
                        </strong>
                      </div>
                      <div>
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Created At</span>
                        <strong style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                          {new Date(service.created_at).toLocaleDateString()}
                        </strong>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <button
                        onClick={() => {
                          setSelectedService(service.name);
                          setActiveTab("contracts");
                        }}
                        style={{
                          padding: "10px",
                          borderRadius: "6px",
                          background: "var(--primary-light)",
                          color: "var(--primary)",
                          border: "1px solid var(--border-glow)",
                          fontWeight: 600,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                        }}
                      >
                        Inspect Diff
                        <ArrowRight size={14} />
                      </button>

                      <button
                        onClick={() => {
                          setConProducer(service.name);
                          setShowConsumerModal(true);
                        }}
                        style={{
                          padding: "10px",
                          borderRadius: "6px",
                          background: "rgba(255, 255, 255, 0.05)",
                          color: "#fff",
                          border: "1px solid var(--border-color)",
                          fontWeight: 600,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                        }}
                      >
                        <Users size={14} />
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
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Contract Schema & Diff Inspector</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Compare schema versions stored in PostgreSQL and audit consumer field usage impact.
                </p>
              </div>

              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                {services.length > 0 && (
                  <select
                    value={selectedService}
                    onChange={(e) => setSelectedService(e.target.value)}
                    style={{
                      background: "var(--bg-card)",
                      color: "#fff",
                      border: "1px solid var(--border-color)",
                      padding: "8px 16px",
                      borderRadius: "8px",
                      fontSize: "0.9rem",
                      fontWeight: 600,
                      outline: "none",
                    }}
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={() => {
                    setPubService(selectedService);
                    setShowPublishModal(true);
                  }}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Send size={15} />
                  Publish New Version
                </button>
              </div>
            </div>

            {contracts.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <FileCode size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Contracts Published Yet</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "20px" }}>
                  Select a service above or publish a new schema version using <code>POST /contracts</code>.
                </p>
                <button
                  onClick={() => {
                    setPubService(selectedService);
                    setShowPublishModal(true);
                  }}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                    cursor: "pointer",
                  }}
                >
                  Publish Contract Version
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: "24px" }}>
                {/* Left Column: Version History list */}
                <div className="glass-panel" style={{ padding: "20px" }}>
                  <h3 style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: "16px", textTransform: "uppercase", color: "var(--text-muted)", letterSpacing: "0.05em" }}>
                    Contract History ({contracts.length})
                  </h3>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {contracts.map((contract, index) => {
                      const isSelected = index === selectedContractIndex;
                      return (
                        <div
                          key={contract.id}
                          onClick={() => setSelectedContractIndex(index)}
                          style={{
                            padding: "14px",
                            borderRadius: "8px",
                            background: isSelected ? "var(--primary-light)" : "rgba(255, 255, 255, 0.03)",
                            border: isSelected ? "1px solid var(--border-glow)" : "1px solid var(--border-color)",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: "0.95rem", color: isSelected ? "var(--primary)" : "#fff" }}>
                              v{contract.version}
                            </span>
                            <span style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>
                              {new Date(contract.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>
                            {contract.endpoint}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Schema Details & Payload */}
                <div className="glass-panel" style={{ padding: "24px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "16px", borderBottom: "1px solid var(--border-color)", marginBottom: "20px" }}>
                    <div>
                      <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
                        Active Schema Version
                      </span>
                      <h3 style={{ fontSize: "1.3rem", fontWeight: 800, marginTop: "2px" }}>
                        <span style={{ fontFamily: "var(--font-mono)", color: "var(--primary)" }}>v{selectedContract?.version}</span>
                        <span style={{ fontSize: "0.9rem", color: "var(--text-muted)", fontWeight: 500, marginLeft: "12px" }}>
                          ({selectedContract?.endpoint})
                        </span>
                      </h3>
                    </div>

                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: "12px",
                        background: "rgba(255,255,255,0.06)",
                        color: "#fff",
                        textTransform: "uppercase",
                      }}
                    >
                      Type: {selectedContract?.schema?.interactionType || "http_response"}
                    </span>
                  </div>

                  <h4 style={{ fontSize: "0.9rem", fontWeight: 700, marginBottom: "12px", color: "var(--text-muted)" }}>
                    Schema Definition Payload (PostgreSQL JSONB)
                  </h4>

                  <pre
                    style={{
                      background: "rgba(0, 0, 0, 0.4)",
                      padding: "18px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color)",
                      fontSize: "0.85rem",
                      color: "#a5b4fc",
                      overflowX: "auto",
                    }}
                  >
                    {JSON.stringify(selectedContract?.schema || selectedContract, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECENT CHECKS */}
        {activeTab === "checks" && (
          <div className="animate-fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "1.5rem", fontWeight: 700 }}>CI/CD Contract Checks Log</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Audit log of pull request schema checks stored in PostgreSQL `checks` table.
                </p>
              </div>

              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <SlidersHorizontal size={15} color="var(--text-muted)" />
                  <select
                    value={checkServiceFilter}
                    onChange={(e) => setCheckServiceFilter(e.target.value)}
                    style={{
                      background: "var(--bg-card)",
                      color: "#fff",
                      border: "1px solid var(--border-color)",
                      padding: "8px 14px",
                      borderRadius: "8px",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      outline: "none",
                    }}
                  >
                    <option value="">All Microservices</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => {
                    if (selectedService) setChkService(selectedService);
                    setShowCheckModal(true);
                  }}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Zap size={15} />
                  Trigger CI Check
                </button>
              </div>
            </div>

            {checks.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <Activity size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Contract Checks Logged Yet</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "20px" }}>
                  Trigger a check via <strong>Trigger CI Check</strong> above or run <code>node scripts/demo-e2e.js</code>.
                </p>
                <button
                  onClick={() => setShowCheckModal(true)}
                  style={{
                    background: "var(--primary)",
                    color: "#fff",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                    cursor: "pointer",
                  }}
                >
                  Run CI Check
                </button>
              </div>
            ) : (
              <div className="glass-panel" style={{ overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr style={{ background: "rgba(255, 255, 255, 0.02)", borderBottom: "1px solid var(--border-color)", fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase" }}>
                      <th style={{ padding: "16px 24px" }}>Verdict</th>
                      <th style={{ padding: "16px" }}>Service / Endpoint</th>
                      <th style={{ padding: "16px" }}>Version Shift</th>
                      <th style={{ padding: "16px" }}>Triggered By</th>
                      <th style={{ padding: "16px" }}>Timestamp</th>
                      <th style={{ padding: "16px 24px" }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((chk) => {
                      const isFail = chk.verdict === "fail";
                      const isExpanded = expandedCheckId === chk.id;
                      return (
                        <React.Fragment key={chk.id}>
                          <tr
                            style={{
                              borderBottom: "1px solid var(--border-color)",
                              background: isExpanded ? "rgba(255, 255, 255, 0.02)" : "transparent",
                            }}
                          >
                            <td style={{ padding: "16px 24px" }}>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  padding: "4px 10px",
                                  borderRadius: "20px",
                                  fontSize: "0.75rem",
                                  fontWeight: 800,
                                  background: isFail ? "var(--danger-bg)" : "var(--success-bg)",
                                  color: isFail ? "var(--danger)" : "var(--success)",
                                  border: `1px solid ${isFail ? "var(--danger-border)" : "var(--success-border)"}`,
                                }}
                              >
                                {isFail ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
                                {chk.verdict.toUpperCase()}
                              </span>
                            </td>
                            <td style={{ padding: "16px" }}>
                              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{chk.service_name || chk.service_id}</div>
                              <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                                {chk.endpoint}
                              </div>
                            </td>
                            <td style={{ padding: "16px", fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
                              {chk.from_version || "none"} ➔ {chk.to_version}
                            </td>
                            <td style={{ padding: "16px", fontSize: "0.85rem", color: "var(--text-muted)" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <GitPullRequest size={14} color="var(--primary)" />
                                {chk.triggered_by || "CI Check"}
                              </div>
                            </td>
                            <td style={{ padding: "16px", fontSize: "0.8rem", color: "var(--text-dim)" }}>
                              {new Date(chk.created_at).toLocaleTimeString()}
                            </td>
                            <td style={{ padding: "16px 24px" }}>
                              <button
                                onClick={() => setExpandedCheckId(isExpanded ? null : chk.id)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "var(--primary)",
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  fontSize: "0.85rem",
                                  fontWeight: 600,
                                }}
                              >
                                {isExpanded ? "Hide" : "View Diff"}
                                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              </button>
                            </td>
                          </tr>

                          {isExpanded && chk.diff_result && chk.diff_result.changes && (
                            <tr>
                              <td colSpan={6} style={{ padding: "20px 24px", background: "rgba(0, 0, 0, 0.3)", borderBottom: "1px solid var(--border-color)" }}>
                                <h4 style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: "12px", textTransform: "uppercase" }}>
                                  Field Diff & Consumer Impact Breakdown
                                </h4>

                                {chk.diff_result.changes.length === 0 ? (
                                  <div style={{ fontSize: "0.85rem", color: "var(--success)" }}>
                                    ✓ No breaking changes or field drift detected.
                                  </div>
                                ) : (
                                  chk.diff_result.changes.map((change, idx) => {
                                    const isBreaking = change.severity === "breaking";
                                    return (
                                      <div
                                        key={idx}
                                        style={{
                                          padding: "14px",
                                          borderRadius: "8px",
                                          marginBottom: "8px",
                                          background: isBreaking ? "rgba(244, 63, 94, 0.08)" : "rgba(16, 185, 129, 0.08)",
                                          border: `1px solid ${isBreaking ? "rgba(244, 63, 94, 0.25)" : "rgba(16, 185, 129, 0.25)"}`,
                                        }}
                                      >
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                            <span
                                              style={{
                                                fontSize: "0.7rem",
                                                fontWeight: 800,
                                                padding: "2px 8px",
                                                borderRadius: "4px",
                                                background: isBreaking ? "var(--danger)" : "var(--success)",
                                                color: "#fff",
                                              }}
                                            >
                                              {change.severity.toUpperCase()}
                                            </span>
                                            <code style={{ fontSize: "0.9rem", color: "#fff" }}>{change.path}</code>
                                          </div>

                                          {change.affectedConsumers && change.affectedConsumers.length > 0 && (
                                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                              <span style={{ fontSize: "0.75rem", color: "var(--danger)", fontWeight: 700 }}>
                                                Affected Consumer Teams:
                                              </span>
                                              {change.affectedConsumers.map((c, i) => (
                                                <span
                                                  key={i}
                                                  style={{
                                                    fontSize: "0.75rem",
                                                    padding: "2px 8px",
                                                    borderRadius: "12px",
                                                    background: "var(--danger-bg)",
                                                    color: "var(--danger)",
                                                    border: "1px solid var(--danger-border)",
                                                    fontWeight: 600,
                                                  }}
                                                >
                                                  {c}
                                                </span>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                        <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "8px" }}>
                                          {change.detail}
                                        </p>
                                      </div>
                                    );
                                  })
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
            )}
          </div>
        )}
      </main>

      {/* MODAL 1: REGISTER SERVICE (POST /services) */}
      {showRegisterModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Server color="var(--primary)" size={20} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>Register New Microservice</h3>
              </div>
              <button onClick={() => setShowRegisterModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRegisterService}>
              <div style={{ marginBottom: "16px" }}>
                <label className="form-label">Service Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. user-service"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ marginBottom: "24px" }}>
                <label className="form-label">Repository URL (optional)</label>
                <input
                  type="text"
                  placeholder="https://github.com/my-org/user-service"
                  value={regRepoUrl}
                  onChange={(e) => setRegRepoUrl(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <button type="button" onClick={() => setShowRegisterModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Register Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: PUBLISH CONTRACT (POST /contracts) */}
      {showPublishModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass-panel" style={{ maxWidth: "600px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <FileCode color="var(--primary)" size={20} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>Publish Contract Schema</h3>
              </div>
              <button onClick={() => setShowPublishModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePublishContract}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                <div>
                  <label className="form-label">Microservice *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. user-service"
                    value={pubService}
                    onChange={(e) => setPubService(e.target.value)}
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Version *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 1.0.0"
                    value={pubVersion}
                    onChange={(e) => setPubVersion(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                <div>
                  <label className="form-label">Endpoint / Topic *</label>
                  <input
                    type="text"
                    required
                    placeholder="/users/:id"
                    value={pubEndpoint}
                    onChange={(e) => setPubEndpoint(e.target.value)}
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Interaction Type</label>
                  <select value={pubType} onChange={(e) => setPubType(e.target.value)} className="form-input">
                    <option value="http_response">HTTP Response</option>
                    <option value="http_request">HTTP Request</option>
                    <option value="event">Async Event Payload</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <label className="form-label" style={{ margin: 0 }}>Schema Fields Configuration</label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => setPubFieldsMode("builder")}
                      style={{
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        background: pubFieldsMode === "builder" ? "var(--primary)" : "rgba(255,255,255,0.05)",
                        color: "#fff",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Field Builder
                    </button>
                    <button
                      type="button"
                      onClick={() => setPubFieldsMode("json")}
                      style={{
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        background: pubFieldsMode === "json" ? "var(--primary)" : "rgba(255,255,255,0.05)",
                        color: "#fff",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Raw JSON
                    </button>
                  </div>
                </div>

                {pubFieldsMode === "builder" ? (
                  <div style={{ background: "rgba(0,0,0,0.3)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                    {pubFields.map((field, idx) => (
                      <div key={idx} style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
                        <input
                          type="text"
                          placeholder="Field name (e.g. id)"
                          value={field.name}
                          onChange={(e) => updateFieldRow(setPubFields, idx, "name", e.target.value)}
                          className="form-input"
                          style={{ flex: 2 }}
                        />
                        <select
                          value={field.type}
                          onChange={(e) => updateFieldRow(setPubFields, idx, "type", e.target.value)}
                          className="form-input"
                          style={{ flex: 1 }}
                        >
                          <option value="string">string</option>
                          <option value="number">number</option>
                          <option value="boolean">boolean</option>
                          <option value="object">object</option>
                          <option value="array">array</option>
                        </select>
                        <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateFieldRow(setPubFields, idx, "required", e.target.checked)}
                          />
                          Req
                        </label>
                        <button type="button" onClick={() => removeFieldRow(setPubFields, idx)} style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer" }}>
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => addFieldRow(setPubFields)} style={{ fontSize: "0.8rem", color: "var(--primary)", background: "none", border: "none", cursor: "pointer", fontWeight: 600, marginTop: "4px" }}>
                      + Add Field
                    </button>
                  </div>
                ) : (
                  <textarea
                    rows={6}
                    value={pubJsonText}
                    onChange={(e) => setPubJsonText(e.target.value)}
                    className="form-input"
                    style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                  />
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <button type="button" onClick={() => setShowPublishModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Publish Contract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: REPORT CONSUMER USAGE (POST /consumers) */}
      {showConsumerModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Users color="var(--primary)" size={20} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>Report Consumer Telemetry</h3>
              </div>
              <button onClick={() => setShowConsumerModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReportConsumerUsage}>
              <div style={{ marginBottom: "16px" }}>
                <label className="form-label">Consumer Microservice *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. order-service"
                  value={conConsumer}
                  onChange={(e) => setConConsumer(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ marginBottom: "16px" }}>
                <label className="form-label">Producer Microservice *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. user-service"
                  value={conProducer}
                  onChange={(e) => setConProducer(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ marginBottom: "16px" }}>
                <label className="form-label">Endpoint / Route *</label>
                <input
                  type="text"
                  required
                  placeholder="/users/:id"
                  value={conEndpoint}
                  onChange={(e) => setConEndpoint(e.target.value)}
                  className="form-input"
                />
              </div>

              <div style={{ marginBottom: "24px" }}>
                <label className="form-label">Fields Used (comma-separated)</label>
                <input
                  type="text"
                  required
                  placeholder="id, email, role"
                  value={conFieldsUsed}
                  onChange={(e) => setConFieldsUsed(e.target.value)}
                  className="form-input"
                />
                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "4px", display: "block" }}>
                  ContractGuard tracks which fields consumer services actually read to prevent breaking unused fields.
                </span>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <button type="button" onClick={() => setShowConsumerModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Log Usage Dependency
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: TRIGGER CI CHECK (POST /check) */}
      {showCheckModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass-panel" style={{ maxWidth: "600px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Zap color="var(--warning)" size={20} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>Run CI Contract Check</h3>
              </div>
              <button onClick={() => setShowCheckModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRunCheck}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                <div>
                  <label className="form-label">Microservice *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. user-service"
                    value={chkService}
                    onChange={(e) => setChkService(e.target.value)}
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Proposed Version *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 2.0.0"
                    value={chkVersion}
                    onChange={(e) => setChkVersion(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                <div>
                  <label className="form-label">Endpoint / Route *</label>
                  <input
                    type="text"
                    required
                    placeholder="/users/:id"
                    value={chkEndpoint}
                    onChange={(e) => setChkEndpoint(e.target.value)}
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Triggered By (PR / Commit)</label>
                  <input
                    type="text"
                    placeholder="PR #42 (refactor/fields)"
                    value={chkTriggeredBy}
                    onChange={(e) => setChkTriggeredBy(e.target.value)}
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: "24px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <label className="form-label" style={{ margin: 0 }}>Proposed Contract Schema</label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => setChkFieldsMode("builder")}
                      style={{
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        background: chkFieldsMode === "builder" ? "var(--primary)" : "rgba(255,255,255,0.05)",
                        color: "#fff",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Field Builder
                    </button>
                    <button
                      type="button"
                      onClick={() => setChkFieldsMode("json")}
                      style={{
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        background: chkFieldsMode === "json" ? "var(--primary)" : "rgba(255,255,255,0.05)",
                        color: "#fff",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Raw JSON
                    </button>
                  </div>
                </div>

                {chkFieldsMode === "builder" ? (
                  <div style={{ background: "rgba(0,0,0,0.3)", padding: "12px", borderRadius: "8px", border: "1px solid var(--border-color)" }}>
                    {chkFields.map((field, idx) => (
                      <div key={idx} style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}>
                        <input
                          type="text"
                          placeholder="Field name"
                          value={field.name}
                          onChange={(e) => updateFieldRow(setChkFields, idx, "name", e.target.value)}
                          className="form-input"
                          style={{ flex: 2 }}
                        />
                        <select
                          value={field.type}
                          onChange={(e) => updateFieldRow(setChkFields, idx, "type", e.target.value)}
                          className="form-input"
                          style={{ flex: 1 }}
                        >
                          <option value="string">string</option>
                          <option value="number">number</option>
                          <option value="boolean">boolean</option>
                          <option value="object">object</option>
                          <option value="array">array</option>
                        </select>
                        <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => updateFieldRow(setChkFields, idx, "required", e.target.checked)}
                          />
                          Req
                        </label>
                        <button type="button" onClick={() => removeFieldRow(setChkFields, idx)} style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer" }}>
                          <X size={16} />
                        </button>
                      </div>
                    ))}
                    <button type="button" onClick={() => addFieldRow(setChkFields)} style={{ fontSize: "0.8rem", color: "var(--primary)", background: "none", border: "none", cursor: "pointer", fontWeight: 600, marginTop: "4px" }}>
                      + Add Proposed Field
                    </button>
                  </div>
                ) : (
                  <textarea
                    rows={6}
                    value={chkJsonText}
                    onChange={(e) => setChkJsonText(e.target.value)}
                    className="form-input"
                    style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                  />
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <button type="button" onClick={() => setShowCheckModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary" style={{ background: "var(--warning)", color: "#000" }}>
                  Run CI Diff Check
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
