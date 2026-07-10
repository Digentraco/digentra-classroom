import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type EnterprisePermission =
  | "enterprise.read"
  | "workspace.manage"
  | "resource.generate"
  | "resource.export_pdf"
  | "assignment.create"
  | "assignment.lms_sync"
  | "assignment.review"
  | "approval.submit"
  | "approval.review"
  | "template.publish"
  | "curriculum.manage"
  | "roster.manage"
  | "analytics.read"
  | "security.manage"
  | "audit.read"
  | "data.manage"
  | "billing.manage"
  | "reports.export"
  | "implementation.manage"
  | "branding.manage"
  | "student.access";

const enterprisePermissions = new Set<EnterprisePermission>([
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
]);

export type WorkerRolePermissionsInput = {
  permissions: EnterprisePermission[];
};

export function normalizeWorkerRolePermissions(
  permissions: EnterprisePermission[]
): EnterprisePermission[] {
  return Array.from(new Set(permissions));
}

export async function rolePermissionsInputFromRequest(
  request: Request
): Promise<WorkerRolePermissionsInput> {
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

  if (!isRecord(parsed) || Object.keys(parsed).some((key) => key !== "permissions")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !Array.isArray(parsed.permissions) ||
    parsed.permissions.length < 1 ||
    parsed.permissions.length > 20
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const permissions = parsed.permissions.map((permission) => {
    const candidate = nonEmptyString(permission);

    if (!candidate || !enterprisePermissions.has(candidate as EnterprisePermission)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return candidate as EnterprisePermission;
  });
  const normalized = normalizeWorkerRolePermissions(permissions);

  if (!normalized.length) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    permissions: normalized
  };
}
