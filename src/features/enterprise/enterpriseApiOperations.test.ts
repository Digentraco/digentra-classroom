import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEnterpriseDataExport,
  createEnterpriseReportExport,
  reviewEnterpriseTenantHealth
} from "./enterpriseApiOperations";
import { resetLocalEnterpriseState } from "./enterpriseApiLocalState";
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
  ENTERPRISE_ACTOR_ID: "user_admin"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders,
  enterpriseIdempotencyKey: mocks.enterpriseIdempotencyKey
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

  it("sends Idempotency-Key for report exports", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await createEnterpriseReportExport({
      format: "json",
      reportType: "usage_summary"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/reports/exports",
      expect.objectContaining({
        body: JSON.stringify({
          format: "json",
          reportType: "usage_summary"
        }),
        headers: {
          "Idempotency-Key": "report-export:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for data exports", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await createEnterpriseDataExport({
      format: "csv",
      scope: "students",
      studentId: "student_unit"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/data-governance/exports",
      expect.objectContaining({
        body: JSON.stringify({
          format: "csv",
          scope: "students",
          studentId: "student_unit"
        }),
        headers: {
          "Idempotency-Key": "data-export:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });
});
