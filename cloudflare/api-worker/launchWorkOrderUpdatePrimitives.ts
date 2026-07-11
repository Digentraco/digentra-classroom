import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord, isoTimestamp, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
export type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";

export type WorkerLaunchWorkOrderUpdateInput = {
  dueAt?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  priority?: LaunchWorkOrderPriority;
  status?: LaunchWorkOrderStatus;
};

const launchWorkOrderUpdateBodyKeys = new Set([
  "dueAt",
  "note",
  "ownerName",
  "ownerUserId",
  "priority",
  "status"
]);

export const launchWorkOrderPriorities: ReadonlySet<LaunchWorkOrderPriority> = new Set([
  "normal",
  "high",
  "urgent"
]);

export const launchWorkOrderStatuses: ReadonlySet<LaunchWorkOrderStatus> = new Set([
  "open",
  "in_progress",
  "blocked",
  "completed"
]);

function launchWorkOrderUpdateInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

function launchWorkOrderUpdateTimestamp(value: unknown): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  return timestamp;
}

export async function launchWorkOrderUpdateInputFromRequest(
  request: Request
): Promise<WorkerLaunchWorkOrderUpdateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => !launchWorkOrderUpdateBodyKeys.has(key))
  ) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  if (
    parsed.status === undefined &&
    parsed.priority === undefined &&
    parsed.ownerUserId === undefined &&
    parsed.dueAt === undefined
  ) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  if (
    parsed.status !== undefined &&
    !launchWorkOrderStatuses.has(parsed.status as LaunchWorkOrderStatus)
  ) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  if (
    parsed.priority !== undefined &&
    !launchWorkOrderPriorities.has(parsed.priority as LaunchWorkOrderPriority)
  ) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  const ownerUserId = launchInputSafeText(parsed.ownerUserId, 160);
  const ownerName = launchInputSafeText(parsed.ownerName, 160);
  const dueAt = parsed.dueAt === undefined
    ? undefined
    : launchWorkOrderUpdateTimestamp(parsed.dueAt);
  const note = launchInputSafeText(parsed.note, 600);

  if (
    (parsed.ownerUserId !== undefined &&
      (!ownerUserId || !workerPathParamPattern.test(ownerUserId))) ||
    (parsed.ownerName !== undefined && !ownerName)
  ) {
    throw launchWorkOrderUpdateInvalidRequest();
  }

  return {
    ...(dueAt ? { dueAt } : {}),
    ...(note ? { note } : {}),
    ...(ownerName ? { ownerName } : {}),
    ...(ownerUserId ? { ownerUserId } : {}),
    ...(parsed.priority ? { priority: parsed.priority as LaunchWorkOrderPriority } : {}),
    ...(parsed.status ? { status: parsed.status as LaunchWorkOrderStatus } : {})
  };
}
