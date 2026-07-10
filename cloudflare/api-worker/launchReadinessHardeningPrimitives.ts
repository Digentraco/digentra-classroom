import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLaunchReadinessHardeningInput = {
  activateBilling?: boolean;
  note?: string;
};

export async function launchReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerLaunchReadinessHardeningInput> {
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

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "note" && key !== "activateBilling")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (
    parsed.activateBilling !== undefined &&
    typeof parsed.activateBilling !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchInputSafeText(parsed.note, 800);

  return {
    ...(parsed.activateBilling === undefined
      ? {}
      : { activateBilling: parsed.activateBilling }),
    ...(note ? { note } : {})
  };
}
