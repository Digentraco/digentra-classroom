import { canonicalOperationalRecordPayload } from "./cryptoPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";

export const enterpriseSsoSessionCreateOperationKey =
  "enterprise.sso.sessions.create";
export const enterpriseSsoSessionCreateRoutePath =
  "/api/enterprise/auth/sso-session";
export const enterpriseSsoSessionCredentialRecoveryPurpose =
  "sso_session_token";
export const enterpriseSsoSessionCredentialRecoveryWindowSeconds = 300 as const;

export type EnterpriseSsoSessionCredentialCustody =
  | "browser-cookie"
  | "native-bearer";

export type EnterpriseSsoSessionRecoverySafeResponse = {
  result: {
    sessionId: string;
    userId: string;
  };
  success: true;
};

export function enterpriseSsoSessionRecoverySafeResponse(input: {
  sessionId: string;
  userId: string;
}): EnterpriseSsoSessionRecoverySafeResponse {
  return {
    result: {
      sessionId: input.sessionId,
      userId: input.userId
    },
    success: true
  };
}

export function parseEnterpriseSsoSessionRecoverySafeResponse(
  value: unknown
): EnterpriseSsoSessionRecoverySafeResponse {
  if (
    !isRecord(value) ||
    Object.keys(value).sort().join(",") !== "result,success" ||
    value.success !== true ||
    !isRecord(value.result) ||
    Object.keys(value.result).sort().join(",") !== "sessionId,userId"
  ) {
    throw new Error("sso_session_recovery_safe_response_invalid");
  }

  const sessionId = nonEmptyString(value.result.sessionId);
  const userId = nonEmptyString(value.result.userId);

  if (!sessionId || !userId) {
    throw new Error("sso_session_recovery_safe_response_invalid");
  }

  return enterpriseSsoSessionRecoverySafeResponse({ sessionId, userId });
}

export function enterpriseSsoSessionRecoveryAdditionalData(input: {
  actorUserUuid: string;
  credentialCustody: EnterpriseSsoSessionCredentialCustody;
  deviceName: string;
  recordId: string;
  requestHash: string;
  sessionId: string;
  tenantExternalKey: string;
  tenantUuid: string;
  userId: string;
  verifiedIdentityProofDigest: string;
}): string {
  return canonicalOperationalRecordPayload({
    actorUserUuid: input.actorUserUuid,
    credentialCustody: input.credentialCustody,
    deviceName: input.deviceName,
    operationKey: enterpriseSsoSessionCreateOperationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: "POST",
    requestPath: enterpriseSsoSessionCreateRoutePath,
    sessionId: input.sessionId,
    tenantExternalKey: input.tenantExternalKey,
    tenantUuid: input.tenantUuid,
    userId: input.userId,
    verifiedIdentityProofDigest: input.verifiedIdentityProofDigest
  });
}
