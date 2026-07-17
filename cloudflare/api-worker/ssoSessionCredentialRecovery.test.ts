import { describe, expect, it, vi } from "vitest";
import { sha256Hex } from "./cryptoPrimitives";
import {
  persistWorkerSsoSessionCredentialRecovery,
  recoverWorkerSsoSessionCredential
} from "./ssoSessionCredentialRecovery";
import { workerSessionTokenHash } from "./sessionPrimitives";

class TestRecoveryError extends Error {
  constructor(
    public readonly status: 409 | 503,
    public readonly code: string
  ) {
    super(code);
  }
}

const tenantUuid = "11111111-1111-1111-1111-111111111111";
const actorUserUuid = "22222222-2222-2222-2222-222222222222";
const sessionId = "session_sso_recovery_001";
const sessionToken = `dst1.eyJhdWQiOiJkaWdlbnRyYS1jbGFzc3Jvb20tYXBpIn0.${"A".repeat(32)}`;
const encryptionKey = "sso-session-recovery-key-that-is-at-least-32-characters";
const proofDigest = `sha256:${"a".repeat(64)}`;

type TestCompletionInput = {
  recovery?: {
    ciphertext: string;
    expiresInSeconds: 300;
    purpose:
      | "invitation_acceptance_code"
      | "invitation_session_token"
      | "sso_session_token";
  };
  responseBody: Record<string, unknown>;
  responseStatus: number;
};

async function requestHash(input: {
  body: unknown;
  operationKey: string;
  requestMethod: string;
  requestPath: string;
}): Promise<string> {
  return `sha256:${await sha256Hex(JSON.stringify(input))}`;
}

function authority(sessionTokenHash: string) {
  return {
    expiresAt: "2024-01-02T00:00:00.000Z",
    sessionId,
    sessionStatus: "active" as const,
    sessionTokenHash,
    tenantExternalKey: "tenant_northview",
    userId: "teacher_001"
  };
}

function baseInput(sessionTokenHash: string) {
  return {
    actorUserUuid,
    client: {
      connect: vi.fn(async () => undefined),
      end: vi.fn(async () => undefined),
      query: vi.fn(async () => ({ rows: [] }))
    },
    createAuthorizationError(status: 409 | 503, code: string) {
      return new TestRecoveryError(status, code);
    },
    credentialCustody: "browser-cookie" as const,
    deviceName: "Chrome on macOS",
    encryptionKey,
    now: new Date("2024-01-01T00:00:00.000Z"),
    session: authority(sessionTokenHash),
    tenantUuid,
    verifiedIdentityProofDigest: proofDigest,
    workerEnterpriseRequestHash: requestHash
  };
}

type ChangedRecoveryInput = {
  credentialCustody?: "browser-cookie" | "native-bearer";
  deviceName?: string;
  encryptionKey?: string;
  tenantUuid?: string;
  verifiedIdentityProofDigest?: string;
};

type ReplayedRecovery = {
  ciphertext: string;
  expiresAt: string;
  purpose: "invitation_session_token" | "sso_session_token";
};

async function expectRecoveryRejectsForChangedInput(changedInput: ChangedRecoveryInput) {
  const sessionTokenHash = await workerSessionTokenHash(sessionToken);
  const completeWorkerIdempotencyKey = vi.fn(
    async (_input: TestCompletionInput) => undefined
  );
  const recordId = "33333333-3333-4333-8333-333333333333";

  await persistWorkerSsoSessionCredentialRecovery({
    ...baseInput(sessionTokenHash),
    claimWorkerIdempotencyKey: vi.fn(async () => ({
      leaseGeneration: "1",
      recordId,
      status: "started" as const
    })),
    completeWorkerIdempotencyKey,
    sessionToken
  });

  const completion = completeWorkerIdempotencyKey.mock.calls[0]![0];
  await expect(
    recoverWorkerSsoSessionCredential({
      ...baseInput(sessionTokenHash),
      ...changedInput,
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId,
        recovery: {
          ciphertext: completion.recovery?.ciphertext ?? "",
          expiresAt: "2024-01-01T00:05:00.000Z",
          purpose: "sso_session_token" as const
        },
        responseBody: completion.responseBody,
        responseStatus: 201,
        status: "replayed" as const
      }))
    })
  ).rejects.toMatchObject({
    code: "sso_session_credential_recovery_invalid",
    status: 409
  });
}

async function expectRecoveryFailsClosed(
  recovery: ReplayedRecovery | undefined,
  responseStatus: number
) {
  const sessionTokenHash = await workerSessionTokenHash(sessionToken);

  await expect(
    recoverWorkerSsoSessionCredential({
      ...baseInput(sessionTokenHash),
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId: "33333333-3333-4333-8333-333333333333",
        ...(recovery ? { recovery } : {}),
        responseBody: {
          result: { sessionId, userId: "teacher_001" },
          success: true
        },
        responseStatus,
        status: "replayed" as const
      }))
    })
  ).rejects.toMatchObject({
    code: "sso_session_credential_recovery_unavailable",
    status: 409
  });
}

