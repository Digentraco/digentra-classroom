import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type DataSubjectRequestStatus = "open" | "in_review" | "fulfilled" | "rejected";

export type WorkerDataSubjectRequestStatusInput = {
  status: DataSubjectRequestStatus;
};

export const dataSubjectRequestStatuses: ReadonlySet<DataSubjectRequestStatus> =
  new Set<DataSubjectRequestStatus>(["open", "in_review", "fulfilled", "rejected"]);

export async function dataSubjectRequestStatusInputFromRequest(
  request: Request
): Promise<WorkerDataSubjectRequestStatusInput> {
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

  if (!dataSubjectRequestStatuses.has(parsed.status as DataSubjectRequestStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    status: parsed.status as DataSubjectRequestStatus
  };
}
