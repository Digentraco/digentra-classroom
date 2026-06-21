import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  AiSafetyEvaluation,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAiSafetyInput
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  aiSafetyEvaluatedAuditMetadata,
  buildAiSafetyEvaluationSummary,
  createAiSafetyEvaluation,
  defaultAiSafetyPromptPolicyVersion,
  normalizeAiSafetyEvaluations,
  runAiSafetyEvaluationRecordWorkflow,
  runEnterpriseAiSafetyReadinessHardeningWorkflow
} from "./enterpriseAiSafety";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const now = new Date("2026-06-14T12:00:00.000Z");

function evaluation(overrides: Partial<AiSafetyEvaluation>): AiSafetyEvaluation {
  return {
    checkedAt: "2026-06-14T08:00:00.000Z",
    flags: [],
    gradeLevel: "Grade 4",
    id: "ai_eval_unit",
    inputFingerprint: "fingerprint_unit",
    modelProvider: "openai",
    promptPolicyVersion: "digentra-resource-policy-2026-06",
    resourceId: "resource_unit",
    resourceTitle: "Water Cycle",
    resourceType: "worksheet",
    riskLevel: "low",
    sourceTopic: "The water cycle",
    status: "cleared",
    subject: "science",
    teacherReviewRequired: false,
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(evaluations: AiSafetyEvaluation[]): EnterpriseSnapshot {
  return {
    aiSafetyEvaluations: evaluations,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

function snapshotWithTenant(
  evaluations: AiSafetyEvaluation[],
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...snapshot(evaluations),
    tenant: { id: tenantId }
  } as EnterpriseSnapshot;
}

const actor = {
  id: "admin_unit",
  name: "Admin Unit",
  tenantId: "tenant_unit"
};

function stateFile(evaluations: AiSafetyEvaluation[]): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: snapshot(evaluations),
    updatedAt: now.toISOString()
  };
}

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  const baseResource: GeneratedResource = {
    createdAt: "2026-06-14T08:00:00.000Z",
    gradeLevel: "Grade 4",
    governance: {
      checkedAt: "2026-06-14T08:01:00.000Z",
      copyrightNotice: "Use only permitted materials.",
      evaluationId: "ai_eval_resource",
      flags: [
        {
          code: "teacher_review",
          message: "Teacher review recommended.",
          severity: "warning"
        }
      ],
      modelProvider: "openai",
      provenance: {
        inputFingerprint: "fingerprint_resource",
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "medium",
      safetyNotice: "Review before classroom use.",
      status: "needs_review",
      teacherReviewRequired: true
    },
    id: "resource_unit",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 10,
      resourceType: "worksheet",
      subject: "science",
      topic: "The water cycle",
      visualStyle: "clean"
    },
    resourceType: "worksheet",
    sections: [],
    subject: "science",
    title: "Water Cycle Worksheet"
  };

  return {
    ...baseResource,
    ...overrides,
    input: {
      ...baseResource.input,
      ...overrides.input
    }
  };
}

function workflowDependencies(stateRef: { current: EnterpriseStateFile }) {
  return {
    assertTenantScoped: vi.fn((workflowActor: typeof actor, tenantId?: string) => {
      if (tenantId && tenantId !== workflowActor.tenantId) {
        throw new Error("Tenant mismatch");
      }
    }),
    buildEnterpriseProcurementReadinessPacket: vi.fn(
      (stateSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
        ({
          auditLogCount: auditLog.length,
          tenantId: stateSnapshot.tenant.id
        }) as unknown as EnterpriseProcurementReadinessPacket
    ),
    buildEnterpriseTrustEvidencePacket: vi.fn(
      (stateSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
        ({
          auditLogCount: auditLog.length,
          tenantId: stateSnapshot.tenant.id
        }) as unknown as EnterpriseTrustEvidencePacket
    ),
    createAuditLogEntry: vi.fn(
      (_actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["owner"],
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: actor.tenantId
      })
    ),
    loadState: vi.fn(async () => stateRef.current),
    now: () => now.toISOString(),
    updateState: vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.current = mutator(stateRef.current);
      return stateRef.current;
    })
  };
}

