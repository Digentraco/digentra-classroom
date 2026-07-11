import { describe, expect, it } from "vitest";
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
  return new Request("https://api.digentra.example/templates/publish", {
    body: options.rawBody ?? JSON.stringify(body),
    headers,
    method: "POST"
  });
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

    await expect(templatePublishInputFromRequest(requestFor(body))).resolves.toEqual({
      approvalId: "approval_template_publish_001",
      gradeBand: "Grade 5",
      organizationUnitId: "org_school_northview_elementary",
      title: "Ecosystem Investigation Template",
      visibility: "school"
    });
    expect(body).toEqual(before);
  });

  it("accepts every visibility and omits blank optional organization units", async () => {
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
  });

  it("rejects declared and actual bodies over 4096 bytes with the Worker error identity", async () => {
    const declared = templatePublishInputFromRequest(requestFor(validBody(), {
      contentLength: "4097"
    }));
    const actual = templatePublishInputFromRequest(requestFor({}, {
      rawBody: "x".repeat(4097)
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
  });

  it("rejects invalid content types, malformed JSON, and non-object roots", async () => {
    for (const request of [
      requestFor(validBody(), { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" })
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
      validBody({ title: undefined }),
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
