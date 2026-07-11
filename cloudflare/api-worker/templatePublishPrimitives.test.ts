import { describe, expect, it, vi } from "vitest";
import {
  templatePublishInputFromRequest,
  templateVisibilities
} from "./templatePublishPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    approvalId: "approval_template_publish_001",
    gradeBand: "Grade 5",
    organizationUnitId: "org_school_northview_elementary",
    title: "Ecosystem Investigation Template",
    visibility: "school",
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
  const request = new Request("https://api.digentra.example/templates/publish", {
    body: options.rawBody ?? JSON.stringify(body),
    headers,
    method: "POST"
  });
  if (options.contentType === null) request.headers.delete("Content-Type");
  return request;
}

describe("templatePublishPrimitives", () => {
  it("exposes the exact template visibility vocabulary", () => {
    expect([...templateVisibilities]).toEqual(["private", "school", "district"]);
  });

  it("parses the full publish input with trimmed fields and no source mutation", async () => {
    const body = validBody({
      approvalId: " approval_template_publish_001 ",
      gradeBand: " Grade 5 ",
      organizationUnitId: " org_school_northview_elementary ",
      title: " Ecosystem Investigation Template "
    });
    const before = structuredClone(body);
    const request = requestFor(body);
    const text = vi.spyOn(request, "text");

    await expect(templatePublishInputFromRequest(request)).resolves.toEqual({
      approvalId: "approval_template_publish_001",
      gradeBand: "Grade 5",
      organizationUnitId: "org_school_northview_elementary",
      title: "Ecosystem Investigation Template",
      visibility: "school"
    });
    expect(body).toEqual(before);
    expect(text).toHaveBeenCalledOnce();
  });

  it("accepts every visibility and omits absent or blank optional organization units", async () => {
    for (const visibility of ["private", "school", "district"] as const) {
      const result = await templatePublishInputFromRequest(requestFor(validBody({
        organizationUnitId: "",
        visibility
      }), {
        contentLength: "4096",
        contentType: null
      }));

      expect(result.visibility).toBe(visibility);
      expect(result).not.toHaveProperty("organizationUnitId");
    }

    const absent = validBody();
    delete absent.organizationUnitId;
    await expect(templatePublishInputFromRequest(requestFor(absent))).resolves.not.toHaveProperty(
      "organizationUnitId"
    );
  });

  it("rejects declared and actual bodies over 4096 bytes with the Worker error identity", async () => {
    const declared = templatePublishInputFromRequest(requestFor(validBody(), {
      contentLength: "4097"
    }));
    const exactBody = JSON.stringify(validBody());
    const actual = templatePublishInputFromRequest(requestFor({}, {
      rawBody: exactBody.padEnd(4097, " ")
    }));
    const exactActual = templatePublishInputFromRequest(requestFor({}, {
      rawBody: exactBody.padEnd(4096, " ")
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
    await expect(exactActual).resolves.toMatchObject({
      approvalId: "approval_template_publish_001",
      visibility: "school"
    });
  });

  it("rejects invalid content types, malformed JSON, and non-object roots", async () => {
    for (const request of [
      requestFor(validBody(), { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" }),
      requestFor({}, { rawBody: "" }),
      requestFor({}, { rawBody: " \n\t" }),
      requestFor({})
    ]) {
      await expect(templatePublishInputFromRequest(request)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects unknown, secret-shaped, and identity-shaped fields", async () => {
    for (const body of [
      validBody({ unexpected: true }),
      validBody({ apiKey: "raw-secret" }),
      validBody({ tenantId: "tenant_other" }),
      validBody({ userId: "user_other" })
    ]) {
      await expect(templatePublishInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects missing required fields, invalid ids, and unknown visibility", async () => {
    for (const body of [
      validBody({ approvalId: undefined }),
      validBody({ approvalId: "../approval" }),
      validBody({ organizationUnitId: "../unit" }),
      validBody({ gradeBand: undefined }),
      validBody({ gradeBand: "" }),
      validBody({ gradeBand: "   " }),
      validBody({ title: undefined }),
      validBody({ title: "" }),
      validBody({ title: "   " }),
      validBody({ visibility: undefined }),
      validBody({ visibility: "" }),
      validBody({ visibility: "public" })
    ]) {
      await expect(templatePublishInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("enforces exact text and id safety boundaries", async () => {
    await expect(templatePublishInputFromRequest(requestFor(validBody({
      approvalId: "a".repeat(160),
      gradeBand: "g".repeat(120),
      organizationUnitId: "o".repeat(160),
      title: "t".repeat(180)
    })))).resolves.toMatchObject({
      approvalId: "a".repeat(160),
      gradeBand: "g".repeat(120),
      organizationUnitId: "o".repeat(160),
      title: "t".repeat(180)
    });
    await expect(templatePublishInputFromRequest(requestFor(validBody({
      gradeBand: "g",
      title: "t"
    })))).resolves.toMatchObject({
      gradeBand: "g",
      title: "t"
    });

    for (const body of [
      validBody({ approvalId: "a".repeat(161) }),
      validBody({ gradeBand: "g".repeat(121) }),
      validBody({ organizationUnitId: "o".repeat(161) }),
      validBody({ title: "t".repeat(181) }),
      validBody({ title: "unsafe\u0000title" })
    ]) {
      await expect(templatePublishInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });
});
