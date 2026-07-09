import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerRosterImportIssueStatus = "open" | "resolved" | "ignored";

export type WorkerRosterImportIssueStatusInput = {
  resolutionNote?: string;
  status: Exclude<WorkerRosterImportIssueStatus, "open">;
};

const rosterImportIssueWritableStatuses =
  new Set<WorkerRosterImportIssueStatusInput["status"]>([
    "resolved",
    "ignored"
  ]);

export async function rosterImportIssueStatusInputFromRequest(
  request: Request
): Promise<WorkerRosterImportIssueStatusInput> {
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

  if (!rosterImportIssueWritableStatuses.has(parsed.status as WorkerRosterImportIssueStatusInput["status"])) {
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

  return {
    ...(typeof resolutionNote === "string" && resolutionNote.trim()
      ? { resolutionNote: resolutionNote.trim() }
      : {}),
    status: parsed.status as WorkerRosterImportIssueStatusInput["status"]
  };
}
