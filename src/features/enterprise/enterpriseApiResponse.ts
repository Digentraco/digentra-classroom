import type { EnterpriseSnapshot } from "./types";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { redactEnterpriseKnownCredentialText } from "./enterpriseSecretTextRedaction";

export interface ParseEnterpriseResponseOptions {
  normalizeSnapshot?: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface ParseEnterpriseResultWithSnapshotOptions
  extends ParseEnterpriseResponseOptions {
  failureMessagePrefix?: string;
}

export interface ParseEnterpriseContractResponseOptions<T> {
  failureMessagePrefix: string;
  parse: (payload: Record<string, unknown>) => T;
}

export interface EnterpriseResultWithSnapshot {
  snapshot: EnterpriseSnapshot;
}

const redactedEnterpriseApiValue = "[redacted]";
const redactedEnterpriseApiField = "[redacted-field]";
const enterpriseApiRequestIdPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
const enterpriseApiSensitiveFieldNameFragments = [
  "access[_-]?token",
  "accessToken",
  "api[_-]?key",
  "apiKey",
  "authorization",
  "authorization[_-]?code",
  "authorizationCode",
  "authorization[_-]?header",
  "authorizationHeader",
  "bearer",
  "client[_-]?secret",
  "clientSecret",
  "connection[_-]?string",
  "connectionString",
  "cookie",
  "cookie[_-]?header",
  "cookieHeader",
  "credential",
  "csrf",
  "csrf[_-]?token",
  "csrfToken",
  "database[_-]?url",
  "databaseUrl",
  "id[_-]?token",
  "idToken",
  "jwt",
  "jwt[_-]?assertion",
  "jwtAssertion",
  "oauth[_-]?code",
  "oauthCode",
  "password",
  "private[_-]?key",
  "privateKey",
  "refresh[_-]?token",
  "refreshToken",
  "saml[_-]?assertion",
  "samlAssertion",
  "saml[_-]?response",
  "samlResponse",
  "secret",
  "secret[_-]?hash",
  "secretHash",
  "session[_-]?cookie",
  "sessionCookie",
  "session[_-]?id",
  "sessionId",
  "set[_-]?cookie",
  "setCookie",
  "signature",
  "token",
  "vault[_-]?ref",
  "vaultRef",
  "webhook[_-]?secret",
  "webhookSecret",
  "xsrf",
  "xsrf[_-]?token",
  "xsrfToken"
];
const enterpriseApiSensitiveFieldNameSource =
  enterpriseApiSensitiveFieldNameFragments.join("|");
const enterpriseApiSensitiveLineAssignmentPattern = new RegExp(
  `\\b(?:cookie|cookie[_-]?header|cookieHeader|session[_-]?cookie|sessionCookie|set[_-]?cookie|setCookie)\\b\\s*[:=]\\s*[^\\r\\n]*`,
  "gi"
);
const enterpriseApiSensitiveAssignmentPattern = new RegExp(
  `\\b((?:${enterpriseApiSensitiveFieldNameSource})\\b\\s*[:=]\\s*)([^&\\s,;]+)`,
  "gi"
);
const enterpriseApiSensitiveUrlEncodedAssignmentPattern = new RegExp(
  `(^|[^A-Za-z0-9_]|%3f|%26)((?:${enterpriseApiSensitiveFieldNameSource})\\b\\s*%3d\\s*)([^\\s,;#]+)`,
  "gi"
);
const enterpriseApiSensitiveFieldPattern = new RegExp(
  `\\b(?:${enterpriseApiSensitiveFieldNameSource})\\b`,
  "gi"
);
const enterpriseApiPrivateKeyBlockPattern =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function safeEnterpriseRequestId(value: unknown): string | undefined {
  const requestId = stringValue(value);

  return requestId && enterpriseApiRequestIdPattern.test(requestId) ? requestId : undefined;
}

function safeEnterpriseApiErrorText(value: string): string {
  return redactEnterpriseKnownCredentialText(value, redactedEnterpriseApiValue)
    .replace(enterpriseApiPrivateKeyBlockPattern, redactedEnterpriseApiValue)
    .replace(
      enterpriseApiSensitiveLineAssignmentPattern,
      `${redactedEnterpriseApiField}: ${redactedEnterpriseApiValue}`
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, `Bearer ${redactedEnterpriseApiValue}`)
    .replace(/\bBasic\s+[A-Za-z0-9._~+/-]+=*/gi, `Basic ${redactedEnterpriseApiValue}`)
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, redactedEnterpriseApiValue)
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, redactedEnterpriseApiValue)
    .replace(/\bsha256:[A-Za-z0-9._~+/-]{8,}\b/gi, `sha256:${redactedEnterpriseApiValue}`)
    .replace(/\bvault:\/\/[^\s,;]+/gi, `vault://${redactedEnterpriseApiValue}`)
    .replace(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^/\s@]+)@/gi, "$1://[redacted]@")
    .replace(
      enterpriseApiSensitiveUrlEncodedAssignmentPattern,
      (_match, prefix: string) =>
        `${prefix}${redactedEnterpriseApiField}%3D${redactedEnterpriseApiValue}`
    )
    .replace(enterpriseApiSensitiveAssignmentPattern, `$1${redactedEnterpriseApiValue}`)
    .replace(enterpriseApiSensitiveFieldPattern, redactedEnterpriseApiField)
    .slice(0, 2_000);
}

