import { z } from "zod";
import type { EnterpriseInvitation } from "./types";

export const enterpriseInvitationCreateOperationKey = "enterprise.invitations.create";
export const enterpriseInvitationCreateRoutePath = "/api/enterprise/invitations";
export const enterpriseInvitationCredentialRecoveryPurpose = "invitation_acceptance_code";
export const enterpriseInvitationCredentialRecoveryWindowSeconds = 300 as const;
export const enterpriseInvitationAcceptanceCodePattern = "^[A-F0-9]{32}$";
export const enterpriseInvitationAcceptanceCodeRegex = /^[A-F0-9]{32}$/u;
export const enterpriseInvitationRoleValues = [
  "school_admin",
  "curriculum_lead",
  "teacher",
  "reviewer"
] as const;

export type EnterprisePublicInvitation = Omit<EnterpriseInvitation, "tokenPreview">;

export type EnterpriseInvitationCreationSafeResponse = {
  result: {
    invitation: EnterprisePublicInvitation;
  };
  success: true;
};

export type EnterpriseInvitationCreationResponse = {
  result: {
    acceptanceCode: string;
    invitation: EnterprisePublicInvitation;
  };
  success: true;
};

export type EnterpriseInvitationCredentialRecoveryContext = {
  actorExternalKey: string;
  idempotencyKey: string;
  operationKey: string;
  recordId: string;
  requestHash: string;
  requestMethod: string;
  requestPath: string;
  tenantExternalKey: string;
};

const invitationResponseTextSchema = z.string()
  .min(1)
  .max(320)
  .refine((value) => value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value));
const invitationResponseTimestampSchema = z.string().datetime();
const enterprisePublicInvitationSchema = z.object({
  createdAt: invitationResponseTimestampSchema,
  email: z.string().email().max(320),
  expiresAt: invitationResponseTimestampSchema,
  id: invitationResponseTextSchema,
  invitedById: invitationResponseTextSchema,
  invitedByName: invitationResponseTextSchema,
  name: invitationResponseTextSchema.optional(),
  organizationUnitId: invitationResponseTextSchema.optional(),
  roles: z.array(z.enum(enterpriseInvitationRoleValues)).min(1).max(4),
  status: z.literal("pending"),
  tenantId: invitationResponseTextSchema
}).strict();
const enterpriseInvitationCreationSafeResponseSchema = z.object({
  result: z.object({
    invitation: enterprisePublicInvitationSchema
  }).strict(),
  success: z.literal(true)
}).strict();
const enterpriseInvitationCreationResponseSchema = z.object({
  result: z.object({
    acceptanceCode: z.string().regex(enterpriseInvitationAcceptanceCodeRegex),
    invitation: enterprisePublicInvitationSchema
  }).strict(),
  success: z.literal(true)
}).strict();

export function parseEnterpriseInvitationCreationResponse(
  value: unknown
): EnterpriseInvitationCreationResponse {
  const parsed = enterpriseInvitationCreationResponseSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error("Enterprise invitation creation response violated its contract.");
  }

  return parsed.data;
}

export function parseEnterpriseInvitationCreationSafeResponse(
  value: unknown
): EnterpriseInvitationCreationSafeResponse {
  const parsed = enterpriseInvitationCreationSafeResponseSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error("Enterprise invitation creation replay response violated its contract.");
  }

  return parsed.data;
}

export function invitationCredentialRecoveryAdditionalData(
  input: EnterpriseInvitationCredentialRecoveryContext
): string {
  return JSON.stringify({
    actorExternalKey: input.actorExternalKey,
    idempotencyKey: input.idempotencyKey,
    operationKey: input.operationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: input.requestMethod.toUpperCase(),
    requestPath: input.requestPath,
    tenantExternalKey: input.tenantExternalKey
  });
}

export function publicEnterpriseInvitation<Invitation extends { tokenPreview: string }>(
  invitation: Invitation
): Omit<Invitation, "tokenPreview"> {
  const { tokenPreview: _tokenPreview, ...publicInvitation } = invitation;

  return publicInvitation;
}

export function enterpriseInvitationCreationSafeResponse<
  Invitation extends EnterpriseInvitation
>(
  invitation: Invitation
): {
  result: {
    invitation: Omit<Invitation, "tokenPreview">;
  };
  success: true;
} {
  return {
    result: {
      invitation: publicEnterpriseInvitation(invitation)
    },
    success: true
  };
}

export function enterpriseInvitationCreationResponse<
  Invitation extends EnterpriseInvitation
>(input: {
  acceptanceCode: string;
  safeResponse: {
    result: {
      invitation: Omit<Invitation, "tokenPreview">;
    };
    success: true;
  };
}): {
  result: {
    acceptanceCode: string;
    invitation: Omit<Invitation, "tokenPreview">;
  };
  success: true;
} {
  return {
    result: {
      acceptanceCode: input.acceptanceCode,
      invitation: input.safeResponse.result.invitation
    },
    success: true
  };
}
