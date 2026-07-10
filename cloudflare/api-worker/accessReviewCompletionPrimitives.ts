import {
  isRecord,
  nonEmptyString,
  workerPathParamPattern
} from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAccessReviewCompletionInput = {
  completionNote: string;
  resolvedFindingIds?: string[];
};

export async function accessReviewCompletionInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewCompletionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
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
    Object.keys(parsed).some((key) => key !== "completionNote" && key !== "resolvedFindingIds")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.completionNote !== undefined &&
    typeof parsed.completionNote !== "string"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const completionNote = nonEmptyString(parsed.completionNote);

  if (!completionNote || completionNote.length < 3 || completionNote.length > 800) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.resolvedFindingIds === undefined) {
    return { completionNote };
  }

  if (!Array.isArray(parsed.resolvedFindingIds) || parsed.resolvedFindingIds.length > 200) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const resolvedFindingIds = Array.from(new Set(parsed.resolvedFindingIds.map((id) => {
    const candidate = nonEmptyString(id);

    if (!candidate || candidate.length > 140 || !workerPathParamPattern.test(candidate)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate;
  })));

  return {
    completionNote,
    resolvedFindingIds
  };
}