describe("enterprise AI safety", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("normalizes provenance defaults and sorts latest checks first", () => {
    const normalized = normalizeAiSafetyEvaluations(
      [
        evaluation({
          checkedAt: "2026-06-13T08:00:00.000Z",
          flags: undefined as unknown as AiSafetyEvaluation["flags"],
          id: "eval_old",
          inputFingerprint: "",
          promptPolicyVersion: "",
          sourceTopic: "",
          teacherReviewRequired: undefined as unknown as boolean,
          tenantId: undefined
        }),
        evaluation({
          checkedAt: "",
          id: "eval_now"
        })
      ],
      "tenant_normalized"
    );

    expect(defaultAiSafetyPromptPolicyVersion).toBe("digentra-resource-policy-2026-06");
    expect(normalized.map((item) => item.id)).toEqual(["eval_now", "eval_old"]);
    expect(normalized[0]).toMatchObject({
      checkedAt: now.toISOString(),
      tenantId: "tenant_unit"
    });
    expect(normalized[1]).toMatchObject({
      flags: [],
      inputFingerprint: "eval_old",
      promptPolicyVersion: defaultAiSafetyPromptPolicyVersion,
      sourceTopic: "Unknown topic",
      teacherReviewRequired: true,
      tenantId: "tenant_normalized"
    });
  });

  it("summarizes AI safety status and high-risk counts", () => {
    const summary = buildAiSafetyEvaluationSummary(
      snapshot([
        evaluation({ id: "cleared", status: "cleared", riskLevel: "low" }),
        evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" }),
        evaluation({ id: "blocked_high", status: "blocked", riskLevel: "high" }),
        evaluation({ id: "cleared_high", status: "cleared", riskLevel: "high" })
      ])
    );

    expect(summary).toMatchObject({
      blocked: 1,
      cleared: 2,
      highRisk: 2,
      needsReview: 1,
      tenantId: "tenant_unit",
      total: 4
    });
    expect(summary.generatedAt).toBe(now.toISOString());
    expect(summary.evaluations).toHaveLength(4);
  });

  it("creates AI safety evaluations and audit metadata from generated resource governance", () => {
    const resource = generatedResource();

    const createdEvaluation = createAiSafetyEvaluation(resource, actor);

    expect(createdEvaluation).toMatchObject({
      flags: [
        {
          code: "teacher_review",
          severity: "warning"
        }
      ],
      generatedById: actor.id,
      generatedByName: actor.name,
      id: "ai_eval_resource",
      inputFingerprint: "fingerprint_resource",
      modelProvider: "openai",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      resourceId: "resource_unit",
      riskLevel: "medium",
      sourceTopic: "The water cycle",
      status: "needs_review",
      teacherReviewRequired: true,
      tenantId: "tenant_unit"
    });
    expect(aiSafetyEvaluatedAuditMetadata(createdEvaluation)).toEqual({
      flagCount: 1,
      inputFingerprint: "fingerprint_resource",
      modelProvider: "openai",
      resourceId: "resource_unit",
      resourceType: "worksheet",
      riskLevel: "medium",
      status: "needs_review"
    });
  });

  it("records generated resource AI safety evaluation through live state workflow", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({
          id: "ai_eval_resource",
          resourceTitle: "Stale Resource",
          status: "cleared"
        })
      ])
    };
    const dependencies = workflowDependencies(stateRef);

    const snapshotResult = await runAiSafetyEvaluationRecordWorkflow({
      actor,
      dependencies,
      resource: generatedResource()
    });

    expect(snapshotResult.aiSafetyEvaluations).toEqual([
      expect.objectContaining({
        id: "ai_eval_resource",
        resourceTitle: "Water Cycle Worksheet",
        riskLevel: "medium",
        status: "needs_review"
      })
    ]);
    expect(stateRef.current.auditLog).toEqual([
      expect.objectContaining({
        action: "ai.safety.evaluated",
        entityId: "ai_eval_resource",
        entityType: "ai_safety_evaluation",
        metadata: expect.objectContaining({
          flagCount: 1,
          inputFingerprint: "fingerprint_resource",
          resourceId: "resource_unit",
          riskLevel: "medium",
          status: "needs_review"
        })
      })
    ]);
  });

  it("rejects generated resource safety recording when governance metadata is missing", async () => {
    const stateRef = {
      current: stateFile([])
    };
    const dependencies = workflowDependencies(stateRef);
    const resourceWithoutGovernance = {
      ...generatedResource(),
      governance: undefined
    };

    await expect(
      runAiSafetyEvaluationRecordWorkflow({
        actor,
        dependencies,
        resource: resourceWithoutGovernance
      })
    ).rejects.toMatchObject({
      message: "Generated resource is missing governance metadata.",
      status: 400
    });
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed AI safety evaluation resources before state access", async () => {
    const stateRef = {
      current: stateFile([])
    };
    const dependencies = workflowDependencies(stateRef);
    const baseResource = generatedResource();
    const malformedResource = {
      ...baseResource,
      governance: {
        ...baseResource.governance,
        evaluationId: "../ai_eval_escape"
      },
      tenantId: "tenant_escape",
      title: "Unsafe\u0000Resource",
      input: {
        ...baseResource.input,
        topic: "Unsafe\u0000topic"
      }
    } as unknown as GeneratedResource;

    await expect(
      runAiSafetyEvaluationRecordWorkflow({
        actor,
        dependencies,
        resource: malformedResource
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        "Enterprise AI safety evaluation resource input is invalid"
      ),
      status: 400
    });

    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("hardens flagged evaluations and records review audit metadata from live state", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" }),
        evaluation({ id: "cleared_high", status: "cleared", riskLevel: "high" }),
        evaluation({ id: "already_clear", status: "cleared", riskLevel: "low" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: { reviewNote: "Reviewed for launch." }
    });

    expect(result.reviewedEvaluationIds).toEqual(["needs_review", "cleared_high"]);
    expect(result.snapshot.aiSafetyEvaluations).toEqual([
      expect.objectContaining({
        checkedAt: now.toISOString(),
        id: "needs_review",
        riskLevel: "low",
        status: "cleared",
        teacherReviewRequired: false
      }),
      expect.objectContaining({
        checkedAt: now.toISOString(),
        id: "cleared_high",
        riskLevel: "low",
        status: "cleared",
        teacherReviewRequired: false
      }),
      expect.objectContaining({
        id: "already_clear",
        riskLevel: "low",
        status: "cleared"
      })
    ]);
    expect(dependencies.createAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(stateRef.current.auditLog.map((entry) => entry.metadata)).toEqual([
      expect.objectContaining({
        hardening: true,
        previousRiskLevel: "medium",
        previousStatus: "needs_review",
        reviewNote: "Reviewed for launch."
      }),
      expect.objectContaining({
        hardening: true,
        previousRiskLevel: "high",
        previousStatus: "cleared",
        reviewNote: "Reviewed for launch."
      })
    ]);
  });

  it("hardens flagged evaluations from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "stale_clear", status: "cleared", riskLevel: "low" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);
    const baseSnapshot = snapshot([
      evaluation({ id: "postgres_review", status: "needs_review", riskLevel: "medium" }),
      evaluation({ id: "postgres_clear", status: "cleared", riskLevel: "low" })
    ]);

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      baseSnapshot,
      dependencies,
      request: { reviewNote: "Authoritative Postgres review." }
    });

    expect(result.reviewedEvaluationIds).toEqual(["postgres_review"]);
    expect(result.snapshot.aiSafetyEvaluations).toEqual([
      expect.objectContaining({
        id: "postgres_review",
        riskLevel: "low",
        status: "cleared",
        teacherReviewRequired: false
      }),
      expect.objectContaining({
        id: "postgres_clear",
        riskLevel: "low",
        status: "cleared"
      })
    ]);
    expect(stateRef.current.snapshot.aiSafetyEvaluations.map((item) => item.id)).toEqual([
      "postgres_review",
      "postgres_clear"
    ]);
    expect(stateRef.current.auditLog).toEqual([
      expect.objectContaining({
        action: "ai.safety.reviewed",
        entityId: "postgres_review",
        metadata: expect.objectContaining({
          reviewNote: "Authoritative Postgres review."
        })
      })
    ]);
  });

  it("persists production AI safety readiness through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot([
      evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" }),
      evaluation({ id: "blocked_high", status: "blocked", riskLevel: "high" }),
      evaluation({ id: "already_clear", status: "cleared", riskLevel: "low" })
    ]);
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "ai.safety.evaluated",
        actorId: "teacher_unit",
        actorName: "Teacher Unit",
        actorRoles: ["teacher"],
        createdAt: "2026-06-14T08:00:00.000Z",
        entityId: "needs_review",
        entityType: "ai_safety_evaluation",
        id: "audit_existing",
        metadata: {},
        tenantId: actor.tenantId
      }
    ];
    const dependencies = workflowDependencies({
      current: stateFile([evaluation({ id: "stale_file", status: "cleared", riskLevel: "low" })])
    });
    dependencies.loadState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not load JSON state.");
    });
    dependencies.updateState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not mutate JSON state.");
    });
    const persistAiSafetyReadinessMutationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot: persistedSnapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.entityId)).toEqual([
          "needs_review",
          "blocked_high"
        ]);
        expect(persistedSnapshot.aiSafetyEvaluations).toEqual([
          expect.objectContaining({
            checkedAt: now.toISOString(),
            id: "needs_review",
            riskLevel: "low",
            status: "cleared",
            teacherReviewRequired: false
          }),
          expect.objectContaining({
            checkedAt: now.toISOString(),
            id: "blocked_high",
            riskLevel: "low",
            status: "cleared",
            teacherReviewRequired: false
          }),
          expect.objectContaining({
            id: "already_clear",
            riskLevel: "low",
            status: "cleared"
          })
        ]);
        return persistedSnapshot;
      }
    );
    dependencies.buildEnterpriseProcurementReadinessPacket.mockImplementation(
      (packetSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => {
        expect(packetSnapshot.aiSafetyEvaluations.every((item) => item.status === "cleared")).toBe(true);
        expect(auditLog.map((entry) => entry.id)).toEqual([
          "audit_needs_review",
          "audit_blocked_high",
          "audit_existing"
        ]);
        return {
          auditLogCount: auditLog.length,
          tenantId: packetSnapshot.tenant.id
        } as unknown as EnterpriseProcurementReadinessPacket;
      }
    );
    dependencies.buildEnterpriseTrustEvidencePacket.mockImplementation(
      (packetSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
        ({
          auditLogCount: auditLog.length,
          tenantId: packetSnapshot.tenant.id
        }) as unknown as EnterpriseTrustEvidencePacket
    );

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        ...dependencies,
        persistAiSafetyReadinessMutationToPostgres
      },
      request: { reviewNote: "Production AI safety review." }
    });

    expect(result.reviewedEvaluationIds).toEqual(["needs_review", "blocked_high"]);
    expect(result.aiSafetySummary).toMatchObject({
      blocked: 0,
      highRisk: 0,
      needsReview: 0,
      tenantId: "tenant_unit"
    });
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(persistAiSafetyReadinessMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production AI safety readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const dependencies = workflowDependencies({
      current: stateFile([evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" })])
    });
    dependencies.loadState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not load JSON state.");
    });
    dependencies.updateState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not mutate JSON state.");
    });

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: { reviewNote: "Reviewed cross-tenant live state." }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative AI safety readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.assertTenantScoped).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("keeps production AI safety readiness idempotent without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot([
      evaluation({ id: "already_clear", status: "cleared", riskLevel: "low" })
    ]);
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "ai.safety.reviewed",
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["owner"],
        createdAt: now.toISOString(),
        entityId: "already_clear",
        entityType: "ai_safety_evaluation",
        id: "audit_already_clear",
        metadata: { status: "cleared" },
        tenantId: actor.tenantId
      }
    ];
    const dependencies = workflowDependencies({
      current: stateFile([evaluation({ id: "stale_file", status: "needs_review", riskLevel: "medium" })])
    });
    dependencies.loadState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not load JSON state.");
    });
    dependencies.updateState.mockImplementationOnce(async () => {
      throw new Error("Production AI safety readiness must not mutate JSON state.");
    });
    const persistAiSafetyReadinessMutationToPostgres = vi.fn(async () => {
      throw new Error("Cleared AI safety readiness should not persist a no-op.");
    });
    dependencies.buildEnterpriseProcurementReadinessPacket.mockImplementation(
      (_snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => {
        expect(auditLog).toBe(baseAuditLog);
        return {
          auditLogCount: auditLog.length,
          tenantId: actor.tenantId
        } as unknown as EnterpriseProcurementReadinessPacket;
      }
    );
    dependencies.buildEnterpriseTrustEvidencePacket.mockImplementation(
      (_snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => {
        expect(auditLog).toBe(baseAuditLog);
        return {
          auditLogCount: auditLog.length,
          tenantId: actor.tenantId
        } as unknown as EnterpriseTrustEvidencePacket;
      }
    );

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        ...dependencies,
        persistAiSafetyReadinessMutationToPostgres
      },
      request: {}
    });

    expect(result.reviewedEvaluationIds).toEqual([]);
    expect(result.aiSafetySummary.needsReview).toBe(0);
    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(persistAiSafetyReadinessMutationToPostgres).not.toHaveBeenCalled();
  });

  it("returns evidence packets without writing when no evaluations are flagged", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "already_clear", status: "cleared", riskLevel: "low" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: {}
    });

    expect(result.reviewedEvaluationIds).toEqual([]);
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).toHaveBeenCalledWith(
      stateRef.current.snapshot,
      []
    );
  });

  it("requires an explicit review note before clearing flagged evaluations", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: {}
      })
    ).rejects.toMatchObject({
      message:
        "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared.",
      status: 400
    });

    expect(dependencies.loadState).toHaveBeenCalledTimes(1);
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects malformed AI safety hardening input before state access", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "needs_review", status: "needs_review", riskLevel: "medium" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: {
          reviewNote: "Unsafe\u0000review",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseAiSafetyInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise AI safety hardening input is invalid"),
      status: 400
    });

    expect(dependencies.loadState).not.toHaveBeenCalled();
    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.assertTenantScoped).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant AI safety base snapshots before review mutation or evidence", async () => {
    const stateRef = {
      current: {
        ...stateFile([]),
        snapshot: snapshotWithTenant(
          [evaluation({ id: "cross_base", status: "needs_review", riskLevel: "medium" })],
          "tenant_escape"
        )
      }
    };
    const dependencies = workflowDependencies(stateRef);

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: { reviewNote: "Reviewed cross-tenant live state." }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(dependencies.updateState).not.toHaveBeenCalled();
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant AI safety live state before review audit creation", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "cross_live", status: "needs_review", riskLevel: "medium" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.updateState.mockImplementationOnce(async (mutator) => {
      const liveState = {
        ...stateRef.current,
        snapshot: snapshotWithTenant(
          [evaluation({ id: "cross_live", status: "needs_review", riskLevel: "medium" })],
          "tenant_escape"
        )
      };
      stateRef.current = mutator(liveState);
      return stateRef.current;
    });

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: { reviewNote: "Reviewed cross-tenant live state." }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(dependencies.updateState).toHaveBeenCalledTimes(1);
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant AI safety final state before evidence packets", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "cross_final", status: "needs_review", riskLevel: "medium" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.updateState.mockImplementationOnce(async (mutator) => {
      const nextState = mutator(stateRef.current);
      stateRef.current = {
        ...nextState,
        snapshot: snapshotWithTenant(nextState.snapshot.aiSafetyEvaluations, "tenant_escape")
      };
      return stateRef.current;
    });

    await expect(
      runEnterpriseAiSafetyReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: { reviewNote: "Reviewed cross-tenant final state." }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(dependencies.updateState).toHaveBeenCalledTimes(1);
    expect(dependencies.createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(dependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(dependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rechecks live state before writing review audits", async () => {
    const stateRef = {
      current: stateFile([
        evaluation({ id: "concurrent_review", status: "needs_review", riskLevel: "medium" })
      ])
    };
    const dependencies = workflowDependencies(stateRef);
    dependencies.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.current = {
        ...stateRef.current,
        snapshot: snapshot([
          evaluation({ id: "concurrent_review", status: "cleared", riskLevel: "low" })
        ])
      };
      stateRef.current = mutator(stateRef.current);
      return stateRef.current;
    });

    const result = await runEnterpriseAiSafetyReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: { reviewNote: "Reviewed concurrent AI safety state." }
    });

    expect(result.reviewedEvaluationIds).toEqual([]);
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
    expect(result.snapshot.aiSafetyEvaluations[0]).toMatchObject({
      id: "concurrent_review",
      riskLevel: "low",
      status: "cleared"
    });
  });
});
