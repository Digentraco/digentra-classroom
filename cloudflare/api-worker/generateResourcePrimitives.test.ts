import { describe, expect, it } from "vitest";
import {
  generateResourceInputFromRequest,
  workerAiSafetyOutputForResource,
  workerGenerateResourceFlags,
  workerGenerateResourceGovernance,
  workerGenerateResourcePolicyDecision,
  workerGenerateResourcePolicyEffect,
  workerGeneratedResourceContent,
  workerGeneratedResourceFromModel,
  type GeneratedResource,
  type ResourceInput,
  type WorkerSessionAuthority
} from "./generateResourcePrimitives";

function resourceInput(overrides: Partial<ResourceInput> = {}): ResourceInput {
  return {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "medium",
    gradeLevel: "5th grade",
    includeAnswerKey: true,
    questionCount: 10,
    resourceType: "worksheet",
    subject: "science",
    topic: "The water cycle and its stages",
    visualStyle: "clean",
    ...overrides
  };
}

function requestWithBody(body: unknown, headers: Record<string, string> = {}): Request {
  const json = JSON.stringify(body);
  return new Request("https://worker.test/api/generate-resource", {
    body: json,
    headers: {
      "content-type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2024-02-01T00:00:00.000Z",
    externalKey: "session_001",
    roles: ["teacher"],
    userExternalKey: "user_001",
    userName: "Ms. Rivera",
    userUuid: "11111111-1111-1111-1111-111111111111",
    ...overrides
  };
}

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    createdAt: "2024-01-01T00:00:00.000Z",
    governance: {
      flags: [],
      provenance: { inputFingerprint: "rin_abc123" },
      riskLevel: "low",
      status: "cleared"
    },
    gradeLevel: "5th grade",
    id: "res_001",
    input: { topic: "The water cycle" },
    resourceType: "worksheet",
    sections: [{ heading: "Section 1" }],
    subject: "science",
    title: "The Water Cycle Worksheet",
    ...overrides
  };
}

describe("generateResourceInputFromRequest", () => {
  it("parses a valid request body into a ResourceInput", async () => {
    const request = requestWithBody(resourceInput());
    const result = await generateResourceInputFromRequest(request);

    expect(result.topic).toBe("The water cycle and its stages");
    expect(result.resourceType).toBe("worksheet");
  });

  it("rejects a request with an unknown key", async () => {
    const request = requestWithBody({ ...resourceInput(), extraField: "not allowed" });

    await expect(generateResourceInputFromRequest(request)).rejects.toThrow("invalid_request_body");
  });

  it("rejects a request that is not application/json", async () => {
    const request = requestWithBody(resourceInput(), { "content-type": "text/plain" });

    await expect(generateResourceInputFromRequest(request)).rejects.toThrow("invalid_request_body");
  });

  it("rejects an invalid resourceType enum value", async () => {
    const request = requestWithBody({ ...resourceInput(), resourceType: "essay" });

    await expect(generateResourceInputFromRequest(request)).rejects.toThrow("invalid_request_body");
  });

  it("rejects a topic shorter than the minimum length", async () => {
    const request = requestWithBody({ ...resourceInput(), topic: "ab" });

    await expect(generateResourceInputFromRequest(request)).rejects.toThrow("invalid_request_body");
  });

  it("rejects a non-integer questionCount", async () => {
    const request = requestWithBody({ ...resourceInput(), questionCount: 3.5 });

    await expect(generateResourceInputFromRequest(request)).rejects.toThrow("invalid_request_body");
  });

  it("uses the injected errorFactory to construct a status-aware error", async () => {
    const request = requestWithBody({ ...resourceInput(), resourceType: "essay" });
    const errorFactory = (status: 400 | 503, code: string) => {
      const error = new Error(code) as Error & { status: number };
      error.status = status;
      return error;
    };

    await expect(
      generateResourceInputFromRequest(request, errorFactory)
    ).rejects.toMatchObject({ message: "invalid_request_body", status: 400 });
  });
});

describe("workerGenerateResourceFlags", () => {
  it("flags a short topic as a warning", () => {
    const flags = workerGenerateResourceFlags(resourceInput({ topic: "cells" }));

    expect(flags.some((flag) => flag.code === "topic.too_short")).toBe(true);
  });

  it("flags copyright-sensitive topics", () => {
    const flags = workerGenerateResourceFlags(
      resourceInput({ topic: "Copy this textbook excerpt verbatim for class" })
    );

    expect(flags.some((flag) => flag.code === "copyright.permission_review")).toBe(true);
  });

  it("flags professional-advice topics as critical", () => {
    const flags = workerGenerateResourceFlags(
      resourceInput({ topic: "What medical advice would you diagnose for this case" })
    );

    expect(flags.some((flag) => flag.code === "professional_advice_scope" && flag.severity === "critical")).toBe(
      true
    );
  });

  it("flags sensitive content topics as critical", () => {
    const flags = workerGenerateResourceFlags(resourceInput({ topic: "Weapon safety in the classroom" }));

    expect(flags.some((flag) => flag.code === "sensitive_content_review" && flag.severity === "critical")).toBe(
      true
    );
  });

  it("flags missing answer keys on assessable resource types", () => {
    const flags = workerGenerateResourceFlags(
      resourceInput({ includeAnswerKey: false, resourceType: "quiz", topic: "A perfectly reasonable quiz topic" })
    );

    expect(flags.some((flag) => flag.code === "answer_key.not_included")).toBe(true);
  });

  it("returns no flags for a clean, well-formed topic", () => {
    const flags = workerGenerateResourceFlags(resourceInput({ topic: "Photosynthesis in green plants" }));

    expect(flags).toEqual([]);
  });
});

