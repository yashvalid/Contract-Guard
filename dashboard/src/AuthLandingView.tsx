import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  GitBranch,
  GitCompare,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import FeatureChecklist from "./FeatureChecklist";
import { BrandMark, Toast } from "./components/ui";
import type { ToastState } from "./types";

interface AuthLandingViewProps {
  toast: ToastState;
  onDismissToast: () => void;
  authMode: "login" | "register";
  setAuthMode: (mode: "login" | "register") => void;
  authName: string;
  setAuthName: (v: string) => void;
  authEmail: string;
  setAuthEmail: (v: string) => void;
  authPassword: string;
  setAuthPassword: (v: string) => void;
  authError: string;
  setAuthError: (v: string) => void;
  authLoading: boolean;
  onLogin: (email?: string, password?: string) => void;
  onRegister: (e?: React.FormEvent) => void;
  landingCodeTab: string;
  setLandingCodeTab: (tab: string) => void;
  showChecklist: boolean;
  setShowChecklist: React.Dispatch<React.SetStateAction<boolean>>;
  tourActive: boolean;
  setTourActive: React.Dispatch<React.SetStateAction<boolean>>;
  tourStepIndex: number;
  setTourStepIndex: React.Dispatch<React.SetStateAction<number>>;
  showToast: (message: string, type?: ToastState["type"]) => void;
}

