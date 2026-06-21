import { z } from "zod";
import type {
  UpdateLaunchOperationsPolicyInput,
  UpdateSchoolBrandingInput,
  UpdateTenantExportPolicyInput,
  UpdateTenantPlanInput,
  UpdateTenantSecurityInput,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const tenantSettingsObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const safeTenantSettingsTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "Tenant settings text cannot contain unsafe control characters."
  );

const emailDomainSchema = z
  .string()
  .trim()
  .transform((domain) => domain.toLowerCase().replace(/^@/, ""))
  .pipe(
    z
      .string()
      .min(3)
      .max(120)
      .regex(
        /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/,
        "Email domain must be valid."
      )
  );

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, "Brand colors must use #RRGGBB hex format.")
  .transform((color) => color.toLowerCase());

const workspaceModeSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : value),
  z.enum(["teacher", "student", "school", "creator"])
);

const updateTenantSecurityBoundarySchema = tenantSettingsObject({
    allowedEmailDomains: z.array(emailDomainSchema).min(1).max(12),
    requireApprovalBeforeSharing: z.boolean(),
    allowStudentSelfAccess: z.boolean(),
    defaultTemplateVisibility: z.enum(["private", "school", "district"]),
    dataRetentionDays: z.number().int().min(30).max(2555),
    legalHoldEnabled: z.boolean(),
    legalHoldReason: safeTenantSettingsTextSchema.max(240).optional().or(z.literal(""))
  })
  .superRefine((input, context) => {
    if (input.legalHoldEnabled && !input.legalHoldReason?.trim()) {
      context.addIssue({
        code: "custom",
        message: "Legal hold reason is required when legal hold is enabled.",
        path: ["legalHoldReason"]
      });
    }
  });

const updateTenantPlanBoundarySchema = tenantSettingsObject({
  plan: z.enum(["pilot", "school", "district", "enterprise"]),
  billingStatus: z.enum(["trialing", "active", "past_due", "paused"]),
  billingEmail: z.string().trim().toLowerCase().email().max(160).optional().or(z.literal("")),
  seatLimit: z.number().int().min(1).max(200000),
  studentLimit: z.number().int().min(1).max(5000000),
  renewalAt: z.string().datetime()
});

const updateSchoolBrandingBoundarySchema = tenantSettingsObject({
  displayName: safeTenantSettingsTextSchema.min(2).max(120),
  logoUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema.optional().or(z.literal("")),
  accentColor: hexColorSchema.optional().or(z.literal("")),
  footerNote: safeTenantSettingsTextSchema.min(4).max(240)
});

const updateTenantExportPolicyBoundarySchema = tenantSettingsObject({
  defaultPaperSize: z.enum(["letter", "a4"]),
  defaultPdfTheme: z.enum(["clean", "kid_friendly", "low_ink"]),
  forceSchoolBranding: z.boolean(),
  allowTeacherPdfThemeOverride: z.boolean(),
  includeTeacherReviewNote: z.boolean(),
  includeFooterNote: z.boolean(),
  watermarkLabel: safeTenantSettingsTextSchema.max(120).optional().or(z.literal(""))
});

const updateLaunchOperationsPolicyBoundarySchema = tenantSettingsObject({
  dueSoonHours: z.number().int().min(1).max(168),
  escalateOverdueHours: z.number().int().min(1).max(720),
  autoReviewEnabled: z.boolean(),
  notifyOnDueSoon: z.boolean(),
  notifyOnOverdue: z.boolean()
});

function parseTenantSettingsInput<Output>(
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

export function validateUpdateTenantSecurityInput(
  value: unknown
): UpdateTenantSecurityInput {
  return parseTenantSettingsInput(
    updateTenantSecurityBoundarySchema,
    value,
    "Enterprise tenant security policy input is invalid"
  );
}

export function validateUpdateTenantPlanInput(value: unknown): UpdateTenantPlanInput {
  return parseTenantSettingsInput(
    updateTenantPlanBoundarySchema,
    value,
    "Enterprise tenant plan input is invalid"
  );
}

export function validateWorkspaceModeInput(value: unknown): WorkspaceMode {
  return parseTenantSettingsInput(
    workspaceModeSchema,
    value,
    "Enterprise workspace mode input is invalid"
  );
}

export function validateUpdateSchoolBrandingInput(
  value: unknown
): UpdateSchoolBrandingInput {
  return parseTenantSettingsInput(
    updateSchoolBrandingBoundarySchema,
    value,
    "Enterprise school branding input is invalid"
  );
}

export function validateUpdateTenantExportPolicyInput(
  value: unknown
): UpdateTenantExportPolicyInput {
  return parseTenantSettingsInput(
    updateTenantExportPolicyBoundarySchema,
    value,
    "Enterprise tenant export policy input is invalid"
  );
}

export function validateUpdateLaunchOperationsPolicyInput(
  value: unknown
): UpdateLaunchOperationsPolicyInput {
  return parseTenantSettingsInput(
    updateLaunchOperationsPolicyBoundarySchema,
    value,
    "Enterprise launch operations policy input is invalid"
  );
}
