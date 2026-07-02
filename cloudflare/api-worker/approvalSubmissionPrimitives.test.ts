import { describe, expect, it } from "vitest";
import {
  approvalSubmissionGeneratedResource,
  approvalSubmissionId,
  approvalSubmissionInputFromRequest,
  approvalSubmissionOptionalId,
  approvalSubmissionResourceTypes,
  approvalSubmissionSafeTextPattern,
  approvalSubmissionSubjects,
  approvalSubmissionText
} from "./approvalSubmissionPrimitives";

class WorkerStyleApprovalSubmissionError extends Error {
  code = "invalid_request_body";
  status = 400;

  constructor() {
    super("worker_style_invalid_request_body");
  }
}

function validGeneratedResource(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    gradeLevel: "Grade 6",
    id: "resource_001",
    input: {
      colorMode: "color",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "Grade 6",
      includeAnswerKey: true,
      questionCount: 8,
      resourceType: "worksheet",
      subject: "science",
      topic: "Photosynthesis",
      visualStyle: "clean"
    },
    questions: [{ prompt: "What do plants need?" }],
    resourceType: "worksheet",
    sections: [{ title: "Warm up" }],
    subject: "science",
    title: "Photosynthesis worksheet",
    ...overrides
  };
}

function validSubmission(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    requestType: "resource",
    resource: validGeneratedResource(),
    resourceType: "worksheet",
    riskFlags: ["teacher_review"],
    subject: "science",
    title: "Submit photosynthesis worksheet",
    ...overrides
  };
}

function jsonRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://api.digentra.test/api/enterprise/approval-submissions", {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker approval submission primitives", () => {
  it("parses bounded approval submission request bodies", async () => {
    const parsed = await approvalSubmissionInputFromRequest(jsonRequest(validSubmission({
      organizationUnitId: "ou_science",
      reviewerNote: "Ready for review",
      templateId: "tmpl_001",
      templateTitle: "Science worksheet template",
      templateVersion: 4,
      templateVersionId: "tmplv_004"
    })));

    expect(parsed).toMatchObject({
      organizationUnitId: "ou_science",
      requestType: "resource",
      resourceType: "worksheet",
      reviewerNote: "Ready for review",
      riskFlags: ["teacher_review"],
      subject: "science",
      templateId: "tmpl_001",
      templateTitle: "Science worksheet template",
      templateVersion: 4,
      templateVersionId: "tmplv_004",
      title: "Submit photosynthesis worksheet"
    });
    expect(parsed.resource).toMatchObject({
      id: "resource_001",
      resourceType: "worksheet",
      subject: "science"
    });
  });

  it("fails closed for invalid keys, content type, timestamps, and resource mismatches", async () => {
    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission({ unexpected: true })))
    ).rejects.toThrow("invalid_request_body");
    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission(), {
        "Content-Type": "text/plain"
      }))
    ).rejects.toThrow("invalid_request_body");
    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission({
        resource: validGeneratedResource({
          createdAt: new Date(Date.now() + 600_000).toISOString()
        })
      })))
    ).rejects.toThrow("invalid_request_body");
    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission({
        resource: validGeneratedResource({
          input: {
            ...validGeneratedResource().input as Record<string, unknown>,
            subject: "history"
          }
        })
      })))
    ).rejects.toThrow("invalid_request_body");
  });

  it("enforces template-version submission invariants", async () => {
    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission({
        requestType: "template_version",
        templateId: "tmpl_001",
        templateVersion: 3
      })))
    ).rejects.toThrow("invalid_request_body");

    await expect(
      approvalSubmissionInputFromRequest(jsonRequest(validSubmission({
        requestType: "template_version",
        templateId: "tmpl_001",
        templateVersion: 3,
        templateVersionId: "tmplv_003"
      })))
    ).resolves.toMatchObject({
      requestType: "template_version",
      templateId: "tmpl_001",
      templateVersion: 3,
      templateVersionId: "tmplv_003"
    });
  });

  it("keeps approval validators reusable without admitting unsafe text or ids", () => {
    expect(approvalSubmissionResourceTypes.has("worksheet")).toBe(true);
    expect(approvalSubmissionSubjects.has("science")).toBe(true);
    expect(approvalSubmissionSafeTextPattern.test("Clean text")).toBe(true);
    expect(approvalSubmissionSafeTextPattern.test("bad\u0000text")).toBe(false);
    expect(approvalSubmissionText({ maxLength: 12, value: " Trimmed " })).toBe("Trimmed");
    expect(() => approvalSubmissionText({ maxLength: 4, value: "too long" })).toThrow(
      "invalid_request_body"
    );
    expect(approvalSubmissionId("template:001")).toBe("template:001");
    expect(approvalSubmissionOptionalId("")).toBeUndefined();
    expect(() => approvalSubmissionId("../template")).toThrow("invalid_request_body");
  });

  it("preserves caller-owned Worker error factories", async () => {
    await expect(
      approvalSubmissionInputFromRequest(
        jsonRequest(validSubmission({ unexpected: true })),
        () => new WorkerStyleApprovalSubmissionError()
      )
    ).rejects.toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    expect(() =>
      approvalSubmissionGeneratedResource(
        {
          ...validGeneratedResource(),
          governance: "raw"
        },
        () => new WorkerStyleApprovalSubmissionError()
      )
    ).toThrow("worker_style_invalid_request_body");
  });
});
