import {
  accessReviewIsoInput,
  type WorkerAccessReviewCreationInput
} from "./accessReviewCreationPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAccessReviewHardeningInput = WorkerAccessReviewCreationInput & {
  completionNote?: string;
};

export async function accessReviewHardeningInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewHardeningInput> {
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
    Object.keys(parsed).some((key) =>
      key !== "completionNote" && key !== "periodEnd" && key !== "periodStart"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const periodStart = accessReviewIsoInput(parsed.periodStart);
  const periodEnd = accessReviewIsoInput(parsed.periodEnd);

  if (
    periodStart &&
    periodEnd &&
    new Date(periodStart).getTime() > new Date(periodEnd).getTime()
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

  if (
    parsed.completionNote !== undefined &&
    completionNote &&
    (completionNote.length < 3 || completionNote.length > 800)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(completionNote ? { completionNote } : {}),
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {})
  };
}
