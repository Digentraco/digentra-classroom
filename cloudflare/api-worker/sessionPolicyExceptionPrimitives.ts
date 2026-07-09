import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type SessionPolicyExceptionApprovalStatus = "pending" | "approved" | "rejected";

export type SessionPolicyExceptionApprovalInput = {
  reviewerNote?: string;
};

export type SessionPolicyExceptionStatusInput = {
  reviewerNote?: string;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
};

export async function sessionPolicyExceptionApprovalInputFromRequest(
  request: Request
): Promise<SessionPolicyExceptionApprovalInput> {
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

  if (keys.some((key) => key !== "reviewerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reviewerNote === undefined || parsed.reviewerNote === null) {
    return {};
  }

  if (typeof parsed.reviewerNote !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reviewerNote = parsed.reviewerNote.trim();

  if (reviewerNote.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return reviewerNote ? { reviewerNote } : {};
}

export async function sessionPolicyExceptionStatusInputFromRequest(
  request: Request
): Promise<SessionPolicyExceptionStatusInput> {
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

  if (keys.some((key) => key !== "status" && key !== "reviewerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status !== "approved" && parsed.status !== "rejected") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.reviewerNote === undefined || parsed.reviewerNote === null) {
    return {
      status: parsed.status
    };
  }

  if (typeof parsed.reviewerNote !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reviewerNote = parsed.reviewerNote.trim();

  if (reviewerNote.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(reviewerNote ? { reviewerNote } : {}),
    status: parsed.status
  };
}
