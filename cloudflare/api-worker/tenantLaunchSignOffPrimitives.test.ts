import { describe, expect, it } from "vitest";
import { tenantLaunchSignOffInputFromRequest } from "./tenantLaunchSignOffPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await tenantLaunchSignOffInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid tenant launch sign-off body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/implementation/sign-off",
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

describe("Worker tenant launch sign-off primitives", () => {
  it("accepts required warning acknowledgement values", async () => {
    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(JSON.stringify({ acknowledgeWarnings: true }))
      )
    ).resolves.toEqual({ acknowledgeWarnings: true });
    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(JSON.stringify({ acknowledgeWarnings: false }))
      )
    ).resolves.toEqual({ acknowledgeWarnings: false });
  });

  it("normalizes optional critical-risk acknowledgement and notes", async () => {
    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(
          JSON.stringify({
            acknowledgeCriticalRisks: true,
            acknowledgeWarnings: true,
            note: "  owner approved launch evidence  "
          })
        )
      )
    ).resolves.toEqual({
      acknowledgeCriticalRisks: true,
      acknowledgeWarnings: true,
      note: "owner approved launch evidence"
    });
    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(
          JSON.stringify({
            acknowledgeCriticalRisks: false,
            acknowledgeWarnings: true,
            note: null
          })
        )
      )
    ).resolves.toEqual({
      acknowledgeCriticalRisks: false,
      acknowledgeWarnings: true
    });
  });

  it("rejects missing or invalid acknowledgement values", async () => {
    await expectInvalidBody(jsonRequest(""));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: null }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: "yes" }))
    );
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({
          acknowledgeCriticalRisks: "yes",
          acknowledgeWarnings: true
        })
      )
    );
  });

  it("enforces note length and control-character safety", async () => {
    const note = "x".repeat(800);

    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(JSON.stringify({ acknowledgeWarnings: true, note }))
      )
    ).resolves.toEqual({ acknowledgeWarnings: true, note });
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({ acknowledgeWarnings: true, note: "x".repeat(801) })
      )
    );
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({ acknowledgeWarnings: true, note: "unsafe\ntext" })
      )
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: true, note: 1 }))
    );
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({ acknowledgeWarnings: true, tenantId: "spoofed" })
      )
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation/sign-off",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation/sign-off",
        {
          headers: { "Content-Length": "2049" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 2048 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ acknowledgeWarnings: true });

    await expect(
      tenantLaunchSignOffInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(2048 - payload.length)}`)
      )
    ).resolves.toEqual({ acknowledgeWarnings: true });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(2049 - payload.length)}`)
    );
  });
});
