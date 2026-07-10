import {
  assignmentDeliveryPayloadError,
  assignmentLmsSyncPayloadError
} from "./assignmentDeliveryPrimitives";
import { isRecord, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";

export type WorkerAssignmentLmsSyncInput = {
  integrationId: string;
};

export async function assignmentLmsSyncInputFromRequest(
  request: Request
): Promise<WorkerAssignmentLmsSyncInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "integrationId")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const integrationId = nonEmptyString(parsed.integrationId);

  if (!integrationId || !workerPathParamPattern.test(integrationId)) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  return {
    integrationId
  };
}
