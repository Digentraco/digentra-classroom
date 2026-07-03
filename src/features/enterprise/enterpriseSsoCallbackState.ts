import type { EnterpriseSnapshot } from "./types";
import {
  tenantAccountSelectionFromSnapshot,
  type EnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";

type CallbackParamValue = string | string[] | undefined;

export type EnterpriseSsoCallbackStatus = "failed" | "pending";
export type EnterpriseSsoCallbackRecoveryKind = "access_review" | "step_up_mfa";
export const enterpriseSsoCallbackAllowedHistoryQueryKeys = [
  "request_id",
  "tenant_id"
] as const;
type EnterpriseSsoCallbackAllowedHistoryQueryKey =
  (typeof enterpriseSsoCallbackAllowedHistoryQueryKeys)[number];
const enterpriseSsoCallbackHistoryParamAliases: {
  maxLength: number;
  sources: string[];
  target: EnterpriseSsoCallbackAllowedHistoryQueryKey;
}[] = [
  { maxLength: 80, sources: ["request_id", "requestId"], target: "request_id" },
  { maxLength: 96, sources: ["tenant_id", "tenantId"], target: "tenant_id" }
];

export interface EnterpriseSsoCallbackState {
  accessReviewRoute?: string;
  status: EnterpriseSsoCallbackStatus;
  title: string;
  message: string;
  recoveryActionLabel?: string;
  recoveryKind?: EnterpriseSsoCallbackRecoveryKind;
  recoveryMessage?: string;
  recoveryTitle?: string;
  requestId?: string;
  tenantId?: string;
  accountSelection?: EnterpriseTenantAccountSelection;
}

export interface EnterpriseSsoCallbackExchangeInput {
  claims?: Record<string, string | string[] | boolean | number>;
  deviceName: string;
  email?: string;
  idToken?: string;
  name?: string;
  requestId?: string;
  tenantId: string;
}

export interface EnterpriseClerkOrganizationMembershipInput {
  organization: {
    id: string;
    publicMetadata?: Record<string, unknown>;
  };
  publicMetadata?: Record<string, unknown>;
}

export type EnterpriseClerkOrganizationActivationResolution =
  | {
      status: "active";
      organizationId: string;
    }
  | {
      status: "activate";
      organizationId: string;
    }
  | {
      status: "missing_membership";
    };

function firstParam(params: Record<string, CallbackParamValue>, keys: string[]) {
  for (const key of keys) {
    const value = params[key];
    const candidate = Array.isArray(value) ? value[0] : value;

    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return "";
}

function firstUrlSearchParam(params: URLSearchParams, keys: string[]) {
  for (const key of keys) {
    const candidate = params.get(key);

    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return "";
}

function safeId(value: string, maxLength = 96) {
  const trimmed = value.trim().slice(0, maxLength);
  return /^[A-Za-z0-9_.:-]+$/.test(trimmed) ? trimmed : "";
}

function safeText(value: string, maxLength: number) {
  const trimmed = value.trim().slice(0, maxLength);
  return /^[\p{L}\p{N} ._'@:+-]+$/u.test(trimmed) ? trimmed : "";
}

function safeEmail(value: string) {
  const trimmed = value.trim().slice(0, 160);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(trimmed) ? trimmed : "";
}

function safeCompactJwt(value: string) {
  const trimmed = value.trim();
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(trimmed) &&
    trimmed.length >= 20 &&
    trimmed.length <= 16_384
    ? trimmed
    : "";
}

function metadataTenantId(metadata?: Record<string, unknown>) {
  const value = metadata?.digentra_tenant_id;
  return typeof value === "string" ? safeId(value, 96) : "";
}

function membershipTenantId(membership: EnterpriseClerkOrganizationMembershipInput) {
  return (
    metadataTenantId(membership.organization.publicMetadata) ||
    metadataTenantId(membership.publicMetadata)
  );
}

function safeClaimList(value: string) {
  return value
    .split(",")
    .map((entry) => safeText(entry, 120))
    .filter(Boolean)
    .slice(0, 50);
}

function callbackErrorMessage(errorCode: string) {
  switch (errorCode.toLowerCase()) {
    case "mfa_required":
    case "step_up_required":
    case "acr_values_required":
    case "insufficient_authentication_context":
      return "The identity provider requires MFA or a stronger authentication context before this tenant session can continue.";
    case "access_review_required":
    case "account_review_required":
    case "account_not_assigned":
    case "user_not_assigned":
      return "This account needs an administrator access review before a tenant session can continue.";
    case "access_denied":
      return "The identity provider denied access for this tenant workspace.";
    case "interaction_required":
    case "login_required":
      return "The identity provider requires a fresh staff sign-in.";
    case "invalid_state":
    case "state_mismatch":
      return "The identity provider callback state could not be verified.";
    default:
      return "The identity provider could not complete staff sign-in.";
  }
}

function callbackRecoveryState(errorCode: string, requestId?: string) {
  switch (errorCode.toLowerCase()) {
    case "mfa_required":
    case "step_up_required":
    case "acr_values_required":
    case "insufficient_authentication_context":
    case "interaction_required":
    case "login_required":
      return {
        recoveryActionLabel: "Retry SSO Handoff",
        recoveryKind: "step_up_mfa" as const,
        recoveryMessage:
          "Retry the IdP handoff after completing MFA. Raw provider details are redacted; request evidence is retained for audit review.",
        recoveryTitle: "MFA recovery"
      };
    case "access_review_required":
    case "account_review_required":
    case "account_not_assigned":
    case "user_not_assigned": {
      const requestQuery = requestId ? `&request_id=${encodeURIComponent(requestId)}` : "";

      return {
        accessReviewRoute: `/access-control?focus=access-review${requestQuery}`,
        recoveryActionLabel: "Open Access Review",
        recoveryKind: "access_review" as const,
        recoveryMessage:
          "Open the administrator access review queue before issuing a tenant session for this account.",
        recoveryTitle: "Account access review handoff"
      };
    }
    default:
      return {};
  }
}

function callbackErrorTitle(errorCode: string) {
  switch (errorCode.toLowerCase()) {
    case "mfa_required":
    case "step_up_required":
    case "acr_values_required":
    case "insufficient_authentication_context":
      return "Production SSO Step-up Required";
    case "access_review_required":
    case "account_review_required":
    case "account_not_assigned":
    case "user_not_assigned":
      return "Production SSO Access Review Required";
    default:
      return "Production SSO Callback Error";
  }
}

export function sanitizeEnterpriseSsoCallbackUrl(rawUrl: string) {
  try {
    const url = new URL(rawUrl, "https://digentra.local");
    const nextParams = new URLSearchParams();

    if (!["http:", "https:"].includes(url.protocol)) {
      return "/sso-callback";
    }

    for (const alias of enterpriseSsoCallbackHistoryParamAliases) {
      const value = safeId(firstUrlSearchParam(url.searchParams, alias.sources), alias.maxLength);

      if (value) {
        nextParams.set(alias.target, value);
      }
    }

    const query = nextParams.toString();
    return `${url.pathname}${query ? `?${query}` : ""}`;
  } catch {
    return "/sso-callback";
  }
}

export function buildEnterpriseSsoCallbackState(
  params: Record<string, CallbackParamValue>,
  snapshot: EnterpriseSnapshot
): EnterpriseSsoCallbackState {
  const errorCode = firstParam(params, ["error", "error_code"]);
  const requestId = safeId(firstParam(params, ["request_id", "requestId"]), 80) || undefined;
  const tenantId = safeId(firstParam(params, ["tenant_id", "tenantId"]), 96) || snapshot.tenant.id;
  const accountSelection = tenantAccountSelectionFromSnapshot(
    {
      ...snapshot,
      tenant: {
        ...snapshot.tenant,
        id: tenantId
      }
    },
    "callback"
  );

  if (errorCode) {
    return {
      ...callbackRecoveryState(errorCode, requestId),
      status: "failed",
      title: callbackErrorTitle(errorCode),
      message: callbackErrorMessage(errorCode),
      requestId,
      tenantId,
      accountSelection
    };
  }

  return {
    status: "pending",
    title: "Production SSO Callback Pending",
    message: "Backend session exchange is still required before this workspace can continue.",
    requestId,
    tenantId,
    accountSelection
  };
}

export function buildEnterpriseSsoCallbackExchangeInput(
  params: Record<string, CallbackParamValue>,
  callbackState: EnterpriseSsoCallbackState,
  deviceName = "Digentra Classroom SSO callback"
): EnterpriseSsoCallbackExchangeInput | undefined {
  if (callbackState.status !== "pending" || !callbackState.tenantId) {
    return undefined;
  }

  const idToken = safeCompactJwt(firstParam(params, ["id_token", "idToken"]));
  const email = safeEmail(firstParam(params, ["email", "login_hint"]));
  const name = safeText(firstParam(params, ["name", "display_name"]), 100);
  const groups = safeClaimList(firstParam(params, ["groups", "group"]));

  if (!idToken && !email) {
    return undefined;
  }

  return {
    claims: groups.length ? { groups } : undefined,
    deviceName,
    email: email || undefined,
    idToken: idToken || undefined,
    name: name || undefined,
    requestId: callbackState.requestId,
    tenantId: callbackState.tenantId
  };
}

export function buildEnterpriseClerkSsoExchangeInput(input: {
  callbackState: EnterpriseSsoCallbackState;
  deviceName?: string;
  idToken?: string | null;
}): EnterpriseSsoCallbackExchangeInput | undefined {
  if (input.callbackState.status !== "pending" || !input.callbackState.tenantId) {
    return undefined;
  }

  const idToken = safeCompactJwt(input.idToken ?? "");

  if (!idToken) {
    return undefined;
  }

  return {
    deviceName: input.deviceName ?? "Digentra Classroom Clerk session",
    idToken,
    requestId: input.callbackState.requestId,
    tenantId: input.callbackState.tenantId
  };
}

export function resolveEnterpriseClerkOrganizationActivation(input: {
  activeOrganizationId?: string | null;
  memberships: EnterpriseClerkOrganizationMembershipInput[];
  tenantId: string;
}): EnterpriseClerkOrganizationActivationResolution {
  const tenantId = safeId(input.tenantId, 96);

  if (!tenantId) {
    return { status: "missing_membership" };
  }

  const membership = input.memberships.find(
    (candidate) => membershipTenantId(candidate) === tenantId
  );

  if (!membership) {
    return { status: "missing_membership" };
  }

  if (input.activeOrganizationId === membership.organization.id) {
    return {
      status: "active",
      organizationId: membership.organization.id
    };
  }

  return {
    status: "activate",
    organizationId: membership.organization.id
  };
}
