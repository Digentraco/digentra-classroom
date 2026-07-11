import { describe, expect, it, vi } from "vitest";
import {
  templateGovernanceInputFromRequest,
  templateGovernanceStatuses,
  templateLifecycleStatuses
} from "./templateGovernancePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    governanceNote: "District review completed.",
    governanceStatus: "school_safe",
    lifecycleStatus: "needs_review",
    organizationUnitId: "org_school_northview_elementary",
    reviewDueAt: "2026-07-15T03:00:00+03:00",
    tags: ["science", "district"],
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
  const request = new Request("https://api.digentra.example/templates/template_001/governance", {
    body: options.rawBody ?? JSON.stringify(body),
    headers,
    method: "PATCH"
  });
  if (options.contentType === null) request.headers.delete("Content-Type");
  return request;
}

describe("templateGovernancePrimitives", () => {
  it("exposes the exact template governance vocabularies", () => {
    expect([...templateLifecycleStatuses]).toEqual(["published", "needs_review", "archived"]);
    expect([...templateGovernanceStatuses]).toEqual(["school_safe", "needs_review", "blocked"]);
  });

  it("parses the full trimmed governance input without mutation", async () => {
    const body = validBody({
      governanceNote: " District review completed. ",
      organizationUnitId: " org_school_northview_elementary ",
      tags: [" science ", "district", "science"],
      visibility: "district"
    });
    const before = structuredClone(body);
    const request = requestFor(body);
    const text = vi.spyOn(request, "text");

    await expect(templateGovernanceInputFromRequest(request)).resolves.toEqual({
      governanceNote: "District review completed.",
      governanceStatus: "school_safe",
      lifecycleStatus: "needs_review",
      organizationUnitId: "org_school_northview_elementary",
      reviewDueAt: "2026-07-15T00:00:00.000Z",
      tags: ["science", "district", "science"],
      visibility: "district"
    });
    expect(body).toEqual(before);
    expect(text).toHaveBeenCalledOnce();
  });

  it("accepts every status and visibility while preserving optional semantics", async () => {
    for (const lifecycleStatus of ["published", "needs_review", "archived"] as const) {
      await expect(templateGovernanceInputFromRequest(requestFor({ lifecycleStatus }))).resolves.toEqual({
        lifecycleStatus
      });
    }
    for (const governanceStatus of ["school_safe", "needs_review", "blocked"] as const) {
      await expect(templateGovernanceInputFromRequest(requestFor({ governanceStatus }))).resolves.toEqual({
        governanceStatus
      });
    }
    for (const visibility of ["private", "school", "district"] as const) {
      await expect(templateGovernanceInputFromRequest(requestFor({ visibility }))).resolves.toEqual({
        visibility
      });
    }

    await expect(templateGovernanceInputFromRequest(requestFor({
      governanceNote: " ",
      governanceStatus: "school_safe",
      organizationUnitId: "",
      reviewDueAt: null,
      tags: []
    }))).resolves.toEqual({
      governanceStatus: "school_safe",
      tags: []
    });

    for (const body of [
      { governanceNote: null, governanceStatus: "school_safe" },
      { governanceNote: "", governanceStatus: "school_safe" },
      { governanceStatus: "school_safe", organizationUnitId: null },
      { governanceStatus: "school_safe", reviewDueAt: "" },
      { governanceStatus: "school_safe", tags: null }
    ]) {
      await expect(templateGovernanceInputFromRequest(requestFor(body))).resolves.toEqual({
        governanceStatus: "school_safe"
      });
    }
  });

  it("enforces declared and actual 4096 byte ceilings with exact error identity", async () => {
    const declared = templateGovernanceInputFromRequest(requestFor({ governanceStatus: "school_safe" }, {
      contentLength: "4097"
    }));
    const exactBody = JSON.stringify({ governanceStatus: "school_safe" });
    const actual = templateGovernanceInputFromRequest(requestFor({}, {
      rawBody: exactBody.padEnd(4097, " ")
    }));
    const exactActual = templateGovernanceInputFromRequest(requestFor({}, {
      contentLength: "4096",
      contentType: null,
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
    await expect(exactActual).resolves.toEqual({ governanceStatus: "school_safe" });
  });

  it("rejects invalid content types, malformed JSON, and non-object or empty roots", async () => {
    for (const request of [
      requestFor({ governanceStatus: "school_safe" }, { contentType: "text/plain" }),
      requestFor({}, { rawBody: "{" }),
      requestFor([], { rawBody: "[]" }),
      requestFor(null, { rawBody: "null" }),
      requestFor({}, { rawBody: "" }),
      requestFor({}, { rawBody: " \n\t" }),
      requestFor({}),
      requestFor({ tags: [] }),
      requestFor({ governanceNote: " " })
    ]) {
      await expect(templateGovernanceInputFromRequest(request)).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects unknown, secret-shaped, and identity-shaped fields", async () => {
    for (const body of [
      validBody({ unexpected: true }),
      validBody({ webhookSecret: "raw-secret" }),
      validBody({ tenantId: "tenant_other" }),
      validBody({ userId: "user_other" })
    ]) {
      await expect(templateGovernanceInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("rejects invalid status, visibility, identifier, and review date values", async () => {
    for (const body of [
      { governanceStatus: "approved" },
      { lifecycleStatus: "draft" },
      { visibility: "public" },
      { organizationUnitId: "../unit" },
      { organizationUnitId: " " },
      { organizationUnitId: 42 },
      { reviewDueAt: "not-a-date" },
      { reviewDueAt: " " },
      { reviewDueAt: 42 }
    ]) {
      await expect(templateGovernanceInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("enforces exact governance note and identifier boundaries", async () => {
    await expect(templateGovernanceInputFromRequest(requestFor({
      governanceNote: "n".repeat(500),
      organizationUnitId: "o".repeat(160)
    }))).resolves.toEqual({
      governanceNote: "n".repeat(500),
      organizationUnitId: "o".repeat(160)
    });

    for (const body of [
      { governanceNote: "n".repeat(501) },
      { governanceNote: "unsafe\u0000note" },
      { governanceNote: 42 },
      { organizationUnitId: "o".repeat(161) }
    ]) {
      await expect(templateGovernanceInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });

  it("preserves tag order and duplicates while enforcing count and element boundaries", async () => {
    const tags = Array.from({ length: 12 }, (_, index) => `${index}`.padEnd(40, "t"));
    await expect(templateGovernanceInputFromRequest(requestFor({
      governanceStatus: "school_safe",
      tags: [" science ", "district", "science"]
    }))).resolves.toEqual({
      governanceStatus: "school_safe",
      tags: ["science", "district", "science"]
    });
    await expect(templateGovernanceInputFromRequest(requestFor({ tags }))).resolves.toEqual({ tags });

    for (const body of [
      { tags: Array.from({ length: 13 }, () => "tag") },
      { tags: ["t".repeat(41)] },
      { tags: [""] },
      { tags: [" "] },
      { tags: ["unsafe\u0000tag"] },
      { tags: [42] },
      { tags: "science" }
    ]) {
      await expect(templateGovernanceInputFromRequest(requestFor(body))).rejects.toMatchObject({
        code: "invalid_request_body",
        status: 400
      });
    }
  });
});
