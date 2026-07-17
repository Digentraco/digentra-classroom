import { z } from "zod";
import {
  enterpriseInvitationAcceptanceCodeRegex,
  enterpriseInvitationRoleValues
} from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import type {
  AcceptEnterpriseInvitationInput,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseInvitationInput,
  CreateEnterpriseSsoSessionInput,
  CreateSessionPolicyExceptionApprovalInput,
  DeprovisionEnterpriseUserInput,
  EnterpriseRole,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseAccessReviewInput,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncTrigger,
  IdpDirectoryUserRow,
  RetryIdentityProviderDirectoryEventInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunIdentityProviderDirectoryWebhookInput,
  UpdateSessionPolicyExceptionApprovalInput,
  UpsertIdentityProviderDirectorySyncJobInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type {
  BlockedSessionAttemptInput,
  EnterpriseSessionRequestContext,
  EnterpriseSessionSubject
} from "./enterpriseSessionPolicy";

const enterpriseRoleValues = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
] as const satisfies readonly EnterpriseRole[];

const identityAccessObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();

const safeIdentityAccessTextSchema = z
  .string()
  .trim()
  .regex(
    /^[^\u0000-\u001F\u007F]*$/,
    "Identity access text cannot contain unsafe control characters."
  );

const safeIdentityAccessIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(
    /^[A-Za-z0-9_.:-]+$/,
    "Identity access identifiers must be stable safe identifiers."
  );

const safeSessionSubjectIdSchema = z.union([
  safeIdentityAccessIdSchema,
  z.string().trim().toLowerCase().email().max(160)
]);

const safeDeviceNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\u0000-\u001F\u007F]+$/, "Device names cannot contain control characters.");

const sessionContextSchema: z.ZodType<EnterpriseSessionRequestContext> = identityAccessObject({
  tenantId: safeIdentityAccessIdSchema,
  requestId: safeIdentityAccessIdSchema.optional(),
  ipAddress: safeIdentityAccessTextSchema.min(1).max(128).optional(),
  userAgent: safeIdentityAccessTextSchema.min(1).max(512).optional()
});

const sessionSubjectSchema: z.ZodType<EnterpriseSessionSubject> = identityAccessObject({
  id: safeSessionSubjectIdSchema,
  name: safeIdentityAccessTextSchema.min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(160).optional(),
  roles: z.array(z.enum(enterpriseRoleValues)).min(1).max(6),
  organizationUnitId: safeIdentityAccessIdSchema.optional()
}).superRefine((subject, context) => {
  if (new Set(subject.roles).size !== subject.roles.length) {
    context.addIssue({
      code: "custom",
      message: "Enterprise session subject roles must be unique.",
      path: ["roles"]
    });
  }
});

const sessionPolicySubjectSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(160).optional(),
    roles: z.array(z.enum(enterpriseRoleValues)).min(1).max(6)
  })
  .superRefine((subject, context) => {
    if (new Set(subject.roles).size !== subject.roles.length) {
      context.addIssue({
        code: "custom",
        message: "Enterprise session policy roles must be unique.",
        path: ["roles"]
      });
    }
  });

const blockedSessionReasonSchema = safeIdentityAccessTextSchema.min(3).max(500);

const blockedSessionSourceSchema = z.enum(["invitation", "demo", "sso"]);

const accessReviewPeriodShape = {
  periodStart: z.string().datetime().optional(),
  periodEnd: z.string().datetime().optional()
};

function enforceAccessReviewPeriodOrder(
  input: { periodEnd?: string; periodStart?: string },
  context: z.RefinementCtx
): void {
  if (!input.periodStart || !input.periodEnd) {
    return;
  }

  if (new Date(input.periodStart).getTime() > new Date(input.periodEnd).getTime()) {
    context.addIssue({
      code: "custom",
      message: "Access review periodStart must be before periodEnd.",
      path: ["periodStart"]
    });
  }
}

const accessReviewPeriodSchema = identityAccessObject(accessReviewPeriodShape)
  .superRefine(enforceAccessReviewPeriodOrder);

const idpDirectoryAdapterSchema = z.enum([
  "generic_scim",
  "google_workspace",
  "microsoft_entra",
  "okta_scim"
]);

