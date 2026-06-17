import { describe, expect, it } from "vitest";
import type { EnterpriseInvitation } from "../../src/features/enterprise/types";
import { normalizeEnterpriseInvitations } from "./enterpriseInvitationNormalization";

const now = new Date("2026-06-15T12:00:00.000Z");

function invitation(overrides: Partial<EnterpriseInvitation> = {}): EnterpriseInvitation {
  return {
    createdAt: "",
    email: "  Teacher@Example.EDU  ",
    expiresAt: "",
    id: "invite_unit",
    invitedById: "admin_unit",
    invitedByName: "Unit Admin",
    roles: ["teacher", "student", "teacher"],
    status: "pending",
    tenantId: undefined as unknown as string,
    tokenPreview: "abc123",
    ...overrides
  };
}

describe("enterprise invitation normalization", () => {
  it("normalizes pending invitation identity, staff roles, and timestamps", () => {
    const [normalized] = normalizeEnterpriseInvitations({
      fallbackInvitations: [],
      invitations: [invitation()],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      createdAt: now.toISOString(),
      email: "teacher@example.edu",
      expiresAt: "2026-06-22T12:00:00.000Z",
      roles: ["teacher"],
      status: "pending",
      tenantId: "tenant_unit"
    });
  });

  it("expires overdue pending invitations without changing revoked records", () => {
    const normalized = normalizeEnterpriseInvitations({
      fallbackInvitations: [],
      invitations: [
        invitation({ expiresAt: "2026-06-14T12:00:00.000Z", id: "invite_expired" }),
        invitation({
          expiresAt: "2026-06-14T12:00:00.000Z",
          id: "invite_revoked",
          status: "revoked"
        })
      ],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized.map((item) => [item.id, item.status])).toEqual([
      ["invite_expired", "expired"],
      ["invite_revoked", "revoked"]
    ]);
  });

  it("uses fallback invitations when no live state is present", () => {
    const [normalized] = normalizeEnterpriseInvitations({
      fallbackInvitations: [invitation({ id: "invite_seed" })],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized?.id).toBe("invite_seed");
  });
});
