import { describe, expect, it, vi } from "vitest";
import {
  reportExportCreateInputFromRequest,
  type EnterpriseReportFormat,
  type EnterpriseReportType
} from "./reportExportCreatePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const now = new Date("2026-07-11T12:00:00.000Z");

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: "json",
    reportType: "usage_summary",
    ...overrides
  };
}

function requestFor(
  body: unknown,
  options: {
    contentLength?: string;
    contentType?: string | null;
    rawBody?: string;
  } = {}
): Request {
  const headers = new Headers();
  if (options.contentLength !== undefined) headers.set("Content-Length", options.contentLength);
  if (options.contentType !== null) {
    headers.set("Content-Type", options.contentType ?? "application/json; charset=utf-8");
  }
  const request = new Request("https://api.digentra.example/api/enterprise/reports/exports", {
    body: options.rawBody ?? JSON.stringify(body),
    headers,
    method: "POST"
  });
  if (options.contentType === null) request.headers.delete("Content-Type");
  return request;
}

describe("reportExportCreatePrimitives", () => {
  it("accepts every report type and format without a period", async () => {
    const reportTypes: EnterpriseReportType[] = [
      "usage_summary",
      "audit_activity",
      "capacity_planning",
      "launch_operations",
      "access_review_evidence",
      "launch_evidence",
      "renewal_evidence",
      "trust_evidence",
      "procurement_readiness",
      "enterprise_evidence_bundle"
    ];
    const formats: EnterpriseReportFormat[] = ["json", "csv"];

    for (const reportType of reportTypes) {
      await expect(reportExportCreateInputFromRequest(requestFor({ format: "json", reportType }), now))
        .resolves.toEqual({ format: "json", reportType });
    }
    for (const format of formats) {
      await expect(reportExportCreateInputFromRequest(requestFor({ format, reportType: "usage_summary" }), now))
        .resolves.toEqual({ format, reportType: "usage_summary" });
    }
  });

  it("normalizes paired periods and preserves optional and input semantics", async () => {
    const body = validBody({
      periodEnd: " 2026-07-02T10:30:00+02:00 ",
      periodStart: " 2026-07-01T10:30:00+02:00 "
    });
    const before = structuredClone(body);
    const nowBefore = now.getTime();
    const request = requestFor(body);
    const text = vi.spyOn(request, "text");

    await expect(reportExportCreateInputFromRequest(request, now)).resolves.toEqual({
      format: "json",
      periodEnd: "2026-07-02T08:30:00.000Z",
      periodStart: "2026-07-01T08:30:00.000Z",
      reportType: "usage_summary"
    });
    for (const optionalBody of [
      validBody(),
      validBody({ periodEnd: null, periodStart: null }),
      validBody({ periodEnd: "", periodStart: "" }),
      validBody({ periodEnd: "", periodStart: null })
    ]) {
      await expect(reportExportCreateInputFromRequest(requestFor(optionalBody), now)).resolves.toEqual({
        format: "json",
        reportType: "usage_summary"
      });
    }
    expect(body).toEqual(before);
    expect(now.getTime()).toBe(nowBefore);
    expect(text).toHaveBeenCalledOnce();
  });

  it("enforces declared and actual 2048 character ceilings with exact error identity", async () => {
    const declared = reportExportCreateInputFromRequest(requestFor(validBody(), {
      contentLength: "2049"
    }), now);
    const exactBody = JSON.stringify(validBody());
    const actual = reportExportCreateInputFromRequest(requestFor({}, {
      rawBody: exactBody.padEnd(2049, " ")
    }), now);
    const exactActual = reportExportCreateInputFromRequest(requestFor({}, {
      contentLength: "2048",
      contentType: null,
      rawBody: exactBody.padEnd(2048, " ")
    }), now);

    await expect(declared).rejects.toBeInstanceOf(WorkerAuthorizationError);
    await expect(declared).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    await expect(actual).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
    await expect(exactActual).resolves.toEqual({ format: "json", reportType: "usage_summary" });
  });

  it("enforces paired, ordered, and five-minute-bounded periods", async () => {
    await expect(reportExportCreateInputFromRequest(requestFor(validBody({
      periodEnd: "2026-07-11T12:05:00.000Z",
      periodStart: "2026-07-11T12:05:00.000Z"
    })), now)).resolves.toEqual({
      format: "json",
      periodEnd: "2026-07-11T12:05:00.000Z",
      periodStart: "2026-07-11T12:05:00.000Z",
      reportType: "usage_summary"
    });
    for (const invalid of [
      validBody({ periodStart: "2026-07-01T00:00:00.000Z" }),
      validBody({ periodEnd: "2026-07-01T00:00:00.000Z" }),
      validBody({ periodEnd: "2026-07-01T00:00:00.000Z", periodStart: "2026-07-02T00:00:00.000Z" }),
      validBody({ periodEnd: "2026-07-11T12:05:00.001Z", periodStart: "2026-07-01T00:00:00.000Z" }),
      validBody({ periodEnd: "not-a-date", periodStart: "2026-07-01T00:00:00.000Z" }),
      validBody({ periodEnd: 42, periodStart: "2026-07-01T00:00:00.000Z" })
    ]) {
      await expect(reportExportCreateInputFromRequest(requestFor(invalid), now)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("fails closed when the request clock is invalid", async () => {
    await expect(reportExportCreateInputFromRequest(requestFor(validBody({
      periodEnd: "2050-01-02T00:00:00.000Z",
      periodStart: "2050-01-01T00:00:00.000Z"
    })), new Date(Number.NaN))).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
  });

  it("rejects invalid content types, malformed JSON, and non-object or empty roots", async () => {
    for (const request of [
      requestFor(validBody(), { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" }),
      requestFor({}, { rawBody: "" }),
      requestFor({}, { rawBody: " \n\t" }),
      requestFor({}),
      requestFor({ format: "json" }),
      requestFor({ reportType: "usage_summary" })
    ]) {
      await expect(reportExportCreateInputFromRequest(request, now)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects unknown, secret-shaped, and identity-shaped fields", async () => {
    for (const body of [
      validBody({ unexpected: true }),
      validBody({ webhookSecret: "raw-secret" }),
      validBody({ periodStart: { apiKey: "raw-secret" } }),
      validBody({ tenantId: "tenant_other" }),
      validBody({ userId: "user_other" })
    ]) {
      await expect(reportExportCreateInputFromRequest(requestFor(body), now)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects invalid report types and formats without normalization", async () => {
    for (const body of [
      validBody({ reportType: "all_reports" }),
      validBody({ reportType: "Usage_Summary" }),
      validBody({ reportType: 42 }),
      validBody({ format: "xlsx" }),
      validBody({ format: "JSON" }),
      validBody({ format: 42 })
    ]) {
      await expect(reportExportCreateInputFromRequest(requestFor(body), now)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });
});
