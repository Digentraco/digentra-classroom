import { describe, expect, it } from "vitest";
import {
  templateUseContexts,
  templateUseInputFromRequest
} from "./templateUsePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/templates/template_001/use",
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

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await templateUseInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid template use body rejection");
}

describe("Worker template use primitives", () => {
  it("owns the complete read-only template use context vocabulary", () => {
    expect([...templateUseContexts]).toEqual([
      "preview",
      "resource_creation",
      "assignment",
      "export"
    ]);
  });

  it("defaults absent bodies, omitted fields, and null contexts to preview", async () => {
    await expect(templateUseInputFromRequest(jsonRequest(""))).resolves.toEqual({
      useContext: "preview"
    });
    await expect(templateUseInputFromRequest(jsonRequest("{}"))).resolves.toEqual({
      useContext: "preview"
    });
    await expect(
      templateUseInputFromRequest(jsonRequest(JSON.stringify({ useContext: null })))
    ).resolves.toEqual({ useContext: "preview" });
  });

  it("accepts every supported template use context", async () => {
    for (const useContext of templateUseContexts) {
      await expect(
        templateUseInputFromRequest(jsonRequest(JSON.stringify({ useContext })))
      ).resolves.toEqual({ useContext });
    }
  });

  it("rejects unsupported, non-string, non-object, and unknown fields", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ useContext: "" })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ useContext: "   " })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ useContext: "publish" })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ useContext: 1 })));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ tenantId: "spoofed", useContext: "preview" }))
    );
  });

  it("rejects malformed and non-JSON requests", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/templates/template_001/use",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
  });

  it("accepts Content-Length 1024 and rejects larger declarations", async () => {
    await expect(
      templateUseInputFromRequest(
        jsonRequest(JSON.stringify({ useContext: "export" }), {
          "Content-Length": "1024"
        })
      )
    ).resolves.toEqual({ useContext: "export" });
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/templates/template_001/use",
        {
          headers: { "Content-Length": "1025" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 1024 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ useContext: "assignment" });

    await expect(
      templateUseInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(1024 - payload.length)}`)
      )
    ).resolves.toEqual({ useContext: "assignment" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(1025 - payload.length)}`)
    );
  });
});
