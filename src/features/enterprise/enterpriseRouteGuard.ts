export type EnterpriseSnapshotAuthority = "unverified" | "verified";

export const protectedEnterpriseRouteNames = [
  "access-control",
  "admin-center",
  "ai-operations",
  "analytics",
  "approvals",
  "assign-resource",
  "assignments",
  "billing",
  "branding",
  "compliance",
  "data-governance",
  "district-launch",
  "implementation",
  "organizations",
  "preview",
  "reports",
  "roster",
  "school",
  "security",
  "standards",
  "student",
  "templates",
  "workspace"
] as const;

export const publicEnterpriseRoutePolicy = {
  create: "resource-authoring-entrypoint",
  generating: "resource-generation-progress",
  history: "local-resource-history",
  "import-material": "local-material-ingestion",
  index: "public-app-entrypoint",
  settings: "local-preference-settings",
  "sso-callback": "identity-provider-handoff"
} as const;

export const publicEnterpriseRouteNames = Object.keys(publicEnterpriseRoutePolicy);

const protectedEnterpriseRouteSet = new Set<string>(protectedEnterpriseRouteNames);
const publicEnterpriseRouteSet = new Set<string>(publicEnterpriseRouteNames);

export type EnterpriseRouteGateReason =
  | "auth_required"
  | "non_production"
  | "session_checking"
  | "unprotected"
  | "verified";

export interface EnterpriseRouteGateInput {
  error?: string;
  hasHydrated: boolean;
  isHydrating: boolean;
  isProductionBuild: boolean;
  routeName: string;
  snapshotAuthority: EnterpriseSnapshotAuthority;
}

export interface EnterpriseRouteGateState {
  allowRender: boolean;
  protectedRoute: boolean;
  reason: EnterpriseRouteGateReason;
}

export function normalizeEnterpriseRouteName(
  segments: readonly (string | number | undefined)[]
) {
  const firstSegment = String(segments[0] ?? "").trim();

  return firstSegment || "index";
}

export function isEnterpriseRouteProtected(routeName: string) {
  return protectedEnterpriseRouteSet.has(routeName);
}

export function isEnterpriseRouteExplicitlyPublic(routeName: string) {
  return publicEnterpriseRouteSet.has(routeName);
}

export function enterpriseRouteGateState(
  input: EnterpriseRouteGateInput
): EnterpriseRouteGateState {
  const protectedRoute = isEnterpriseRouteProtected(input.routeName);

  if (!protectedRoute) {
    return {
      allowRender: true,
      protectedRoute,
      reason: "unprotected"
    };
  }

  if (!input.isProductionBuild) {
    return {
      allowRender: true,
      protectedRoute,
      reason: "non_production"
    };
  }

  if (
    input.hasHydrated &&
    !input.error &&
    input.snapshotAuthority === "verified"
  ) {
    return {
      allowRender: true,
      protectedRoute,
      reason: "verified"
    };
  }

  if (input.isHydrating || !input.hasHydrated) {
    return {
      allowRender: false,
      protectedRoute,
      reason: "session_checking"
    };
  }

  return {
    allowRender: false,
    protectedRoute,
    reason: "auth_required"
  };
}
