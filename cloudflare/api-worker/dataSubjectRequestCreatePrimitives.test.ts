import { describe, expect, it } from "vitest";

import {
  dataSubjectRequestCreateInputFromRequest
} from "./dataSubjectRequestCreatePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const routeUrl =
  "https://api.digentra.example/api/enterprise/data-governance/subject-requests";
const requestTypes = ["access", "export", "correction", "deletion"] as const;

function requestBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    requestType: "export",
    requesterName: "Parent Guardian",
    studentId: "student_001",
    ...overrides
  };
}

function jsonRequest(
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(routeUrl, {
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

function exactEnvelopeBody(targetLength: number): string {
  const serialized = JSON.stringify(
    requestBody({
      reason: "r".repeat(500),
      requesterName: "n".repeat(120),
      studentId: "s".repeat(160)
    })
  );

  if (serialized.length > targetLength) {
    throw new Error("target envelope is too small");
  }

  return `${serialized}${" ".repeat(targetLength - serialized.length)}`;
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid data subject request create body rejection");
}

describe("Worker data subject request create primitives", () => {
  it("owns the complete data subject request type vocabulary", async () => {
    for (const requestType of requestTypes) {
      await expect(
        dataSubjectRequestCreateInputFromRequest(
          jsonRequest(requestBody({ requestType }))
        )
      ).resolves.toMatchObject({ requestType });
    }
    await expectInvalidBody(
      dataSubjectRequestCreateInputFromRequest(
        jsonRequest(requestBody({ requestType: "download" }))
      )
    );
  });

  it("normalizes every request type and optional reason", async () => {
    for (const requestType of requestTypes) {
      await expect(
        dataSubjectRequestCreateInputFromRequest(
          jsonRequest(
            requestBody({
              reason: "  Parent requested a governed review.  ",
              requestType,
              requesterName: "  Parent Guardian  ",
              studentId: "  student_001  "
            })
          )
        )
      ).resolves.toEqual({
        reason: "Parent requested a governed review.",
        requestType,
        requesterName: "Parent Guardian",
        studentId: "student_001"
      });
    }
  });

  it("omits absent null and blank optional reasons", async () => {
    for (const reason of [undefined, null, ""]) {
      const body = requestBody();

      if (reason !== undefined) body.reason = reason;

      await expect(
        dataSubjectRequestCreateInputFromRequest(jsonRequest(body))
      ).resolves.toEqual({
        requestType: "export",
        requesterName: "Parent Guardian",
        studentId: "student_001"
      });
    }
  });

  it("accepts exact field and body envelope boundaries", async () => {
    const exactFields = requestBody({
      reason: "r".repeat(500),
      requesterName: "n".repeat(120),
      studentId: "s".repeat(160)
    });
    const missingContentTypeRequest = jsonRequest(exactFields);

    missingContentTypeRequest.headers.delete("Content-Type");

    await expect(
      dataSubjectRequestCreateInputFromRequest(jsonRequest(exactFields))
    ).resolves.toEqual(exactFields);
    await expect(
      dataSubjectRequestCreateInputFromRequest(jsonRequest(exactEnvelopeBody(4096)))
    ).resolves.toEqual(exactFields);
    await expect(
      dataSubjectRequestCreateInputFromRequest(
        jsonRequest(exactFields, { "Content-Length": "4096" })
      )
    ).resolves.toEqual(exactFields);
    await expect(
      dataSubjectRequestCreateInputFromRequest(
        missingContentTypeRequest
      )
    ).resolves.toEqual(exactFields);
  });

  it("rejects missing unsupported and malformed request types", async () => {
    for (const requestType of [undefined, null, "", "download", 1, {}]) {
      const body = requestBody({ requestType });

      if (requestType === undefined) delete body.requestType;

      await expectInvalidBody(
        dataSubjectRequestCreateInputFromRequest(jsonRequest(body))
      );
    }
  });

  it("rejects invalid requester names reasons and student identifiers", async () => {
    for (const body of [
      requestBody({ requesterName: undefined }),
      requestBody({ requesterName: null }),
      requestBody({ requesterName: 1 }),
      requestBody({ requesterName: "" }),
      requestBody({ requesterName: "n".repeat(121) }),
      requestBody({ requesterName: "Parent\u0001Guardian" }),
      requestBody({ reason: 1 }),
      requestBody({ reason: "r".repeat(501) }),
      requestBody({ reason: "Review\u007frequest" }),
      requestBody({ studentId: undefined }),
      requestBody({ studentId: null }),
      requestBody({ studentId: 1 }),
      requestBody({ studentId: "s".repeat(161) }),
      requestBody({ studentId: "student/001" })
    ]) {
      await expectInvalidBody(
        dataSubjectRequestCreateInputFromRequest(jsonRequest(body))
      );
    }
  });

  it("rejects malformed roots unknown fields and identity or secret injection", async () => {
    for (const request of [
      jsonRequest("{"),
      jsonRequest("[]"),
      jsonRequest("null"),
      jsonRequest(requestBody({ tenantId: "spoofed" })),
      jsonRequest(requestBody({ userId: "spoofed" })),
      jsonRequest(requestBody({ webhookSecret: "should-not-cross-boundary" })),
      jsonRequest(requestBody({ reason: { apiKey: "provider-secret" } }))
    ]) {
      await expectInvalidBody(dataSubjectRequestCreateInputFromRequest(request));
    }
  });

  it("enforces JSON content type and declared and actual body bounds", async () => {
    for (const request of [
      new Request(routeUrl, {
        body: JSON.stringify(requestBody()),
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      }),
      jsonRequest(requestBody(), { "Content-Length": "4097" }),
      jsonRequest(exactEnvelopeBody(4097)),
      new Request(routeUrl, { method: "POST" })
    ]) {
      await expectInvalidBody(dataSubjectRequestCreateInputFromRequest(request));
    }
  });
});
