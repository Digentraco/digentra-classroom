import { launchInputSafeText } from "./launchInputPrimitives";
import { isRecord, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerDistrictLaunchUnitAction =
  | "activate_unit"
  | "pause_unit"
  | "create_capacity_plan"
  | "open_review_triage";

export type WorkerDistrictLaunchUnitActionInput = {
  action: WorkerDistrictLaunchUnitAction;
  note?: string;
  organizationUnitId: string;
};

const districtLaunchUnitActions = new Set<WorkerDistrictLaunchUnitAction>([
  "activate_unit",
  "pause_unit",
  "create_capacity_plan",
  "open_review_triage"
]);

export async function districtLaunchUnitActionInputFromRequest(
  request: Request
): Promise<WorkerDistrictLaunchUnitActionInput> {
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
    !Object.prototype.hasOwnProperty.call(parsed, "organizationUnitId") ||
    !Object.prototype.hasOwnProperty.call(parsed, "action") ||
    Object.keys(parsed).some(
      (key) => key !== "organizationUnitId" && key !== "action" && key !== "note"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = typeof parsed.organizationUnitId === "string"
    ? parsed.organizationUnitId.trim()
    : "";

  if (!organizationUnitId || !workerPathParamPattern.test(organizationUnitId)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    typeof parsed.action !== "string" ||
    !districtLaunchUnitActions.has(parsed.action as WorkerDistrictLaunchUnitAction)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const note = launchInputSafeText(parsed.note, 500);

  return {
    action: parsed.action as WorkerDistrictLaunchUnitAction,
    ...(note ? { note } : {}),
    organizationUnitId
  };
}
