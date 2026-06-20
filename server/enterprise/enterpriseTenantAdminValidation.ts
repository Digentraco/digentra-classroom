import { z } from "zod";
import type {
  CreateClassroomInput,
  CreateOrganizationUnitInput,
  CreateStudentInput,
  CreateTeacherSeatInput,
  UpdateOrganizationUnitInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const tenantAdminObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

export interface TenantAdminActorContext {
  id: string;
  name: string;
  tenantId: string;
}

const tenantAdminIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Tenant admin identifiers must be stable safe identifiers.");

const tenantAdminTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/,
    "Tenant admin text cannot contain unsafe control characters."
  );

const enterpriseRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const subjectSchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

const organizationUnitTypeSchema = z.enum(["district", "school", "department"]);
const organizationUnitStatusSchema = z.enum(["implementation", "active", "paused", "archived"]);

const tenantAdminActorBoundarySchema = z.object({
  id: tenantAdminIdSchema,
  name: tenantAdminTextSchema.min(1).max(160),
  tenantId: tenantAdminIdSchema
}).passthrough();

const emailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .regex(
    /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/,
    "Email domain must be a valid domain name."
  );

const createTeacherSeatBoundarySchema = tenantAdminObject({
  name: tenantAdminTextSchema.min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  organizationUnitId: tenantAdminIdSchema.optional(),
  roles: z.array(enterpriseRoleSchema).min(1).max(6)
});

const createClassroomBoundarySchema = tenantAdminObject({
  name: tenantAdminTextSchema.min(2).max(120),
  gradeLevel: tenantAdminTextSchema.min(1).max(40),
  organizationUnitId: tenantAdminIdSchema.optional(),
  teacherId: tenantAdminIdSchema,
  studentCount: z.number().int().min(0).max(5000).optional(),
  subjectFocus: z.array(subjectSchema).min(1).max(8)
});

const createStudentBoundarySchema = tenantAdminObject({
  name: tenantAdminTextSchema.min(2).max(120),
  gradeLevel: tenantAdminTextSchema.min(1).max(40),
  classroomId: tenantAdminIdSchema,
  organizationUnitId: tenantAdminIdSchema.optional()
});

const createOrganizationUnitBoundarySchema = tenantAdminObject({
  name: tenantAdminTextSchema.min(2).max(120),
  type: organizationUnitTypeSchema,
  status: organizationUnitStatusSchema.optional(),
  parentId: tenantAdminIdSchema.optional(),
  domain: emailDomainSchema.optional(),
  gradeBands: z.array(tenantAdminTextSchema.min(1).max(40)).min(1).max(20),
  adminUserIds: z.array(tenantAdminIdSchema).max(100),
  teacherSeatLimit: z.number().int().min(0).max(20000),
  studentLimit: z.number().int().min(0).max(500000)
});

const updateOrganizationUnitBoundarySchema = createOrganizationUnitBoundarySchema.extend({
  id: tenantAdminIdSchema,
  status: organizationUnitStatusSchema
});

function parseTenantAdminInput<Output>(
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

export function validateTenantAdminActor(
  value: unknown,
  errorPrefix = "Enterprise tenant admin actor is invalid"
): TenantAdminActorContext {
  return parseTenantAdminInput(
    tenantAdminActorBoundarySchema,
    value,
    errorPrefix
  );
}

export function validateCreateTeacherSeatInput(value: unknown): CreateTeacherSeatInput {
  return parseTenantAdminInput(
    createTeacherSeatBoundarySchema,
    value,
    "Enterprise teacher seat creation input is invalid"
  );
}

export function validateCreateClassroomInput(value: unknown): CreateClassroomInput {
  return parseTenantAdminInput(
    createClassroomBoundarySchema,
    value,
    "Enterprise classroom creation input is invalid"
  );
}

export function validateCreateStudentInput(value: unknown): CreateStudentInput {
  return parseTenantAdminInput(
    createStudentBoundarySchema,
    value,
    "Enterprise student account creation input is invalid"
  );
}

export function validateCreateOrganizationUnitInput(
  value: unknown
): CreateOrganizationUnitInput {
  return parseTenantAdminInput(
    createOrganizationUnitBoundarySchema,
    value,
    "Enterprise organization unit creation input is invalid"
  );
}

export function validateUpdateOrganizationUnitInput(
  value: unknown
): UpdateOrganizationUnitInput {
  return parseTenantAdminInput(
    updateOrganizationUnitBoundarySchema,
    value,
    "Enterprise organization unit update input is invalid"
  );
}
