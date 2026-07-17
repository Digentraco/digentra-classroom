import {
  API_BASE_URL,
  ENTERPRISE_ACTOR_ID,
  ENTERPRISE_SESSION_ID,
  ENTERPRISE_SESSION_KEYCHAIN_SERVICE,
  ENTERPRISE_TENANT_ID
} from "@/config/appConfig";
import {
  getRuntimeEnterpriseTenantId,
  restoreRuntimeEnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";
import { enterpriseNativeClientPlatformHeader } from "./enterpriseSessionResponsePolicy";
export {
  clearRuntimeEnterpriseTenantAccountSelection,
  getRuntimeEnterpriseTenantAccountSelection,
  persistRuntimeEnterpriseTenantAccountSelection,
  restoreRuntimeEnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";

const runtimeEnterpriseSessionStorageKey = "digentra.enterprise.sessionId";
const runtimeEnterpriseSessionTokenStorageKey = "digentra.enterprise.sessionToken";
const runtimeEnterpriseActorStorageKey = "digentra.enterprise.actorId";
const enterpriseHeaderValuePattern = /^[A-Za-z0-9._~+:/=-]+$/;

type EnterpriseSecureSessionStorageOptions = {
  keychainAccessible?: string | number;
  keychainService?: string;
};

type EnterpriseSecureSessionStorage = {
  WHEN_UNLOCKED?: string | number;
  WHEN_UNLOCKED_THIS_DEVICE_ONLY?: string | number;
  deleteItemAsync: (key: string, options?: EnterpriseSecureSessionStorageOptions) => Promise<void>;
  getItemAsync: (key: string, options?: EnterpriseSecureSessionStorageOptions) => Promise<string | null>;
  isAvailableAsync?: () => Promise<boolean>;
  setItemAsync: (
    key: string,
    value: string,
    options?: EnterpriseSecureSessionStorageOptions
  ) => Promise<void>;
};

type EnterpriseSessionBootstrap = () => Promise<string | undefined>;

let runtimeEnterpriseSessionId = ENTERPRISE_SESSION_ID || readStoredEnterpriseSessionId();
let runtimeEnterpriseSessionToken = readStoredEnterpriseSessionToken();
let runtimeEnterpriseActorId = readStoredEnterpriseActorId();
let enterpriseSessionBootstrap: EnterpriseSessionBootstrap | undefined;
let enterpriseSessionBootstrapPromise: Promise<string | undefined> | undefined;
let secureSessionStorageOverride: EnterpriseSecureSessionStorage | undefined;
let secureSessionStorageAvailability: Promise<EnterpriseSecureSessionStorage | undefined> | undefined;
const pendingSecureSessionWrites = new Set<Promise<void>>();

function browserLocalStorage(): Storage | undefined {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !window.localStorage
  ) {
    return undefined;
  }

  return window.localStorage;
}

function isBrowserRuntime(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function isLocalPreviewHostname(hostname: string | undefined): boolean {
  return Boolean(
    hostname &&
      ["127.0.0.1", "localhost", "[::1]", "::1"].includes(hostname)
  );
}

function isLocalWebPreviewRuntime(): boolean {
  return isBrowserRuntime() && isLocalPreviewHostname(window.location?.hostname);
}

function assertEnterpriseRequestTransportAllowed(url: string) {
  if (process.env.NODE_ENV !== "production" || isLocalWebPreviewRuntime()) {
    return;
  }

  try {
    const parsed = new URL(url);

    if (parsed.protocol === "https:") {
      return;
    }
  } catch {
    // Malformed production URLs are blocked with the same fail-closed transport error.
  }

  throw new Error("Enterprise API transport blocked: production enterprise requests must use HTTPS.");
}

function shouldSendSessionTokenHeader(): boolean {
  return !isBrowserRuntime();
}

function withEnterpriseCookieCredentials(init?: RequestInit): RequestInit | undefined {
  if (!isBrowserRuntime()) {
    return init;
  }

  return {
    ...init,
    credentials: init?.credentials ?? "include"
  };
}

function readStoredEnterpriseSessionId() {
  const storage = browserLocalStorage();

  if (!storage) {
    return "";
  }

  try {
    const storedSessionId = storage.getItem(runtimeEnterpriseSessionStorageKey) ?? "";
    const safeSessionId = safeEnterpriseHeaderValue(storedSessionId);

    if (storedSessionId && !safeSessionId) {
      storage.removeItem(runtimeEnterpriseSessionStorageKey);
    }

    return safeSessionId;
  } catch {
    return "";
  }
}

function readStoredEnterpriseSessionToken() {
  return "";
}

function readStoredEnterpriseActorId() {
  const storage = browserLocalStorage();

  if (!storage) {
    return "";
  }

  try {
    return storage.getItem(runtimeEnterpriseActorStorageKey) ?? "";
  } catch {
    return "";
  }
}

function isSafeHeaderValue(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 4096 &&
    enterpriseHeaderValuePattern.test(value)
  );
}

function safeEnterpriseHeaderValue(value: string): string {
  const trimmedValue = value.trim();

  return isSafeHeaderValue(trimmedValue) ? trimmedValue : "";
}

async function loadEnterpriseSecureSessionStorage() {
  if (secureSessionStorageOverride) {
    return secureSessionStorageOverride;
  }

  try {
    return (await import("expo-secure-store")) as EnterpriseSecureSessionStorage;
  } catch {
    return undefined;
  }
}

function enterpriseSecureSessionStorageOptions(
  storage: EnterpriseSecureSessionStorage
): EnterpriseSecureSessionStorageOptions {
  return {
    keychainAccessible: storage.WHEN_UNLOCKED_THIS_DEVICE_ONLY ?? storage.WHEN_UNLOCKED,
    keychainService: ENTERPRISE_SESSION_KEYCHAIN_SERVICE
  };
}

async function resolveEnterpriseSecureSessionStorage() {
  secureSessionStorageAvailability ??= (async () => {
    const storage = await loadEnterpriseSecureSessionStorage();

    if (!storage) {
      return undefined;
    }

    try {
      if (storage.isAvailableAsync && !(await storage.isAvailableAsync())) {
        return undefined;
      }
    } catch {
      return undefined;
    }

    return storage;
  })();

  return secureSessionStorageAvailability;
}

function enqueueSecureSessionWrite(operation: () => Promise<void>) {
  const pending = operation()
    .catch(() => undefined)
    .finally(() => {
      pendingSecureSessionWrites.delete(pending);
    });
  pendingSecureSessionWrites.add(pending);
}

function persistSecureEnterpriseSessionValue(key: string, value: string) {
  enqueueSecureSessionWrite(async () => {
    const storage = await resolveEnterpriseSecureSessionStorage();

    if (!storage) {
      return;
    }

    await storage.setItemAsync(key, value, enterpriseSecureSessionStorageOptions(storage));
  });
}

function deleteSecureEnterpriseSessionValue(key: string) {
  enqueueSecureSessionWrite(async () => {
    const storage = await resolveEnterpriseSecureSessionStorage();

    if (!storage) {
      return;
    }

    await storage.deleteItemAsync(key, enterpriseSecureSessionStorageOptions(storage));
  });
}

export function configureRuntimeEnterpriseSecureSessionStorageForTests(
  storage?: EnterpriseSecureSessionStorage
) {
  secureSessionStorageOverride = storage;
  secureSessionStorageAvailability = undefined;
}

export async function flushRuntimeEnterpriseSecureSessionStorageWrites() {
  await Promise.allSettled([...pendingSecureSessionWrites]);
}

export async function restoreRuntimeEnterpriseSecureSessionStorage() {
  if (ENTERPRISE_SESSION_ID) {
    return {
      restoredSessionId: Boolean(runtimeEnterpriseSessionId),
      restoredSessionToken: Boolean(runtimeEnterpriseSessionToken),
      storage: "configured-session"
    };
  }

  const storage = await resolveEnterpriseSecureSessionStorage();

  if (!storage) {
    return {
      restoredSessionId: false,
      restoredSessionToken: false,
      storage: "unavailable"
    };
  }

  const options = enterpriseSecureSessionStorageOptions(storage);
  const [sessionId, sessionToken] = await Promise.all([
    storage.getItemAsync(runtimeEnterpriseSessionStorageKey, options).catch(() => null),
    storage.getItemAsync(runtimeEnterpriseSessionTokenStorageKey, options).catch(() => null)
  ]);
  const safeSessionId = safeEnterpriseHeaderValue(sessionId ?? "");
  const safeSessionToken = safeEnterpriseHeaderValue(sessionToken ?? "");

  if (isSafeHeaderValue(safeSessionId)) {
    runtimeEnterpriseSessionId = safeSessionId;
  } else if (sessionId) {
    deleteSecureEnterpriseSessionValue(runtimeEnterpriseSessionStorageKey);
  }

  if (isSafeHeaderValue(safeSessionToken)) {
    runtimeEnterpriseSessionToken = safeSessionToken;
  } else if (sessionToken) {
    deleteSecureEnterpriseSessionValue(runtimeEnterpriseSessionTokenStorageKey);
  }

  return {
    restoredSessionId: isSafeHeaderValue(safeSessionId),
    restoredSessionToken: isSafeHeaderValue(safeSessionToken),
    storage: "expo-secure-store"
  };
}

export function persistRuntimeEnterpriseSessionId(sessionId: string) {
  const trimmedSessionId = safeEnterpriseHeaderValue(sessionId);

  if (!trimmedSessionId) {
    clearRuntimeEnterpriseSessionId();
    return;
  }

  runtimeEnterpriseSessionId = trimmedSessionId;
  persistSecureEnterpriseSessionValue(runtimeEnterpriseSessionStorageKey, trimmedSessionId);
  const storage = browserLocalStorage();

  if (ENTERPRISE_SESSION_ID || !storage) {
    return;
  }

  try {
    storage.setItem(runtimeEnterpriseSessionStorageKey, trimmedSessionId);
  } catch {
    // Storage can be unavailable in private browser runtimes; in-memory session still works.
  }
}

export function persistRuntimeEnterpriseSessionToken(sessionToken?: string) {
  const trimmedSessionToken = safeEnterpriseHeaderValue(sessionToken ?? "");

  if (!trimmedSessionToken) {
    clearRuntimeEnterpriseSessionToken();
    return;
  }

  runtimeEnterpriseSessionToken = trimmedSessionToken;
  persistSecureEnterpriseSessionValue(runtimeEnterpriseSessionTokenStorageKey, trimmedSessionToken);
}

export function persistRuntimeEnterpriseActorId(actorId: string) {
  const trimmedActorId = actorId.trim();

  if (!/^[A-Za-z0-9_.:-]{3,120}$/.test(trimmedActorId)) {
    return;
  }

  runtimeEnterpriseActorId = trimmedActorId;
  const storage = browserLocalStorage();

  if (!storage) {
    return;
  }

  try {
    storage.setItem(runtimeEnterpriseActorStorageKey, trimmedActorId);
  } catch {
    // Storage can be unavailable in private browser runtimes; in-memory actor still works.
  }
}

function clearRuntimeEnterpriseSessionId() {
  runtimeEnterpriseSessionId = "";
  clearRuntimeEnterpriseSessionToken();
  deleteSecureEnterpriseSessionValue(runtimeEnterpriseSessionStorageKey);
  const storage = browserLocalStorage();

  if (ENTERPRISE_SESSION_ID || !storage) {
    return;
  }

  try {
    storage.removeItem(runtimeEnterpriseSessionStorageKey);
  } catch {
    // Best-effort cleanup only.
  }
}

function clearRuntimeEnterpriseSessionToken() {
  runtimeEnterpriseSessionToken = "";
  deleteSecureEnterpriseSessionValue(runtimeEnterpriseSessionTokenStorageKey);
  const storage = browserLocalStorage();

  if (!storage) {
    return;
  }

  try {
    storage.removeItem(runtimeEnterpriseSessionTokenStorageKey);
  } catch {
    // Best-effort cleanup only.
  }
}

function clearRuntimeEnterpriseActorId() {
  runtimeEnterpriseActorId = "";
  const storage = browserLocalStorage();

  if (!storage) {
    return;
  }

  try {
    storage.removeItem(runtimeEnterpriseActorStorageKey);
  } catch {
    // Best-effort cleanup only.
  }
}

export function enterpriseHeaders(
  includeJson = false,
  options: { includeSession?: boolean } = {}
): HeadersInit {
  const headers: Record<string, string> = {
    "x-digentra-user-id": runtimeEnterpriseActorId || ENTERPRISE_ACTOR_ID,
    "x-digentra-tenant-id": getRuntimeEnterpriseTenantId(ENTERPRISE_TENANT_ID),
    "x-digentra-request-id": `web_${Date.now()}`
  };

  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }

  if (!isBrowserRuntime()) {
    headers[enterpriseNativeClientPlatformHeader] = "native";
  }

  const sessionIdHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionId);
  const sessionTokenHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionToken);

  if (options.includeSession !== false && sessionIdHeader) {
    headers["x-digentra-session-id"] = sessionIdHeader;

    if (sessionTokenHeader && shouldSendSessionTokenHeader()) {
      headers["x-digentra-session-token"] = sessionTokenHeader;
    }
  }

  return headers;
}

