import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type DataRetentionMode = "dry_run" | "apply";

export type WorkerDataRetentionRunInput = {
  mode: DataRetentionMode;
};

export const dataRetentionModes: ReadonlySet<DataRetentionMode> = new Set([
  "dry_run",
  "apply"
]);

export async function dataRetentionRunInputFromRequest(
  request: Request
): Promise<WorkerDataRetentionRunInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "mode")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!dataRetentionModes.has(parsed.mode as DataRetentionMode)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    mode: parsed.mode as DataRetentionMode
  };
}
