import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import type {
  CheckItem,
  ContractItem,
  DashboardUser,
  ServiceItem,
  ToastType,
} from "./types.ts";
import {
  ListChecks,
  CheckCircle2,
  Circle,
  Server,
  FileCode,
  Users,
  Layers,
  Zap,
  Activity,
  Key,
  Database,
  ArrowRight,
  ArrowLeft,
  X,
  RotateCcw,
  Compass,
  Check,
  Crosshair,
  Play,
  MousePointerClick,
} from "lucide-react";

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

interface ChecklistStep {
  id: string;
  title: string;
  icon: LucideIcon;
  tourSelector: string;
  requiredTab: string;
  summary: string;
  prompt: string;
  actionLabel: string;
  runAction: () => void;
  isAutoDone: () => boolean;
}

export interface FeatureChecklistProps {
  isOpen: boolean;
  onToggle: () => void;
  tourActive?: boolean;
  setTourActive?: React.Dispatch<React.SetStateAction<boolean>>;
  tourStepIndex?: number;
  setTourStepIndex?: React.Dispatch<React.SetStateAction<number>>;
  services?: ServiceItem[];
  contracts?: ContractItem[];
  checks?: CheckItem[];
  currentUser?: DashboardUser | null;
  activeTab?: string;
  setActiveTab?: (tab: string) => void;
  onOpenRegisterService?: () => void;
  onOpenPublishContract?: () => void;
  onOpenConsumerUsage?: () => void;
  onOpenRunCheck?: () => void;
  onOpenAccountModal?: () => void;
  onRefresh?: () => void;
  onDemoLogin?: (() => void) | null;
  isModalOpen?: boolean;
  isLiveConnected?: boolean;
  copiedKey?: boolean;
  showToast?: (message: string, type?: ToastType) => void;
  checklistProgress?: Record<string, boolean>;
  checklistCompleted?: boolean;
  onSaveProgress?: (items: Record<string, boolean>, completed: boolean) => void;
  onResetProgress?: () => void;
}

