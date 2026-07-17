import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  enterpriseInvitationCreationResponse,
  enterpriseInvitationCreationSafeResponse,
  invitationCredentialRecoveryAdditionalData,
  parseEnterpriseInvitationCreationResponse
} from "./enterpriseInvitationCredentialRecoveryContract";

describe("enterprise invitation credential recovery contract", () => {
  it("binds recovery additional data to tenant, actor, request, route, and record authority", () => {
    const base = {
      actorExternalKey: "user_001",
      idempotencyKey: "invitation-create:unit:001",
      operationKey: "enterprise.invitations.create",
      recordId: "idem_001",
      requestHash: "a".repeat(64),
      requestMethod: "post",
      requestPath: "/api/enterprise/invitations",
      tenantExternalKey: "tenant_northview"
    };
    const canonical = invitationCredentialRecoveryAdditionalData(base);

    expect(canonical).toContain('"requestMethod":"POST"');
    expect(invitationCredentialRecoveryAdditionalData({
      ...base,
      tenantExternalKey: "tenant_southridge"
    })).not.toBe(canonical);
    expect(invitationCredentialRecoveryAdditionalData({
      ...base,
      actorExternalKey: "user_002"
    })).not.toBe(canonical);
    expect(invitationCredentialRecoveryAdditionalData({
      ...base,
      recordId: "idem_002"
    })).not.toBe(canonical);
  });

  it("keeps the acceptance code out of the idempotency-safe response", () => {
    const invitation = {
      ...enterpriseSnapshot.invitations[0]!,
      tokenPreview: "00112233445566778899AABBCCDDEEFF"
    };
    const safeResponse = enterpriseInvitationCreationSafeResponse(invitation);
    const response = enterpriseInvitationCreationResponse({
      acceptanceCode: invitation.tokenPreview,
      safeResponse
    });

    expect(safeResponse.result.invitation).not.toHaveProperty("tokenPreview");
    expect(JSON.stringify(safeResponse)).not.toContain(invitation.tokenPreview);
    expect(response).toEqual({
      result: {
        acceptanceCode: invitation.tokenPreview,
        invitation: safeResponse.result.invitation
      },
      success: true
    });
  });

  it("accepts only the exact public invitation creation response", () => {
    const invitation = {
      ...enterpriseSnapshot.invitations[0]!,
      tokenPreview: "00112233445566778899AABBCCDDEEFF"
    };
    const response = enterpriseInvitationCreationResponse({
      acceptanceCode: invitation.tokenPreview,
      safeResponse: enterpriseInvitationCreationSafeResponse(invitation)
    });

    expect(parseEnterpriseInvitationCreationResponse(response)).toEqual(response);
  });

  it.each([
    [
      "a legacy snapshot sibling",
      {
        result: {
          acceptanceCode: "00112233445566778899AABBCCDDEEFF",
          invitation: {
            ...enterpriseSnapshot.invitations[0]!,
            tokenPreview: undefined
          }
        },
        snapshot: enterpriseSnapshot,
        success: true
      }
    ],
    [
      "a token preview",
      {
        result: {
          acceptanceCode: "00112233445566778899AABBCCDDEEFF",
          invitation: enterpriseSnapshot.invitations[0]
        },
        success: true
      }
    ],
    [
      "a malformed acceptance code",
      {
        result: {
          acceptanceCode: "short-code",
          invitation: {
            ...enterpriseSnapshot.invitations[0]!,
            tokenPreview: undefined
          }
        },
        success: true
      }
    ]
  ])("rejects %s from the invitation creation boundary", (_label, value) => {
    expect(() => parseEnterpriseInvitationCreationResponse(value)).toThrow(
      "Enterprise invitation creation response violated its contract."
    );
  });
});
