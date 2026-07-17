import { describe, expect, it, vi } from "vitest";
import type { PoolClient } from "pg";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  CreateEnterpriseInvitationInput,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { invitationAcceptanceCodeHash } from "./enterpriseInvitationCode";
import type { EnterpriseActor } from "./enterpriseActor";
import type {
  EnterpriseIdempotencyRecovery,
  EnterpriseIdempotencyRecoveryWrite
} from "./enterpriseApiIdempotency";
import {
  decryptEnterpriseInvitationAcceptanceCode
} from "./enterpriseInvitationCredentialRecovery";
import {
  runEnterpriseInvitationCreateIdempotency,
  type EnterpriseInvitationCreateIdempotencyInput,
  type InvitationCreateRepository
} from "./enterpriseInvitationCreateIdempotency";

const actor: EnterpriseActor = {
  id: "user_001",
  name: "Northview Admin",
  organizationUnitId: "ou_001",
  roles: ["owner" as const],
  tenantId: "tenant_northview"
};
const requestBody: CreateEnterpriseInvitationInput = {
  email: "teacher.new@northview.edu",
  expiresInDays: 7,
  roles: ["teacher"]
};
const idempotencyKey = "invitation-create:unit:001";
const requestHash = "a".repeat(64);
const recordId = "00000000-0000-4000-8000-000000000001";
const encryptionKey = "k".repeat(48);

function request() {
  return {
    header(name: string) {
      return name.toLowerCase() === "idempotency-key" ? idempotencyKey : undefined;
    }
  };
}

function createdSnapshot(code: string): EnterpriseSnapshot {
  return {
    ...structuredClone(enterpriseSnapshot),
    invitations: [
      {
        createdAt: "2026-07-14T08:00:00.000Z",
        email: requestBody.email,
        expiresAt: "2026-07-21T08:00:00.000Z",
        id: "invitation_001",
        invitedById: actor.id,
        invitedByName: actor.name,
        roles: requestBody.roles,
        status: "pending",
        tenantId: actor.tenantId,
        tokenPreview: code
      },
      ...structuredClone(enterpriseSnapshot.invitations)
    ]
  };
}

function createHarness() {
  const authorizeCreateInTransaction = vi.fn(async () => undefined);
  const authorizeCreateReplay = vi.fn(async () => undefined);
  const claimEnterpriseIdempotencyKey = vi.fn<
    EnterpriseInvitationCreateIdempotencyInput["claimEnterpriseIdempotencyKey"]
  >(async () => ({
      leaseGeneration: "1",
      recordId,
      status: "started" as const
    }));
  const completeEnterpriseIdempotencyKeyInTransaction = vi.fn<
    EnterpriseInvitationCreateIdempotencyInput["completeEnterpriseIdempotencyKeyInTransaction"]
  >(async () => undefined);
  const failEnterpriseIdempotencyKey = vi.fn<
    EnterpriseInvitationCreateIdempotencyInput["failEnterpriseIdempotencyKey"]
  >(async () => undefined);
  const loadReplaySnapshot = vi.fn(async () => structuredClone(enterpriseSnapshot));
  const createInvitation = vi.fn<InvitationCreateRepository>(async (
    _input: CreateEnterpriseInvitationInput,
    _actor: EnterpriseActor,
    _snapshot: EnterpriseSnapshot,
    options?: {
      afterPersist?: (input: {
        client: PoolClient;
        snapshot: EnterpriseSnapshot;
        tenantId: string;
      }) => Promise<void>;
      beforePersist?: (input: {
        client: PoolClient;
        tenantId: string;
      }) => Promise<void>;
      codeFactory?: () => string;
    }
  ) => {
    const code = options?.codeFactory?.() ?? "missing-code";
    const snapshot = createdSnapshot(code);
    await options?.beforePersist?.({
      client: {} as PoolClient,
      tenantId: "11111111-1111-1111-1111-111111111111"
    });
    await options?.afterPersist?.({
      client: {} as PoolClient,
      snapshot,
      tenantId: "11111111-1111-1111-1111-111111111111"
    });
    return snapshot;
  });

  return {
    authorizeCreateInTransaction,
    authorizeCreateReplay,
    claimEnterpriseIdempotencyKey,
    completeEnterpriseIdempotencyKeyInTransaction,
    createInvitation,
    failEnterpriseIdempotencyKey,
    loadReplaySnapshot,
    input: {
      actor,
      authorizeCreateInTransaction,
      authorizeCreateReplay,
      baseSnapshot: structuredClone(enterpriseSnapshot),
      claimEnterpriseIdempotencyKey,
      completeEnterpriseIdempotencyKeyInTransaction,
      createInvitation,
      encryptionKey,
      enterpriseIdempotencyRequestHash: vi.fn(() => requestHash),
      failEnterpriseIdempotencyKey,
      generateAcceptanceCode: vi.fn(() => "00112233445566778899AABBCCDDEEFF"),
      idempotencyKeyFromRequest: vi.fn(() => idempotencyKey),
      loadReplaySnapshot,
      now: new Date("2026-07-14T08:00:00.000Z"),
      request: request(),
      requestBody,
      usePostgres: true
    }
  };
}

