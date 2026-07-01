import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEnterpriseInvitation } from "./enterpriseApiAuth";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  })),
  enterpriseIdempotencyKey: vi.fn((scope: string) => `${scope}:unit`)
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example",
  ENTERPRISE_ACTOR_ID: "user_001"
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
  });

  it("sends Idempotency-Key for invitation creation", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await createEnterpriseInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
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
});