describe("SSO session credential recovery", () => {
  it("returns the byte-identical token without exposing it in the safe database response", async () => {
    const sessionTokenHash = await workerSessionTokenHash(sessionToken);
    const completeWorkerIdempotencyKey = vi.fn(
      async (_input: TestCompletionInput) => undefined
    );
    const startedClaim = {
      leaseGeneration: "1",
      recordId: "33333333-3333-4333-8333-333333333333",
      status: "started" as const
    };

    await persistWorkerSsoSessionCredentialRecovery({
      ...baseInput(sessionTokenHash),
      claimWorkerIdempotencyKey: vi.fn(async () => startedClaim),
      completeWorkerIdempotencyKey,
      sessionToken
    });

    const completion = completeWorkerIdempotencyKey.mock.calls[0]?.[0];
    expect(completion).toBeDefined();
    expect(completion?.responseBody).toEqual({
      result: { sessionId, userId: "teacher_001" },
      success: true
    });
    expect(JSON.stringify(completion?.responseBody)).not.toContain(sessionToken);
    expect(completion?.recovery?.ciphertext).not.toContain(sessionToken);
    expect(completion?.recovery?.purpose).toBe("sso_session_token");
    expect(completion?.recovery?.expiresInSeconds).toBe(300);

    const recovered = await recoverWorkerSsoSessionCredential({
      ...baseInput(sessionTokenHash),
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        recordId: startedClaim.recordId,
        recovery: {
          ciphertext: completion?.recovery?.ciphertext ?? "",
          expiresAt: "2024-01-01T00:05:00.000Z",
          purpose: "sso_session_token" as const
        },
        responseBody: completion?.responseBody ?? {},
        responseStatus: 201,
        status: "replayed" as const
      }))
    });

    expect(recovered).toBe(sessionToken);
  });

  it("rejects ciphertext bound to a wrong encryption key", async () => {
    await expectRecoveryRejectsForChangedInput({
      encryptionKey: `${encryptionKey}-wrong`
    });
  });

  it("rejects ciphertext bound to a wrong tenant", async () => {
    await expectRecoveryRejectsForChangedInput({
      tenantUuid: "44444444-4444-4444-8444-444444444444"
    });
  });

  it("rejects ciphertext bound to a wrong proof digest", async () => {
    await expectRecoveryRejectsForChangedInput({
      verifiedIdentityProofDigest: `sha256:${"b".repeat(64)}`
    });
  });

  it("rejects ciphertext bound to the wrong credential custody", async () => {
    await expectRecoveryRejectsForChangedInput({ credentialCustody: "native-bearer" });
  });

  it("rejects ciphertext bound to a wrong device", async () => {
    await expectRecoveryRejectsForChangedInput({ deviceName: "iPhone" });
  });

  it("fails closed when recovery is missing", async () => {
    await expectRecoveryFailsClosed(undefined, 201);
  });

  it("fails closed for an unexpected recovery purpose", async () => {
    await expectRecoveryFailsClosed(
      {
        ciphertext: "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA",
        expiresAt: "2024-01-01T00:05:00.000Z",
        purpose: "invitation_session_token"
      },
      201
    );
  });

  it("fails closed for an unexpected replay response status", async () => {
    await expectRecoveryFailsClosed(
      {
        ciphertext: "v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA",
        expiresAt: "2024-01-01T00:05:00.000Z",
        purpose: "sso_session_token"
      },
      200
    );
  });

  it("rejects a decrypted token whose hash is not the immutable session authority", async () => {
    const persistedHash = await workerSessionTokenHash(sessionToken);
    const completeWorkerIdempotencyKey = vi.fn(
      async (_input: TestCompletionInput) => undefined
    );
    const recordId = "33333333-3333-4333-8333-333333333333";

    await persistWorkerSsoSessionCredentialRecovery({
      ...baseInput(persistedHash),
      claimWorkerIdempotencyKey: vi.fn(async () => ({
        leaseGeneration: "1",
        recordId,
        status: "started" as const
      })),
      completeWorkerIdempotencyKey,
      sessionToken
    });

    const completion = completeWorkerIdempotencyKey.mock.calls[0]![0];
    await expect(
      recoverWorkerSsoSessionCredential({
        ...baseInput(`sha256:${"f".repeat(64)}`),
        claimWorkerIdempotencyKey: vi.fn(async () => ({
          recordId,
          recovery: {
            ciphertext: completion.recovery?.ciphertext ?? "",
            expiresAt: "2024-01-01T00:05:00.000Z",
            purpose: "sso_session_token" as const
          },
          responseBody: completion.responseBody,
          responseStatus: 201,
          status: "replayed" as const
        }))
      })
    ).rejects.toMatchObject({
      code: "sso_session_credential_recovery_authority_mismatch",
      status: 409
    });
  });

  it("rejects a replayed claim while persisting a newly issued session token", async () => {
    const sessionTokenHash = await workerSessionTokenHash(sessionToken);

    await expect(
      persistWorkerSsoSessionCredentialRecovery({
        ...baseInput(sessionTokenHash),
        claimWorkerIdempotencyKey: vi.fn(async () => ({
          recordId: "33333333-3333-4333-8333-333333333333",
          responseBody: {},
          responseStatus: 201,
          status: "replayed" as const
        })),
        completeWorkerIdempotencyKey: vi.fn(async () => undefined),
        sessionToken
      })
    ).rejects.toMatchObject({
      code: "sso_session_credential_recovery_conflict",
      status: 409
    });
  });
});
