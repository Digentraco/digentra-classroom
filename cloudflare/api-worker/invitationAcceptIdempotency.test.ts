import { describe, expect, it, vi } from "vitest";
import type { PostgresClientLike } from "./postgresTransaction";
import { WorkerPostgresCommittedTransactionError } from "./postgresTransaction";
import type {
  WorkerIdempotencyClaim,
  WorkerIdempotencyRecoveryWrite
} from "./idempotency";
import { runWorkerInvitationAcceptIdempotency } from "./invitationAcceptIdempotency";

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 409 | 503,
    public readonly code: string
  ) {
    super(code);
  }
}

const client = {} as PostgresClientLike;
const encryptionKey = "k".repeat(48);
const idempotencyKey = "invitation-accept:worker:001";
const invitationId = "invite_worker_001";
const recordId = "00000000-0000-4000-8000-000000000001";
const requestBody = {
  acceptanceCode: "00112233445566778899AABBCCDDEEFF",
  deviceName: "Managed Mac",
  invitationId
};
const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
const accepted = {
  invitation: { id: invitationId, status: "accepted" },
  session: { id: "session_worker_accept_001", status: "active" },
  sessionToken
};

type Completion = {
  client: PostgresClientLike;
  recordId: string;
  recovery?: WorkerIdempotencyRecoveryWrite;
  responseBody: Record<string, unknown>;
  responseStatus: number;
  tenantUuid: string;
};

describe("Worker invitation acceptance idempotency", () => {
  it("atomically seals the first credential and replays the same logical session", async () => {
    let completion: Completion | undefined;
    const claimWorkerIdempotencyKey = vi.fn<
      (input: Parameters<typeof runWorkerInvitationAcceptIdempotency>[0]["claimWorkerIdempotencyKey"] extends
        (input: infer Input) => unknown ? Input : never) => Promise<WorkerIdempotencyClaim>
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
    const completeWorkerIdempotencyKey = vi.fn(async (input: Completion) => {
      completion = input;
    });
    const acceptInvitation = vi.fn(async () => accepted);
    const validateRecoveredSessionCredential = vi.fn(async (input) => ({
      ...accepted,
      sessionToken: input.sessionToken
    }));
    const common = {
      acceptInvitation,
      claimWorkerIdempotencyKey,
      client,
      completeWorkerIdempotencyKey,
      createAuthorizationError: (status: 409 | 503, code: string) =>
        new TestAuthorizationError(status, code),
      encryptionKey,
      failWorkerIdempotencyKey: vi.fn(async () => undefined),
      request: new Request("https://worker.test/api/enterprise/auth/accept-invitation", {
        headers: { "Idempotency-Key": idempotencyKey },
        method: "POST"
      }),
      requestBody,
      tenantExternalKey: "tenant_northview",
      tenantUuid: "11111111-1111-1111-1111-111111111111",
      validateRecoveredSessionCredential,
      workerEnterpriseRequestHash: vi.fn(async () => "a".repeat(64)),
      workerIdempotencyKeyFromRequest: vi.fn(() => idempotencyKey)
    };

    const first = await runWorkerInvitationAcceptIdempotency(common);
    const replay = await runWorkerInvitationAcceptIdempotency(common);

    expect(first).toEqual({ accepted, replayed: false });
    expect(replay).toEqual({ accepted, replayed: true });
    expect(acceptInvitation).toHaveBeenCalledTimes(1);
    expect(completion).toMatchObject({
      client,
      recovery: {
        expiresInSeconds: 300,
        purpose: "invitation_session_token"
      },
      responseBody: {
        result: {
          invitationId,
          sessionId: accepted.session.id
        },
        success: true
      },
      responseStatus: 200
    });
    expect(JSON.stringify(completion)).not.toContain(sessionToken);
    expect(validateRecoveredSessionCredential).toHaveBeenCalledWith({
      invitationId,
      sessionId: accepted.session.id,
      sessionToken
    });
    expect(claimWorkerIdempotencyKey).toHaveBeenNthCalledWith(1, expect.objectContaining({
      actorUserUuid: undefined,
      operationKey: "enterprise.invitations.accept",
      requestPath: "/api/enterprise/auth/accept-invitation"
    }));
  });

  it("fails closed when a replay response contains credential material", async () => {
    await expect(runWorkerInvitationAcceptIdempotency({
      acceptInvitation: vi.fn(),
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId,
        recovery: {
          ciphertext: "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA",
          expiresAt: "2026-07-14T10:05:00.000Z",
          purpose: "invitation_session_token" as const
        },
        responseBody: {
          result: {
            invitationId,
            sessionId: accepted.session.id,
            sessionToken: "must-not-be-replayable"
          },
          success: true as const
        },
        responseStatus: 200,
        status: "replayed" as const
      })),
      client,
      completeWorkerIdempotencyKey: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      encryptionKey,
      failWorkerIdempotencyKey: vi.fn(async () => undefined),
      request: new Request("https://worker.test", { method: "POST" }),
      requestBody,
      tenantExternalKey: "tenant_northview",
      tenantUuid: "11111111-1111-1111-1111-111111111111",
      validateRecoveredSessionCredential: vi.fn(),
      workerEnterpriseRequestHash: vi.fn(async () => "a".repeat(64)),
      workerIdempotencyKeyFromRequest: vi.fn(() => idempotencyKey)
    })).rejects.toMatchObject({
      code: "invitation_accept_idempotency_replay_invalid",
      status: 409
    });
  });

  it("marks committed denial branches terminal before the transaction commits them", async () => {
    const denial = new TestAuthorizationError(409, "invitation_expired");
    const failWorkerIdempotencyKey = vi.fn(async () => undefined);

    await expect(runWorkerInvitationAcceptIdempotency({
      acceptInvitation: vi.fn(async () => {
        throw new WorkerPostgresCommittedTransactionError(denial);
      }),
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        leaseGeneration: "7",
        recordId,
        status: "started" as const
      })),
      client,
      completeWorkerIdempotencyKey: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      encryptionKey,
      failWorkerIdempotencyKey,
      request: new Request("https://worker.test", { method: "POST" }),
      requestBody,
      tenantExternalKey: "tenant_northview",
      tenantUuid: "11111111-1111-1111-1111-111111111111",
      validateRecoveredSessionCredential: vi.fn(),
      workerEnterpriseRequestHash: vi.fn(async () => "a".repeat(64)),
      workerIdempotencyKeyFromRequest: vi.fn(() => idempotencyKey)
    })).rejects.toBeInstanceOf(WorkerPostgresCommittedTransactionError);

    expect(failWorkerIdempotencyKey).toHaveBeenCalledWith({
      client,
      error: denial,
      leaseGeneration: "7",
      recordId,
      tenantUuid: "11111111-1111-1111-1111-111111111111"
    });
  });
});