export default function FeatureChecklist({
  isOpen,
  onToggle,
  tourActive: externalTourActive,
  setTourActive: externalSetTourActive,
  tourStepIndex: externalTourStepIndex,
  setTourStepIndex: externalSetTourStepIndex,
  services = [],
  contracts = [],
  checks = [],
  currentUser = null,
  activeTab = "services",
  setActiveTab = () => {},
  onOpenRegisterService = () => {},
  onOpenPublishContract = () => {},
  onOpenConsumerUsage = () => {},
  onOpenRunCheck = () => {},
  onOpenAccountModal = () => {},
  onRefresh = () => {},
  onDemoLogin = null,
  isModalOpen = false,
  isLiveConnected = false,
  copiedKey = false,
  showToast = () => {},
  checklistProgress = {},
  checklistCompleted = false,
  onSaveProgress = () => {},
  onResetProgress = () => {},
}: FeatureChecklistProps) {
  const [localTourActive, setLocalTourActive] = useState(false);
  const [localTourStepIndex, setLocalTourStepIndex] = useState(0);
  const tourActive = externalTourActive !== undefined ? externalTourActive : localTourActive;
  const setTourActive = externalSetTourActive || setLocalTourActive;
  const tourStepIndex =
    externalTourStepIndex !== undefined ? externalTourStepIndex : localTourStepIndex;
  const setTourStepIndex = externalSetTourStepIndex || setLocalTourStepIndex;

  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  });
  const [cardSize, setCardSize] = useState({ w: 360, h: 230 });
  const [interactedInStep, setInteractedInStep] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);

  const checklistItems = useMemo<ChecklistStep[]>(
    () => [
      {
        id: "register_service",
        title: "1. Add a Service",
        icon: Server,
        tourSelector: '[data-tour="register-service-btn"]',
        requiredTab: "services",
        summary: "Add a service to your workspace.",
        prompt: "Click the highlighted '+ Service' button.",
        actionLabel: "Open Service Form",
        runAction: () => {
          setActiveTab("services");
          onOpenRegisterService();
        },
        isAutoDone: () => services.length > 0,
      },
      {
        id: "publish_contract",
        title: "2. Publish a Contract",
        icon: FileCode,
        tourSelector: '[data-tour="publish-contract-btn"]',
        requiredTab: "contracts",
        summary: "Save a versioned schema for an endpoint.",
        prompt: "Click the highlighted 'Publish' button.",
        actionLabel: "Open Publish Form",
        runAction: () => {
          setActiveTab("contracts");
          onOpenPublishContract();
        },
        isAutoDone: () =>
          contracts.length > 0 || services.some((s) => (s.contract_count || s.contractCount || 0) > 0),
      },
      {
        id: "map_consumer_usage",
        title: "3. Track Consumer Fields",
        icon: Users,
        tourSelector: '[data-tour="consumer-usage-btn"]',
        requiredTab: "services",
        summary: "Record which fields another service reads.",
        prompt: "Click 'Add Consumer' to map field dependencies.",
        actionLabel: "Add Consumer",
        runAction: () => {
          setActiveTab("services");
          onOpenConsumerUsage();
        },
        isAutoDone: () => services.some((s) => (s.consumer_count || s.consumerCount || 0) > 0),
      },
      {
        id: "inspect_diff",
        title: "4. Browse Contracts",
        icon: Layers,
        tourSelector: '[data-tour="tab-contracts"]',
        requiredTab: "contracts",
        summary: "View version history and schema fields.",
        prompt: "Click the highlighted 'Contracts' tab.",
        actionLabel: "View Contracts",
        runAction: () => {
          setActiveTab("contracts");
        },
        isAutoDone: () => activeTab === "contracts" || contracts.length > 0,
      },
      {
        id: "run_ci_check",
        title: "5. Run a Schema Check",
        icon: Zap,
        tourSelector: '[data-tour="ci-check-btn"]',
        requiredTab: "checks",
        summary: "Test a proposed change against active consumers.",
        prompt: "Click the highlighted 'Run Check' button.",
        actionLabel: "Run Check",
        runAction: () => {
          setActiveTab("checks");
          onOpenRunCheck();
        },
        isAutoDone: () => checks.length > 0,
      },
      {
        id: "analyze_diagnostics",
        title: "6. Review Check Results",
        icon: Activity,
        tourSelector: '[data-tour="tab-checks"]',
        requiredTab: "checks",
        summary: "See pass/fail verdicts and affected consumers.",
        prompt: "Click the highlighted 'Checks' tab.",
        actionLabel: "View Checks",
        runAction: () => {
          setActiveTab("checks");
        },
        isAutoDone: () => checks.length > 0,
      },
      {
        id: "workspace_api_key",
        title: "7. Workspace & API Key",
        icon: Key,
        tourSelector: '[data-tour="workspace-api-key"]',
        requiredTab: "services",
        summary: "Copy your API key or switch workspaces.",
        prompt: "Click 'API Key' or your profile in the top bar.",
        actionLabel: "Open Workspace Settings",
        runAction: () => {
          onOpenAccountModal();
        },
        isAutoDone: () => Boolean(copiedKey),
      },
      {
        id: "live_database_sync",
        title: "8. Refresh Workspace",
        icon: Database,
        tourSelector: '[data-tour="refresh-telemetry"]',
        requiredTab: "services",
        summary: "Check connection status and refresh your data.",
        prompt: "Click the refresh icon next to the status indicator.",
        actionLabel: "Refresh Now",
        runAction: () => {
          onRefresh();
          showToast("Workspace refreshed.", "info");
        },
        isAutoDone: () => Boolean(isLiveConnected),
      },
    ],
    [
      services,
      contracts,
      checks,
      activeTab,
      isLiveConnected,
      copiedKey,
      setActiveTab,
      onOpenRegisterService,
      onOpenPublishContract,
      onOpenConsumerUsage,
      onOpenRunCheck,
      onOpenAccountModal,
      onRefresh,
      showToast,
    ]
  );

  const isItemCompleted = useCallback(
    (item: ChecklistStep | undefined) => {
      if (!item) return false;
      if (checklistProgress[item.id] !== undefined) {
        return checklistProgress[item.id];
      }
      return item.isAutoDone();
    },
    [checklistProgress]
  );

  const totalItems = checklistItems.length;
  const completedCount = checklistItems.filter((item) => isItemCompleted(item)).length;
  const progressPercent = Math.round((completedCount / totalItems) * 100);
  const nextPendingIndex = checklistItems.findIndex((item) => !isItemCompleted(item));

  const markItemCompleted = useCallback(
    (itemId: string) => {
      const updated = { ...checklistProgress, [itemId]: true };
      const willBeAllDone = checklistItems.every((item) =>
        item.id === itemId
          ? true
          : updated[item.id] !== undefined
          ? updated[item.id]
          : item.isAutoDone()
      );
      onSaveProgress(updated, willBeAllDone);
    },
    [checklistProgress, checklistItems, onSaveProgress]
  );

  const toggleItem = (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const item = checklistItems.find((i) => i.id === itemId);
    const nextVal = !isItemCompleted(item);
    const updated = { ...checklistProgress, [itemId]: nextVal };
    const willBeAllDone = checklistItems.every((i) =>
      i.id === itemId
        ? nextVal
        : updated[i.id] !== undefined
        ? updated[i.id]
        : i.isAutoDone()
    );
    onSaveProgress(updated, willBeAllDone);
  };

  const startSpotlightStep = useCallback(
    (index: number) => {
      const clampedIdx = Math.max(0, Math.min(checklistItems.length - 1, index));
      const step = checklistItems[clampedIdx];
      if (!step) return;
      setTourStepIndex(clampedIdx);
      setInteractedInStep(false);
      setTourActive(true);
      if (currentUser && step.requiredTab && activeTab !== step.requiredTab) {
        setActiveTab(step.requiredTab);
      }
    },
    [checklistItems, currentUser, activeTab, setActiveTab, setTourStepIndex, setTourActive]
  );

  const activeTourStep = checklistItems[tourStepIndex] || checklistItems[0];

  useEffect(() => {
    if (!tourActive || !cardRef.current) return;
    const updateCardSize = () => {
      if (cardRef.current) {
        const r = cardRef.current.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setCardSize((prev) =>
            Math.abs(prev.w - r.width) > 1 || Math.abs(prev.h - r.height) > 1
              ? { w: r.width, h: r.height }
              : prev
          );
        }
      }
    };
    updateCardSize();
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateCardSize);
      ro.observe(cardRef.current);
    }
    return () => {
      if (ro) ro.disconnect();
    };
  }, [tourActive, tourStepIndex, isModalOpen, currentUser]);

  useEffect(() => {
    if (!tourActive || !activeTourStep) {
      setTargetRect(null);
      return;
    }

    if (currentUser && activeTourStep.requiredTab && activeTab !== activeTourStep.requiredTab) {
      setActiveTab(activeTourStep.requiredTab);
    }

    let attachedElement: Element | null = null;
    let rafId: number | null = null;
    let hasScrolledForStep = false;

    const handleTargetClick = () => {
      setInteractedInStep(true);
      markItemCompleted(activeTourStep.id);
    };

    const syncPosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport((prev) => (prev.w !== vw || prev.h !== vh ? { w: vw, h: vh } : prev));

      const selector = currentUser
        ? activeTourStep.tourSelector
        : '[data-tour="landing-demo-login"]';
      const el = document.querySelector(selector);

      if (el) {
        if (attachedElement !== el) {
          if (attachedElement) {
            attachedElement.removeEventListener("click", handleTargetClick);
          }
          attachedElement = el;
          attachedElement.addEventListener("click", handleTargetClick);
        }

        const raw = el.getBoundingClientRect();

        if (!hasScrolledForStep && (raw.top < 12 || raw.bottom > vh - 12)) {
          hasScrolledForStep = true;
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        }

        const pad = 6;
        const clampedTop = Math.max(4, Math.min(vh - 24, raw.top - pad));
        const clampedLeft = Math.max(4, Math.min(vw - 24, raw.left - pad));
        const clampedRight = Math.max(clampedLeft + 20, Math.min(vw - 4, raw.right + pad));
        const clampedBottom = Math.max(clampedTop + 20, Math.min(vh - 4, raw.bottom + pad));

        const nextRect = {
          top: Math.round(clampedTop),
          left: Math.round(clampedLeft),
          width: Math.round(clampedRight - clampedLeft),
          height: Math.round(clampedBottom - clampedTop),
          bottom: Math.round(clampedBottom),
          right: Math.round(clampedRight),
        };

        setTargetRect((prev) => {
          if (
            !prev ||
            Math.abs(prev.top - nextRect.top) > 0.5 ||
            Math.abs(prev.left - nextRect.left) > 0.5 ||
            Math.abs(prev.width - nextRect.width) > 0.5 ||
            Math.abs(prev.height - nextRect.height) > 0.5
          ) {
            return nextRect;
          }
          return prev;
        });
      } else {
        setTargetRect(null);
      }

      rafId = requestAnimationFrame(syncPosition);
    };

    rafId = requestAnimationFrame(syncPosition);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (attachedElement) {
        attachedElement.removeEventListener("click", handleTargetClick);
      }
    };
  }, [
    tourActive,
    tourStepIndex,
    activeTourStep,
    currentUser,
    activeTab,
    setActiveTab,
    markItemCompleted,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (tourActive) setTourActive(false);
        else if (isOpen) onToggle();
      } else if (tourActive && !isModalOpen && e.key === "ArrowRight") {
        startSpotlightStep(tourStepIndex + 1);
      } else if (tourActive && !isModalOpen && e.key === "ArrowLeft") {
        startSpotlightStep(tourStepIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    tourActive,
    isOpen,
    isModalOpen,
    tourStepIndex,
    startSpotlightStep,
    setTourActive,
    onToggle,
  ]);

  const isMobile = viewport.w <= 768;

  const getCoachmarkPosition = () => {
    const margin = isMobile ? 12 : 16;
    const gap = isMobile ? 12 : 14;
    const w = isMobile ? viewport.w - margin * 2 : Math.min(360, viewport.w - margin * 2);
    const h = Math.min(cardSize.h || 210, viewport.h - margin * 2);

    if (!targetRect) {
      return {
        top: isMobile ? viewport.h - h - margin : Math.max(margin, Math.round((viewport.h - h) / 2)),
        left: margin,
        width: w,
      };
    }

    if (isMobile) {
      const targetCenterY = targetRect.top + targetRect.height / 2;
      const top =
        targetCenterY < viewport.h * 0.55
          ? Math.max(targetRect.bottom + gap, viewport.h - h - margin)
          : margin;
      return {
        top: Math.max(margin, Math.min(viewport.h - h - margin, Math.round(top))),
        left: margin,
        width: w,
      };
    }

    const spaceBelow = viewport.h - targetRect.bottom - margin;
    const spaceAbove = targetRect.top - margin;
    const spaceRight = viewport.w - targetRect.right - margin;
    const spaceLeft = targetRect.left - margin;

    let top = targetRect.bottom + gap;
    let left = targetRect.left;

    if (spaceBelow >= h + gap) {
      top = targetRect.bottom + gap;
      left = targetRect.left + targetRect.width / 2 - w / 2;
    } else if (spaceAbove >= h + gap) {
      top = targetRect.top - h - gap;
      left = targetRect.left + targetRect.width / 2 - w / 2;
    } else if (spaceRight >= w + gap) {
      top = targetRect.top + targetRect.height / 2 - h / 2;
      left = targetRect.right + gap;
    } else if (spaceLeft >= w + gap) {
      top = targetRect.top + targetRect.height / 2 - h / 2;
      left = targetRect.left - w - gap;
    } else {
      top = spaceBelow >= spaceAbove ? viewport.h - h - margin : margin;
      left = (viewport.w - w) / 2;
    }

    return {
      top: Math.max(margin, Math.min(viewport.h - h - margin, Math.round(top))),
      left: Math.max(margin, Math.min(viewport.w - w - margin, Math.round(left))),
      width: w,
    };
  };

  const coachPos = getCoachmarkPosition();
  const badgeOnBottom = targetRect && targetRect.top < 36;

  return (
    <>
      {/* 1. Floating Launcher Pill */}
      {!checklistCompleted && !tourActive && !isOpen && (
        <div className="fixed right-5 bottom-5 z-200">
          <button
            type="button"
            onClick={onToggle}
            title="Open Interactive Guide"
            className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg transition-all hover:bg-slate-800"
          >
            <Compass size={15} className="text-indigo-400" />
            <span>Guide</span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
              {completedCount}/{totalItems}
            </span>
          </button>
        </div>
      )}

      {/* 2. Interactive Spotlight & Coachmark */}
      {tourActive && activeTourStep && (
        <>
          {isModalOpen ? (
            <div className="coachmark-smooth-card fixed right-4 bottom-4 z-350 w-[min(320px,calc(100vw-32px))] rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                  STEP {tourStepIndex + 1}/{totalItems}
                </span>
                <button
                  type="button"
                  onClick={() => setTourActive(false)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="mb-3 text-xs text-slate-600">
                Submit or close the dialog above, then continue to the next step.
              </p>
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => startSpotlightStep(tourStepIndex - 1)}
                  disabled={tourStepIndex === 0}
                  className="cg-btn-secondary px-2.5 py-1 text-xs"
                >
                  <ArrowLeft size={12} /> Prev
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markItemCompleted(activeTourStep.id);
                    if (tourStepIndex < totalItems - 1) {
                      startSpotlightStep(tourStepIndex + 1);
                    } else {
                      setTourActive(false);
                    }
                  }}
                  className="cg-btn-accent px-3 py-1 text-xs"
                >
                  {tourStepIndex < totalItems - 1 ? "Next Step" : "Done"} <ArrowRight size={12} />
                </button>
              </div>
            </div>
          ) : (
            <>
              {targetRect ? (
                <>
                  <div
                    className="spotlight-smooth-rect fixed top-0 left-0 z-305 w-screen bg-slate-900/50"
                    onClick={() => setTourActive(false)}
                    style={{ height: `${Math.max(0, targetRect.top)}px` }}
                  />
                  <div
                    className="spotlight-smooth-rect fixed left-0 z-305 w-screen bg-slate-900/50"
                    onClick={() => setTourActive(false)}
                    style={{
                      top: `${targetRect.bottom}px`,
                      height: `${Math.max(0, viewport.h - targetRect.bottom)}px`,
                    }}
                  />
                  <div
                    className="spotlight-smooth-rect fixed left-0 z-305 bg-slate-900/50"
                    onClick={() => setTourActive(false)}
                    style={{
                      top: `${targetRect.top}px`,
                      width: `${Math.max(0, targetRect.left)}px`,
                      height: `${targetRect.height}px`,
                    }}
                  />
                  <div
                    className="spotlight-smooth-rect fixed z-305 bg-slate-900/50"
                    onClick={() => setTourActive(false)}
                    style={{
                      top: `${targetRect.top}px`,
                      left: `${targetRect.right}px`,
                      width: `${Math.max(0, viewport.w - targetRect.right)}px`,
                      height: `${targetRect.height}px`,
                    }}
                  />

                  {/* Highlight Ring */}
                  <div
                    className="spotlight-smooth-rect pointer-events-none fixed z-308 rounded-lg border-2 border-indigo-500 shadow-[0_0_0_4px_rgba(79,70,229,0.2)]"
                    style={{
                      top: `${targetRect.top}px`,
                      left: `${targetRect.left}px`,
                      width: `${targetRect.width}px`,
                      height: `${targetRect.height}px`,
                    }}
                  >
                    <div
                      className="absolute left-0 inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-white shadow-sm"
                      style={badgeOnBottom ? { bottom: "-24px" } : { top: "-24px" }}
                    >
                      <MousePointerClick size={11} />
                      CLICK TO INTERACT
                    </div>
                  </div>
                </>
              ) : (
                <div
                  onClick={() => setTourActive(false)}
                  className="fixed inset-0 z-305 bg-slate-900/50"
                />
              )}

              {/* Coachmark Card */}
              <div
                ref={cardRef}
                className="coachmark-smooth-card fixed z-310 max-h-[calc(100dvh-32px)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-2xl"
                style={{
                  top: `${coachPos.top}px`,
                  left: `${coachPos.left}px`,
                  width: `${coachPos.width}px`,
                }}
              >
                <div key={activeTourStep.id} className="step-content-fade">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                      STEP {tourStepIndex + 1} / {totalItems}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTourActive(false);
                          if (!isOpen) onToggle();
                        }}
                        className="cg-btn-ghost px-2 py-1 text-xs"
                        title="Back to checklist"
                      >
                        <ListChecks size={13} /> List
                      </button>
                      <button
                        type="button"
                        onClick={() => setTourActive(false)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Exit tour"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900">{activeTourStep.title}</h3>
                  <p className="mt-1 mb-3 text-xs leading-relaxed text-slate-500">
                    {activeTourStep.summary}
                  </p>

                  <div
                    className={`mb-3 rounded-lg border p-3 ${
                      interactedInStep || isItemCompleted(activeTourStep)
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-indigo-100 bg-indigo-50/50"
                    }`}
                  >
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-800">
                      <MousePointerClick size={13} className="shrink-0 text-indigo-600" />
                      <span>
                        {currentUser
                          ? activeTourStep.prompt
                          : "Click Demo User to explore this step live."}
                      </span>
                    </div>

                    {currentUser ? (
                      <button
                        type="button"
                        onClick={() => {
                          setInteractedInStep(true);
                          markItemCompleted(activeTourStep.id);
                          activeTourStep.runAction();
                        }}
                        className="cg-btn-primary w-full py-1.5 text-xs"
                      >
                        <Play size={12} />
                        {activeTourStep.actionLabel}
                      </button>
                    ) : (
                      onDemoLogin && (
                        <button
                          type="button"
                          onClick={() => onDemoLogin()}
                          className="cg-btn-primary w-full py-1.5 text-xs"
                        >
                          <Play size={12} />
                          Sign In Demo & Continue
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => startSpotlightStep(tourStepIndex - 1)}
                    disabled={tourStepIndex === 0}
                    className="cg-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <ArrowLeft size={12} /> Prev
                  </button>

                  <div className="flex items-center gap-1">
                    {checklistItems.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => startSpotlightStep(idx)}
                        title={item.title}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === tourStepIndex
                            ? "w-4 bg-indigo-600"
                            : isItemCompleted(item)
                            ? "w-1.5 bg-emerald-500"
                            : "w-1.5 bg-slate-300"
                        }`}
                      />
                    ))}
                  </div>

                  {tourStepIndex < totalItems - 1 ? (
                    <button
                      type="button"
                      onClick={() => startSpotlightStep(tourStepIndex + 1)}
                      className="cg-btn-accent px-3 py-1 text-xs"
                    >
                      Next <ArrowRight size={12} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setTourActive(false)}
                      className="cg-btn-accent px-3 py-1 text-xs"
                    >
                      Finish <Check size={12} />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* 3. Compact Guide Drawer */}
      {isOpen && !tourActive && (
        <div
          className="animate-fade-in fixed z-300 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
          style={{
            bottom: isMobile ? "12px" : "20px",
            right: isMobile ? "12px" : "20px",
            left: isMobile ? "12px" : "auto",
            width: isMobile ? "calc(100vw - 24px)" : "min(380px, calc(100vw - 32px))",
            maxHeight: isMobile ? "74dvh" : "calc(100dvh - 96px)",
          }}
        >
          {/* Drawer Header */}
          <div className="shrink-0 border-b border-slate-200 bg-slate-50/80 px-4 py-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Compass size={15} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Interactive Guide</h3>
                  <p className="text-[11px] text-slate-500">
                    {completedCount} of {totalItems} completed ({progressPercent}%)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggle}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                title="Close guide"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  completedCount === totalItems ? "bg-emerald-500" : "bg-indigo-600"
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <button
              type="button"
              onClick={() => startSpotlightStep(nextPendingIndex >= 0 ? nextPendingIndex : 0)}
              className="cg-btn-primary w-full py-2 text-xs"
            >
              <Play size={13} />
              {nextPendingIndex >= 0 ? "Start Spotlight Tour" : "Replay Spotlight Tour"}
            </button>
          </div>

          {/* Steps List */}
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
            {checklistItems.map((item, idx) => {
              const completed = isItemCompleted(item);
              return (
                <div
                  key={item.id}
                  onClick={() => startSpotlightStep(idx)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                    completed
                      ? "border-emerald-200/70 bg-emerald-50/40 hover:bg-emerald-50/70"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => toggleItem(item.id, e)}
                    title={completed ? "Mark pending" : "Mark completed"}
                    className={`shrink-0 ${
                      completed ? "text-emerald-600" : "text-slate-300 hover:text-slate-500"
                    }`}
                  >
                    {completed ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-900">{item.title}</div>
                    <div className="truncate text-[11px] text-slate-500">{item.summary}</div>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    <Crosshair size={11} />
                    Try
                  </span>
                </div>
              );
            })}
          </div>

          {/* Drawer Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => {
                onResetProgress();
                showToast("Guide progress reset.", "info");
              }}
              className="cg-btn-ghost px-2 py-1 text-xs"
            >
              <RotateCcw size={12} /> Reset
            </button>

            <button
              type="button"
              onClick={() => {
                const all: Record<string, boolean> = {};
                checklistItems.forEach((i) => {
                  all[i.id] = true;
                });
                onSaveProgress(all, true);
                setTourActive(false);
                if (isOpen) onToggle();
                showToast("Guide marked complete.", "success");
              }}
              className="cg-btn-ghost px-2 py-1 text-xs"
            >
              <Check size={12} /> Complete & Hide
            </button>
          </div>
        </div>
      )}
    </>
  );
}