const rosterSyncFrequencySchema = z.enum(["manual", "hourly", "daily", "weekly"]);
const rosterSyncJobStatusSchema = z.enum(["scheduled", "paused", "running", "needs_attention"]);
const rosterSyncRunStatusSchema = z.enum(["completed", "blocked", "failed"]);
const rosterImportModeSchema = z.enum(["dry_run", "apply"]);
const identityProviderDirectorySyncTriggerSchema = z.enum(["manual", "scheduled", "webhook"]);
const idpDirectoryUserStatusSchema = z.enum(["active", "suspended", "deleted"]);
const idpDirectoryStaffEmailDomainSchema = z.preprocess(
  (value) =>
    typeof value === "string" ? value.trim().replace(/^@/, "").toLowerCase() : value,
  z
    .string()
    .min(3)
    .max(253)
    .regex(
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
      "IdP directory staff email domains must be valid DNS hostnames."
    )
);

const idpDirectoryClaimValueSchema = z.union([
  safeIdentityAccessTextSchema.max(500),
  z.array(safeIdentityAccessTextSchema.max(500)).max(50),
  z.boolean(),
  z.number().finite()
]);

const idpDirectoryClaimsSchema = z
  .record(safeIdentityAccessTextSchema.min(1).max(120), idpDirectoryClaimValueSchema)
  .superRefine((claims, context) => {
    if (Object.keys(claims).length > 50) {
      context.addIssue({
        code: "custom",
        message: "IdP directory claims payload cannot contain more than 50 claims."
      });
    }
  });

const idpDirectoryUserRowSchema: z.ZodType<IdpDirectoryUserRow> = identityAccessObject({
  externalId: safeIdentityAccessTextSchema.min(1).max(160).optional(),
  email: z.string().trim().toLowerCase().email().max(160),
  name: safeIdentityAccessTextSchema.min(1).max(100).optional(),
  status: idpDirectoryUserStatusSchema,
  groups: z.array(safeIdentityAccessTextSchema.min(1).max(160)).max(50).optional(),
  claims: idpDirectoryClaimsSchema.optional(),
  organizationUnitId: safeIdentityAccessIdSchema.optional()
});

const upsertIdentityProviderDirectorySyncJobBoundarySchema = identityAccessObject({
    id: safeIdentityAccessIdSchema.optional(),
    providerName: safeIdentityAccessTextSchema.min(1).max(120),
    adapter: idpDirectoryAdapterSchema.optional(),
    enabled: z.boolean(),
    frequency: rosterSyncFrequencySchema,
    mode: rosterImportModeSchema,
    nextRunAt: z.string().datetime().optional(),
    deprovisionMissingUsers: z.boolean().optional(),
    webhookEnabled: z.boolean().optional(),
    webhookSecret: safeIdentityAccessTextSchema.min(12).max(200).optional(),
    sampleUsers: z.array(idpDirectoryUserRowSchema).max(500)
  })
  .superRefine((input, context) => {
    if (input.enabled && input.frequency !== "manual" && input.sampleUsers.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Enabled scheduled IdP sync jobs need sample users for validation.",
        path: ["sampleUsers"]
      });
    }
  });

const runIdentityProviderDirectorySyncJobBoundarySchema = identityAccessObject({
  jobId: safeIdentityAccessIdSchema,
  trigger: z.enum(["manual", "scheduled"]).optional()
});

const identityProviderDirectorySyncJobBoundarySchema: z.ZodType<IdentityProviderDirectorySyncJob> =
  identityAccessObject({
    id: safeIdentityAccessIdSchema,
    tenantId: safeIdentityAccessIdSchema,
    providerName: safeIdentityAccessTextSchema.min(1).max(120),
    adapter: idpDirectoryAdapterSchema,
    enabled: z.boolean(),
    frequency: rosterSyncFrequencySchema,
    mode: rosterImportModeSchema,
    status: rosterSyncJobStatusSchema,
    nextRunAt: z.string().datetime().optional(),
    lastRunAt: z.string().datetime().optional(),
    lastRunStatus: rosterSyncRunStatusSchema.optional(),
    deprovisionMissingUsers: z.boolean(),
    webhookEnabled: z.boolean(),
    webhookSecretConfigured: z.boolean(),
    webhookSecretHash: safeIdentityAccessTextSchema.min(1).max(200).optional(),
    webhookSecretPreview: safeIdentityAccessTextSchema.min(1).max(80).optional(),
    webhookSecret: safeIdentityAccessTextSchema.min(1).max(200).optional(),
    sampleUsers: z.array(idpDirectoryUserRowSchema).max(500),
    updatedAt: z.string().datetime()
  });

