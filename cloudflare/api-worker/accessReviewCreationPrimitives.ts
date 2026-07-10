import { isRecord, nonEmptyString, timestampMs } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAccessReviewCreationInput = {
  periodEnd?: string;
  periodStart?: string;
};

export function accessReviewIsoInput(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const candidate = nonEmptyString(value);
  const timestamp = candidate ? timestampMs(candidate) : undefined;

  if (!candidate || timestamp === undefined) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return new Date(timestamp).toISOString();
}

export async function accessReviewCreationInputFromRequest(
  request: Request
): Promise<WorkerAccessReviewCreationInput> {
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

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "periodStart" && key !== "periodEnd")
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

  return {
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {})
  };
}
