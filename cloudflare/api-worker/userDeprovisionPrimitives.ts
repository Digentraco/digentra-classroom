import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerDeprovisionUserInput = {
  reason: string;
  userType: "teacher" | "student";
};

export async function userDeprovisionInputFromRequest(
  request: Request
): Promise<WorkerDeprovisionUserInput> {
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
    Object.keys(parsed).some((key) => key !== "reason" && key !== "userType")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const reason = nonEmptyString(parsed.reason);

  if (!reason || reason.length < 3 || reason.length > 500) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.userType !== "teacher" && parsed.userType !== "student") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    reason,
    userType: parsed.userType
  };
}