const queueIdentityProviderDirectoryEventBoundarySchema = identityAccessObject({
  actor: z
    .object({
      id: safeIdentityAccessIdSchema,
      name: safeIdentityAccessTextSchema.min(1).max(100),
      tenantId: safeIdentityAccessIdSchema
    })
    .passthrough(),
  deprovisionMissingUsers: z.boolean(),
  job: identityProviderDirectorySyncJobBoundarySchema,
  trigger: identityProviderDirectorySyncTriggerSchema,
  users: z.array(idpDirectoryUserRowSchema).max(500),
  webhookReplayKey: z
    .string()
    .trim()
    .regex(/^[A-Fa-f0-9]{64}$/, "IdP directory webhook replay keys must be sha256 hex.")
    .optional(),
  webhookTimestamp: z.string().datetime().optional()
}).superRefine((input, context) => {
  if (input.actor.tenantId !== input.job.tenantId) {
    context.addIssue({
      code: "custom",
      message: "IdP directory event actor tenant must match the sync job tenant.",
      path: ["actor", "tenantId"]
    });
  }
});

const retryIdentityProviderDirectoryEventBoundarySchema = identityAccessObject({
  eventId: safeIdentityAccessIdSchema
});

const idpWebhookSignatureSchema = z
  .string()
  .trim()
  .regex(
    /^(?:sha256=)?[A-Fa-f0-9]{64}$/,
    "IdP directory webhook signatures must be sha256 hex signatures."
  );

const runIdentityProviderDirectoryWebhookBoundarySchema = identityAccessObject({
  jobId: safeIdentityAccessIdSchema,
  timestamp: z.string().datetime(),
  signature: idpWebhookSignatureSchema,
  users: z.array(idpDirectoryUserRowSchema).min(1).max(500),
  deprovisionMissingUsers: z.boolean().optional()
});

const hardenEnterpriseIdpDirectoryBoundarySchema = identityAccessObject({
  providerName: safeIdentityAccessTextSchema.min(1).max(120).optional(),
  adapter: idpDirectoryAdapterSchema.optional(),
  staffEmailDomain: idpDirectoryStaffEmailDomainSchema.optional(),
  adminGroup: safeIdentityAccessTextSchema.min(1).max(160).optional(),
  organizationUnitId: safeIdentityAccessIdSchema.optional()
});

const createEnterpriseInvitationBoundarySchema = identityAccessObject({
  email: z.string().trim().toLowerCase().email().max(160),
  name: safeIdentityAccessTextSchema.min(1).max(100).optional(),
  roles: z.array(z.enum(enterpriseInvitationRoleValues)).min(1).max(4),
  organizationUnitId: safeIdentityAccessIdSchema.optional(),
  expiresInDays: z.number().int().min(1).max(30)
});

const acceptEnterpriseInvitationBoundarySchema = identityAccessObject({
  invitationId: safeIdentityAccessIdSchema,
  acceptanceCode: z
    .string()
    .trim()
    .regex(
      enterpriseInvitationAcceptanceCodeRegex,
      "Invitation acceptance codes must be 128-bit uppercase hexadecimal credentials."
    ),
  deviceName: safeDeviceNameSchema
});

const createEnterpriseDemoSessionBoundarySchema = identityAccessObject({
  userId: safeIdentityAccessIdSchema,
  deviceName: safeDeviceNameSchema
});

const createEnterpriseSsoSessionBoundarySchema = identityAccessObject({
    email: z.string().trim().toLowerCase().email().max(160),
    name: safeIdentityAccessTextSchema.min(1).max(100).optional(),
    claims: idpDirectoryClaimsSchema,
    deviceName: safeDeviceNameSchema,
    idToken: z
      .string()
      .trim()
      .min(20)
      .max(16_384)
      .regex(
        /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
        "Enterprise SSO id tokens must be compact JWTs."
      )
      .optional()
  });

