import { z } from "zod";

export const enterpriseInvitationAcceptOperationKey = "enterprise.invitations.accept";
export const enterpriseInvitationAcceptRoutePath = "/api/enterprise/auth/accept-invitation";
export const enterpriseInvitationSessionCredentialRecoveryPurpose = "invitation_session_token";
export const enterpriseInvitationSessionCredentialRecoveryWindowSeconds = 300 as const;

export type EnterpriseInvitationAcceptanceIdempotencyContext = {
  idempotencyKey: string;
  invitationId: string;
  operationKey: string;
  recordId: string;
  requestHash: string;
  requestMethod: string;
  requestPath: string;
  sessionId: string;
  tenantExternalKey: string;
};

export type EnterpriseInvitationAcceptanceIdempotencySafeResponse = {
  result: {
    invitationId: string;
    sessionId: string;
  };
  success: true;
};

const boundedAuthorityId = z.string()
  .min(1)
  .max(200)
  .refine((value) => value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value));
const safeResponseSchema = z.object({
  result: z.object({
    invitationId: boundedAuthorityId,
    sessionId: boundedAuthorityId
  }).strict(),
  success: z.literal(true)
}).strict();

export function enterpriseInvitationAcceptanceIdempotencySafeResponse(input: {
  invitationId: string;
  sessionId: string;
}): EnterpriseInvitationAcceptanceIdempotencySafeResponse {
  return parseEnterpriseInvitationAcceptanceIdempotencySafeResponse({
    result: {
      invitationId: input.invitationId,
      sessionId: input.sessionId
    },
    success: true
  });
}

export function parseEnterpriseInvitationAcceptanceIdempotencySafeResponse(
  value: unknown
): EnterpriseInvitationAcceptanceIdempotencySafeResponse {
  const parsed = safeResponseSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error("Enterprise invitation acceptance replay response violated its contract.");
  }

  return parsed.data;
}

export function enterpriseInvitationAcceptanceIdempotencyAdditionalData(
  input: EnterpriseInvitationAcceptanceIdempotencyContext
): string {
  return JSON.stringify({
    idempotencyKey: input.idempotencyKey,
    invitationId: input.invitationId,
    operationKey: input.operationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: input.requestMethod.toUpperCase(),
    requestPath: input.requestPath,
    sessionId: input.sessionId,
    tenantExternalKey: input.tenantExternalKey
  });
}
