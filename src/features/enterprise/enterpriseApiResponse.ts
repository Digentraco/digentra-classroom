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
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Enterprise request failed with status ${response.status}.`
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
    error?: unknown;
    result?: Partial<T> & Partial<EnterpriseResultWithSnapshot>;
  };
  const result = payload.result;

  if (!response.ok || payload.success !== true || !result?.snapshot) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `${options.failureMessagePrefix ?? "Enterprise request"} failed with status ${response.status}.`
    );
  }

  return {
    ...(result as T),
    snapshot: options.normalizeSnapshot
      ? options.normalizeSnapshot(result.snapshot)
      : result.snapshot
  };
}
