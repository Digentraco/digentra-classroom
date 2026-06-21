import { z } from "zod";
import type {
  EnterpriseRole,
  EvaluateSsoClaimsInput,
  HardenEnterpriseSsoInput,
  SsoClaimValue,
  UpdateSsoInput,
  UpsertSsoClaimMappingInput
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

const ssoObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();

const ssoProviderSchema = z.enum(["Google Workspace", "Microsoft Entra ID", "SAML"]);
const integrationStatusSchema = z.enum(["not_connected", "connected", "needs_attention"]);
const enterpriseRoleSchema = z.enum(enterpriseRoleValues);

const safeSsoIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/, "SSO identifiers must be stable safe identifiers.");

const safeSsoTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "SSO text cannot contain unsafe control characters."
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
      .regex(/^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/, "SSO email domain must be valid.")
  );

const optionalTextSchema = safeSsoTextSchema.optional().or(z.literal(""));

const ssoClaimValueSchema: z.ZodType<SsoClaimValue> = z.union([
  safeSsoTextSchema.max(500),
  z.array(safeSsoTextSchema.max(500)).max(50),
  z.boolean(),
  z.number().finite()
]);

const boundedSsoClaimsSchema = z
  .record(safeSsoTextSchema.min(1).max(120), ssoClaimValueSchema)
  .superRefine((claims, context) => {
    if (Object.keys(claims).length > 50) {
      context.addIssue({
        code: "custom",
        message: "SSO claims payload cannot contain more than 50 claims."
      });
    }
  });

const updateSsoBoundarySchema = ssoObject({
  provider: ssoProviderSchema,
  status: integrationStatusSchema,
  enforcedForStaff: z.boolean(),
  enforcedForStudents: z.boolean()
});

const upsertSsoClaimMappingBoundarySchema = ssoObject({
    id: safeSsoIdSchema.optional(),
    status: z.enum(["enabled", "disabled"]),
    matchType: z.enum(["email_domain", "group", "claim"]),
    claimKey: optionalTextSchema,
    matchValue: safeSsoTextSchema.min(1).max(500),
    assignedRoles: z.array(enterpriseRoleSchema).min(1).max(6),
    organizationUnitId: safeSsoIdSchema.optional().or(z.literal("")),
    allowStudentAccess: z.boolean().optional()
  })
  .superRefine((input, context) => {
    if (input.matchType === "claim" && !input.claimKey?.trim()) {
      context.addIssue({
        code: "custom",
        message: "Claim key is required for claim mappings.",
        path: ["claimKey"]
      });
    }

    if (input.matchType === "email_domain") {
      const domain = emailDomainSchema.safeParse(input.matchValue);

      if (!domain.success) {
        context.addIssue({
          code: "custom",
          message: "Email-domain SSO mappings require a valid domain.",
          path: ["matchValue"]
        });
      }
    }

    if (input.assignedRoles.includes("owner")) {
      context.addIssue({
        code: "custom",
        message: "Owner role cannot be assigned by SSO claim mapping.",
        path: ["assignedRoles"]
      });
    }

    if (new Set(input.assignedRoles).size !== input.assignedRoles.length) {
      context.addIssue({
        code: "custom",
        message: "SSO claim mapping assigned roles must be unique.",
        path: ["assignedRoles"]
      });
    }

    if (input.assignedRoles.includes("student") && !input.allowStudentAccess) {
      context.addIssue({
        code: "custom",
        message: "Student role requires allowStudentAccess on the SSO claim mapping.",
        path: ["assignedRoles"]
      });
    }
  });

const evaluateSsoClaimsBoundarySchema = ssoObject({
  email: z.string().trim().toLowerCase().email().max(254),
  claims: boundedSsoClaimsSchema
});

const hardenEnterpriseSsoBoundarySchema = ssoObject({
  provider: ssoProviderSchema.optional(),
  staffEmailDomain: z.union([emailDomainSchema, z.literal("")]).optional(),
  adminGroup: safeSsoTextSchema.min(3).max(160).optional().or(z.literal("")),
  organizationUnitId: safeSsoIdSchema.optional().or(z.literal(""))
});

function parseSsoInput<Output>(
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

export function validateUpdateSsoInput(value: unknown): UpdateSsoInput {
  return parseSsoInput(
    updateSsoBoundarySchema,
    value,
    "Enterprise SSO configuration input is invalid"
  );
}

export function validateUpsertSsoClaimMappingInput(
  value: unknown
): UpsertSsoClaimMappingInput {
  return parseSsoInput(
    upsertSsoClaimMappingBoundarySchema,
    value,
    "Enterprise SSO claim mapping input is invalid"
  );
}

export function validateEvaluateSsoClaimsInput(value: unknown): EvaluateSsoClaimsInput {
  return parseSsoInput(
    evaluateSsoClaimsBoundarySchema,
    value,
    "Enterprise SSO claims evaluation input is invalid"
  );
}

export function validateHardenEnterpriseSsoInput(
  value: unknown
): HardenEnterpriseSsoInput {
  return parseSsoInput(
    hardenEnterpriseSsoBoundarySchema,
    value,
    "Enterprise SSO readiness hardening input is invalid"
  );
}