export default function AuthLandingView({
  toast,
  onDismissToast,
  authMode,
  setAuthMode,
  authName,
  setAuthName,
  authEmail,
  setAuthEmail,
  authPassword,
  setAuthPassword,
  authError,
  setAuthError,
  authLoading,
  onLogin,
  onRegister,
  landingCodeTab,
  setLandingCodeTab,
  showChecklist,
  setShowChecklist,
  tourActive,
  setTourActive,
  tourStepIndex,
  setTourStepIndex,
  showToast,
}: AuthLandingViewProps) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-50">
      <Toast toast={toast} onDismiss={onDismissToast} />

      <header className="sticky top-0 z-100 border-b border-slate-200 bg-white/90 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark size={32} />
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              ContractGuard
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowChecklist(true)}
            className="cg-btn-secondary py-1.5 text-xs"
            data-tour="landing-guide-btn"
          >
            <Compass size={14} />
            Guide
          </button>
        </div>
      </header>

      <section className="cg-dot-grid border-b border-slate-200/80 bg-gradient-to-b from-white via-slate-50/90 to-slate-50">
        <div className="mx-auto flex w-full max-w-6xl items-center px-4 py-12 sm:px-6 lg:py-20">
          <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                <ShieldCheck size={14} />
                API Contract Protection
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                Catch breaking API changes before they reach production.
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                ContractGuard compares API updates against the fields your other services actually
                use—blocking real breakages without noisy false alarms.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  Auto-infers schemas from live payloads
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  OpenAPI YAML & JSON
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  GitHub PR comments
                </span>
              </div>

              <div className="mt-7 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-md">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-[11px] text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="flex gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                    </span>
                    <span className="ml-1 font-mono text-slate-300">
                      user-service · GET /users/:id
                    </span>
                  </div>
                  <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                    FAIL · 1 BREAKING
                  </span>
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-300">
{`v1.0.0 -> v1.1.0
  ✗ BREAKING  address.zip   removed (used by shipping-service)
  ✗ BREAKING  email         became nullable (used by order-service)
  ✓ SAFE      loyalty_tier  removed (0 consumers)
  + ADDITIVE  phone         optional string added`}
                </pre>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="cg-card p-6 shadow-md sm:p-7">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {authMode === "login" ? "Sign in" : "Create account"}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {authMode === "login"
                        ? "Access your services and checks"
                        : "Start a fresh workspace"}
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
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
                      className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
                        authMode === "register"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                <a
                  href="/api/auth/github"
                  data-tour="landing-demo-login"
                  className="cg-btn-primary mb-5 w-full py-2.5 text-sm"
                >
                  <GitBranch size={15} />
                  {authMode === "login" ? "Continue with GitHub" : "Sign up with GitHub"}
                </a>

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
                          onLogin();
                        }
                      : onRegister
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
                    className="cg-btn-accent w-full py-2.5 text-sm"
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
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-8 max-w-xl">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            How ContractGuard works
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Three lightweight steps to protect every endpoint and event without hand-maintaining
            contract files.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              step: "01",
              icon: Sparkles,
              title: "Capture contracts automatically",
              desc: "Import OpenAPI YAML/JSON from GitHub, drop in 1-line middleware, or paste a real JSON response.",
            },
            {
              step: "02",
              icon: Users,
              title: "Map real consumer field reads",
              desc: "Wrap downstream responses or event handlers to record only the fields other services actually read.",
            },
            {
              step: "03",
              icon: GitCompare,
              title: "Block breaking PRs, skip noise",
              desc: "Removing an unused field passes cleanly. Breaking a used field fails the PR and alerts the affected team.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="cg-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Icon size={17} />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-300">
                    {item.step}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Drop-in setup for producers, consumers, and PRs
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Start with whichever piece you have today—live traffic, an OpenAPI file, or a
              single PR check—and expand as your services grow.
            </p>

            <div className="mt-5 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Check size={14} className="shrink-0 text-emerald-600" />
                <span>Fail-open SDKs never block production requests</span>
              </div>
              <div className="flex items-center gap-2">
                <Check size={14} className="shrink-0 text-emerald-600" />
                <span>Stale consumer fields expire automatically after your TTL</span>
              </div>
              <div className="flex items-center gap-2">
                <Check size={14} className="shrink-0 text-emerald-600" />
                <span>Slack & Discord alerts per workspace</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-sm">
              <div className="flex items-center gap-1 border-b border-slate-800 px-3 py-2">
                {[
                  { id: "producer", label: "Producer Middleware" },
                  { id: "consumer", label: "Consumer SDK" },
                  { id: "ci", label: "PR Check" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLandingCodeTab(tab.id)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      landingCodeTab === tab.id
                        ? "bg-slate-800 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <pre className="overflow-x-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 sm:p-4 sm:text-xs">
                {landingCodeTab === "producer"
                  ? `import { ContractGuardProducerSdk } from "./sdk/index.js";

const guard = new ContractGuardProducerSdk({
  service: "user-service",
  version: "1.2.0",
  apiKey: process.env.CONTRACTGUARD_API_KEY,
});

// Auto-infers contracts from 2xx JSON responses
app.use(guard.expressMiddleware());`
                  : landingCodeTab === "consumer"
                  ? `import { ContractGuardHttpSdk } from "./sdk/index.js";

const guard = new ContractGuardHttpSdk({
  consumerService: "shipping-service",
  apiKey: process.env.CONTRACTGUARD_API_KEY,
});

const raw = await fetch("http://user-service/users/42").then((r) => r.json());
const user = guard.trackResponse("user-service", "GET /users/:id", raw);
// Only accessed leaf paths ("id", "address.zip") are reported
shipOrder(user.id, user.address.zip);`
                  : `# 1. Extract contracts from OpenAPI YAML/JSON (optional)
npm run ci:extract -- openapi.yaml contracts.json

# 2. Check against active consumers & post PR comment
REGISTRY_URL=https://contracts.internal \\
API_KEY=$CONTRACTGUARD_API_KEY \\
npm run ci:check`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <BrandMark size={22} />
            <span className="font-medium text-slate-700">ContractGuard</span>
            <span>·</span>
            <span>API Contract Protection</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="hover:text-slate-900"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setShowChecklist(true)}
              className="hover:text-slate-900"
            >
              Guide
            </button>
          </div>
        </div>
      </footer>

      <FeatureChecklist
        isOpen={showChecklist}
        onToggle={() => setShowChecklist((prev) => !prev)}
        tourActive={tourActive}
        setTourActive={setTourActive}
        tourStepIndex={tourStepIndex}
        setTourStepIndex={setTourStepIndex}
        currentUser={null}
        showToast={showToast}
      />
    </div>
  );
}
