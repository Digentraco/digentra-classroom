import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { launchInputSafeText } from "./launchInputPrimitives";
import type { WorkerLaunchReadinessHardeningInput } from "./launchReadinessHardeningPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLaunchApprovalHardeningInput = WorkerLaunchReadinessHardeningInput & {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings?: boolean;
};

export async function launchApprovalHardeningInputFromRequest(
  request: Request
): Promise<WorkerLaunchApprovalHardeningInput> {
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
      key !== "note" &&
      key !== "activateBilling" &&
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  for (const key of ["activateBilling", "acknowledgeWarnings", "acknowledgeCriticalRisks"]) {
    if (parsed[key] !== undefined && typeof parsed[key] !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const note = launchInputSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.activateBilling === "boolean"
      ? { activateBilling: parsed.activateBilling }
      : {}),
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    ...(typeof parsed.acknowledgeWarnings === "boolean"
      ? { acknowledgeWarnings: parsed.acknowledgeWarnings }
      : {}),
    ...(note ? { note } : {})
  };
}
