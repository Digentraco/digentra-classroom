import {
  isRecord,
  nonEmptyString,
  workerPathParamPattern
} from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerDemoSessionInput = {
  deviceName: string;
  userId: string;
};

const workerDemoSessionSafeTextPattern =
  /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/;

export async function createDemoSessionInputFromRequest(
  request: Request
): Promise<WorkerDemoSessionInput> {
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
    Object.keys(parsed).some((key) => key !== "deviceName" && key !== "userId")
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const userId = nonEmptyString(parsed.userId);
  const deviceName = nonEmptyString(parsed.deviceName);

  if (
    !userId ||
    userId.length > 160 ||
    !workerPathParamPattern.test(userId) ||
    !deviceName ||
    deviceName.length > 120 ||
    !workerDemoSessionSafeTextPattern.test(deviceName)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    deviceName,
    userId
  };
}
