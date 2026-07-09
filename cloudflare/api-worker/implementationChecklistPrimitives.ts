import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerImplementationStepStatus =
  | "not_started"
  | "in_progress"
  | "blocked"
  | "completed";

export type WorkerImplementationChecklistStatusInput = {
  blockerNote?: string;
  status: WorkerImplementationStepStatus;
};

export const implementationStepStatuses: ReadonlySet<WorkerImplementationStepStatus> =
  new Set<WorkerImplementationStepStatus>([
    "not_started",
    "in_progress",
    "blocked",
    "completed"
  ]);

export async function implementationChecklistStatusInputFromRequest(
  request: Request
): Promise<WorkerImplementationChecklistStatusInput> {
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

  if (keys.some((key) => key !== "status" && key !== "blockerNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!implementationStepStatuses.has(parsed.status as WorkerImplementationStepStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const blockerNote = parsed.blockerNote;

  if (
    blockerNote !== undefined &&
    (
      typeof blockerNote !== "string" ||
      blockerNote.trim().length > 500
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof blockerNote === "string" && blockerNote.trim()
      ? { blockerNote: blockerNote.trim() }
      : {}),
    status: parsed.status as WorkerImplementationStepStatus
  };
}
