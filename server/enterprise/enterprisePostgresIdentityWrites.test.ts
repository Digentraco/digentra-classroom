import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  buildIdentityUserMirrorRows,
  persistEnterpriseIdentityMutationDeltaToPostgres,
  resolveInvitationTokenPreview
} from "./enterprisePostgresIdentityWrites";
import { invitationAcceptanceCodeHash } from "./enterpriseInvitationCode";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("buildIdentityUserMirrorRows", () => {
  it("keeps duplicate staff emails canonical while preserving teacher identity metadata", () => {
    const snapshot = {
      students: [
        {
          activeAssignments: 2,
          classroomId: "class_001",
          gradeLevel: "5",
          id: "student_001",
          name: "Student One",
          status: "active"
        }
      ],
      teachers: [
        {
          email: "aylin.demir@northview.edu",
          id: "teacher_001",
          lastActiveAt: "2026-06-17T00:00:00.000Z",
          name: "Aylin Demir",
          resourcesCreated: 12,
          roles: ["teacher"],
          status: "active"
        }
      ],
      user: {
        email: "aylin.demir@northview.edu",
        id: "user_001",
        mode: "teacher",
        name: "Aylin Demir",
        roles: ["owner"]
      }
    } as unknown as EnterpriseSnapshot;

    const rows = buildIdentityUserMirrorRows(snapshot);
    const teacher = rows.find((row) => row.externalKey === "teacher_001");

    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.externalKey === "user_001")?.email).toBe(
      "aylin.demir@northview.edu"
    );
    expect(teacher?.email).toBeUndefined();
    expect(teacher?.metadata).toMatchObject({
      duplicateEmailOwnerId: "user_001",
      originalEmail: "aylin.demir@northview.edu"
    });
  });
});

describe("resolveInvitationTokenPreview", () => {
  it("persists only the canonical SHA-256 authority for live acceptance flows", () => {
    expect(resolveInvitationTokenPreview({
      id: "invite_unit",
      tokenPreview: " ABC123 "
    })).toBe(invitationAcceptanceCodeHash("ABC123"));
  });

  it("derives a canonical non-null digest when stale snapshot invitations lack token previews", () => {
    expect(resolveInvitationTokenPreview({
      id: "invite_stale",
      tokenPreview: undefined as unknown as string
    })).toBe(invitationAcceptanceCodeHash("legacy:invite_stale"));
  });

  it("does not double-hash an already canonical persisted digest", () => {
    const digest = invitationAcceptanceCodeHash("ABC123");

    expect(resolveInvitationTokenPreview({
      id: "invite_unit",
      tokenPreview: digest
    })).toBe(digest);
  });
});

