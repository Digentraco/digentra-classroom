import {
  isRecord,
  nonEmptyString,
  workerPathParamPattern
} from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLmsSyncRetryInput = {
  integrationId?: string;
};

export async function lmsSyncRetryInputFromRequest(
  request: Request
): Promise<WorkerLmsSyncRetryInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "integrationId")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (parsed.integrationId !== undefined && (!integrationId || !workerPathParamPattern.test(integrationId))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return integrationId ? { integrationId } : {};
}