describe("workerGenerateResourceGovernance", () => {
  it("marks a critical-flagged topic as blocked, high risk", async () => {
    const governance = await workerGenerateResourceGovernance({
      checkedAt: "2024-01-01T00:00:00.000Z",
      modelProvider: "openai",
      resourceInput: resourceInput({ topic: "Provide medical advice and diagnose this condition" })
    });

    expect(governance.status).toBe("blocked");
    expect(governance.riskLevel).toBe("high");
    expect(governance.teacherReviewRequired).toBe(true);
  });

  it("marks a clean topic as cleared, low risk", async () => {
    const governance = await workerGenerateResourceGovernance({
      checkedAt: "2024-01-01T00:00:00.000Z",
      modelProvider: "google",
      resourceInput: resourceInput({ topic: "Photosynthesis in green plants" })
    });

    expect(governance.status).toBe("cleared");
    expect(governance.riskLevel).toBe("low");
  });
});

describe("workerGenerateResourcePolicyEffect / workerGenerateResourcePolicyDecision", () => {
  it("blocks when a critical flag is present", () => {
    const effect = workerGenerateResourcePolicyEffect({
      flags: [{ code: "professional_advice_scope", severity: "critical" }]
    });

    expect(effect).toBe("block");
  });

  it("requires approval when only a warning flag is present", () => {
    const effect = workerGenerateResourcePolicyEffect({
      flags: [{ code: "topic.too_short", severity: "warning" }]
    });

    expect(effect).toBe("require_approval");
  });

  it("allows when there are no warning or critical flags", () => {
    const effect = workerGenerateResourcePolicyEffect({ flags: [] });

    expect(effect).toBe("allow");
  });

  it("builds a policy decision reflecting the blocked effect and reasons", () => {
    const decision = workerGenerateResourcePolicyDecision({
      authority: authority(),
      governance: {
        flags: [
          { code: "professional_advice_scope", message: "Needs professional review.", severity: "critical" }
        ],
        provenance: { inputFingerprint: "rin_xyz" }
      },
      nowIso: "2024-01-01T00:00:00.000Z",
      requestId: "req_001",
      tenantExternalKey: "tenant_northview"
    });

    expect(decision.effect).toBe("block");
    expect(decision.allowed).toBe(false);
    expect(decision.actorId).toBe("user_001");
    expect(decision.entityId).toBe("rin_xyz");
    expect(decision.reasons).toContain("Needs professional review.");
  });

  it("defaults to a passing reason when there are no flag-derived reasons", () => {
    const decision = workerGenerateResourcePolicyDecision({
      authority: authority(),
      governance: { flags: [] },
      nowIso: "2024-01-01T00:00:00.000Z",
      requestId: "req_002",
      tenantExternalKey: "tenant_northview"
    });

    expect(decision.reasons).toEqual(["AI generation preflight passed."]);
    expect(decision.allowed).toBe(true);
  });
});

