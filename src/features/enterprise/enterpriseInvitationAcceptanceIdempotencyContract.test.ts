import { describe, expect, it } from "vitest";
import {
  enterpriseInvitationAcceptanceIdempotencyAdditionalData,
  enterpriseInvitationAcceptanceIdempotencySafeResponse,
  parseEnterpriseInvitationAcceptanceIdempotencySafeResponse
} from "./enterpriseInvitationAcceptanceIdempotencyContract";

describe("enterprise invitation acceptance idempotency contract", () => {
  it("stores only invitation and session identifiers in the replay body", () => {
    const response = enterpriseInvitationAcceptanceIdempotencySafeResponse({
      invitationId: "invitation_001",
      sessionId: "session_001"
    });

    expect(parseEnterpriseInvitationAcceptanceIdempotencySafeResponse(response)).toEqual(response);
    expect(JSON.stringify(response)).not.toMatch(/acceptanceCode|sessionToken|tokenHash/u);
  });

  it.each([
    { result: { invitationId: "invitation_001", sessionId: "session_001" }, sessionToken: "secret", success: true },
    { result: { invitationId: "invitation_001", sessionId: "session_001", tokenHash: "secret" }, success: true },
    { result: { invitationId: "", sessionId: "session_001" }, success: true }
  ])("rejects secret-bearing or malformed replay bodies", (value) => {
    expect(() => parseEnterpriseInvitationAcceptanceIdempotencySafeResponse(value)).toThrow();
  });

  it("binds encrypted credential recovery to the tenant, request, invitation, session, and idempotency record", () => {
    const base = {
      idempotencyKey: "invitation-accept:unit:001",
      invitationId: "invitation_001",
      operationKey: "enterprise.invitations.accept",
      recordId: "00000000-0000-4000-8000-000000000001",
      requestHash: "a".repeat(64),
      requestMethod: "POST",
      requestPath: "/api/enterprise/auth/accept-invitation",
      sessionId: "session_001",
      tenantExternalKey: "tenant_northview"
    };
    const canonical = enterpriseInvitationAcceptanceIdempotencyAdditionalData(base);

    for (const changed of [
      { ...base, idempotencyKey: "invitation-accept:unit:002" },
      { ...base, invitationId: "invitation_002" },
      { ...base, recordId: "00000000-0000-4000-8000-000000000002" },
      { ...base, requestHash: "b".repeat(64) },
      { ...base, sessionId: "session_002" },
      { ...base, tenantExternalKey: "tenant_other" }
    ]) {
      expect(enterpriseInvitationAcceptanceIdempotencyAdditionalData(changed)).not.toBe(canonical);
    }
  });
});