function safeEnterpriseApiErrorDetails(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return undefined;
  }

  if (typeof value === "string") {
    return safeEnterpriseApiErrorText(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => safeEnterpriseApiErrorDetails(item, depth + 1));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entryValue]) => [
      safeEnterpriseApiErrorText(key),
      safeEnterpriseApiErrorDetails(entryValue, depth + 1)
    ])
  );
}

function enterpriseErrorRecord(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  if (isRecord(payload.errorInfo)) {
    return payload.errorInfo;
  }

  if (isRecord(payload.error)) {
    return payload.error;
  }

  return undefined;
}

function enterpriseRequestId(
  response: Response,
  payload: Record<string, unknown>,
  errorInfo?: Record<string, unknown>
): string | undefined {
  return (
    safeEnterpriseRequestId(errorInfo?.requestId) ??
    safeEnterpriseRequestId(payload.requestId) ??
    safeEnterpriseRequestId(response.headers.get("x-digentra-request-id"))
  );
}

function enterpriseApiErrorFromPayload(
  response: Response,
  payload: Record<string, unknown>,
  fallbackMessage: string
): EnterpriseApiError {
  const errorInfo = enterpriseErrorRecord(payload);
  const message =
    stringValue(errorInfo?.message) ??
    stringValue(payload.error) ??
    fallbackMessage;

  return new EnterpriseApiError(safeEnterpriseApiErrorText(message), {
    code: stringValue(errorInfo?.code),
    requestId: enterpriseRequestId(response, payload, errorInfo),
    status: numberValue(errorInfo?.status) ?? response.status,
    details: safeEnterpriseApiErrorDetails(errorInfo?.details)
  });
}

function throwEnterpriseApiError(
  response: Response,
  payload: Record<string, unknown>,
  fallbackMessage: string
): never {
  throw enterpriseApiErrorFromPayload(response, payload, fallbackMessage);
}

export async function parseEnterpriseJsonPayload(
  response: Response
): Promise<Record<string, unknown>> {
  const body = await response.text();

  if (!body.trim()) {
    return {};
  }

  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    const contentType = response.headers.get("content-type") ?? "";
    const htmlResponse =
      contentType.includes("text/html") || body.trimStart().startsWith("<!DOCTYPE");

    throw new EnterpriseApiError(
      htmlResponse
        ? "Enterprise API returned the web app instead of JSON. Check EXPO_PUBLIC_API_BASE_URL or run the backend on http://127.0.0.1:8787."
        : `Enterprise API returned invalid JSON with status ${response.status}.`
    );
  }
}

export async function parseEnterpriseResponsePayload<T>(
  response: Response,
  key: string,
  options: ParseEnterpriseResponseOptions = {}
): Promise<T> {
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true || !(key in payload)) {
    throwEnterpriseApiError(
      response,
      payload,
      `Enterprise request failed with status ${response.status}.`
    );
  }

  if (key === "snapshot" && options.normalizeSnapshot) {
    return options.normalizeSnapshot(payload[key] as EnterpriseSnapshot) as T;
  }

  return payload[key] as T;
}

export async function parseEnterpriseContractResponse<T>(
  response: Response,
  options: ParseEnterpriseContractResponseOptions<T>
): Promise<T> {
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throwEnterpriseApiError(
      response,
      payload,
      `${options.failureMessagePrefix} failed with status ${response.status}.`
    );
  }

  try {
    return options.parse(payload);
  } catch {
    throw new EnterpriseApiError(
      `${options.failureMessagePrefix} response violated its contract.`,
      {
        code: "invalid_response",
        requestId: enterpriseRequestId(response, payload),
        status: 502
      }
    );
  }
}

export async function parseEnterpriseResponse<T>(
  response: Response,
  key: string
): Promise<T> {
  const payload = await parseEnterpriseResponsePayload<T>(response, key, {
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });

  if (
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    "snapshot" in payload &&
    payload.snapshot &&
    typeof payload.snapshot === "object"
  ) {
    return {
      ...payload,
      snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot)
    };
  }

  return payload;
}

export async function parseEnterpriseSnapshotResponse(
  response: Response
): Promise<EnterpriseSnapshot> {
  return parseEnterpriseResponsePayload<EnterpriseSnapshot>(response, "snapshot", {
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function parseEnterpriseResultWithSnapshot<T extends EnterpriseResultWithSnapshot>(
  response: Response,
  options: ParseEnterpriseResultWithSnapshotOptions = {}
): Promise<T> {
  const payload = await parseEnterpriseJsonPayload(response) as {
    success?: boolean;
    result?: Partial<T> & Partial<EnterpriseResultWithSnapshot>;
  } & Record<string, unknown>;
  const result = payload.result;

  if (!response.ok || payload.success !== true || !result?.snapshot) {
    throwEnterpriseApiError(
      response,
      payload,
      `${options.failureMessagePrefix ?? "Enterprise request"} failed with status ${response.status}.`
    );
  }

  return {
    ...(result as T),
    snapshot: options.normalizeSnapshot
      ? options.normalizeSnapshot(result.snapshot)
      : result.snapshot
  };
}
