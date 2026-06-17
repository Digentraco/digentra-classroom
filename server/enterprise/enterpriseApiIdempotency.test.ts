import type { Request } from "express";
import { describe, expect, it } from "vitest";
import {
  enterpriseIdempotencyRequestHash,
  idempotencyKeyFromRequest
} from "./enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

function requestWithHeader(value: string | undefined): Request {
  return {
    header(name: string) {
      return name.toLowerCase() === "idempotency-key" ? value : undefined;
    }
  } as unknown as Request;
}

describe("enterprise API idempotency", () => {
  it("normalizes request bodies before hashing", () => {
    const first = enterpriseIdempotencyRequestHash({
      body: {
        input: {
          difficulty: "medium",
          prompt: "Create a formative assessment."
        },
        metadata: {
          source: "lesson",
          unit: "fractions"
        }
      },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "post",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const second = enterpriseIdempotencyRequestHash({
      body: {
        metadata: {
          unit: "fractions",
          source: "lesson"
        },
        input: {
          prompt: "Create a formative assessment.",
          difficulty: "medium"
        }
      },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it("requires a safe idempotency key header", () => {
    expect(idempotencyKeyFromRequest(requestWithHeader(" ai-job:unit:001 "))).toBe("ai-job:unit:001");
    expect(() => idempotencyKeyFromRequest(requestWithHeader(undefined))).toThrow(EnterpriseRepositoryError);
    expect(() => idempotencyKeyFromRequest(requestWithHeader("bad key with spaces"))).toThrow(
      "Idempotency-Key must be 8-160 characters"
    );
  });
});
