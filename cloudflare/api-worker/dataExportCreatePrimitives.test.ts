import { describe, expect, it, vi } from "vitest";
import { dataExportCreateInputFromRequest } from "./dataExportCreatePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: "json",
    scope: "students",
    studentId: "student_northview_001",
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
  const request = new Request("https://api.digentra.example/api/enterprise/data-governance/exports", {
    body: options.rawBody ?? JSON.stringify(body),
    headers,
    method: "POST"
  });
  if (options.contentType === null) request.headers.delete("Content-Type");
  return request;
}

describe("dataExportCreatePrimitives", () => {
  it("accepts every scope and format with exact optional semantics", async () => {
    for (const scope of ["tenant", "resources", "students", "audit"] as const) {
      await expect(dataExportCreateInputFromRequest(requestFor({ format: "json", scope }))).resolves.toEqual({
        format: "json",
        scope
      });
    }
    for (const format of ["json", "csv"] as const) {
      await expect(dataExportCreateInputFromRequest(requestFor({ format, scope: "tenant" }))).resolves.toEqual({
        format,
        scope: "tenant"
      });
    }
    for (const body of [
      { format: "json", organizationUnitId: null, scope: "students" },
      { format: "json", organizationUnitId: "", scope: "students" },
      { format: "json", scope: "students", studentId: null },
      { format: "json", scope: "students", studentId: "" }
    ]) {
      await expect(dataExportCreateInputFromRequest(requestFor(body))).resolves.toEqual({
        format: "json",
        scope: "students"
      });
    }
  });

  it("parses trimmed student and organization filters without mutation", async () => {
    const studentBody = validBody({ studentId: " student_northview_001 " });
    const organizationBody = validBody({
      organizationUnitId: " org_school_northview_elementary ",
      studentId: undefined
    });
    const studentBefore = structuredClone(studentBody);
    const organizationBefore = structuredClone(organizationBody);
    const studentRequest = requestFor(studentBody);
    const text = vi.spyOn(studentRequest, "text");

    await expect(dataExportCreateInputFromRequest(studentRequest)).resolves.toEqual({
      format: "json",
      scope: "students",
      studentId: "student_northview_001"
    });
    await expect(dataExportCreateInputFromRequest(requestFor(organizationBody))).resolves.toEqual({
      format: "json",
      organizationUnitId: "org_school_northview_elementary",
      scope: "students"
    });
    expect(studentBody).toEqual(studentBefore);
    expect(organizationBody).toEqual(organizationBefore);
    expect(text).toHaveBeenCalledOnce();
  });

  it("enforces declared and actual 2048 character ceilings with exact error identity", async () => {
    const declared = dataExportCreateInputFromRequest(requestFor({ format: "json", scope: "tenant" }, {
      contentLength: "2049"
    }));
    const exactBody = JSON.stringify({ format: "json", scope: "tenant" });
    const actual = dataExportCreateInputFromRequest(requestFor({}, {
      rawBody: exactBody.padEnd(2049, " ")
    }));
    const exactActual = dataExportCreateInputFromRequest(requestFor({}, {
      contentLength: "2048",
      contentType: null,
      rawBody: exactBody.padEnd(2048, " ")
    }));

    await expect(declared).rejects.toBeInstanceOf(WorkerAuthorizationError);
    await expect(declared).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    await expect(actual).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    await expect(exactActual).resolves.toEqual({ format: "json", scope: "tenant" });
  });

  it("rejects invalid content types, malformed JSON, and non-object or empty roots", async () => {
    for (const request of [
      requestFor({ format: "json", scope: "tenant" }, { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" }),
      requestFor({}, { rawBody: "" }),
      requestFor({}, { rawBody: " \n\t" }),
      requestFor({}),
      requestFor({ format: "json" }),
      requestFor({ scope: "tenant" })
    ]) {
      await expect(dataExportCreateInputFromRequest(request)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects unknown, secret-shaped, and identity-shaped fields", async () => {
    for (const body of [
      validBody({ unexpected: true }),
      validBody({ webhookSecret: "raw-secret" }),
      validBody({ studentId: { apiKey: "raw-secret" } }),
      validBody({ tenantId: "tenant_other" }),
      validBody({ userId: "user_other" })
    ]) {
      await expect(dataExportCreateInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects invalid scopes, formats, and identifiers", async () => {
    for (const body of [
      { format: "json", scope: "all" },
      { format: "xlsx", scope: "tenant" },
      { format: "JSON", scope: "tenant" },
      { format: "json", scope: "Tenant" },
      validBody({ studentId: "../student" }),
      validBody({ studentId: " " }),
      validBody({ studentId: "s".repeat(161) }),
      validBody({ studentId: 42 }),
      validBody({ organizationUnitId: "../unit", studentId: undefined }),
      validBody({ organizationUnitId: 42, studentId: undefined })
    ]) {
      await expect(dataExportCreateInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("enforces students-only and mutually exclusive scope filters", async () => {
    for (const scope of ["tenant", "resources", "audit"] as const) {
      for (const filter of [
        { studentId: "student_northview_001" },
        { organizationUnitId: "org_school_northview_elementary" }
      ]) {
        await expect(dataExportCreateInputFromRequest(requestFor({
          format: "json",
          scope,
          ...filter
        }))).rejects.toMatchObject({
          code: "invalid_request_body",
          status: 400
        });
      }
    }

    await expect(dataExportCreateInputFromRequest(requestFor(validBody({
      organizationUnitId: "org_school_northview_elementary"
    })))).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
  });
});
