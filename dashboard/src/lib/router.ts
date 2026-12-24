export type DashboardTab =
  | "overview"
  | "services"
  | "contracts"
  | "checks"
  | "insights"
  | "graph";

export interface DashboardRoute {
  tab: DashboardTab;
  service?: string;
  endpoint?: string;
  checkId?: string;
}

const VALID_TABS = new Set<DashboardTab>([
  "overview",
  "services",
  "contracts",
  "checks",
  "insights",
  "graph",
]);

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseDashboardPath(pathname: string, search = ""): DashboardRoute {
  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const segments = cleanPath.split("/").filter(Boolean);
  const params = new URLSearchParams(search || "");
  const queryService = params.get("service") || undefined;
  const queryEndpoint = params.get("endpoint") || undefined;

  if (segments.length === 0 || segments[0] === "overview") {
    return { tab: "overview" };
  }

  const head = segments[0];
  if (head === "services") {
    if (segments[1]) {
      return { tab: "contracts", service: safeDecode(segments[1]) };
    }
    return { tab: "services" };
  }

  if (head === "contracts") {
    return {
      tab: "contracts",
      ...(segments[1] ? { service: safeDecode(segments[1]) } : queryService ? { service: queryService } : {}),
    };
  }

  if (head === "checks") {
    return {
      tab: "checks",
      ...(segments[1] ? { checkId: safeDecode(segments[1]) } : {}),
      ...(queryService ? { service: queryService } : {}),
    };
  }

  if (head === "insights") {
    return { tab: "insights", ...(queryService ? { service: queryService } : {}) };
  }

  if (head === "graph") {
    return {
      tab: "graph",
      ...(queryService ? { service: queryService } : {}),
      ...(queryEndpoint ? { endpoint: queryEndpoint } : {}),
    };
  }

  if (VALID_TABS.has(head as DashboardTab)) {
    return { tab: head as DashboardTab };
  }

  return { tab: "overview" };
}

export function buildDashboardPath(route: DashboardRoute): string {
  const params = new URLSearchParams();
  let path = "/overview";

  switch (route.tab) {
    case "overview":
      path = "/overview";
      break;
    case "services":
      path = "/services";
      break;
    case "contracts":
      path = route.service ? `/contracts/${encodeURIComponent(route.service)}` : "/contracts";
      break;
    case "checks":
      path = route.checkId ? `/checks/${encodeURIComponent(route.checkId)}` : "/checks";
      if (route.service) params.set("service", route.service);
      break;
    case "insights":
      path = "/insights";
      if (route.service) params.set("service", route.service);
      break;
    case "graph":
      path = "/graph";
      if (route.service) params.set("service", route.service);
      if (route.endpoint) params.set("endpoint", route.endpoint);
      break;
  }

  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export function pushDashboardRoute(route: DashboardRoute, replace = false): string {
  const nextUrl = buildDashboardPath(route);
  if (typeof window !== "undefined") {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== nextUrl) {
      if (replace) {
        window.history.replaceState({}, "", nextUrl);
      } else {
        window.history.pushState({}, "", nextUrl);
      }
    }
  }
  return nextUrl;
}
