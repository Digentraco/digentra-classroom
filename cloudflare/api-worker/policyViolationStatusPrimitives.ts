import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerPolicyViolationStatusInput = {
  resolutionNote?: string;
  status: "acknowledged" | "resolved";
};

export async function policyViolationStatusInputFromRequest(
  request: Request
): Promise<WorkerPolicyViolationStatusInput> {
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

  if (keys.some((key) => key !== "status" && key !== "resolutionNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status !== "acknowledged" && parsed.status !== "resolved") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const resolutionNote = parsed.resolutionNote;

  if (
    resolutionNote !== undefined &&
    (
      typeof resolutionNote !== "string" ||
      resolutionNote.trim().length > 500
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.status === "resolved" && (
    typeof resolutionNote !== "string" ||
    !resolutionNote.trim()
  )) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof resolutionNote === "string" && resolutionNote.trim()
      ? { resolutionNote: resolutionNote.trim() }
      : {}),
    status: parsed.status
  };
}
