import { describe, expect, it } from "vitest";
import { tenantLaunchActivationInputFromRequest } from "./tenantLaunchActivationPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await tenantLaunchActivationInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid tenant launch activation body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/implementation/activate",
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

describe("Worker tenant launch activation primitives", () => {
  it("accepts absent and explicit warning acknowledgement values", async () => {
    await expect(tenantLaunchActivationInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      tenantLaunchActivationInputFromRequest(
        jsonRequest(JSON.stringify({ acknowledgeWarnings: true }))
      )
    ).resolves.toEqual({ acknowledgeWarnings: true });
    await expect(
      tenantLaunchActivationInputFromRequest(
        jsonRequest(JSON.stringify({ acknowledgeWarnings: false }))
      )
    ).resolves.toEqual({ acknowledgeWarnings: false });
  });

  it("rejects non-boolean warning acknowledgement values", async () => {
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: "yes" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: null }))
    );
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ acknowledgeWarnings: true, tenantId: "spoofed" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation/activate",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation/activate",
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
      tenantLaunchActivationInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(2048 - payload.length)}`)
      )
    ).resolves.toEqual({ acknowledgeWarnings: true });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(2049 - payload.length)}`)
    );
  });
});
