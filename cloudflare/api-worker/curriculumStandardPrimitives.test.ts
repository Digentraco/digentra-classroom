import { describe, expect, it } from "vitest";

import {
  curriculumStandardInputFromRequest,
  normalizeCurriculumStandardCode
} from "./curriculumStandardPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const routeUrl = "https://api.digentra.example/api/enterprise/curriculum/standards";
const subjects = [
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
] as const;

function requestBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    code: "SCI.4.WEATHER.2",
    description: "Students explain local weather patterns.",
    gradeBand: "Grade 4",
    subject: "science",
    ...overrides
  };
}

function jsonRequest(body: unknown, headers: Record<string, string> = {}): Request {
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
      code: "c".repeat(80),
      description: "d".repeat(1000),
      gradeBand: "g".repeat(80),
      strand: "s".repeat(120)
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

  throw new Error("expected invalid curriculum standard body rejection");
}

describe("Worker curriculum standard primitives", () => {
  it("owns the complete curriculum subject vocabulary", async () => {
    for (const subject of subjects) {
      await expect(
        curriculumStandardInputFromRequest(jsonRequest(requestBody({ subject })))
      ).resolves.toMatchObject({ subject });
    }

    for (const subject of ["mathematics", "Science", "", null, 1]) {
      await expectInvalidBody(
        curriculumStandardInputFromRequest(jsonRequest(requestBody({ subject })))
      );
    }
  });

  it("normalizes the code and trims required and optional text", async () => {
    await expect(
      curriculumStandardInputFromRequest(
        jsonRequest(
          requestBody({
            code: "  sci.4.weather.2  ",
            description: "  Students explain local weather patterns.  ",
            gradeBand: "  Grade 4  ",
            strand: "  Earth systems  ",
            subject: "  science  "
          })
        )
      )
    ).resolves.toEqual({
      code: "SCI.4.WEATHER.2",
      description: "Students explain local weather patterns.",
      gradeBand: "Grade 4",
      strand: "Earth systems",
      subject: "science"
    });
    expect(normalizeCurriculumStandardCode("  ela.4.reading.1  ")).toBe(
      "ELA.4.READING.1"
    );
  });

  it("omits only an absent optional strand", async () => {
    await expect(
      curriculumStandardInputFromRequest(jsonRequest(requestBody()))
    ).resolves.toEqual(requestBody());

    for (const strand of [null, "", "   ", 1, "s".repeat(121)]) {
      await expectInvalidBody(
        curriculumStandardInputFromRequest(jsonRequest(requestBody({ strand })))
      );
    }
  });

  it("accepts exact field and body envelope boundaries", async () => {
    const exactFields = requestBody({
      code: "c".repeat(80),
      description: "d".repeat(1000),
      gradeBand: "g".repeat(80),
      strand: "s".repeat(120)
    });
    const expected = {
      ...exactFields,
      code: "C".repeat(80)
    };
    const missingContentTypeRequest = jsonRequest(exactFields);

    missingContentTypeRequest.headers.delete("Content-Type");

    await expect(
      curriculumStandardInputFromRequest(jsonRequest(exactFields))
    ).resolves.toEqual(expected);
    await expect(
      curriculumStandardInputFromRequest(jsonRequest(exactEnvelopeBody(8192)))
    ).resolves.toEqual(expected);
    await expect(
      curriculumStandardInputFromRequest(
        jsonRequest(exactFields, { "Content-Length": "8192" })
      )
    ).resolves.toEqual(expected);
    await expect(
      curriculumStandardInputFromRequest(missingContentTypeRequest)
    ).resolves.toEqual(expected);
  });

  it("rejects missing malformed oversized and control-bearing required text", async () => {
    for (const body of [
      requestBody({ code: undefined }),
      requestBody({ code: "c".repeat(81) }),
      requestBody({ code: "SCI/4/WEATHER" }),
      requestBody({ description: undefined }),
      requestBody({ description: "d".repeat(1001) }),
      requestBody({ description: "Weather\u0001patterns" }),
      requestBody({ gradeBand: undefined }),
      requestBody({ gradeBand: "g".repeat(81) }),
      requestBody({ gradeBand: "Grade\u007f4" }),
      requestBody({ subject: undefined })
    ]) {
      await expectInvalidBody(
        curriculumStandardInputFromRequest(jsonRequest(body))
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
      jsonRequest(requestBody({ apiKey: "should-not-cross-boundary" })),
      jsonRequest(requestBody({ description: { secret: "nested" } }))
    ]) {
      await expectInvalidBody(curriculumStandardInputFromRequest(request));
    }
  });

  it("enforces JSON content type and declared and actual body bounds", async () => {
    for (const request of [
      new Request(routeUrl, {
        body: JSON.stringify(requestBody()),
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      }),
      jsonRequest(requestBody(), { "Content-Length": "8193" }),
      jsonRequest(exactEnvelopeBody(8193)),
      new Request(routeUrl, { method: "POST" })
    ]) {
      await expectInvalidBody(curriculumStandardInputFromRequest(request));
    }
  });
});
