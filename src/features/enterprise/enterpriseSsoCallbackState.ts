import type { EnterpriseSnapshot } from "./types";
import {
  tenantAccountSelectionFromSnapshot,
  type EnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";

type CallbackParamValue = string | string[] | undefined;

export type EnterpriseSsoCallbackStatus = "complete" | "failed" | "pending";

export interface EnterpriseSsoCallbackState {
  status: EnterpriseSsoCallbackStatus;
  title: string;
  message: string;
  requestId?: string;
  tenantId?: string;
  actorId?: string;
  sessionId?: string;
  accountSelection?: EnterpriseTenantAccountSelection;
}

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

function safeId(value: string, maxLength = 96) {
  const trimmed = value.trim().slice(0, maxLength);
  return /^[A-Za-z0-9_.:-]+$/.test(trimmed) ? trimmed : "";
}

function callbackErrorMessage(errorCode: string) {
  switch (errorCode.toLowerCase()) {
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

export function buildEnterpriseSsoCallbackState(
  params: Record<string, CallbackParamValue>,
  snapshot: EnterpriseSnapshot
): EnterpriseSsoCallbackState {
  const errorCode = firstParam(params, ["error", "error_code"]);
  const requestId = safeId(firstParam(params, ["request_id", "requestId"]), 80) || undefined;
  const tenantId = safeId(firstParam(params, ["tenant_id", "tenantId"]), 96) || snapshot.tenant.id;
  const actorId = safeId(firstParam(params, ["actor_id", "actorId", "user_id", "userId"]), 120);
  const sessionId = safeId(firstParam(params, ["session_id", "sessionId"]), 160);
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
      status: "failed",
      title: "Production SSO Callback Error",
      message: callbackErrorMessage(errorCode),
      requestId,
      tenantId,
      actorId: actorId || undefined,
      accountSelection
    };
  }

  if (sessionId) {
    return {
      status: "complete",
      title: "Production SSO Callback Complete",
      message: "Enterprise session stored for the selected tenant workspace.",
      requestId,
      tenantId,
      actorId: actorId || undefined,
      sessionId,
      accountSelection
    };
  }

  return {
    status: "pending",
    title: "Production SSO Callback Pending",
    message: "Backend session exchange is still required before this workspace can continue.",
    requestId,
    tenantId,
    actorId: actorId || undefined,
    accountSelection
  };
}
