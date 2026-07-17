import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptEnterpriseInvitation,
  createEnterpriseInvitation
} from "./enterpriseApiAuth";
import {
  configureEnterpriseInvitationRetrySecureStorageForTests,
  type EnterpriseInvitationRetrySecureStorage
} from "./enterpriseInvitationRetryLeaseStorage";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AcceptEnterpriseInvitationInput,
  CreateEnterpriseInvitationInput
} from "./types";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  })),
  enterpriseIdempotencyKey: vi.fn((scope: string) => `${scope}:unit`)
}));
const retryLeaseValues = new Map<string, string>();
const retrySecureStorage: EnterpriseInvitationRetrySecureStorage = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "device-only",
  deleteItemAsync: vi.fn(async (key) => {
    retryLeaseValues.delete(key);
  }),
  getItemAsync: vi.fn(async (key) => retryLeaseValues.get(key) ?? null),
  isAvailableAsync: vi.fn(async () => true),
  setItemAsync: vi.fn(async (key, value) => {
    retryLeaseValues.set(key, value);
  })
};

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example",
  ENTERPRISE_ACTOR_ID: "user_001",
  ENTERPRISE_SESSION_KEYCHAIN_SERVICE: "digentra.enterprise.session.development.v1"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  configureEnterpriseSessionBootstrap: vi.fn(),
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders,
  enterpriseIdempotencyKey: mocks.enterpriseIdempotencyKey,
  persistRuntimeEnterpriseSessionId: vi.fn(),
  persistRuntimeEnterpriseSessionToken: vi.fn()
}));

describe("enterprise auth API side-effect mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    retryLeaseValues.clear();
    configureEnterpriseInvitationRetrySecureStorageForTests(retrySecureStorage);
    mocks.enterpriseIdempotencyKey.mockReset();
    mocks.enterpriseIdempotencyKey.mockImplementation((scope: string) => `${scope}:unit`);
  });

  it("sends Idempotency-Key for invitation creation", async () => {
    const { tokenPreview: _tokenPreview, ...invitation } =
      enterpriseSnapshot.invitations[0]!;
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        result: {
          acceptanceCode: "00112233445566778899AABBCCDDEEFF",
          invitation
        },
        success: true
      })
    );

    await expect(createEnterpriseInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    })).resolves.toEqual({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      invitation
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/invitations",
      expect.objectContaining({
        body: JSON.stringify({
          email: "teacher@school.example",
          expiresInDays: 7,
          roles: ["teacher"]
        }),
        headers: {
          "Idempotency-Key": "invitation-create:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("reuses the same Idempotency-Key when an invitation outcome is unknown", async () => {
    const { tokenPreview: _tokenPreview, ...invitation } =
      enterpriseSnapshot.invitations[0]!;
    const input: CreateEnterpriseInvitationInput = {
      email: "retry-custody@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    };
    const retriedInvitation = {
      ...invitation,
      email: input.email,
      id: "invitation_retry_custody"
    };
    mocks.enterpriseIdempotencyKey
      .mockReturnValueOnce("invitation-create:retry:1")
      .mockReturnValueOnce("invitation-create:retry:2");
    mocks.enterpriseFetch
      .mockRejectedValueOnce(new TypeError("network outcome unknown"))
      .mockResolvedValueOnce(Response.json({
        result: {
          acceptanceCode: "00112233445566778899AABBCCDDEEFF",
          invitation: retriedInvitation
        },
        success: true
      }));

    await expect(createEnterpriseInvitation(input)).rejects.toThrow(
      "network outcome unknown"
    );
    await expect(createEnterpriseInvitation(input)).resolves.toEqual({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      invitation: retriedInvitation
    });

    expect(mocks.enterpriseIdempotencyKey).toHaveBeenCalledTimes(1);
    expect(mocks.enterpriseFetch).toHaveBeenCalledTimes(2);
    for (const [, init] of mocks.enterpriseFetch.mock.calls) {
      expect(init).toEqual(expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "invitation-create:retry:1"
        })
      }));
    }
  });

  it("sends a client-owned Idempotency-Key for invitation acceptance", async () => {
    const input: AcceptEnterpriseInvitationInput = {
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      deviceName: "Managed MacBook Pro",
      invitationId: "invitation_accept_001"
    };
    const auth = {
      session: enterpriseSnapshot.sessions[0]!,
      sessionToken: "dst1.accept-session-token",
      snapshot: enterpriseSnapshot
    };
    mocks.enterpriseFetch.mockResolvedValueOnce(Response.json({ auth, success: true }));

    await expect(acceptEnterpriseInvitation(input)).resolves.toMatchObject({
      session: { id: auth.session.id },
      sessionToken: auth.sessionToken
    });
    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/auth/accept-invitation",
      expect.objectContaining({
        body: JSON.stringify(input),
        headers: {
          "Idempotency-Key": "invitation-accept:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("reuses the invitation acceptance key after a lost response", async () => {
    const input: AcceptEnterpriseInvitationInput = {
      acceptanceCode: "FFEEDDCCBBAA99887766554433221100",
      deviceName: "Managed MacBook Pro",
      invitationId: "invitation_accept_retry"
    };
    const auth = {
      session: enterpriseSnapshot.sessions[0]!,
      sessionToken: "dst1.accept-session-token",
      snapshot: enterpriseSnapshot
    };
    mocks.enterpriseIdempotencyKey
      .mockReturnValueOnce("invitation-accept:retry:1")
      .mockReturnValueOnce("invitation-accept:retry:2");
    mocks.enterpriseFetch
      .mockRejectedValueOnce(new TypeError("network outcome unknown"))
      .mockResolvedValueOnce(Response.json({ auth, success: true }));

    await expect(acceptEnterpriseInvitation(input)).rejects.toThrow("network outcome unknown");
    await expect(acceptEnterpriseInvitation(input)).resolves.toMatchObject({
      session: { id: auth.session.id },
      sessionToken: auth.sessionToken
    });

    expect(mocks.enterpriseIdempotencyKey).toHaveBeenCalledTimes(1);
    for (const [, init] of mocks.enterpriseFetch.mock.calls) {
      expect(init).toEqual(expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "invitation-accept:retry:1"
        })
      }));
    }
  });

  it.each([
    {
      result: {
        acceptanceCode: "00112233445566778899AABBCCDDEEFF",
        invitation: enterpriseSnapshot.invitations[0]
      },
      success: true
    },
    {
      result: {
        acceptanceCode: "invalid",
        invitation: (() => {
          const { tokenPreview: _tokenPreview, ...invitation } =
            enterpriseSnapshot.invitations[0]!;
          return invitation;
        })()
      },
      snapshot: enterpriseSnapshot,
      success: true
    }
  ])("fails closed on an invalid invitation creation response", async (payload) => {
    mocks.enterpriseFetch.mockResolvedValueOnce(Response.json(payload));

    await expect(createEnterpriseInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    })).rejects.toMatchObject({
      code: "invalid_response",
      status: 502
    });
  });
});
