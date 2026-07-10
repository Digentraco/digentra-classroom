import { boundedIntegerBodyField } from "./aiOutboxClaimPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type AiOutboxDispatchResultOutcome = "sent" | "retrying" | "failed";

export type AiOutboxDispatchResultInput = {
  errorMessage?: string;
  outcome: AiOutboxDispatchResultOutcome;
  retryAfterSeconds: number;
};

const aiOutboxDispatchResultOutcomes = new Set<AiOutboxDispatchResultOutcome>([
  "sent",
  "retrying",
  "failed"
]);

const aiOutboxDispatchErrorSecretPattern =
  /(postgres(?:ql)?:\/\/|authorization|bearer\s+[A-Za-z0-9._-]+|api[_ -]?key|client[_ -]?secret|password\s*=|sk-[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{20,})/i;

function aiOutboxDispatchErrorMessage(value: unknown): string {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (
    trimmed.length < 1 ||
    trimmed.length > 2_000 ||
    aiOutboxDispatchErrorSecretPattern.test(trimmed)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

export async function aiOutboxDispatchResultInputFromRequest(
  request: Request
): Promise<AiOutboxDispatchResultInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) => key !== "outcome" && key !== "errorMessage" && key !== "retryAfterSeconds")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const outcome = nonEmptyString(parsed.outcome);

  if (!outcome || !aiOutboxDispatchResultOutcomes.has(outcome as AiOutboxDispatchResultOutcome)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (outcome === "sent") {
    if (parsed.errorMessage !== undefined || parsed.retryAfterSeconds !== undefined) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return {
      outcome,
      retryAfterSeconds: 60
    };
  }

  return {
    errorMessage: aiOutboxDispatchErrorMessage(parsed.errorMessage),
    outcome: outcome as AiOutboxDispatchResultOutcome,
    retryAfterSeconds: boundedIntegerBodyField(
      parsed,
      "retryAfterSeconds",
      60,
      30,
      86_400
    )
  };
}
