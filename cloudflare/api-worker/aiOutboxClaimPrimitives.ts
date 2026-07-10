import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type AiOutboxClaimInput = {
  limit: number;
  staleProcessingSeconds: number;
};

export function boundedIntegerBodyField(
  body: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = body[key];

  if (value === undefined || value === null) {
    return fallback;
  }

  const parsed = typeof value === "number" && Number.isFinite(value)
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return parsed;
}

export async function aiOutboxClaimInputFromRequest(
  request: Request
): Promise<AiOutboxClaimInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    return {
      limit: 25,
      staleProcessingSeconds: 300
    };
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim()) {
    return {
      limit: 25,
      staleProcessingSeconds: 300
    };
  }

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "limit" && key !== "staleProcessingSeconds")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    limit: boundedIntegerBodyField(parsed, "limit", 25, 1, 100),
    staleProcessingSeconds: boundedIntegerBodyField(
      parsed,
      "staleProcessingSeconds",
      300,
      30,
      86_400
    )
  };
}
