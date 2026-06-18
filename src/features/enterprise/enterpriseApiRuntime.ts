import {
  API_BASE_URL,
  ENTERPRISE_ACTOR_ID,
  ENTERPRISE_SESSION_ID,
  ENTERPRISE_TENANT_ID
} from "@/config/appConfig";

const runtimeEnterpriseSessionStorageKey = "digentra.enterprise.sessionId";

type EnterpriseSessionBootstrap = () => Promise<string | undefined>;

let runtimeEnterpriseSessionId = ENTERPRISE_SESSION_ID || readStoredEnterpriseSessionId();
let enterpriseSessionBootstrap: EnterpriseSessionBootstrap | undefined;
let enterpriseSessionBootstrapPromise: Promise<string | undefined> | undefined;

function readStoredEnterpriseSessionId() {
  if (typeof window === "undefined" || !window.localStorage) {
    return "";
  }

  try {
    return window.localStorage.getItem(runtimeEnterpriseSessionStorageKey) ?? "";
  } catch {
    return "";
  }
}

export function persistRuntimeEnterpriseSessionId(sessionId: string) {
  runtimeEnterpriseSessionId = sessionId;

  if (ENTERPRISE_SESSION_ID || typeof window === "undefined" || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.setItem(runtimeEnterpriseSessionStorageKey, sessionId);
  } catch {
    // Storage can be unavailable in private or native runtimes; in-memory session still works.
  }
}

function clearRuntimeEnterpriseSessionId() {
  runtimeEnterpriseSessionId = "";

  if (ENTERPRISE_SESSION_ID || typeof window === "undefined" || !window.localStorage) {
    return;
  }

  try {
    window.localStorage.removeItem(runtimeEnterpriseSessionStorageKey);
  } catch {
    // Best-effort cleanup only.
  }
}

export function enterpriseHeaders(
  includeJson = false,
  options: { includeSession?: boolean } = {}
): HeadersInit {
  const headers: Record<string, string> = {
    "x-digentra-user-id": ENTERPRISE_ACTOR_ID,
    "x-digentra-tenant-id": ENTERPRISE_TENANT_ID,
    "x-digentra-request-id": `web_${Date.now()}`
  };

  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }

  if (options.includeSession !== false && runtimeEnterpriseSessionId) {
    headers["x-digentra-session-id"] = runtimeEnterpriseSessionId;
  }

  return headers;
}

export function configureEnterpriseSessionBootstrap(bootstrap: EnterpriseSessionBootstrap) {
  enterpriseSessionBootstrap = bootstrap;
}

function canBootstrapEnterpriseDemoSession() {
  return Boolean(API_BASE_URL) && !ENTERPRISE_SESSION_ID && process.env.NODE_ENV !== "production";
}

function enterprisePayloadErrorMessage(payload: { error?: unknown; errorInfo?: unknown }): string {
  if (typeof payload.error === "string") {
    return payload.error;
  }

  if (
    payload.errorInfo &&
    typeof payload.errorInfo === "object" &&
    "message" in payload.errorInfo &&
    typeof payload.errorInfo.message === "string"
  ) {
    return payload.errorInfo.message;
  }

  if (
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message;
  }

  return "";
}

function shouldBootstrapEnterpriseSession(
  url: string,
  status: number,
  payload: { error?: unknown; errorInfo?: unknown }
) {
  if (url.includes("/api/enterprise/auth/demo-session")) {
    return false;
  }

  if (!canBootstrapEnterpriseDemoSession() || status !== 401) {
    return false;
  }

  return isEnterpriseSessionFailure(status, payload);
}

function isEnterpriseSessionFailure(
  status: number,
  payload: { error?: unknown; errorInfo?: unknown }
) {
  if (status !== 401) {
    return false;
  }

  return /active enterprise session|enterprise session is not active|enterprise session is required/i.test(
    enterprisePayloadErrorMessage(payload)
  );
}

function headersWithRuntimeSession(headers?: HeadersInit) {
  if (!runtimeEnterpriseSessionId) {
    return headers;
  }

  const nextHeaders = new Headers(headers);
  nextHeaders.set("x-digentra-session-id", runtimeEnterpriseSessionId);
  return nextHeaders;
}

function sessionHeaderFrom(headers?: HeadersInit) {
  return new Headers(headers).get("x-digentra-session-id")?.trim() || "";
}

async function bootstrapEnterpriseDemoSession() {
  if (!canBootstrapEnterpriseDemoSession() || !enterpriseSessionBootstrap) {
    return undefined;
  }

  enterpriseSessionBootstrapPromise ??= enterpriseSessionBootstrap().finally(() => {
    enterpriseSessionBootstrapPromise = undefined;
  });

  return enterpriseSessionBootstrapPromise;
}

export async function enterpriseFetch(url: string, init?: RequestInit): Promise<Response> {
  const response = await globalThis.fetch(url, init);
  const payload = await response
    .clone()
    .json()
    .catch(() => ({} as { error?: unknown; errorInfo?: unknown }));
  const requestSessionId = sessionHeaderFrom(init?.headers);

  if (!shouldBootstrapEnterpriseSession(url, response.status, payload)) {
    if (requestSessionId && !ENTERPRISE_SESSION_ID && isEnterpriseSessionFailure(response.status, payload)) {
      clearRuntimeEnterpriseSessionId();
    }

    return response;
  }

  if (runtimeEnterpriseSessionId && requestSessionId !== runtimeEnterpriseSessionId) {
    return globalThis.fetch(url, {
      ...init,
      headers: headersWithRuntimeSession(init?.headers)
    });
  }

  if (runtimeEnterpriseSessionId && requestSessionId && !ENTERPRISE_SESSION_ID) {
    clearRuntimeEnterpriseSessionId();
  }

  const sessionId = await bootstrapEnterpriseDemoSession();

  if (!sessionId) {
    return response;
  }

  return globalThis.fetch(url, {
    ...init,
    headers: headersWithRuntimeSession(init?.headers)
  });
}
