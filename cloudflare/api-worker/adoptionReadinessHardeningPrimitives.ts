import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { WorkerLaunchApprovalHardeningInput } from "./launchApprovalHardeningPrimitives";
import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAdoptionReadinessHardeningInput = WorkerLaunchApprovalHardeningInput & {
  completeTeacherEnablement?: boolean;
  lmsIntegrationId?: string;
  publishAssignments?: boolean;
  syncAssignmentsToLms?: boolean;
};

export async function adoptionReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerAdoptionReadinessHardeningInput> {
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
      key !== "acknowledgeCriticalRisks" &&
      key !== "publishAssignments" &&
      key !== "completeTeacherEnablement" &&
      key !== "syncAssignmentsToLms" &&
      key !== "lmsIntegrationId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  for (const key of [
    "activateBilling",
    "acknowledgeWarnings",
    "acknowledgeCriticalRisks",
    "publishAssignments",
    "completeTeacherEnablement",
    "syncAssignmentsToLms"
  ]) {
    if (parsed[key] !== undefined && typeof parsed[key] !== "boolean") {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const integrationId = nonEmptyString(parsed.lmsIntegrationId);

  if (
    parsed.lmsIntegrationId !== undefined &&
    (!integrationId || !workerPathParamPattern.test(integrationId))
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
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
    ...(typeof parsed.completeTeacherEnablement === "boolean"
      ? { completeTeacherEnablement: parsed.completeTeacherEnablement }
      : {}),
    ...(integrationId ? { lmsIntegrationId: integrationId } : {}),
    ...(note ? { note } : {}),
    ...(typeof parsed.publishAssignments === "boolean"
      ? { publishAssignments: parsed.publishAssignments }
      : {}),
    ...(typeof parsed.syncAssignmentsToLms === "boolean"
      ? { syncAssignmentsToLms: parsed.syncAssignmentsToLms }
      : {})
  };
}