function persistedRecovery(
  recovery: EnterpriseIdempotencyRecoveryWrite
): EnterpriseIdempotencyRecovery {
  return {
    ciphertext: recovery.ciphertext,
    expiresAt: "2026-07-14T08:05:00.000Z",
    purpose: recovery.purpose
  };
}

describe("enterprise invitation create idempotency", () => {
  it("completes encrypted recovery in the same transaction as invitation persistence", async () => {
    const harness = createHarness();
    const result = await runEnterpriseInvitationCreateIdempotency(harness.input);
    const completion = harness.completeEnterpriseIdempotencyKeyInTransaction.mock.calls[0]?.[1];

    expect(result.responseBody.result.acceptanceCode).toBe(
      "00112233445566778899AABBCCDDEEFF"
    );
    expect(result.responseBody.result.invitation).not.toHaveProperty("tokenPreview");
    expect(completion?.responseBody).not.toHaveProperty("result.acceptanceCode");
    expect(JSON.stringify(completion?.responseBody)).not.toContain(
      "00112233445566778899AABBCCDDEEFF"
    );
    expect(completion?.recovery).toMatchObject({
      expiresInSeconds: 300,
      purpose: "invitation_acceptance_code"
    });
    expect(harness.failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(harness.authorizeCreateInTransaction).toHaveBeenCalledWith({
      actor,
      client: expect.anything(),
      tenantId: "11111111-1111-1111-1111-111111111111"
    });

    const decrypted = decryptEnterpriseInvitationAcceptanceCode({
      context: {
        actorExternalKey: actor.id,
        idempotencyKey,
        operationKey: "enterprise.invitations.create",
        recordId,
        requestHash,
        requestMethod: "POST",
        requestPath: "/api/enterprise/invitations",
        tenantExternalKey: actor.tenantId
      },
      encryptedAcceptanceCode: completion!.recovery!.ciphertext,
      encryptionKey
    });
    expect(decrypted).toBe("00112233445566778899AABBCCDDEEFF");
  });

  it("replays the exact public invitation and recovered code without creating again", async () => {
    const first = createHarness();
    const created = await runEnterpriseInvitationCreateIdempotency(first.input);
    const completion = first.completeEnterpriseIdempotencyKeyInTransaction.mock.calls[0]?.[1];

    if (!completion?.recovery) {
      throw new Error("expected invitation recovery completion");
    }

    const replaySnapshot = createdSnapshot(
      invitationAcceptanceCodeHash(created.responseBody.result.acceptanceCode)
    );
    const replay = createHarness();
    replay.input.baseSnapshot = structuredClone(enterpriseSnapshot);
    replay.loadReplaySnapshot.mockResolvedValueOnce(replaySnapshot);
    replay.claimEnterpriseIdempotencyKey.mockResolvedValueOnce({
      recordId,
      recovery: persistedRecovery(completion.recovery),
      responseBody: completion.responseBody,
      responseStatus: 201,
      status: "replayed"
    });

    await expect(runEnterpriseInvitationCreateIdempotency(replay.input)).resolves.toEqual({
      ...created,
      replayed: true
    });
    expect(replay.createInvitation).not.toHaveBeenCalled();
    expect(replay.completeEnterpriseIdempotencyKeyInTransaction).not.toHaveBeenCalled();
    expect(replay.authorizeCreateReplay).toHaveBeenCalledWith({ actor });
    expect(replay.loadReplaySnapshot).toHaveBeenCalledTimes(1);
    expect(
      replay.claimEnterpriseIdempotencyKey.mock.invocationCallOrder[0]
    ).toBeLessThan(replay.loadReplaySnapshot.mock.invocationCallOrder[0]!);
  });

  it("refuses to disclose a recovered code after the authoritative invitation leaves pending state", async () => {
    const first = createHarness();
    const created = await runEnterpriseInvitationCreateIdempotency(first.input);
    const completion = first.completeEnterpriseIdempotencyKeyInTransaction.mock.calls[0]?.[1];

    if (!completion?.recovery) {
      throw new Error("expected invitation recovery completion");
    }

    const replaySnapshot = createdSnapshot(
      invitationAcceptanceCodeHash(created.responseBody.result.acceptanceCode)
    );
    replaySnapshot.invitations[0] = {
      ...replaySnapshot.invitations[0]!,
      acceptedAt: "2026-07-14T08:01:00.000Z",
      acceptedByUserId: "teacher_accepted",
      status: "accepted"
    };
    const replay = createHarness();
    replay.loadReplaySnapshot.mockResolvedValueOnce(replaySnapshot);
    replay.claimEnterpriseIdempotencyKey.mockResolvedValueOnce({
      recordId,
      recovery: persistedRecovery(completion.recovery),
      responseBody: completion.responseBody,
      responseStatus: 201,
      status: "replayed"
    });

    await expect(
      runEnterpriseInvitationCreateIdempotency(replay.input)
    ).rejects.toThrow("Invitation credential recovery authority does not match.");
    expect(replay.createInvitation).not.toHaveBeenCalled();
    expect(replay.loadReplaySnapshot).toHaveBeenCalledTimes(1);
  });

  it("marks only a started claim failed when atomic completion is skipped", async () => {
    const harness = createHarness();
    harness.createInvitation.mockImplementationOnce(async (_input, _actor, _snapshot, options) =>
      createdSnapshot(options?.codeFactory?.() ?? "missing-code")
    );

    await expect(
      runEnterpriseInvitationCreateIdempotency(harness.input)
    ).rejects.toThrow("Invitation idempotency completion did not commit atomically.");
    expect(harness.failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(Error),
      leaseGeneration: "1",
      recordId,
      tenantExternalKey: actor.tenantId
    });
  });

  it("refuses atomic completion when transaction authorization was not revalidated", async () => {
    const harness = createHarness();
    harness.createInvitation.mockImplementationOnce(async (_input, _actor, _snapshot, options) => {
      const snapshot = createdSnapshot(options?.codeFactory?.() ?? "missing-code");
      await options?.afterPersist?.({
        client: {} as PoolClient,
        snapshot,
        tenantId: "11111111-1111-1111-1111-111111111111"
      });
      return snapshot;
    });

    await expect(
      runEnterpriseInvitationCreateIdempotency(harness.input)
    ).rejects.toThrow("Invitation creation transaction authorization was not revalidated.");
    expect(harness.completeEnterpriseIdempotencyKeyInTransaction).not.toHaveBeenCalled();
    expect(harness.failEnterpriseIdempotencyKey).toHaveBeenCalledTimes(1);
  });

  it("does not require PostgreSQL recovery storage in local mode but still returns an ephemeral code", async () => {
    const harness = createHarness();
    harness.input.usePostgres = false;

    const result = await runEnterpriseInvitationCreateIdempotency(harness.input);

    expect(result.replayed).toBe(false);
    expect(result.responseBody.result.acceptanceCode).toBe(
      "00112233445566778899AABBCCDDEEFF"
    );
    expect(harness.claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(harness.completeEnterpriseIdempotencyKeyInTransaction).not.toHaveBeenCalled();
  });
});