const deprovisionEnterpriseUserBoundarySchema = identityAccessObject({
  userId: safeIdentityAccessIdSchema,
  userType: z.enum(["teacher", "student"]),
  reason: safeIdentityAccessTextSchema.min(3).max(500)
});

const completeAccessReviewBoundarySchema = identityAccessObject({
  id: safeIdentityAccessIdSchema,
  completionNote: safeIdentityAccessTextSchema.min(3).max(800),
  resolvedFindingIds: z.array(safeIdentityAccessIdSchema.max(140)).max(200).optional()
});

const hardenAccessReviewReadinessBoundarySchema = identityAccessObject({
  ...accessReviewPeriodShape,
  completionNote: safeIdentityAccessTextSchema.min(3).max(800).optional().or(z.literal(""))
}).superRefine(enforceAccessReviewPeriodOrder);

const createSessionPolicyExceptionApprovalBoundarySchema = identityAccessObject({
  sessionId: safeIdentityAccessIdSchema,
  reviewerNote: safeIdentityAccessTextSchema.max(500).optional()
});

const updateSessionPolicyExceptionApprovalBoundarySchema = identityAccessObject({
  id: safeIdentityAccessIdSchema,
  status: z.enum(["approved", "rejected"]),
  reviewerNote: safeIdentityAccessTextSchema.max(500).optional()
});