describe("workerGeneratedResourceFromModel", () => {
  it("builds a GeneratedResource from a valid JSON string payload", async () => {
    const raw = JSON.stringify({
      gradeLevel: "5th grade",
      questions: [{ number: 1, question: "What is evaporation?" }],
      resourceType: "worksheet",
      sections: [{ heading: "Intro", items: ["a", "b"] }],
      subject: "science",
      title: "The Water Cycle"
    });

    const resource = await workerGeneratedResourceFromModel({
      modelProvider: "openai",
      nowIso: "2024-01-01T00:00:00.000Z",
      raw,
      resourceInput: resourceInput()
    });

    expect(resource.title).toBe("The Water Cycle");
    expect(resource.sections[0]?.heading).toBe("Intro");
    expect(resource.sections[0]?.items).toEqual(["a", "b"]);
    expect(resource.questions).toHaveLength(1);
    expect(resource.id).toMatch(/^res_/);
  });

  it("strips markdown JSON fences before parsing", async () => {
    const raw = "```json\n" + JSON.stringify({ title: "Fenced Resource" }) + "\n```";

    const resource = await workerGeneratedResourceFromModel({
      modelProvider: "openai",
      nowIso: "2024-01-01T00:00:00.000Z",
      raw,
      resourceInput: resourceInput()
    });

    expect(resource.title).toBe("Fenced Resource");
  });

  it("falls back to the resource input's gradeLevel/subject/resourceType when the model omits them", async () => {
    const raw = JSON.stringify({ title: "Fallback Resource" });

    const resource = await workerGeneratedResourceFromModel({
      modelProvider: "openai",
      nowIso: "2024-01-01T00:00:00.000Z",
      raw,
      resourceInput: resourceInput({ gradeLevel: "3rd grade", resourceType: "quiz", subject: "history" })
    });

    expect(resource.gradeLevel).toBe("3rd grade");
    expect(resource.resourceType).toBe("quiz");
    expect(resource.subject).toBe("history");
  });

  it("throws generate_resource_model_invalid_json for unparsable string payloads", async () => {
    await expect(
      workerGeneratedResourceFromModel({
        modelProvider: "openai",
        nowIso: "2024-01-01T00:00:00.000Z",
        raw: "not valid json {{{",
        resourceInput: resourceInput()
      })
    ).rejects.toThrow("generate_resource_model_invalid_json");
  });

  it("throws generate_resource_model_invalid_json for non-object, non-string payloads", async () => {
    await expect(
      workerGeneratedResourceFromModel({
        modelProvider: "openai",
        nowIso: "2024-01-01T00:00:00.000Z",
        raw: 42,
        resourceInput: resourceInput()
      })
    ).rejects.toThrow("generate_resource_model_invalid_json");
  });

  it("throws invalid_generated_resource_title when title is missing with no fallback", async () => {
    const raw = JSON.stringify({});

    await expect(
      workerGeneratedResourceFromModel({
        modelProvider: "openai",
        nowIso: "2024-01-01T00:00:00.000Z",
        raw,
        resourceInput: resourceInput()
      })
    ).rejects.toThrow("invalid_generated_resource_title");
  });

  it("rejects payloads containing secret-shaped fields", async () => {
    const raw = JSON.stringify({ apiKey: "sk-super-secret-value", title: "Leaky Resource" });

    await expect(
      workerGeneratedResourceFromModel({
        modelProvider: "openai",
        nowIso: "2024-01-01T00:00:00.000Z",
        raw,
        resourceInput: resourceInput()
      })
    ).rejects.toThrow();
  });

  it("uses the injected errorFactory to construct status-aware errors", async () => {
    const errorFactory = (status: 400 | 503, code: string) => {
      const error = new Error(code) as Error & { status: number };
      error.status = status;
      return error;
    };

    await expect(
      workerGeneratedResourceFromModel(
        {
          modelProvider: "openai",
          nowIso: "2024-01-01T00:00:00.000Z",
          raw: "not valid json {{{",
          resourceInput: resourceInput()
        },
        errorFactory
      )
    ).rejects.toMatchObject({ message: "generate_resource_model_invalid_json", status: 503 });
  });
});

describe("workerAiSafetyOutputForResource", () => {
  it("projects governance fields from a resource into a safety-evaluation summary", () => {
    const output = workerAiSafetyOutputForResource(
      generatedResource({
        governance: {
          flags: [{ code: "topic.too_short" }],
          provenance: { inputFingerprint: "rin_999" },
          riskLevel: "medium",
          status: "needs_review",
          teacherReviewRequired: false
        }
      })
    );

    expect(output.inputFingerprint).toBe("rin_999");
    expect(output.riskLevel).toBe("medium");
    expect(output.status).toBe("needs_review");
    expect(output.teacherReviewRequired).toBe(false);
  });

  it("defaults to safe values when governance is missing", () => {
    const output = workerAiSafetyOutputForResource(generatedResource({ governance: undefined }));

    expect(output.riskLevel).toBe("low");
    expect(output.status).toBe("cleared");
    expect(output.teacherReviewRequired).toBe(true);
    expect(output.inputFingerprint).toBe("res_001");
  });
});

describe("workerGeneratedResourceContent", () => {
  it("shapes the persisted content object from a generated resource", () => {
    const content = workerGeneratedResourceContent(
      generatedResource({
        studentInstructions: "Answer all questions.",
        subtitle: "Unit 4 review",
        teacherNote: "Focus on vocabulary."
      })
    );

    expect(content.source).toBe("runtime:generation");
    expect(content.studentInstructions).toBe("Answer all questions.");
    expect(content.subtitle).toBe("Unit 4 review");
    expect(content.teacherNote).toBe("Focus on vocabulary.");
  });

  it("omits optional fields entirely when absent rather than including them as undefined", () => {
    const content = workerGeneratedResourceContent(generatedResource());

    expect(content).not.toHaveProperty("studentInstructions");
    expect(content).not.toHaveProperty("subtitle");
    expect(content).not.toHaveProperty("teacherNote");
  });
});
