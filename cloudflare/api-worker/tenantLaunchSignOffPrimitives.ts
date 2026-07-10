import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerTenantLaunchSignOffInput = {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings: boolean;
  note?: string;
};

export async function tenantLaunchSignOffInputFromRequest(
  request: Request
): Promise<WorkerTenantLaunchSignOffInput> {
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

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "acknowledgeWarnings" &&
      key !== "acknowledgeCriticalRisks" &&
      key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (typeof parsed.acknowledgeWarnings !== "boolean") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    parsed.acknowledgeCriticalRisks !== undefined &&
    typeof parsed.acknowledgeCriticalRisks !== "boolean"
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchInputSafeText(parsed.note, 800);

  return {
    ...(typeof parsed.acknowledgeCriticalRisks === "boolean"
      ? { acknowledgeCriticalRisks: parsed.acknowledgeCriticalRisks }
      : {}),
    acknowledgeWarnings: parsed.acknowledgeWarnings,
    ...(note ? { note } : {})
  };
}
