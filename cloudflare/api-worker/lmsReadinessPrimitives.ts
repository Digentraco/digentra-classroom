import {
  assignmentLmsSyncPayloadError,
  optionalAssignmentDeliveryNote
} from "./assignmentDeliveryPrimitives";
import { isRecord, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";

export type WorkerLmsReadinessHardeningInput = {
  completeChecklist?: boolean;
  integrationId?: string;
  note?: string;
  retryFailedRuns?: boolean;
  syncDeliveredAssignments?: boolean;
};

export function optionalLmsReadinessBoolean(value: unknown): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return value;
}

export async function lmsReadinessHardeningInputFromRequest(
  request: Request
): Promise<WorkerLmsReadinessHardeningInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "completeChecklist" &&
      key !== "integrationId" &&
      key !== "note" &&
      key !== "retryFailedRuns" &&
      key !== "syncDeliveredAssignments"
    )
  ) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (parsed.integrationId !== undefined && (!integrationId || !workerPathParamPattern.test(integrationId))) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const completeChecklist = optionalLmsReadinessBoolean(parsed.completeChecklist);
  const retryFailedRuns = optionalLmsReadinessBoolean(parsed.retryFailedRuns);
  const syncDeliveredAssignments = optionalLmsReadinessBoolean(parsed.syncDeliveredAssignments);
  const note = optionalAssignmentDeliveryNote(parsed.note);

  if (
    completeChecklist !== true &&
    retryFailedRuns !== true &&
    syncDeliveredAssignments !== true &&
    !note
  ) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return {
    ...(completeChecklist !== undefined ? { completeChecklist } : {}),
    ...(integrationId ? { integrationId } : {}),
    ...(note ? { note } : {}),
    ...(retryFailedRuns !== undefined ? { retryFailedRuns } : {}),
    ...(syncDeliveredAssignments !== undefined ? { syncDeliveredAssignments } : {})
  };
}