function parseIdentityAccessInput<Output>(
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

export function validateCreateEnterpriseInvitationInput(
  value: unknown
): CreateEnterpriseInvitationInput {
  return parseIdentityAccessInput(
    createEnterpriseInvitationBoundarySchema,
    value,
    "Enterprise invitation creation input is invalid"
  );
}

export function validateAcceptEnterpriseInvitationInput(
  value: unknown
): AcceptEnterpriseInvitationInput {
  return parseIdentityAccessInput(
    acceptEnterpriseInvitationBoundarySchema,
    value,
    "Enterprise invitation acceptance input is invalid"
  );
}

export function validateEnterpriseInvitationId(value: unknown): string {
  return parseIdentityAccessInput(
    safeIdentityAccessIdSchema,
    value,
    "Enterprise invitation id input is invalid"
  );
}

export function validateCreateEnterpriseDemoSessionInput(
  value: unknown
): CreateEnterpriseDemoSessionInput {
  return parseIdentityAccessInput(
    createEnterpriseDemoSessionBoundarySchema,
    value,
    "Enterprise demo session input is invalid"
  );
}

export function validateCreateEnterpriseSsoSessionInput(
  value: unknown
): CreateEnterpriseSsoSessionInput {
  return parseIdentityAccessInput(
    createEnterpriseSsoSessionBoundarySchema,
    value,
    "Enterprise SSO session input is invalid"
  );
}

export function validateEnterpriseSessionId(value: unknown): string {
  return parseIdentityAccessInput(
    safeIdentityAccessIdSchema,
    value,
    "Enterprise session id input is invalid"
  );
}

export function validateEnterpriseSessionRequestContext(
  value: unknown
): EnterpriseSessionRequestContext {
  return parseIdentityAccessInput(
    sessionContextSchema,
    value,
    "Enterprise session context is invalid"
  );
}

export function validateEnterpriseSessionSubject(value: unknown): EnterpriseSessionSubject {
  return parseIdentityAccessInput(
    sessionSubjectSchema,
    value,
    "Enterprise session subject is invalid"
  );
}

export function validateEnterpriseSessionPolicySubject(
  value: unknown
): Pick<EnterpriseSessionSubject, "email" | "roles"> {
  return parseIdentityAccessInput(
    sessionPolicySubjectSchema,
    value,
    "Enterprise session policy subject is invalid"
  );
}

export function validateEnterpriseSessionDeviceName(value: unknown): string {
  return parseIdentityAccessInput(
    safeDeviceNameSchema,
    value,
    "Enterprise session device name is invalid"
  );
}

export function validateBlockedSessionReason(value: unknown): string {
  return parseIdentityAccessInput(
    blockedSessionReasonSchema,
    value,
    "Enterprise blocked session reason is invalid"
  );
}

export function validateBlockedSessionSource(
  value: unknown
): BlockedSessionAttemptInput["source"] {
  return parseIdentityAccessInput(
    blockedSessionSourceSchema,
    value,
    "Enterprise blocked session source is invalid"
  );
}

export function validateDeprovisionEnterpriseUserInput(
  value: unknown
): DeprovisionEnterpriseUserInput {
  return parseIdentityAccessInput(
    deprovisionEnterpriseUserBoundarySchema,
    value,
    "Enterprise user deprovisioning input is invalid"
  );
}

export function validateCreateAccessReviewInput(value: unknown): CreateAccessReviewInput {
  return parseIdentityAccessInput(
    accessReviewPeriodSchema,
    value,
    "Enterprise access review creation input is invalid"
  );
}

export function validateCompleteAccessReviewInput(
  value: unknown
): CompleteAccessReviewInput {
  return parseIdentityAccessInput(
    completeAccessReviewBoundarySchema,
    value,
    "Enterprise access review completion input is invalid"
  );
}

export function validateHardenEnterpriseAccessReviewInput(
  value: unknown
): HardenEnterpriseAccessReviewInput {
  return parseIdentityAccessInput(
    hardenAccessReviewReadinessBoundarySchema,
    value,
    "Enterprise access review readiness input is invalid"
  );
}

export function validateCreateSessionPolicyExceptionApprovalInput(
  value: unknown
): CreateSessionPolicyExceptionApprovalInput {
  return parseIdentityAccessInput(
    createSessionPolicyExceptionApprovalBoundarySchema,
    value,
    "Enterprise session policy exception approval input is invalid"
  );
}

export function validateUpdateSessionPolicyExceptionApprovalInput(
  value: unknown
): UpdateSessionPolicyExceptionApprovalInput {
  return parseIdentityAccessInput(
    updateSessionPolicyExceptionApprovalBoundarySchema,
    value,
    "Enterprise session policy exception review input is invalid"
  );
}

export function validateUpsertIdentityProviderDirectorySyncJobInput(
  value: unknown
): UpsertIdentityProviderDirectorySyncJobInput {
  return parseIdentityAccessInput(
    upsertIdentityProviderDirectorySyncJobBoundarySchema,
    value,
    "Enterprise IdP directory sync job input is invalid"
  );
}

export function validateRunIdentityProviderDirectorySyncJobInput(
  value: unknown
): RunIdentityProviderDirectorySyncJobInput {
  return parseIdentityAccessInput(
    runIdentityProviderDirectorySyncJobBoundarySchema,
    value,
    "Enterprise IdP directory sync job run input is invalid"
  );
}

export function validateQueueIdentityProviderDirectoryEventInput<
  Actor extends { id: string; name: string; tenantId: string }
>(value: unknown): {
  actor: Actor;
  deprovisionMissingUsers: boolean;
  job: IdentityProviderDirectorySyncJob;
  trigger: IdentityProviderDirectorySyncTrigger;
  users: IdpDirectoryUserRow[];
  webhookReplayKey?: string;
  webhookTimestamp?: string;
} {
  return parseIdentityAccessInput(
    queueIdentityProviderDirectoryEventBoundarySchema,
    value,
    "Enterprise IdP directory event queue input is invalid"
  ) as {
    actor: Actor;
    deprovisionMissingUsers: boolean;
    job: IdentityProviderDirectorySyncJob;
    trigger: IdentityProviderDirectorySyncTrigger;
    users: IdpDirectoryUserRow[];
    webhookReplayKey?: string;
    webhookTimestamp?: string;
  };
}

export function validateRetryIdentityProviderDirectoryEventInput(
  value: unknown
): RetryIdentityProviderDirectoryEventInput {
  return parseIdentityAccessInput(
    retryIdentityProviderDirectoryEventBoundarySchema,
    value,
    "Enterprise IdP directory event retry input is invalid"
  );
}

export function validateRunIdentityProviderDirectoryWebhookInput(
  value: unknown
): RunIdentityProviderDirectoryWebhookInput {
  return parseIdentityAccessInput(
    runIdentityProviderDirectoryWebhookBoundarySchema,
    value,
    "Enterprise IdP directory webhook input is invalid"
  );
}

export function validateHardenEnterpriseIdpDirectoryInput(
  value: unknown
): HardenEnterpriseIdpDirectoryInput {
  return parseIdentityAccessInput(
    hardenEnterpriseIdpDirectoryBoundarySchema,
    value,
    "Enterprise IdP directory readiness input is invalid"
  );
}
