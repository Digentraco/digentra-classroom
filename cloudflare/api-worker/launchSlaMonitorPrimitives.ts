import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type LaunchSlaMonitorTrigger = "manual" | "scheduled";
export type WorkerLaunchSlaMonitorInput = {
  note?: string;
  trigger?: LaunchSlaMonitorTrigger;
};

export async function launchSlaMonitorInputFromRequest(
  request: Request
): Promise<WorkerLaunchSlaMonitorInput> {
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

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "trigger" && key !== "note")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trigger = parsed.trigger;
  const note = launchInputSafeText(parsed.note, 500);

  if (
    (trigger !== undefined && trigger !== "manual" && trigger !== "scheduled") ||
    (parsed.note !== undefined && typeof parsed.note !== "string")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(note ? { note } : {}),
    ...(trigger ? { trigger: trigger as LaunchSlaMonitorTrigger } : {})
  };
}
