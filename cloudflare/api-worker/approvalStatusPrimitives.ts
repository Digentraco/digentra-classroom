import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";

export type ApprovalStatusInput = {
  status: ApprovalStatus;
};

export const approvalStatuses: ReadonlySet<ApprovalStatus> = new Set([
  "pending",
  "approved",
  "changes_requested",
  "rejected"
]);

export async function approvalStatusInputFromRequest(
  request: Request
): Promise<ApprovalStatusInput> {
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

  if (!approvalStatuses.has(parsed.status as ApprovalStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as ApprovalStatus
  };
}
