import { describe, expect, it } from "vitest";
import {
  optionalTemplateVersionReviewDueAt,
  optionalTemplateVersionTags,
  optionalTemplateVersionText,
  requiredTemplateVersionText,
  templateRollbackInputFromRequest,
  templateVersionInputFromRequest
} from "./templateVersionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/templates/template_001/versions",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "POST"
    }
  );
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid template version body rejection");
}

describe("Worker template version primitives", () => {
  it("normalizes required and optional text while rejecting unsafe or oversized values", () => {
    expect(requiredTemplateVersionText("  Updated rubric  ", 40)).toBe("Updated rubric");
    expect(optionalTemplateVersionText(undefined, 40)).toBeUndefined();
    expect(optionalTemplateVersionText(null, 40)).toBeUndefined();
    expect(optionalTemplateVersionText("", 40)).toBeUndefined();
    expect(optionalTemplateVersionText("  Governance note  ", 40)).toBe("Governance note");
    expect(requiredTemplateVersionText("x".repeat(40), 40)).toBe("x".repeat(40));

    expect(() => requiredTemplateVersionText(" ", 40)).toThrow(WorkerAuthorizationError);
    expect(() => requiredTemplateVersionText("unsafe\u0000text", 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => requiredTemplateVersionText("x".repeat(41), 40)).toThrow(
      WorkerAuthorizationError
    );
  });

  it("normalizes optional tags and enforces the tag collection limits", () => {
    expect(optionalTemplateVersionTags(undefined)).toBeUndefined();
    expect(optionalTemplateVersionTags(null)).toBeUndefined();
    expect(optionalTemplateVersionTags([])).toEqual([]);
    expect(optionalTemplateVersionTags(["  math  ", "district-approved"])).toEqual([
      "math",
      "district-approved"
    ]);
    const maximumTags = [...Array.from({ length: 23 }, () => "tag"), "x".repeat(60)];
    expect(optionalTemplateVersionTags(maximumTags)).toEqual(maximumTags);

    expect(() => optionalTemplateVersionTags("math")).toThrow(WorkerAuthorizationError);
    expect(() => optionalTemplateVersionTags(Array.from({ length: 25 }, () => "tag"))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalTemplateVersionTags(["x".repeat(61)])).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalTemplateVersionTags([1])).toThrow(WorkerAuthorizationError);
  });

  it("normalizes optional review timestamps and rejects invalid values", () => {
    expect(optionalTemplateVersionReviewDueAt(undefined)).toBeUndefined();
    expect(optionalTemplateVersionReviewDueAt(null)).toBeUndefined();
    expect(optionalTemplateVersionReviewDueAt("")).toBeUndefined();
    expect(optionalTemplateVersionReviewDueAt(" 2026-07-10T13:30:00+03:00 ")).toBe(
      "2026-07-10T10:30:00.000Z"
    );

    expect(() => optionalTemplateVersionReviewDueAt("not-a-date")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalTemplateVersionReviewDueAt(123)).toThrow(WorkerAuthorizationError);
  });

  it("parses the complete version creation body and trims boundary text", async () => {
    await expect(
      templateVersionInputFromRequest(
        jsonRequest(
          JSON.stringify({
            changeSummary: "  Updated district rubric  ",
            governanceNote: "  Reviewed by curriculum lead  ",
            reviewDueAt: "2026-07-10T13:30:00+03:00",
            tags: ["  math  ", "district-approved"],
            title: "  Algebra rubric v2  "
          })
        )
      )
    ).resolves.toEqual({
      changeSummary: "Updated district rubric",
      governanceNote: "Reviewed by curriculum lead",
      reviewDueAt: "2026-07-10T10:30:00.000Z",
      tags: ["math", "district-approved"],
      title: "Algebra rubric v2"
    });
  });

  it("accepts every exact version and rollback field maximum", async () => {
    const tags = Array.from({ length: 24 }, (_, index) =>
      index === 23 ? "x".repeat(60) : `tag-${index}`
    );

    await expect(
      templateVersionInputFromRequest(
        jsonRequest(
          JSON.stringify({
            changeSummary: "c".repeat(500),
            governanceNote: "g".repeat(500),
            tags,
            title: "t".repeat(120)
          })
        )
      )
    ).resolves.toEqual({
      changeSummary: "c".repeat(500),
      governanceNote: "g".repeat(500),
      tags,
      title: "t".repeat(120)
    });
    await expect(
      templateRollbackInputFromRequest(
        jsonRequest(
          JSON.stringify({
            rollbackNote: "r".repeat(500),
            versionId: "v".repeat(180)
          })
        )
      )
    ).resolves.toEqual({
      rollbackNote: "r".repeat(500),
      versionId: "v".repeat(180)
    });
  });

  it("rejects malformed, non-object, unknown, missing, and invalid version fields", async () => {
    await expectInvalidBody(templateVersionInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(templateVersionInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(templateVersionInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      templateVersionInputFromRequest(
        jsonRequest(JSON.stringify({ changeSummary: "Update", tenantId: "spoofed" }))
      )
    );
    await expectInvalidBody(
      templateVersionInputFromRequest(
        jsonRequest(JSON.stringify({ changeSummary: "Update", title: "   " }))
      )
    );
    await expectInvalidBody(
      templateVersionInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/versions",
          {
            body: JSON.stringify({ changeSummary: "Update" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("parses rollback bodies and rejects missing, oversized, or unknown fields", async () => {
    await expect(
      templateRollbackInputFromRequest(
        jsonRequest(JSON.stringify({ rollbackNote: "  Incident rollback  ", versionId: "  v_002  " }))
      )
    ).resolves.toEqual({ rollbackNote: "Incident rollback", versionId: "v_002" });

    await expectInvalidBody(templateRollbackInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      templateRollbackInputFromRequest(
        jsonRequest(JSON.stringify({ rollbackNote: "Rollback", versionId: "x".repeat(181) }))
      )
    );
    await expectInvalidBody(
      templateRollbackInputFromRequest(
        jsonRequest(JSON.stringify({ approvalId: "approval_001", versionId: "v_002" }))
      )
    );
  });

  it("rejects malformed, non-object, and non-JSON rollback bodies", async () => {
    await expectInvalidBody(templateRollbackInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(templateRollbackInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(
      templateRollbackInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/rollback",
          {
            body: JSON.stringify({ versionId: "v_002" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 4096 and rejects larger declarations for both parsers", async () => {
    await expect(
      templateVersionInputFromRequest(
        jsonRequest(JSON.stringify({ changeSummary: "Update" }), { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ changeSummary: "Update" });
    await expect(
      templateRollbackInputFromRequest(
        jsonRequest(JSON.stringify({ versionId: "v_002" }), { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ versionId: "v_002" });

    await expectInvalidBody(
      templateVersionInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/versions",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
    await expectInvalidBody(
      templateRollbackInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/rollback",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const versionPayload = JSON.stringify({ changeSummary: "Update" });
    const rollbackPayload = JSON.stringify({ versionId: "v_002" });

    await expect(
      templateVersionInputFromRequest(
        jsonRequest(`${versionPayload}${" ".repeat(4096 - versionPayload.length)}`)
      )
    ).resolves.toEqual({ changeSummary: "Update" });
    await expect(
      templateRollbackInputFromRequest(
        jsonRequest(`${rollbackPayload}${" ".repeat(4096 - rollbackPayload.length)}`)
      )
    ).resolves.toEqual({ versionId: "v_002" });

    await expectInvalidBody(
      templateVersionInputFromRequest(
        jsonRequest(`${versionPayload}${" ".repeat(4097 - versionPayload.length)}`)
      )
    );
    await expectInvalidBody(
      templateRollbackInputFromRequest(
        jsonRequest(`${rollbackPayload}${" ".repeat(4097 - rollbackPayload.length)}`)
      )
    );
  });
});
