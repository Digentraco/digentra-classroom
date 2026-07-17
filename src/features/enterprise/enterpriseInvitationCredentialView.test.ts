import { describe, expect, it } from "vitest";
import type { EnterpriseInvitationCreationResponse } from "./enterpriseInvitationCredentialRecoveryContract";
import { enterpriseInvitationAcceptanceCodeForView } from "./enterpriseInvitationCredentialView";
import type { EnterpriseInvitation } from "./types";

const acceptanceCode = "00112233445566778899AABBCCDDEEFF";
const invitation: EnterpriseInvitation = {
  createdAt: "2026-07-14T08:00:00.000Z",
  email: "teacher@school.example",
  expiresAt: "2026-07-21T08:00:00.000Z",
  id: "invitation_view_unit",
  invitedById: "user_001",
  invitedByName: "Aylin Demir",
  roles: ["teacher"],
  status: "pending",
  tenantId: "tenant_northview",
  tokenPreview: "sha256:authority"
};
const credential: EnterpriseInvitationCreationResponse["result"] = {
  acceptanceCode,
  invitation: (({ tokenPreview: _tokenPreview, ...value }) => value)(invitation)
};

describe("enterprise invitation credential view", () => {
  it("returns the one-time code only for the exact pending invitation authority", () => {
    expect(enterpriseInvitationAcceptanceCodeForView({
      credential,
      invitation
    })).toBe(acceptanceCode);
  });

  it.each([
    ["another invitation", { ...invitation, id: "invitation_other" }],
    ["another tenant", { ...invitation, tenantId: "tenant_other" }],
    ["another recipient", { ...invitation, email: "other@school.example" }],
    ["an accepted invitation", { ...invitation, status: "accepted" as const }],
    ["a revoked invitation", { ...invitation, status: "revoked" as const }]
  ])("does not expose the code for %s", (_label, candidate) => {
    expect(enterpriseInvitationAcceptanceCodeForView({
      credential,
      invitation: candidate
    })).toBeUndefined();
  });
});
