import type { PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSession,
  EnterpriseSessionIssuanceResult,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type {
  EnterpriseIdempotencyClaim,
  EnterpriseIdempotencyCompletionInput
} from "./enterpriseApiIdempotency";
import { runEnterpriseInvitationAcceptIdempotency } from "./enterpriseInvitationAcceptIdempotency";

const encryptionKey = "k".repeat(48);
const idempotencyKey = "invitation-accept:unit:001";
const invitationId = "invite_curriculum_coach";
const recordId = "00000000-0000-4000-8000-000000000001";
const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
const requestBody = {
  acceptanceCode: "00112233445566778899AABBCCDDEEFF",
  deviceName: "Managed Mac",
  invitationId
};

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function acceptedAuth(): EnterpriseSessionIssuanceResult {
  const snapshot = cloneSnapshot();
  const invitation = snapshot.invitations.find((value) => value.id === invitationId)!;
  const session: EnterpriseSession = {
    createdAt: "2026-07-14T10:00:00.000Z",
    deviceName: requestBody.deviceName,
    expiresAt: "2026-07-15T10:00:00.000Z",
    id: "session_invitation_accept_001",
    ipAddress: "203.0.113.10",
    lastSeenAt: "2026-07-14T10:00:00.000Z",
    roles: invitation.roles,
    status: "active",
    tenantId: snapshot.tenant.id,
    userId: "teacher_invitation_accept_001",
    userName: invitation.name ?? "Invited teacher"
  };

  Object.assign(invitation, {
    acceptedAt: "2026-07-14T10:00:00.000Z",
    acceptedByUserId: session.userId,
    status: "accepted"
  });
  snapshot.sessions.push(session);

  return { session, sessionToken, snapshot };
}

function request() {
  return {
    header(name: string) {
      return name.toLowerCase() === "idempotency-key" ? idempotencyKey : undefined;
    }
  };
}

describe("enterprise invitation acceptance idempotency", () => {
  it("atomically seals the first session credential and replays the same logical session", async () => {
    const auth = acceptedAuth();
    const client = {} as PoolClient;
    let completion:
      | (Omit<EnterpriseIdempotencyCompletionInput, "tenantExternalKey"> & { tenantId: string })
      | undefined;
    const claimEnterpriseIdempotencyKey = vi.fn<
      (input: Parameters<typeof runEnterpriseInvitationAcceptIdempotency>[0]["claimEnterpriseIdempotencyKey"] extends
        (input: infer Input) => unknown ? Input : never) => Promise<EnterpriseIdempotencyClaim>
    >()
      .mockResolvedValueOnce({ leaseGeneration: "1", recordId, status: "started" })
      .mockImplementationOnce(async () => ({
        recordId,
        recovery: completion!.recovery
          ? {
              ciphertext: completion!.recovery.ciphertext,
              expiresAt: "2026-07-14T10:05:00.000Z",
              purpose: completion!.recovery.purpose
            }
          : undefined,
        responseBody: completion!.responseBody,
        responseStatus: completion!.responseStatus,
        status: "replayed"
      }));
    const completeEnterpriseIdempotencyKeyInTransaction = vi.fn(
      async (_client: PoolClient, input: typeof completion extends infer Value ? Exclude<Value, undefined> : never) => {
        expect(_client).toBe(client);
        completion = input;
      }
    );
    const acceptInvitation = vi.fn(async (_input, _context, _snapshot, options) => {
      await options?.afterPersist?.({
        client,
        session: auth.session,
        sessionToken: auth.sessionToken,
        snapshot: auth.snapshot,
        tenantId: "11111111-1111-1111-1111-111111111111"
      });
      return auth;
    });
    const validateRecoveredSessionCredential = vi.fn(async (input) => ({
      session: auth.session,
      sessionToken: input.sessionToken,
      snapshot: auth.snapshot
    }));
    const loadReplaySnapshot = vi.fn(async () => auth.snapshot);
    const common = {
      acceptInvitation,
      claimEnterpriseIdempotencyKey,
      completeEnterpriseIdempotencyKeyInTransaction,
      context: {
        ipAddress: "203.0.113.10",
        requestId: "api_invitation_accept_001",
        tenantId: enterpriseSnapshot.tenant.id,
        userAgent: "vitest"
      },
      encryptionKey,
      enterpriseIdempotencyRequestHash: vi.fn(() => "a".repeat(64)),
      failEnterpriseIdempotencyKey: vi.fn(async () => undefined),
      idempotencyKeyFromRequest: vi.fn(() => idempotencyKey),
      loadReplaySnapshot,
      request: request(),
      requestBody,
      usePostgres: true,
      validateRecoveredSessionCredential
    };

    const first = await runEnterpriseInvitationAcceptIdempotency({
      ...common,
      baseSnapshot: cloneSnapshot()
    });
    const replay = await runEnterpriseInvitationAcceptIdempotency({
      ...common,
      baseSnapshot: cloneSnapshot()
    });

    expect(first).toMatchObject({ replayed: false, auth: { session: { id: auth.session.id } } });
    expect(replay).toMatchObject({ replayed: true, auth: { session: { id: auth.session.id } } });
    expect(replay.auth.sessionToken).toBe(sessionToken);
    expect(acceptInvitation).toHaveBeenCalledTimes(1);
    expect(completeEnterpriseIdempotencyKeyInTransaction).toHaveBeenCalledTimes(1);
    expect(completion).toMatchObject({
      recovery: {
        expiresInSeconds: 300,
        purpose: "invitation_session_token"
      },
      responseBody: {
        result: {
          invitationId,
          sessionId: auth.session.id
        },
        success: true
      },
      responseStatus: 200
    });
    expect(JSON.stringify(completion)).not.toContain(sessionToken);
    expect(validateRecoveredSessionCredential).toHaveBeenCalledWith(expect.objectContaining({
      baseSnapshot: auth.snapshot,
      invitationId,
      sessionId: auth.session.id,
      sessionToken
    }));
    expect(loadReplaySnapshot).toHaveBeenCalledTimes(1);
    expect(
      claimEnterpriseIdempotencyKey.mock.invocationCallOrder[1]
    ).toBeLessThan(loadReplaySnapshot.mock.invocationCallOrder[0]!);
    expect(claimEnterpriseIdempotencyKey).toHaveBeenNthCalledWith(1, expect.objectContaining({
      actorExternalKey: undefined,
      operationKey: "enterprise.invitations.accept",
      requestPath: "/api/enterprise/auth/accept-invitation"
    }));
  });

  it("fails closed on a replay body that contains credential material", async () => {
    const acceptInvitation = vi.fn();

    await expect(runEnterpriseInvitationAcceptIdempotency({
      acceptInvitation,
      baseSnapshot: cloneSnapshot(),
      claimEnterpriseIdempotencyKey: vi.fn(async () => ({
        recordId,
        recovery: {
          ciphertext: "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA",
          expiresAt: "2026-07-14T10:05:00.000Z",
          purpose: "invitation_session_token" as const
        },
        responseBody: {
          result: {
            invitationId,
            sessionId: "session_invitation_accept_001",
            sessionToken: "must-not-be-replayable"
          },
          success: true as const
        },
        responseStatus: 200,
        status: "replayed" as const
      })),
      completeEnterpriseIdempotencyKeyInTransaction: vi.fn(),
      context: { tenantId: enterpriseSnapshot.tenant.id },
      encryptionKey,
      enterpriseIdempotencyRequestHash: vi.fn(() => "a".repeat(64)),
      failEnterpriseIdempotencyKey: vi.fn(),
      idempotencyKeyFromRequest: vi.fn(() => idempotencyKey),
      loadReplaySnapshot: vi.fn(async () => cloneSnapshot()),
      request: request(),
      requestBody,
      usePostgres: true,
      validateRecoveredSessionCredential: vi.fn()
    })).rejects.toThrow("Invitation acceptance idempotency replay is invalid.");
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it("marks an uncommitted started claim failed when acceptance aborts", async () => {
    const failure = new Error("acceptance aborted");
    const failEnterpriseIdempotencyKey = vi.fn(async () => undefined);

    await expect(runEnterpriseInvitationAcceptIdempotency({
      acceptInvitation: vi.fn(async () => { throw failure; }),
      baseSnapshot: cloneSnapshot(),
      claimEnterpriseIdempotencyKey: vi.fn(async () => ({
        leaseGeneration: "1",
        recordId,
        status: "started" as const
      })),
      completeEnterpriseIdempotencyKeyInTransaction: vi.fn(),
      context: { tenantId: enterpriseSnapshot.tenant.id },
      encryptionKey,
      enterpriseIdempotencyRequestHash: vi.fn(() => "a".repeat(64)),
      failEnterpriseIdempotencyKey,
      idempotencyKeyFromRequest: vi.fn(() => idempotencyKey),
      loadReplaySnapshot: vi.fn(async () => cloneSnapshot()),
      request: request(),
      requestBody,
      usePostgres: true,
      validateRecoveredSessionCredential: vi.fn()
    })).rejects.toBe(failure);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: failure,
      leaseGeneration: "1",
      recordId,
      tenantExternalKey: enterpriseSnapshot.tenant.id
    });
  });
});