export function enterpriseIdempotencyKey(scope: string): string {
  const safeScope = scope.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 60) || "enterprise";
  const randomId = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 14);

  return `${safeScope}:${Date.now()}:${randomId}`;
}

export function configureEnterpriseSessionBootstrap(bootstrap: EnterpriseSessionBootstrap) {
  enterpriseSessionBootstrap = bootstrap;
}

void restoreRuntimeEnterpriseTenantAccountSelection();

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

  return /active enterprise session|enterprise session is not active|enterprise session is required|high-risk enterprise session|policy exception expired/i.test(
    enterprisePayloadErrorMessage(payload)
  );
}

function headersWithRuntimeSession(headers?: HeadersInit) {
  const sessionIdHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionId);

  if (!sessionIdHeader) {
    return headers;
  }

  const sessionTokenHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionToken);
  const nextHeaders = new Headers(headers);
  nextHeaders.set("x-digentra-session-id", sessionIdHeader);

  if (!isBrowserRuntime()) {
    nextHeaders.set(enterpriseNativeClientPlatformHeader, "native");
  }

  if (sessionTokenHeader && shouldSendSessionTokenHeader()) {
    nextHeaders.set("x-digentra-session-token", sessionTokenHeader);
  }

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
  assertEnterpriseRequestTransportAllowed(url);

  const response = await globalThis.fetch(url, withEnterpriseCookieCredentials(init));
  const payload = await response
    .clone()
    .json()
    .catch(() => ({} as { error?: unknown; errorInfo?: unknown }));
  const requestSessionId = sessionHeaderFrom(init?.headers);

  if (!shouldBootstrapEnterpriseSession(url, response.status, payload)) {
    if (requestSessionId && !ENTERPRISE_SESSION_ID && isEnterpriseSessionFailure(response.status, payload)) {
      clearRuntimeEnterpriseSessionId();
      clearRuntimeEnterpriseActorId();
    }

    return response;
  }

  if (runtimeEnterpriseSessionId && requestSessionId !== runtimeEnterpriseSessionId) {
    return globalThis.fetch(url, {
      ...withEnterpriseCookieCredentials(init),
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
    ...withEnterpriseCookieCredentials(init),
    headers: headersWithRuntimeSession(init?.headers)
  });
}
