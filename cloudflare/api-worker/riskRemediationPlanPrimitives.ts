import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerCreateRiskRemediationPlanInput = {
  includeWatchItems?: boolean;
  notifyOwners?: boolean;
  note?: string;
  riskIds?: string[];
};

export async function riskRemediationPlanInputFromRequest(
  request: Request
): Promise<WorkerCreateRiskRemediationPlanInput> {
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

  if (
    keys.some(
      (key) =>
        key !== "riskIds" &&
        key !== "includeWatchItems" &&
        key !== "notifyOwners" &&
        key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const input: WorkerCreateRiskRemediationPlanInput = {};

  if (parsed.riskIds !== undefined) {
    if (!Array.isArray(parsed.riskIds) || parsed.riskIds.length > 12) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.riskIds = parsed.riskIds.map((riskId) => {
      if (typeof riskId !== "string") {
        throw new WorkerAuthorizationError(400, "invalid_request_body");
      }

      const trimmed = riskId.trim();

      if (!trimmed || trimmed.length > 200) {
        throw new WorkerAuthorizationError(400, "invalid_request_body");
      }

      return trimmed;
    });
  }

  if (parsed.includeWatchItems !== undefined) {
    if (typeof parsed.includeWatchItems !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.includeWatchItems = parsed.includeWatchItems;
  }

  if (parsed.notifyOwners !== undefined) {
    if (typeof parsed.notifyOwners !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    input.notifyOwners = parsed.notifyOwners;
  }

  if (parsed.note !== undefined) {
    if (typeof parsed.note !== "string") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    const note = parsed.note.trim();

    if (note.length > 500) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    if (note) {
      input.note = note;
    }
  }

  return input;
}
