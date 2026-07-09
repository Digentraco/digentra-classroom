import { isRecord } from "./requestPrimitives";
import { launchInputSafeText } from "./launchInputPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerLaunchApprovalWorkOrdersInput = {
  note?: string;
};

export async function launchApprovalWorkOrdersInputFromRequest(
  request: Request
): Promise<WorkerLaunchApprovalWorkOrdersInput> {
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

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "note")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchInputSafeText(parsed.note, 500);

  return {
    ...(note ? { note } : {})
  };
}
