import type { EnterpriseSnapshot } from "./types";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";

export interface ParseEnterpriseResponseOptions {
  normalizeSnapshot?: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface ParseEnterpriseResultWithSnapshotOptions
  extends ParseEnterpriseResponseOptions {
  failureMessagePrefix?: string;
}

export interface EnterpriseResultWithSnapshot {
  snapshot: EnterpriseSnapshot;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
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
    stringValue(errorInfo?.requestId) ??
    stringValue(payload.requestId) ??
    stringValue(response.headers.get("x-digentra-request-id"))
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

  return new EnterpriseApiError(message, {
    code: stringValue(errorInfo?.code),
    requestId: enterpriseRequestId(response, payload, errorInfo),
    status: numberValue(errorInfo?.status) ?? response.status,
    details: errorInfo?.details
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
