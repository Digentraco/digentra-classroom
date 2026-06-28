import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewEnterpriseTenantHealth } from "./enterpriseApiOperations";
import { resetLocalEnterpriseState } from "./enterpriseApiLocalState";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  }))
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example",
  ENTERPRISE_ACTOR_ID: "user_admin"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders
}));

describe("enterprise operations API mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalEnterpriseState(enterpriseSnapshot);
  });

  it("hydrates snapshot-less Worker tenant health review responses", async () => {
    const nextSnapshot = structuredClone(enterpriseSnapshot);
    nextSnapshot.tenantHealth = {
      ...nextSnapshot.tenantHealth,
      reviewedAt: "2026-06-25T11:35:00.000Z",
      reviewedByName: "Northview Admin",
      status: "at_risk"
    };

    mocks.enterpriseFetch
      .mockResolvedValueOnce(
        Response.json({
          result: {
            tenantHealth: nextSnapshot.tenantHealth
          },
          success: true
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          snapshot: nextSnapshot,
          success: true
        })
      );

    const result = await reviewEnterpriseTenantHealth();

    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      1,
      "https://api.digentra.example/api/enterprise/customer-success/health-review",
      {
        headers: {
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      }
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      2,
      "https://api.digentra.example/api/enterprise/snapshot",
      {
        headers: {
          "x-digentra-test": "enterprise"
        }
      }
    );
    expect(result.tenantHealth).toMatchObject({
      reviewedAt: "2026-06-25T11:35:00.000Z",
      reviewedByName: "Northview Admin",
      status: "at_risk"
    });
  });
});
