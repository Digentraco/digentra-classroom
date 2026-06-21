import { describe, expect, it } from "vitest";
import { validateCreateEnterpriseReportExportInput } from "./enterpriseReportValidation";

describe("enterprise report validation", () => {
  it("accepts canonical report export payloads and normalizes evidence periods", () => {
    expect(
      validateCreateEnterpriseReportExportInput({
        format: "json",
        periodEnd: " 2026-06-30T23:59:59.000Z ",
        periodStart: " 2026-06-01T00:00:00.000Z ",
        reportType: "usage_summary"
      })
    ).toEqual({
      format: "json",
      periodEnd: "2026-06-30T23:59:59.000Z",
      periodStart: "2026-06-01T00:00:00.000Z",
      reportType: "usage_summary"
    });

    expect(
      validateCreateEnterpriseReportExportInput({
        format: "csv",
        reportType: "trust_evidence"
      })
    ).toEqual({
      format: "csv",
      reportType: "trust_evidence"
    });
  });

  it("rejects malformed report export payloads before evidence workflows run", () => {
    const cases: [() => unknown, string][] = [
      [
        () =>
          validateCreateEnterpriseReportExportInput({
            format: "xlsx",
            periodEnd: "2026-06-01T00:00:00.000Z",
            periodStart: "2026-06-30T00:00:00.000Z",
            reportType: "raw_database_dump",
            tenantId: "tenant_escape"
          }),
        "Enterprise report export input is invalid"
      ],
      [
        () =>
          validateCreateEnterpriseReportExportInput({
            format: "json",
            periodStart: "2026-06-01T00:00:00.000Z",
            reportType: "trust_evidence"
          }),
        "Enterprise report periodStart and periodEnd must be provided together."
      ],
      [
        () =>
          validateCreateEnterpriseReportExportInput({
            format: "json",
            periodEnd: "2026-06-30T00:00:00.000Z",
            reportType: "trust_evidence"
          }),
        "Enterprise report periodStart and periodEnd must be provided together."
      ],
      [
        () =>
          validateCreateEnterpriseReportExportInput({
            format: "json",
            periodEnd: "2026-06-01T00:00:00.000Z",
            periodStart: "2026-06-30T00:00:00.000Z",
            reportType: "usage_summary"
          }),
        "Enterprise report periodStart must be before periodEnd."
      ],
      [
        () =>
          validateCreateEnterpriseReportExportInput({
            format: "json",
            periodEnd: "not-a-date",
            periodStart: "2026-06-01T00:00:00.000Z",
            reportType: "usage_summary"
          }),
        "Enterprise report export input is invalid"
      ]
    ];

    for (const [attempt, message] of cases) {
      expect(attempt).toThrow(message);
    }
  });
});
