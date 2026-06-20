import { z } from "zod";
import type {
  EnterprisePermission,
  EnterpriseRole,
  UpdateRolePermissionsInput,
  UpdateUserRolesInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const enterpriseRoleValues = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
] as const satisfies readonly EnterpriseRole[];

const enterprisePermissionValues = [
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
] as const satisfies readonly EnterprisePermission[];

const rbacObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();

const rbacIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "RBAC identifiers must be stable safe identifiers.");

const enterpriseRoleSchema = z.enum(enterpriseRoleValues);
const enterprisePermissionSchema = z.enum(enterprisePermissionValues);

const updateUserRolesBoundarySchema = rbacObject({
  userId: rbacIdSchema,
  roles: z.array(enterpriseRoleSchema).min(1).max(6)
});

const updateRolePermissionsBoundarySchema = rbacObject({
  role: enterpriseRoleSchema,
  permissions: z
    .array(enterprisePermissionSchema)
    .min(1, "At least one permission is required.")
    .max(20)
});

function parseRbacInput<Output>(
  schema: z.ZodType<Output>,
  value: unknown,
  errorPrefix: string
): Output {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new EnterpriseRepositoryError(
      400,
      `${errorPrefix}: ${result.error.issues.map((issue) => issue.message).join("; ")}`
    );
  }

  return result.data;
}

export function validateUpdateUserRolesInput(value: unknown): UpdateUserRolesInput {
  return parseRbacInput(
    updateUserRolesBoundarySchema,
    value,
    "Enterprise user roles update input is invalid"
  );
}

export function validateUpdateRolePermissionsInput(value: unknown): UpdateRolePermissionsInput {
  return parseRbacInput(
    updateRolePermissionsBoundarySchema,
    value,
    "Enterprise role permissions update input is invalid"
  );
}
