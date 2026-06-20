import { z } from "zod";
import type {
  ActivateTenantLaunchInput,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseRenewalReadinessInput,
  SignOffTenantLaunchInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const launchReadinessObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const launchReadinessTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "Launch readiness text cannot contain unsafe control characters."
  );

const launchReadinessIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(
    /^[A-Za-z0-9_.:-]+$/,
    "Launch readiness identifiers must be stable safe identifiers."
  );

const signOffTenantLaunchBoundarySchema = launchReadinessObject({
  acknowledgeWarnings: z.boolean(),
  acknowledgeCriticalRisks: z.boolean().optional(),
  note: launchReadinessTextSchema.max(800).optional().or(z.literal(""))
});

const activateTenantLaunchBoundarySchema = launchReadinessObject({
  acknowledgeWarnings: z.boolean().optional()
});

const hardenEnterpriseLaunchReadinessBoundarySchema = launchReadinessObject({
  note: launchReadinessTextSchema.max(800).optional().or(z.literal("")),
  activateBilling: z.boolean().optional()
});

const hardenEnterpriseLaunchApprovalBoundarySchema =
  hardenEnterpriseLaunchReadinessBoundarySchema.extend({
    acknowledgeWarnings: z.boolean().optional(),
    acknowledgeCriticalRisks: z.boolean().optional()
  });

const hardenEnterpriseAdoptionReadinessBoundarySchema =
  hardenEnterpriseLaunchApprovalBoundarySchema.extend({
    publishAssignments: z.boolean().optional(),
    completeTeacherEnablement: z.boolean().optional(),
    syncAssignmentsToLms: z.boolean().optional(),
    lmsIntegrationId: launchReadinessIdSchema.optional()
  });

const hardenEnterpriseRenewalReadinessBoundarySchema =
  hardenEnterpriseAdoptionReadinessBoundarySchema.extend({
    completeOpenWorkOrders: z.boolean().optional(),
    exportFormat: z.enum(["json", "csv"]).optional()
  });

function parseLaunchReadinessInput<Output>(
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

export function validateSignOffTenantLaunchInput(
  value: unknown
): SignOffTenantLaunchInput {
  return parseLaunchReadinessInput(
    signOffTenantLaunchBoundarySchema,
    value,
    "Enterprise launch sign-off input is invalid"
  );
}

export function validateActivateTenantLaunchInput(
  value: unknown
): ActivateTenantLaunchInput {
  return parseLaunchReadinessInput(
    activateTenantLaunchBoundarySchema,
    value ?? {},
    "Enterprise launch activation input is invalid"
  );
}

export function validateHardenEnterpriseLaunchReadinessInput(
  value: unknown
): HardenEnterpriseLaunchReadinessInput {
  return parseLaunchReadinessInput(
    hardenEnterpriseLaunchReadinessBoundarySchema,
    value ?? {},
    "Enterprise launch readiness hardening input is invalid"
  );
}

export function validateHardenEnterpriseLaunchApprovalInput(
  value: unknown
): HardenEnterpriseLaunchApprovalInput {
  return parseLaunchReadinessInput(
    hardenEnterpriseLaunchApprovalBoundarySchema,
    value ?? {},
    "Enterprise launch approval hardening input is invalid"
  );
}

export function validateHardenEnterpriseAdoptionReadinessInput(
  value: unknown
): HardenEnterpriseAdoptionReadinessInput {
  return parseLaunchReadinessInput(
    hardenEnterpriseAdoptionReadinessBoundarySchema,
    value ?? {},
    "Enterprise adoption readiness hardening input is invalid"
  );
}

export function validateHardenEnterpriseRenewalReadinessInput(
  value: unknown
): HardenEnterpriseRenewalReadinessInput {
  return parseLaunchReadinessInput(
    hardenEnterpriseRenewalReadinessBoundarySchema,
    value ?? {},
    "Enterprise renewal readiness hardening input is invalid"
  );
}

export function validateAdoptionReadinessWorkflowNote(value: unknown): string {
  return parseLaunchReadinessInput(
    launchReadinessTextSchema.max(800),
    value,
    "Enterprise adoption readiness note input is invalid"
  );
}

export function validateRenewalReadinessWorkflowNote(value: unknown): string {
  return parseLaunchReadinessInput(
    launchReadinessTextSchema.max(800),
    value,
    "Enterprise renewal readiness note input is invalid"
  );
}
