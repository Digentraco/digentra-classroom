import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerWorkspaceMode = "teacher" | "student" | "school" | "creator";

export type WorkerWorkspaceModeInput = {
  mode: WorkerWorkspaceMode;
};

export const workerWorkspaceModes: ReadonlySet<WorkerWorkspaceMode> =
  new Set<WorkerWorkspaceMode>(["teacher", "student", "school", "creator"]);

export function workerWorkspaceModeFromValue(value: unknown): WorkerWorkspaceMode {
  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const mode = value.trim();

  if (!workerWorkspaceModes.has(mode as WorkerWorkspaceMode)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return mode as WorkerWorkspaceMode;
}

export function optionalWorkerWorkspaceModeFromValue(
  value: unknown
): WorkerWorkspaceMode | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return workerWorkspaceModeFromValue(value);
}

export async function workspaceModeInputFromRequest(
  request: Request
): Promise<WorkerWorkspaceModeInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024) {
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

  if (keys.length !== 1 || !keys.includes("mode")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    mode: workerWorkspaceModeFromValue(parsed.mode)
  };
}
