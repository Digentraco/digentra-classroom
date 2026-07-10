import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

export type WorkerUserRolesInput = {
  roles: EnterpriseRole[];
};

export async function userRolesInputFromRequest(
  request: Request
): Promise<WorkerUserRolesInput> {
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

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "roles")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!Array.isArray(parsed.roles) || parsed.roles.length < 1 || parsed.roles.length > 6) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const roles = parsed.roles.map((role) => {
    const candidate = nonEmptyString(role);

    if (!candidate || !enterpriseRoles.has(candidate as EnterpriseRole)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterpriseRole;
  });

  return {
    roles
  };
}