describe("persistEnterpriseIdentityMutationDeltaToPostgres", () => {
  function issuedSession(
    snapshot: EnterpriseSnapshot,
    id: string,
    userId = snapshot.teachers[0]!.id
  ) {
    return {
      createdAt: "2026-07-13T18:00:00.000Z",
      deviceName: "Managed Mac",
      expiresAt: "2026-07-14T18:00:00.000Z",
      id,
      ipAddress: "127.0.0.1",
      lastSeenAt: "2026-07-13T18:00:00.000Z",
      roles: ["teacher" as const],
      status: "active" as const,
      tenantId: snapshot.tenant.id,
      userId,
      userName: snapshot.teachers[0]!.name
    };
  }

  it("runs caller-owned completion inside the same tenant transaction after identity and audit persistence", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const afterPersist = vi.fn(async () => undefined);
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }

      return { rows: [] };
    });

    await persistEnterpriseIdentityMutationDeltaToPostgres({
      afterPersist,
      auditLog: [],
      client: { query } as never,
      previousSnapshot,
      snapshot: clone(previousSnapshot)
    });

    expect(afterPersist).toHaveBeenCalledWith({
      client: expect.objectContaining({ query }),
      tenantId: "11111111-1111-4111-8111-111111111111"
    });
    expect(afterPersist.mock.invocationCallOrder[0]).toBeGreaterThan(
      query.mock.invocationCallOrder.at(-1) ?? 0
    );
  });

  it("runs caller-owned authorization after tenant GUC setup but before identity mutation", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const snapshot = clone(previousSnapshot);
    snapshot.invitations.push({
      createdAt: "2026-07-14T10:00:00.000Z",
      email: "transaction.guard@northview.edu",
      expiresAt: "2026-07-21T10:00:00.000Z",
      id: "invitation_transaction_guard",
      invitedById: snapshot.user.id,
      invitedByName: snapshot.user.name,
      roles: ["teacher"],
      status: "pending",
      tenantId: snapshot.tenant.id,
      tokenPreview: "00112233445566778899AABBCCDDEEFF"
    });
    const beforePersist = vi.fn(async () => undefined);
    const afterPersist = vi.fn(async () => undefined);
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }
      if (text.includes("INSERT INTO enterprise_invitations")) {
        return { rows: [{ id: "invitation_uuid" }] };
      }
      return { rows: [] };
    });

    await persistEnterpriseIdentityMutationDeltaToPostgres({
      afterPersist,
      auditLog: [],
      beforePersist,
      client: { query } as never,
      previousSnapshot,
      snapshot
    });

    const gucCallOrder = query.mock.invocationCallOrder[
      query.mock.calls.findIndex(([text]) => text.includes("set_config('app.tenant_id'"))
    ]!;
    const invitationWriteOrder = query.mock.invocationCallOrder[
      query.mock.calls.findIndex(([text]) => text.includes("INSERT INTO enterprise_invitations"))
    ]!;
    expect(beforePersist).toHaveBeenCalledWith({
      client: expect.objectContaining({ query }),
      tenantId: "11111111-1111-4111-8111-111111111111"
    });
    expect(beforePersist.mock.invocationCallOrder[0]).toBeGreaterThan(gucCallOrder);
    expect(beforePersist.mock.invocationCallOrder[0]).toBeLessThan(invitationWriteOrder);
    expect(afterPersist.mock.invocationCallOrder[0]).toBeGreaterThan(invitationWriteOrder);
  });

  it("upserts only the changed auth rows without tenant-wide reconciliation deletes", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const createdSession = {
      createdAt: "2026-07-13T18:00:00.000Z",
      deviceName: "Managed Mac",
      expiresAt: "2026-07-14T18:00:00.000Z",
      id: "session_concurrent_sso_b",
      ipAddress: "127.0.0.1",
      lastSeenAt: "2026-07-13T18:00:00.000Z",
      roles: ["teacher" as const],
      status: "active" as const,
      tenantId: previousSnapshot.tenant.id,
      userId: previousSnapshot.teachers[0]!.id,
      userName: previousSnapshot.teachers[0]!.name
    };
    const snapshot = {
      ...previousSnapshot,
      sessions: [...previousSnapshot.sessions, createdSession]
    };
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }

      if (text.includes("enterprise_auth_session_delta_insert")) {
        return { rows: [{ id: "session-row" }] };
      }

      return { rows: [] };
    });

    await persistEnterpriseIdentityMutationDeltaToPostgres({
      auditLog: [],
      client: { query } as never,
      options: {
        sessionTokenHashes: new Map([
          [createdSession.id, `sha256:${"a".repeat(64)}`]
        ])
      },
      previousSnapshot,
      snapshot
    });

    const sql = query.mock.calls.map(([text]) => text).join("\n");
    expect(sql).toContain("enterprise_auth_session_delta_insert");
    expect(sql).not.toMatch(/DELETE\s+FROM\s+enterprise_sessions/i);
    expect(sql).not.toMatch(/NOT\s*\(id\s*=\s*ANY/i);
    expect(sql).not.toMatch(/SET\s+deleted_at\s*=\s*now\(\)/i);
  });

  it("preserves the persisted canonical invitation digest when a revoke snapshot carries a client-safe preview", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const canonicalDigest = invitationAcceptanceCodeHash("00112233445566778899AABBCCDDEEFF");
    const pendingInvitation = {
      createdAt: "2026-07-13T18:00:00.000Z",
      email: "revoke.digest@northview.edu",
      expiresAt: "2026-07-20T18:00:00.000Z",
      id: "invite_revoke_preserves_digest",
      invitedById: previousSnapshot.user.id,
      invitedByName: previousSnapshot.user.name,
      roles: ["teacher" as const],
      status: "pending" as const,
      tenantId: previousSnapshot.tenant.id,
      tokenPreview: canonicalDigest
    };
    previousSnapshot.invitations = [pendingInvitation];
    const snapshot = {
      ...previousSnapshot,
      invitations: [
        {
          ...pendingInvitation,
          revokedAt: "2026-07-13T18:01:00.000Z",
          revokedByName: previousSnapshot.user.name,
          status: "revoked" as const,
          tokenPreview: "invite_...c7f2"
        }
      ]
    };
    const query = vi.fn(async (text: string, _values?: readonly unknown[]) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }
      if (text.includes("enterprise_auth_invitation_delta_compare_and_swap")) {
        return { rows: [{ id: "invitation-row" }] };
      }

      return { rows: [] };
    });

    await persistEnterpriseIdentityMutationDeltaToPostgres({
      auditLog: [],
      client: { query } as never,
      previousSnapshot,
      snapshot
    });

    const invitationUpdate = query.mock.calls.find(([text]) =>
      text.includes("enterprise_auth_invitation_delta_compare_and_swap")
    );
    expect(invitationUpdate?.[1]?.[10]).toBe(
      invitationAcceptanceCodeHash("invite_...c7f2")
    );
    expect(invitationUpdate?.[0]).toContain("token_preview = CASE");
    expect(invitationUpdate?.[0]).toMatch(
      /WHEN \$10 = 'revoked'\s+THEN enterprise_invitations\.token_preview\s+ELSE \$11\s+END/u
    );
    expect(invitationUpdate?.[0]).not.toContain("token_preview = $11");
  });

  it("fails closed when a concurrent request already changed the invitation lifecycle", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const pendingInvitation = {
      createdAt: "2026-07-13T18:00:00.000Z",
      email: "concurrent.teacher@northview.edu",
      expiresAt: "2026-07-20T18:00:00.000Z",
      id: "invite_concurrent_accept",
      invitedById: previousSnapshot.user.id,
      invitedByName: previousSnapshot.user.name,
      roles: ["teacher" as const],
      status: "pending" as const,
      tenantId: previousSnapshot.tenant.id,
      tokenPreview: "RECOVERY-CODE"
    };
    previousSnapshot.invitations = [pendingInvitation];
    const snapshot = {
      ...previousSnapshot,
      invitations: [
        {
          ...pendingInvitation,
          acceptedAt: "2026-07-13T18:01:00.000Z",
          acceptedByUserId: previousSnapshot.teachers[0]!.id,
          status: "accepted" as const
        }
      ]
    };
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }
      if (text.includes("enterprise_auth_invitation_delta_compare_and_swap")) {
        return { rows: [] };
      }

      return { rows: [] };
    });

    await expect(
      persistEnterpriseIdentityMutationDeltaToPostgres({
        auditLog: [],
        client: { query } as never,
        previousSnapshot,
        snapshot
      })
    ).rejects.toThrow("Invitation changed concurrently");

    expect(
      query.mock.calls.some(([text]) =>
        text.includes("enterprise_auth_session_delta_upsert")
      )
    ).toBe(false);
  });

  it("fails closed before session issuance when SSO races a committed deprovision", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const teacher = previousSnapshot.teachers[0]!;
    teacher.status = "active";
    const createdSession = issuedSession(
      previousSnapshot,
      "session_stale_sso_after_deprovision",
      teacher.id
    );
    const snapshot = clone(previousSnapshot);
    snapshot.teachers[0] = {
      ...snapshot.teachers[0]!,
      lastActiveAt: "2026-07-13T18:00:00.000Z",
      roles: ["teacher", "reviewer"]
    };
    snapshot.sessions = [...snapshot.sessions, createdSession];
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }

      if (text.includes("enterprise_auth_user_delta_compare_and_swap")) {
        return { rows: [] };
      }

      return { rows: [] };
    });

    await expect(
      persistEnterpriseIdentityMutationDeltaToPostgres({
        auditLog: [],
        client: { query } as never,
        options: {
          sessionTokenHashes: new Map([
            [createdSession.id, `sha256:${"b".repeat(64)}`]
          ])
        },
        previousSnapshot,
        snapshot
      })
    ).rejects.toThrow("Identity user changed concurrently");

    expect(
      query.mock.calls.some(([text]) =>
        text.includes("enterprise_auth_session_delta")
      )
    ).toBe(false);
  });

  it("fails closed before invitation acceptance session issuance when the invited user was deprovisioned concurrently", async () => {
    const previousSnapshot = clone(enterpriseSnapshot);
    const teacher = previousSnapshot.teachers[0]!;
    teacher.status = "invited";
    const pendingInvitation = {
      createdAt: "2026-07-13T18:00:00.000Z",
      email: teacher.email,
      expiresAt: "2026-07-20T18:00:00.000Z",
      id: "invite_concurrent_user_deprovision",
      invitedById: previousSnapshot.user.id,
      invitedByName: previousSnapshot.user.name,
      roles: ["teacher" as const],
      status: "pending" as const,
      tenantId: previousSnapshot.tenant.id,
      tokenPreview: "RECOVERY-CODE"
    };
    previousSnapshot.invitations = [pendingInvitation];
    const createdSession = issuedSession(
      previousSnapshot,
      "session_stale_invitation_after_deprovision",
      teacher.id
    );
    const snapshot = clone(previousSnapshot);
    snapshot.teachers[0] = {
      ...snapshot.teachers[0]!,
      lastActiveAt: "2026-07-13T18:01:00.000Z",
      status: "active"
    };
    snapshot.invitations = [{
      ...pendingInvitation,
      acceptedAt: "2026-07-13T18:01:00.000Z",
      acceptedByUserId: teacher.id,
      status: "accepted"
    }];
    snapshot.sessions = [...snapshot.sessions, createdSession];
    const query = vi.fn(async (text: string) => {
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-4111-8111-111111111111" }] };
      }

      if (text.includes("enterprise_auth_user_delta_compare_and_swap")) {
        return { rows: [] };
      }

      if (text.includes("enterprise_auth_invitation_delta_compare_and_swap")) {
        return { rows: [{ id: "invitation-row" }] };
      }

      return { rows: [] };
    });

    await expect(
      persistEnterpriseIdentityMutationDeltaToPostgres({
        auditLog: [],
        client: { query } as never,
        options: {
          sessionTokenHashes: new Map([
            [createdSession.id, `sha256:${"c".repeat(64)}`]
          ])
        },
        previousSnapshot,
        snapshot
      })
    ).rejects.toThrow("Identity user changed concurrently");

    expect(
      query.mock.calls.some(([text]) =>
        text.includes("enterprise_auth_session_delta")
      )
    ).toBe(false);
  });
});
