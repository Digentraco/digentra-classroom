import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAdminNotificationStatus = "unread" | "read" | "resolved";

export type WorkerAdminNotificationStatusInput = {
  status: Exclude<WorkerAdminNotificationStatus, "unread">;
};

export const adminNotificationStatuses: ReadonlySet<WorkerAdminNotificationStatus> =
  new Set<WorkerAdminNotificationStatus>(["unread", "read", "resolved"]);

export const adminNotificationWritableStatuses: ReadonlySet<
  WorkerAdminNotificationStatusInput["status"]
> = new Set<WorkerAdminNotificationStatusInput["status"]>(["read", "resolved"]);

export async function adminNotificationStatusInputFromRequest(
  request: Request
): Promise<WorkerAdminNotificationStatusInput> {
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

  if (keys.some((key) => key !== "status")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !adminNotificationWritableStatuses.has(
      parsed.status as WorkerAdminNotificationStatusInput["status"]
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as WorkerAdminNotificationStatusInput["status"]
  };
}
