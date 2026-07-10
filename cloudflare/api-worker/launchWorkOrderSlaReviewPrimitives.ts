import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLaunchWorkOrderSlaReviewInput = {
  dueSoonHours?: number;
  escalateOverdueHours?: number;
  note?: string;
};

export async function launchWorkOrderSlaReviewInputFromRequest(
  request: Request
): Promise<WorkerLaunchWorkOrderSlaReviewInput> {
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
    keys.some((key) =>
      key !== "dueSoonHours" &&
      key !== "escalateOverdueHours" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const dueSoonHours = parsed.dueSoonHours;
  const escalateOverdueHours = parsed.escalateOverdueHours;
  const note = launchInputSafeText(parsed.note, 500);

  if (
    (dueSoonHours !== undefined &&
      (typeof dueSoonHours !== "number" ||
        !Number.isInteger(dueSoonHours) ||
        dueSoonHours < 1 ||
        dueSoonHours > 168)) ||
    (escalateOverdueHours !== undefined &&
      (typeof escalateOverdueHours !== "number" ||
        !Number.isInteger(escalateOverdueHours) ||
        escalateOverdueHours < 1 ||
        escalateOverdueHours > 720)) ||
    (parsed.note !== undefined && typeof parsed.note !== "string")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(typeof dueSoonHours === "number" ? { dueSoonHours } : {}),
    ...(typeof escalateOverdueHours === "number" ? { escalateOverdueHours } : {}),
    ...(note ? { note } : {})
  };
}
