import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLaunchOperationsPolicyInput = {
  autoReviewEnabled: boolean;
  dueSoonHours: number;
  escalateOverdueHours: number;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
};

export async function launchOperationsPolicyInputFromRequest(
  request: Request
): Promise<WorkerLaunchOperationsPolicyInput> {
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

  const allowedKeys = [
    "autoReviewEnabled",
    "dueSoonHours",
    "escalateOverdueHours",
    "notifyOnDueSoon",
    "notifyOnOverdue"
  ];
  const keys = Object.keys(parsed);

  if (keys.length !== allowedKeys.length || keys.some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const dueSoonHours = parsed.dueSoonHours;
  const escalateOverdueHours = parsed.escalateOverdueHours;

  if (
    typeof parsed.autoReviewEnabled !== "boolean" ||
    typeof parsed.notifyOnDueSoon !== "boolean" ||
    typeof parsed.notifyOnOverdue !== "boolean" ||
    typeof dueSoonHours !== "number" ||
    !Number.isInteger(dueSoonHours) ||
    dueSoonHours < 1 ||
    dueSoonHours > 168 ||
    typeof escalateOverdueHours !== "number" ||
    !Number.isInteger(escalateOverdueHours) ||
    escalateOverdueHours < 1 ||
    escalateOverdueHours > 720
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    autoReviewEnabled: parsed.autoReviewEnabled,
    dueSoonHours,
    escalateOverdueHours,
    notifyOnDueSoon: parsed.notifyOnDueSoon,
    notifyOnOverdue: parsed.notifyOnOverdue
  };
}
