import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerPolicyViolationWorkOrdersInput = {
  note?: string;
  violationIds?: string[];
};

export async function policyViolationWorkOrdersInputFromRequest(
  request: Request
): Promise<WorkerPolicyViolationWorkOrdersInput> {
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
    Object.keys(parsed).some((key) => key !== "violationIds" && key !== "note")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (parsed.violationIds !== undefined) {
    if (!Array.isArray(parsed.violationIds) || parsed.violationIds.length > 100) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }
  }

  const violationIds = Array.isArray(parsed.violationIds)
    ? [...new Set(parsed.violationIds.map((value) => {
        if (typeof value !== "string") {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        const trimmed = value.trim();

        if (!workerPathParamPattern.test(trimmed)) {
          throw new WorkerAuthorizationError(400, "invalid_request_body");
        }

        return trimmed;
      }))]
    : undefined;
  const note = launchInputSafeText(parsed.note, 500);

  return {
    ...(note ? { note } : {}),
    ...(violationIds?.length ? { violationIds } : {})
  };
}
