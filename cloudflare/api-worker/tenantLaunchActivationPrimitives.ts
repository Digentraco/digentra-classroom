import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerTenantLaunchActivationInput = {
  acknowledgeWarnings?: boolean;
};

export async function tenantLaunchActivationInputFromRequest(
  request: Request
): Promise<WorkerTenantLaunchActivationInput> {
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
    Object.keys(parsed).some((key) => key !== "acknowledgeWarnings")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.acknowledgeWarnings !== undefined &&
    typeof parsed.acknowledgeWarnings !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {})
  };
}
