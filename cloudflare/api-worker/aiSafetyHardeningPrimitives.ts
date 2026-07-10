import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAiSafetyHardeningInput = {
  reviewNote?: string;
};

export function aiSafetyHardeningReviewNote(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length < 1 ||
    value.trim().length > 800 ||
    /[\u0000-\u001F\u007F]/.test(value)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

export async function aiSafetyHardeningInputFromRequest(
  request: Request
): Promise<WorkerAiSafetyHardeningInput> {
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

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "reviewNote")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  const reviewNote = aiSafetyHardeningReviewNote(parsed.reviewNote);

  return reviewNote ? { reviewNote } : {};
}
