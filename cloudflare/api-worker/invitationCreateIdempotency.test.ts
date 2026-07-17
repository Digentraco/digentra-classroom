import { describe, expect, it, vi } from "vitest";
import type { EnterpriseInvitation } from "../../src/features/enterprise/types";
import type {
  WorkerIdempotencyClaim,
  WorkerIdempotencyClaimInput,
  WorkerIdempotencyRecovery
} from "./idempotency";
import { decryptWorkerSecret } from "./secretPrimitives";
import {
  runWorkerInvitationCreateIdempotency,
  type WorkerInvitationCreateIdempotencyCompletionInput
} from "./invitationCreateIdempotency";

const now = new Date("2026-07-14T08:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const actorUserUuid = "22222222-2222-2222-2222-222222222222";
const acceptanceCode = "00112233445566778899AABBCCDDEEFF";
const encryptionKey = "k".repeat(48);
const requestHash = "a".repeat(64);
const invitation: EnterpriseInvitation = {
  createdAt: now.toISOString(),
  email: "teacher@northview.edu",
  expiresAt: "2026-07-21T08:00:00.000Z",
  id: "invitation_001",
  invitedById: "user_001",
  invitedByName: "Northview Admin",
  roles: ["teacher"],
  status: "pending",
  tenantId: "tenant_northview",
  tokenPreview: `sha256:${"b".repeat(64)}`
};

function request() {
  return new Request("https://api.digentra.example/api/enterprise/invitations", {
    headers: { "Idempotency-Key": "invitation-create:unit:001" },
    method: "POST"
  });
}

function createHarness() {
  const claimWorkerIdempotencyKey = vi.fn<
    (input: WorkerIdempotencyClaimInput) => Promise<WorkerIdempotencyClaim>
  >(async () => ({
      leaseGeneration: "1",
      recordId: "00000000-0000-4000-8000-000000000001",
      status: "started" as const
    }));
  const completeWorkerIdempotencyKey = vi.fn<
    (input: WorkerInvitationCreateIdempotencyCompletionInput) => Promise<void>
  >(async () => undefined);
  const assertReplayInvitationAuthority = vi.fn(async () => undefined);
  const createInvitation = vi.fn(async () => ({ acceptanceCode, invitation }));

  return {
    assertReplayInvitationAuthority,
    claimWorkerIdempotencyKey,
    completeWorkerIdempotencyKey,
    createInvitation,
    input: {
      actorExternalKey: "user_001",
      actorUserUuid,
      assertReplayInvitationAuthority,
      claimWorkerIdempotencyKey,
      client: {} as never,
      completeWorkerIdempotencyKey,
      createAuthorizationError(status: 409 | 503, code: string) {
        return Object.assign(new Error(code), { code, status });
      },
      createInvitation,
      encryptionKey,
      now,
      request: request(),
      requestBody: {
        email: invitation.email,
        expiresInDays: 7,
        roles: invitation.roles
      },
      tenantExternalKey: invitation.tenantId,
      tenantUuid,
      workerEnterpriseRequestHash: vi.fn(async () => requestHash),
      workerIdempotencyKeyFromRequest: vi.fn(() => "invitation-create:unit:001")
    }
  };
}

function firstCompletion(
  mock: ReturnType<typeof createHarness>["completeWorkerIdempotencyKey"]
): WorkerInvitationCreateIdempotencyCompletionInput {
  const completion = mock.mock.calls[0]?.[0];

  if (!completion) {
    throw new Error("expected invitation idempotency completion");
  }

  return completion;
}

function completionRecovery(
  completion: WorkerInvitationCreateIdempotencyCompletionInput
) {
  if (!completion.recovery) {
    throw new Error("expected invitation credential recovery envelope");
  }

  return completion.recovery;
}

function persistedRecovery(
  completion: WorkerInvitationCreateIdempotencyCompletionInput
): WorkerIdempotencyRecovery {
  const recovery = completionRecovery(completion);

  return {
    ciphertext: recovery.ciphertext,
    expiresAt: "2026-07-14T08:05:00.000Z",
    purpose: recovery.purpose
  };
}

describe("Worker invitation create idempotency", () => {
  it("atomically stores only a safe response plus an encrypted short-lived recovery envelope", async () => {
    const harness = createHarness();
    const result = await runWorkerInvitationCreateIdempotency(harness.input);

    expect(result).toEqual({
      replayed: false,
      responseBody: {
        result: {
          acceptanceCode,
          invitation: expect.not.objectContaining({ tokenPreview: expect.anything() })
        },
        success: true
      },
      responseStatus: 201
    });
    expect(harness.completeWorkerIdempotencyKey).toHaveBeenCalledTimes(1);
    const completion = firstCompletion(harness.completeWorkerIdempotencyKey);
    const recovery = completionRecovery(completion);

    expect(completion.responseBody).toEqual({
      result: {
        invitation: expect.not.objectContaining({ tokenPreview: expect.anything() })
      },
      success: true
    });
    expect(JSON.stringify(completion.responseBody)).not.toContain(acceptanceCode);
    expect(recovery).toMatchObject({
      expiresInSeconds: 300,
      purpose: "invitation_acceptance_code"
    });
    expect(recovery.ciphertext).not.toContain(acceptanceCode);
  });

  it("replays the same invitation and code without repeating the mutation", async () => {
    const first = createHarness();
    const created = await runWorkerInvitationCreateIdempotency(first.input);
    const completion = firstCompletion(first.completeWorkerIdempotencyKey);
    const recovery = persistedRecovery(completion);
    const replay = createHarness();
    replay.claimWorkerIdempotencyKey.mockResolvedValueOnce({
      recordId: "00000000-0000-4000-8000-000000000001",
      recovery,
      responseBody: completion.responseBody,
      responseStatus: 201,
      status: "replayed"
    });

    const replayed = await runWorkerInvitationCreateIdempotency(replay.input);

    expect(replayed).toEqual({ ...created, replayed: true });
    expect(replay.createInvitation).not.toHaveBeenCalled();
    expect(replay.completeWorkerIdempotencyKey).not.toHaveBeenCalled();
    expect(replay.assertReplayInvitationAuthority).toHaveBeenCalledWith({
      acceptanceCode,
      invitation: expect.objectContaining({ id: invitation.id, tenantId: invitation.tenantId })
    });
  });

  it("rejects a replay body that no longer represents a pending invitation", async () => {
    const first = createHarness();
    await runWorkerInvitationCreateIdempotency(first.input);
    const completion = firstCompletion(first.completeWorkerIdempotencyKey);
    const replay = createHarness();
    replay.claimWorkerIdempotencyKey.mockResolvedValueOnce({
      recordId: completion.recordId,
      recovery: persistedRecovery(completion),
      responseBody: {
        ...completion.responseBody,
        result: {
          invitation: {
            ...((completion.responseBody.result as { invitation: EnterpriseInvitation })
              .invitation),
            status: "accepted"
          }
        }
      },
      responseStatus: 201,
      status: "replayed"
    });

    await expect(
      runWorkerInvitationCreateIdempotency(replay.input)
    ).rejects.toMatchObject({
      code: "invitation_idempotency_replay_invalid",
      status: 409
    });
    expect(replay.assertReplayInvitationAuthority).not.toHaveBeenCalled();
  });

  it("fails closed when recovery is absent, tampered, or rebound to another actor", async () => {
    const first = createHarness();
    await runWorkerInvitationCreateIdempotency(first.input);
    const completion = firstCompletion(first.completeWorkerIdempotencyKey);
    const recovery = persistedRecovery(completion);

    for (const claim of [
      {
        recordId: "00000000-0000-4000-8000-000000000001",
        responseBody: completion.responseBody,
        responseStatus: 201,
        status: "replayed" as const
      },
      {
        recordId: "00000000-0000-4000-8000-000000000001",
        recovery: {
          ...recovery,
          ciphertext: recovery.ciphertext.replace(/.$/u, (last) => last === "A" ? "B" : "A")
        },
        responseBody: completion.responseBody,
        responseStatus: 201,
        status: "replayed" as const
      }
    ]) {
      const replay = createHarness();
      replay.claimWorkerIdempotencyKey.mockResolvedValueOnce(claim as never);

      await expect(
        runWorkerInvitationCreateIdempotency(replay.input)
      ).rejects.toMatchObject({ code: "invitation_credential_recovery_invalid", status: 409 });
    }

    const rebound = createHarness();
    rebound.claimWorkerIdempotencyKey.mockResolvedValueOnce({
      recordId: "00000000-0000-4000-8000-000000000001",
      recovery,
      responseBody: completion.responseBody,
      responseStatus: 201,
      status: "replayed"
    });
    rebound.input.actorExternalKey = "user_002";

    await expect(
      runWorkerInvitationCreateIdempotency(rebound.input)
    ).rejects.toMatchObject({ code: "invitation_credential_recovery_invalid", status: 409 });
  });

  it("produces a Worker-compatible envelope bound to the canonical context", async () => {
    const harness = createHarness();
    await runWorkerInvitationCreateIdempotency(harness.input);
    const completion = firstCompletion(harness.completeWorkerIdempotencyKey);
    const recovery = completionRecovery(completion);
    const context = {
      actorExternalKey: harness.input.actorExternalKey,
      idempotencyKey: "invitation-create:unit:001",
      operationKey: "enterprise.invitations.create",
      recordId: "00000000-0000-4000-8000-000000000001",
      requestHash,
      requestMethod: "POST",
      requestPath: "/api/enterprise/invitations",
      tenantExternalKey: invitation.tenantId
    };

    await expect(
      decryptWorkerSecret({
        additionalData: JSON.stringify(context),
        encryptedSecret: recovery.ciphertext,
        encryptionKey
      })
    ).resolves.toBe(acceptanceCode);
  });
});
