import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type EnterpriseMediaAssetLifecycleInput = {
  reason?: string;
};

export async function aiMediaAssetLifecycleInputFromRequest(
  request: Request
): Promise<EnterpriseMediaAssetLifecycleInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    return {};
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim()) {
    return {};
  }

  if (rawBody.length > 4096) {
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

  if (keys.some((key) => key !== "reason")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reason === undefined || parsed.reason === null) {
    return {};
  }

  if (typeof parsed.reason !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reason = parsed.reason.trim();

  if (!reason || reason.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    reason
  };
}
