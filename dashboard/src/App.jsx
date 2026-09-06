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
} from "lucide-react";

export default function App() {
  const [activeTab, setActiveTab] = useState("services");
  const [services, setServices] = useState([]);
  const [checks, setChecks] = useState([]);
  const [selectedService, setSelectedService] = useState("");
  const [contracts, setContracts] = useState([]);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [expandedCheckId, setExpandedCheckId] = useState(null);
  const [loading, setLoading] = useState(true);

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

      const checksRes = await fetch("/api/checks", {
        headers: { "x-api-key": "cg_secret_key_123" },
      });
      if (checksRes.ok) {
        const checksData = await checksRes.json();
        setChecks(checksData);
      }
    } catch (err) {
      console.error("API Fetch Error:", err);
      setIsLiveConnected(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (!selectedService || !isLiveConnected) return;
    fetch(`/api/services/${selectedService}/contracts`, {
      headers: { "x-api-key": "cg_secret_key_123" },
    })
      .then((res) => res.json())
      .then((data) => setContracts(data))
      .catch((err) => console.error("Contracts fetch error:", err));
  }, [selectedService, isLiveConnected]);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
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
              <h1 style={{ fontSize: "1.25rem", fontWeight: 800, tracking: "-0.02em" }}>
                ContractGuard
              </h1>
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

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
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

      <main style={{ flex: 1, padding: "32px", maxWidth: "1400px", margin: "0 auto", width: "100%" }}>
        {activeTab === "services" && (
          <div className="animate-fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Microservices Registry</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Services registered in PostgreSQL with active contract schemas and consumer telemetry.
                </p>
              </div>
            </div>

            {services.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <Inbox size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Registered Services Found</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", maxWidth: "480px", margin: "0 auto 20px auto" }}>
                  The PostgreSQL registry database is currently empty. Run <code>node scripts/demo-e2e.js</code> or publish a contract via <code>POST /contracts</code> to see live registered services here.
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "20px" }}>
                {services.map((service) => (
                  <div key={service.id} className="glass-panel" style={{ padding: "24px", transition: "transform 0.2s ease" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                        <div
                          style={{
                            width: "36px",
                            height: "36px",
                            borderRadius: "8px",
                            background: "rgba(99, 102, 241, 0.1)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--primary)",
                          }}
                        >
                          <Server size={20} />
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
                          {service.id.substring(0, 8)}...
                        </strong>
                      </div>
                      <div>
                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Created At</span>
                        <strong style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                          {new Date(service.created_at).toLocaleDateString()}
                        </strong>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedService(service.name);
                        setActiveTab("contracts");
                      }}
                      style={{
                        width: "100%",
                        padding: "10px",
                        borderRadius: "6px",
                        background: "var(--primary-light)",
                        color: "var(--primary)",
                        border: "1px solid var(--border-glow)",
                        fontWeight: 600,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                      }}
                    >
                      Inspect Contracts & Diff
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "contracts" && (
          <div className="animate-fade-in">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Contract Schema & Diff Inspector</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Compare schema versions stored in PostgreSQL and audit consumer field usage impact.
                </p>
              </div>

              {services.length > 0 && (
                <div style={{ display: "flex", gap: "12px" }}>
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
                </div>
              )}
            </div>

            {contracts.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <FileCode size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Contracts Published Yet</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Select a service above or publish a new schema version using <code>POST /contracts</code>.
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: "24px" }}>
                {/* Left Column: Version History list */}
                <div className="glass-panel" style={{ padding: "20px" }}>
                  <h3 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: "16px", textTransform: "uppercase", color: "var(--text-muted)", letterSpacing: "0.05em" }}>
                    Contract Versions ({contracts.length})
                  </h3>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {contracts.map((contract) => (
                      <div
                        key={contract.id}
                        style={{
                          padding: "14px",
                          borderRadius: "8px",
                          background: "rgba(255, 255, 255, 0.04)",
                          border: "1px solid var(--border-color)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: "0.95rem", color: "var(--primary)" }}>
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
                    ))}
                  </div>
                </div>

                {/* Right Column: Schema Definition Viewer */}
                <div className="glass-panel" style={{ padding: "24px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "16px", borderBottom: "1px solid var(--border-color)", marginBottom: "20px" }}>
                    <div>
                      <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Selected Version</span>
                      <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                        <span style={{ fontFamily: "var(--font-mono)", color: "#fff" }}>v{contracts[0]?.version}</span>
                      </h3>
                    </div>
                  </div>

                  <h4 style={{ fontSize: "0.9rem", fontWeight: 700, marginBottom: "12px", color: "var(--text-muted)" }}>
                    Schema Payload (PostgreSQL `contracts.schema` column)
                  </h4>

                  <pre
                    style={{
                      background: "rgba(0, 0, 0, 0.4)",
                      padding: "16px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color)",
                      fontSize: "0.85rem",
                      color: "#a5b4fc",
                      overflowX: "auto",
                    }}
                  >
                    {JSON.stringify(contracts[0]?.schema, null, 2)}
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
            </div>

            {checks.length === 0 ? (
              <div className="glass-panel" style={{ padding: "48px", textAlign: "center" }}>
                <Activity size={48} color="var(--text-muted)" style={{ marginBottom: "16px" }} />
                <h3 style={{ fontSize: "1.2rem", fontWeight: 700, marginBottom: "8px" }}>No Contract Checks Logged Yet</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                  Trigger a check via <code>POST /check</code> or run <code>npm run ci:check</code> to populate this table.
                </p>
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

                                {chk.diff_result.changes.map((change, idx) => {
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
                                })}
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
    </div>
  );
}
