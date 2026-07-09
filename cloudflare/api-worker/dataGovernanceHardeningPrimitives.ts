import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { DataSubjectRequestStatus } from "./dataSubjectRequestPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerDataGovernanceHardeningInput = {
  subjectRequestStatus: Extract<DataSubjectRequestStatus, "fulfilled" | "rejected">;
};

export async function dataGovernanceHardeningInputFromRequest(
  request: Request
): Promise<WorkerDataGovernanceHardeningInput> {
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

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "subjectRequestStatus")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (parsed.subjectRequestStatus !== "fulfilled" && parsed.subjectRequestStatus !== "rejected") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    subjectRequestStatus: parsed.subjectRequestStatus
  };
}
