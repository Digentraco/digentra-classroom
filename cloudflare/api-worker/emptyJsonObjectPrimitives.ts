import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export async function emptyJsonObjectInputFromRequest(request: Request): Promise<void> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!rawBody.trim()) {
    return;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).length > 0) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }
}
