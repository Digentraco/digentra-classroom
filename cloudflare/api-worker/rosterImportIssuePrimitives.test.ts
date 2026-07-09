import { describe, expect, it } from "vitest";
import { rosterImportIssueStatusInputFromRequest } from "./rosterImportIssuePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await rosterImportIssueStatusInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid roster import issue body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/roster/import-issues/issue_001", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker roster import issue primitives", () => {
  it("accepts writable statuses and normalizes resolution notes", async () => {
    expect(
      await rosterImportIssueStatusInputFromRequest(
        jsonRequest(JSON.stringify({ resolutionNote: "  fixed CSV row  ", status: "resolved" }))
      )
    ).toEqual({ resolutionNote: "fixed CSV row", status: "resolved" });
    expect(
      await rosterImportIssueStatusInputFromRequest(
        jsonRequest(JSON.stringify({ resolutionNote: "   ", status: "ignored" }))
      )
    ).toEqual({ status: "ignored" });
  });

  it("rejects open, missing, and unsupported statuses", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "open" })));
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "closed" })));
  });

  it("rejects invalid resolution notes", async () => {
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ resolutionNote: null, status: "resolved" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ resolutionNote: 1, status: "resolved" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ resolutionNote: "x".repeat(501), status: "resolved" }))
    );
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ secret: "no", status: "resolved" }))
    );
  });

  it("enforces JSON content type and request body bounds", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/roster/import-issues/issue_001", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/roster/import-issues/issue_001", {
        headers: { "Content-Length": "4097" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ resolutionNote: "x".repeat(4050), status: "resolved" }))
    );
  });
});
