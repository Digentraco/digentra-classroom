import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import { defaultResourceInput } from "../../src/features/resource-generation/options";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type {
  AuditLogEntry,
  CreateEnterpriseReportExportInput,
  CreateRiskRemediationPlanResult,
  CreateSessionPolicyExceptionApprovalInput,
  EnterpriseSession,
  EnterpriseSnapshot,
  HardenEnterpriseRenewalReadinessResult,
  SessionPolicyExceptionApproval,
  UpdateAdminNotificationInput,
  UpdateCompliancePolicyRuleInput,
  UpdateSessionPolicyExceptionApprovalInput
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";
import type { AiGenerationPolicyPreflightResult } from "./enterpriseAiPolicyPreflight";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const ownerActor: EnterpriseActor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Avery Coleman",
  email: "avery.coleman@northview.edu",
  roles: ["owner", "school_admin", "curriculum_lead"]
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function riskySession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-18T00:00:00.000Z",
    deviceName: "Untrusted exception test device",
    deviceTrustLevel: "untrusted",
    expiresAt: "2030-06-25T00:00:00.000Z",
    id: "session_policy_exception_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-18T00:00:00.000Z",
    roles: ["owner"],
    status: "active",
    tenantId: ownerActor.tenantId,
    userEmail: ownerActor.email,
    userId: ownerActor.id,
    userName: ownerActor.name,
    ...overrides
  };
}

function snapshotWithRiskySession(tenantId = ownerActor.tenantId): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    adminNotifications: [],
    reviewTasks: [],
    sessionPolicyExceptionApprovals: [],
    sessions: [riskySession({ tenantId })],
    tenant: {
      ...snapshot.tenant,
      id: tenantId
    }
  };
}

function pendingSessionPolicyApproval(
  overrides: Partial<SessionPolicyExceptionApproval> = {}
): SessionPolicyExceptionApproval {
  return {
    createdAt: "2026-06-18T00:00:00.000Z",
    deviceName: "Untrusted exception test device",
    exceptionTtlHours: 8,
    id: "session_policy_exception_unit_approval",
    ipAddress: "127.0.0.1",
    mobileRecoveryRequired: true,
    privilegedSession: true,
    reasonCodes: ["untrusted_device"],
    recommendedAction: "Require device trust attestation or revoke the session.",
    requestedById: ownerActor.id,
    requestedByName: ownerActor.name,
    reviewDueAt: "2026-06-18T04:00:00.000Z",
    riskLevel: "high",
    riskScore: 72,
    sessionId: "session_policy_exception_unit",
    status: "pending",
    tenantId: ownerActor.tenantId,
    userId: ownerActor.id,
    userName: ownerActor.name,
    ...overrides
  };
}

function snapshotWithTenant(
  snapshot: EnterpriseSnapshot,
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...clone(snapshot),
    tenant: {
      ...snapshot.tenant,
      id: tenantId
    }
  };
}

async function loadRepositoryWithKernelMocks(
  mutatePersistedSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot,
  initialSnapshot = snapshotWithRiskySession()
) {
  vi.resetModules();

  const currentState: EnterpriseStateFile = {
    auditLog: [],
    schemaVersion: 1,
    snapshot: initialSnapshot,
    updatedAt: "2026-06-18T00:00:00.000Z"
  };
  const assertTenantScoped = vi.fn((actor: EnterpriseActor, tenantId?: string) => {
    if (tenantId !== actor.tenantId) {
      throw new Error("Tenant mismatch");
    }
  });
  const createAuditLogEntry = vi.fn(
    (
      actor: EnterpriseActor,
      action: AuditLogEntry["action"],
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry => ({
      action,
      actorId: actor.id,
      actorName: actor.name,
      actorRoles: actor.roles,
      createdAt: "2026-06-18T00:00:00.000Z",
      entityId,
      entityType,
      id: `audit_${String(action)}_${String(entityId ?? "enterprise")}`,
      metadata,
      tenantId: actor.tenantId
    })
  );
  const loadState = vi.fn(async () => currentState);
  const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
    const nextState = mutator(currentState);

    return {
      ...nextState,
      snapshot: mutatePersistedSnapshot(nextState.snapshot)
    };
  });
  const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
    async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
      collections: 1,
      records: 1,
      singletons: 0
    })
  );
  const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async (result) => result);

  vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
    const original =
      await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

    return {
      ...original,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    };
  });
  vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
    const original =
      await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

    return {
      ...original,
      mirrorEnterpriseOperationalStateToPostgres,
      maybeMirrorEnterpriseOperationalResultToPostgres,
      maybeMirrorEnterpriseOperationalSnapshotToPostgres: vi.fn(
        async (snapshot: EnterpriseSnapshot) => snapshot
      )
    };
  });

  return {
    mirrorEnterpriseOperationalStateToPostgres,
    module: await import("./enterpriseRepository"),
    maybeMirrorEnterpriseOperationalResultToPostgres,
    updateState
  };
}

let tempDir: string | undefined;
let previousStateFile: string | undefined;

async function loadRepository() {
  vi.resetModules();
  return import("./enterpriseRepository");
}

beforeEach(async () => {
  previousStateFile = process.env.ENTERPRISE_STATE_FILE;
  tempDir = await mkdtemp(path.join(tmpdir(), "digentra-enterprise-test-"));
  process.env.ENTERPRISE_STATE_FILE = path.join(tempDir, "enterprise-state.json");
});

afterEach(async () => {
  vi.doUnmock("./enterpriseAdoptionReadinessWorkflow");
  vi.doUnmock("./enterpriseAiPolicyPreflight");
  vi.doUnmock("./enterpriseCompliancePolicyMutation");
  vi.doUnmock("./enterpriseCustomerSuccessMutation");
  vi.doUnmock("./enterpriseReportExport");
  vi.doUnmock("./enterpriseRiskRemediation");
  vi.doUnmock("./enterpriseRenewalReadinessWorkflow");
  vi.doUnmock("./enterpriseLmsReadinessWorkflow");
  vi.doUnmock("./enterpriseLaunchReadinessWorkflow");
  vi.doUnmock("./enterpriseOperationalStatusMutation");
  vi.doUnmock("./enterpriseRepositoryKernel");
  vi.doUnmock("./enterprisePostgresLearningWrites");
  vi.doUnmock("./enterprisePostgresGovernanceWrites");
  vi.doUnmock("./enterprisePostgresOperationalRecords");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();

  if (previousStateFile === undefined) {
    delete process.env.ENTERPRISE_STATE_FILE;
  } else {
    process.env.ENTERPRISE_STATE_FILE = previousStateFile;
  }

  if (tempDir) {
    await rm(tempDir, { force: true, recursive: true });
  }
});

describe("enterprise repository hardening", () => {
  it("rejects malformed session policy exception requests before state file access", async () => {
    const { createSessionPolicyExceptionApproval } = await loadRepository();

    await expect(
      createSessionPolicyExceptionApproval(
        {
          reviewerNote: "bad\u0000note",
          sessionId: "../session",
          tenantId: "attacker_tenant"
        } as unknown as CreateSessionPolicyExceptionApprovalInput,
        ownerActor
      )
    ).rejects.toThrow("Enterprise session policy exception approval input is invalid");

    await expect(access(process.env.ENTERPRISE_STATE_FILE!)).rejects.toThrow();
  });

  it("rejects malformed session policy exception review input before state file access", async () => {
    const { updateSessionPolicyExceptionApproval } = await loadRepository();

    await expect(
      updateSessionPolicyExceptionApproval(
        {
          id: "../approval",
          reviewerNote: "bad\u0000note",
          status: "pending",
          tenantId: "attacker_tenant"
        } as unknown as UpdateSessionPolicyExceptionApprovalInput,
        ownerActor
      )
    ).rejects.toThrow("Enterprise session policy exception review input is invalid");

    await expect(access(process.env.ENTERPRISE_STATE_FILE!)).rejects.toThrow();
  });

  it("rejects cross-tenant session policy exception approval base snapshots before state access", async () => {
    const { createSessionPolicyExceptionApproval } = await loadRepository();

    await expect(
      createSessionPolicyExceptionApproval(
        {
          sessionId: "session_policy_exception_unit"
        },
        ownerActor,
        snapshotWithRiskySession("tenant_escape")
      )
    ).rejects.toThrow("Requested record does not belong to the active tenant.");

    await expect(access(process.env.ENTERPRISE_STATE_FILE!)).rejects.toThrow();
  });

  it("rejects cross-tenant session policy exception review base snapshots before state access", async () => {
    const { updateSessionPolicyExceptionApproval } = await loadRepository();
    const baseSnapshot = snapshotWithRiskySession("tenant_escape");
    baseSnapshot.sessionPolicyExceptionApprovals = [
      pendingSessionPolicyApproval({ tenantId: "tenant_escape" })
    ];

    await expect(
      updateSessionPolicyExceptionApproval(
        {
          id: "session_policy_exception_unit_approval",
          status: "approved"
        },
        ownerActor,
        baseSnapshot
      )
    ).rejects.toThrow("Requested record does not belong to the active tenant.");

    await expect(access(process.env.ENTERPRISE_STATE_FILE!)).rejects.toThrow();
  });

  it("rejects cross-tenant session policy exception approval final state before mirroring", async () => {
    const {
      maybeMirrorEnterpriseOperationalResultToPostgres,
      module: { createSessionPolicyExceptionApproval },
      updateState
    } = await loadRepositoryWithKernelMocks((snapshot) =>
      snapshotWithTenant(snapshot, "tenant_escape")
    );

    await expect(
      createSessionPolicyExceptionApproval(
        {
          sessionId: "session_policy_exception_unit"
        },
        ownerActor
      )
    ).rejects.toThrow("Tenant mismatch");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant session policy exception review final approval before mirroring", async () => {
    const initialSnapshot = snapshotWithRiskySession();
    initialSnapshot.sessionPolicyExceptionApprovals = [pendingSessionPolicyApproval()];
    const {
      maybeMirrorEnterpriseOperationalResultToPostgres,
      module: { updateSessionPolicyExceptionApproval },
      updateState
    } = await loadRepositoryWithKernelMocks(
      (snapshot) => ({
        ...snapshot,
        sessionPolicyExceptionApprovals: snapshot.sessionPolicyExceptionApprovals.map(
          (approval) => ({
            ...approval,
            tenantId: "tenant_escape"
          })
        )
      }),
      initialSnapshot
    );

    await expect(
      updateSessionPolicyExceptionApproval(
        {
          id: "session_policy_exception_unit_approval",
          status: "approved"
        },
        ownerActor
      )
    ).rejects.toThrow("Tenant mismatch");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("writes production session policy exception approval through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshotWithRiskySession();
    const {
      maybeMirrorEnterpriseOperationalResultToPostgres,
      mirrorEnterpriseOperationalStateToPostgres,
      module: { createSessionPolicyExceptionApproval },
      updateState
    } = await loadRepositoryWithKernelMocks((snapshot) => snapshot, baseSnapshot);

    const result = await createSessionPolicyExceptionApproval(
      {
        reviewerNote: "Allow temporary admin recovery after trust review.",
        sessionId: "session_policy_exception_unit"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result.approval).toMatchObject({
      sessionId: "session_policy_exception_unit",
      status: "pending",
      tenantId: ownerActor.tenantId
    });
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionPolicyExceptionApprovals: [
          expect.objectContaining({
            sessionId: "session_policy_exception_unit",
            status: "pending",
            tenantId: ownerActor.tenantId
          })
        ],
        tenant: expect.objectContaining({ id: ownerActor.tenantId })
      }),
      expect.arrayContaining([
        expect.objectContaining({
          action: "review.task.created",
          entityType: "review_task",
          tenantId: ownerActor.tenantId
        }),
        expect.objectContaining({
          action: "session.policy_exception.requested",
          entityId: "session_policy_exception_unit",
          entityType: "session",
          tenantId: ownerActor.tenantId
        })
      ])
    );
  });

  it("writes production session policy exception review through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshotWithRiskySession();
    baseSnapshot.sessionPolicyExceptionApprovals = [pendingSessionPolicyApproval()];
    const {
      maybeMirrorEnterpriseOperationalResultToPostgres,
      mirrorEnterpriseOperationalStateToPostgres,
      module: { updateSessionPolicyExceptionApproval },
      updateState
    } = await loadRepositoryWithKernelMocks((snapshot) => snapshot, baseSnapshot);

    const result = await updateSessionPolicyExceptionApproval(
      {
        id: "session_policy_exception_unit_approval",
        reviewerNote: "Approved for monitored recovery.",
        status: "approved"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result.approval).toMatchObject({
      id: "session_policy_exception_unit_approval",
      reviewerNote: "Approved for monitored recovery.",
      status: "approved",
      tenantId: ownerActor.tenantId
    });
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionPolicyExceptionApprovals: [
          expect.objectContaining({
            id: "session_policy_exception_unit_approval",
            status: "approved",
            tenantId: ownerActor.tenantId
          })
        ],
        tenant: expect.objectContaining({ id: ownerActor.tenantId })
      }),
      expect.arrayContaining([
        expect.objectContaining({
          action: "review.task.completed",
          entityType: "review_task",
          tenantId: ownerActor.tenantId
        }),
        expect.objectContaining({
          action: "session.policy_exception.reviewed",
          entityId: "session_policy_exception_unit",
          entityType: "session",
          tenantId: ownerActor.tenantId
        })
      ])
    );
  });

  it("records production AI safety evaluations through PostgreSQL authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    baseSnapshot.aiSafetyEvaluations = [];
    const resource: GeneratedResource = {
      createdAt: "2026-06-22T12:00:00.000Z",
      gradeLevel: "Grade 4",
      governance: {
        checkedAt: "2026-06-22T12:00:00.000Z",
        copyrightNotice: "Use permitted materials only.",
        evaluationId: "ai_eval_repo_pg",
        flags: [
          {
            code: "teacher_review",
            message: "Teacher review recommended.",
            severity: "warning"
          }
        ],
        modelProvider: "google",
        provenance: {
          inputFingerprint: "fingerprint_repo_pg",
          promptPolicyVersion: "digentra-resource-policy-2026-06",
          source: "structured_prompt"
        },
        riskLevel: "medium",
        safetyNotice: "Review before classroom use.",
        status: "needs_review",
        teacherReviewRequired: true
      },
      id: "resource_repo_pg",
      input: defaultResourceInput,
      resourceType: "worksheet",
      sections: [],
      subject: "science",
      title: "Water Cycle Worksheet"
    };
    const updateState = vi.fn(async () => {
      throw new Error("Production AI safety evaluation must not update JSON state.");
    });
    const createAuditLogEntry = vi.fn(
      (
        actor: EnterpriseActor,
        action: AuditLogEntry["action"],
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: actor.roles,
        createdAt: "2026-06-22T12:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${String(action)}_${String(entityId ?? "entity")}`,
        metadata,
        tenantId: actor.tenantId
      })
    );
    const persistAiSafetyEvaluationRecordToPostgres = vi.fn(
      async (input: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => input.snapshot
    );
    const maybeMirrorGeneratedResourceToPostgres = vi.fn(
      async (
        snapshot: EnterpriseSnapshot,
        _resource: GeneratedResource,
        _actor: Pick<EnterpriseActor, "id">,
        auditLog?: AuditLogEntry[]
      ) => {
        expect(auditLog).toEqual([
          expect.objectContaining({
            action: "ai.safety.evaluated",
            entityId: "ai_eval_repo_pg"
          })
        ]);
        return snapshot;
      }
    );

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        createAuditLogEntry,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresGovernanceWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresGovernanceWrites")>();

      return {
        ...original,
        persistAiSafetyEvaluationRecordToPostgres
      };
    });
    vi.doMock("./enterprisePostgresLearningWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresLearningWrites")>();

      return {
        ...original,
        maybeMirrorGeneratedResourceToPostgres
      };
    });

    const { recordAiSafetyEvaluation } = await import("./enterpriseRepository");
    const snapshot = await recordAiSafetyEvaluation(resource, ownerActor, baseSnapshot);

    expect(updateState).not.toHaveBeenCalled();
    expect(snapshot.aiSafetyEvaluations[0]).toEqual(
      expect.objectContaining({
        id: "ai_eval_repo_pg",
        resourceId: "resource_repo_pg",
        tenantId: ownerActor.tenantId
      })
    );
    expect(persistAiSafetyEvaluationRecordToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "ai.safety.evaluated",
          entityId: "ai_eval_repo_pg"
        })
      ],
      snapshot: expect.objectContaining({
        aiSafetyEvaluations: [
          expect.objectContaining({
            id: "ai_eval_repo_pg",
            resourceId: "resource_repo_pg"
          })
        ]
      })
    });
    expect(maybeMirrorGeneratedResourceToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        aiSafetyEvaluations: [
          expect.objectContaining({
            id: "ai_eval_repo_pg"
          })
        ]
      }),
      resource,
      ownerActor,
      [
        expect.objectContaining({
          action: "ai.safety.evaluated",
          entityId: "ai_eval_repo_pg"
        })
      ]
    );
  });

  it("requires a PostgreSQL-backed base snapshot for production session policy exception writes", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const {
      module: {
        createSessionPolicyExceptionApproval,
        updateSessionPolicyExceptionApproval
      },
      updateState
    } = await loadRepositoryWithKernelMocks((snapshot) => snapshot);

    await expect(
      createSessionPolicyExceptionApproval(
        {
          sessionId: "session_policy_exception_unit"
        },
        ownerActor
      )
    ).rejects.toThrow(
      "PostgreSQL-authoritative session policy exception approval requires a PostgreSQL-backed base snapshot."
    );

    await expect(
      updateSessionPolicyExceptionApproval(
        {
          id: "session_policy_exception_unit_approval",
          status: "approved"
        },
        ownerActor
      )
    ).rejects.toThrow(
      "PostgreSQL-authoritative session policy exception review requires a PostgreSQL-backed base snapshot."
    );

    expect(updateState).not.toHaveBeenCalled();
  });

  it("hardens launch approval into an active signed-off tenant", async () => {
    const { hardenEnterpriseLaunchApproval } = await loadRepository();

    const result = await hardenEnterpriseLaunchApproval(
      {
        note: "Vitest launch approval hardening"
      },
      ownerActor
    );

    expect(result.snapshot.tenant.status).toBe("active");
    expect(result.launchEvidence.launchStatus).toBe("signed_off");
    expect(result.launchEvidence.ownerSignOff.status).toBe("signed_off");
    expect(result.launchEvidence.approvalGate.status).toBe("clear");
    expect(result.launchEvidence.approvalGate.criticalRisks).toBe(0);
    expect(result.launchEvidence.approvalGate.remediationActions).toBe(0);
    expect(result.procurementReadiness.status).toBe("ready");
    expect(result.trustEvidence.status).toBe("ready");
    expect(result.trustEvidence.recommendedActions).toEqual([]);
  });

  it("routes production launch approval hardening through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const launchApprovalResult = {
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["step_required"],
      completedReviewTaskIds: ["task_pending"],
      launchEvidence: {
        launchStatus: "signed_off",
        ownerSignOff: { status: "signed_off" }
      },
      ownerSignedOff: true,
      procurementReadiness: { status: "ready" },
      snapshot: baseSnapshot,
      tenantActivated: true,
      trustEvidence: { recommendedActions: [], status: "ready" }
    };
    const runEnterpriseLaunchApprovalHardeningWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseAuditLog?: EnterpriseStateFile["auditLog"];
        baseSnapshot?: EnterpriseSnapshot;
        request: unknown;
      }) => {
      expect(input.actor).toBe(ownerActor);
      expect(input.baseAuditLog).toEqual([]);
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.request).toEqual({
        note: "Production repository launch approval"
      });

      return launchApprovalResult;
    });
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production launch approval must not use mirror fallback.");
    });

    vi.doMock("./enterpriseLaunchReadinessWorkflow", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseLaunchReadinessWorkflow")>();

      return {
        ...original,
        runEnterpriseLaunchApprovalHardeningWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres
      };
    });

    const { hardenEnterpriseLaunchApproval } = await loadRepository();

    const result = await hardenEnterpriseLaunchApproval(
      {
        note: "Production repository launch approval"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result).toBe(launchApprovalResult);
    expect(runEnterpriseLaunchApprovalHardeningWorkflow).toHaveBeenCalledTimes(1);
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("routes production adoption readiness hardening through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const adoptionReadinessResult = {
      completedMilestoneIds: ["success_launch_gate"],
      launchApproval: { snapshot: baseSnapshot },
      launchEvidence: { launchStatus: "signed_off" },
      procurementReadiness: { status: "ready" },
      publishedAssignmentIds: ["assignment_adoption_unit"],
      skippedAssignmentIds: [],
      snapshot: baseSnapshot,
      trustEvidence: { status: "ready" }
    };
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production adoption readiness must not use mirror fallback.");
    });
    const runEnterpriseAdoptionReadinessHardeningWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseAuditLog?: EnterpriseStateFile["auditLog"];
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistAdoptionAssignmentPreparationToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseAuditLog).toEqual([]);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          note: "Production repository adoption readiness",
          publishAssignments: true,
          syncAssignmentsToLms: false
        });
        expect(input.dependencies.persistAdoptionAssignmentPreparationToPostgres).toBeDefined();
        await input.dependencies.persistAdoptionAssignmentPreparationToPostgres!({
          auditLog: [
            {
              action: "assignment.adoption_prepared",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: "assignment_adoption_unit",
              entityType: "assignment",
              id: "audit_assignment_adoption_unit",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return adoptionReadinessResult;
      }
    );

    vi.doMock("./enterpriseAdoptionReadinessWorkflow", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseAdoptionReadinessWorkflow")>();

      return {
        ...original,
        runEnterpriseAdoptionReadinessHardeningWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalResultToPostgres
      };
    });

    const { hardenEnterpriseAdoptionReadiness } = await loadRepository();

    const result = await hardenEnterpriseAdoptionReadiness(
      {
        note: "Production repository adoption readiness",
        publishAssignments: true,
        syncAssignmentsToLms: false
      },
      ownerActor,
      baseSnapshot
    );

    expect(result).toBe(adoptionReadinessResult);
    expect(runEnterpriseAdoptionReadinessHardeningWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      baseSnapshot,
      expect.arrayContaining([
        expect.objectContaining({
          action: "assignment.adoption_prepared",
          tenantId: ownerActor.tenantId
        })
      ])
    );
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("routes production risk remediation plans through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const riskRemediationResult = {
      plan: {
        tenantId: baseSnapshot.tenant.id,
        generatedAt: "2026-06-18T00:00:00.000Z",
        createdById: ownerActor.id,
        createdByName: ownerActor.name,
        selectedRiskCount: 1,
        critical: 1,
        warning: 0,
        info: 0,
        notificationsCreated: 1,
        recommendedSequence: ["Close production risk."],
        actions: []
      },
      register: { items: [], tenantId: baseSnapshot.tenant.id },
      snapshot: baseSnapshot
    } as unknown as CreateRiskRemediationPlanResult;
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production risk remediation must not use mirror fallback.");
    });
    const runRiskRemediationPlanCreationWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistRiskRemediationPlanToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          note: "Production repository risk remediation"
        });
        expect(input.dependencies.persistRiskRemediationPlanToPostgres).toBeDefined();
        await input.dependencies.persistRiskRemediationPlanToPostgres!({
          auditLog: [
            {
              action: "risk.remediation_plan.created",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: baseSnapshot.tenant.id,
              entityType: "enterprise",
              id: "audit_risk_remediation",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return riskRemediationResult;
      }
    );

    vi.doMock("./enterpriseRiskRemediation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRiskRemediation")>();

      return {
        ...original,
        runRiskRemediationPlanCreationWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalResultToPostgres
      };
    });

    const { createRiskRemediationPlan } = await loadRepository();

    const result = await createRiskRemediationPlan(
      {
        note: "Production repository risk remediation"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result).toBe(riskRemediationResult);
    expect(runRiskRemediationPlanCreationWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      baseSnapshot,
      expect.arrayContaining([
        expect.objectContaining({
          action: "risk.remediation_plan.created",
          tenantId: ownerActor.tenantId
        })
      ])
    );
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("routes production AI policy preflight through PostgreSQL governance authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const decisionSnapshot = clone(enterpriseSnapshot);
    const preflightResult = {
      decision: {
        action: "resource.generate",
        allowed: true,
        actorId: ownerActor.id,
        actorName: ownerActor.name,
        createdAt: "2026-06-18T00:00:00.000Z",
        effect: "allow",
        entityId: "input_fingerprint",
        entityType: "resource",
        id: "policy_decision_ai_preflight_unit",
        reasons: ["AI generation preflight passed."],
        requiresApproval: false,
        ruleIds: [],
        tenantId: ownerActor.tenantId
      },
      governance: {
        checkedAt: "2026-06-18T00:00:00.000Z",
        flags: [],
        provenance: {
          inputFingerprint: "input_fingerprint",
          promptPolicyVersion: "unit"
        }
      },
      snapshot: decisionSnapshot
    } as unknown as AiGenerationPolicyPreflightResult;
    const persistAiGenerationPolicyPreflightToPostgres = vi.fn(
      async (input: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => input.snapshot
    );
    const maybeMirrorEnterpriseGovernanceSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production AI policy preflight must not use governance mirror fallback.");
    });
    const runAiGenerationPolicyPreflightWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        decisionSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistAiGenerationPolicyPreflightToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        resourceInput: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.decisionSnapshot).toBe(decisionSnapshot);
        expect(input.resourceInput).toBe(defaultResourceInput);
        expect(input.dependencies.persistAiGenerationPolicyPreflightToPostgres).toBeDefined();
        await input.dependencies.persistAiGenerationPolicyPreflightToPostgres!({
          auditLog: [
            {
              action: "policy.decision.recorded",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: "policy_decision_ai_preflight_unit",
              entityType: "policy",
              id: "audit_ai_preflight_unit",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: decisionSnapshot
        });

        return preflightResult;
      }
    );

    vi.doMock("./enterpriseAiPolicyPreflight", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseAiPolicyPreflight")>();

      return {
        ...original,
        runAiGenerationPolicyPreflightWorkflow
      };
    });
    vi.doMock("./enterprisePostgresGovernanceWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresGovernanceWrites")>();

      return {
        ...original,
        persistAiGenerationPolicyPreflightToPostgres,
        maybeMirrorEnterpriseGovernanceSnapshotToPostgres
      };
    });

    const { enforceAiGenerationPolicyPreflight } = await loadRepository();

    const result = await enforceAiGenerationPolicyPreflight(
      defaultResourceInput,
      ownerActor,
      decisionSnapshot
    );

    expect(result).toBe(preflightResult);
    expect(runAiGenerationPolicyPreflightWorkflow).toHaveBeenCalledTimes(1);
    expect(persistAiGenerationPolicyPreflightToPostgres).toHaveBeenCalledTimes(1);
    expect(persistAiGenerationPolicyPreflightToPostgres).toHaveBeenCalledWith({
      auditLog: expect.arrayContaining([
        expect.objectContaining({
          action: "policy.decision.recorded",
          tenantId: ownerActor.tenantId
        })
      ]),
      snapshot: decisionSnapshot
    });
    expect(maybeMirrorEnterpriseGovernanceSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("routes production renewal readiness hardening through PostgreSQL child authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const renewalReadinessResult = {
      adoptionReadiness: { snapshot: baseSnapshot },
      completedMilestoneIds: [],
      completedWorkOrderIds: [],
      procurementReadiness: { status: "ready" },
      renewalEvidence: { tenantId: baseSnapshot.tenant.id },
      reportExportIds: ["report_renewal_evidence"],
      snapshot: baseSnapshot,
      trustEvidence: { status: "ready" }
    } as unknown as HardenEnterpriseRenewalReadinessResult;
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production renewal readiness must not use mirror fallback.");
    });
    const runEnterpriseRenewalReadinessHardeningWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseAuditLog?: EnterpriseStateFile["auditLog"];
        baseSnapshot?: EnterpriseSnapshot;
        request: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseAuditLog).toEqual([]);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          exportFormat: "json",
          note: "Production repository renewal readiness"
        });

        return renewalReadinessResult;
      }
    );

    vi.doMock("./enterpriseRenewalReadinessWorkflow", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRenewalReadinessWorkflow")>();

      return {
        ...original,
        runEnterpriseRenewalReadinessHardeningWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres
      };
    });

    const { hardenEnterpriseRenewalReadiness } = await loadRepository();

    const result = await hardenEnterpriseRenewalReadiness(
      {
        exportFormat: "json",
        note: "Production repository renewal readiness"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result).toBe(renewalReadinessResult);
    expect(runEnterpriseRenewalReadinessHardeningWorkflow).toHaveBeenCalledTimes(1);
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("routes production LMS readiness hardening through PostgreSQL learning authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const lmsReadinessResult = {
      completedChecklistItemIds: ["check_lms"],
      integrationId: "integration_google_classroom",
      lmsSyncQueue: { synced: 1 },
      procurementReadiness: { status: "ready" },
      retriedRunIds: ["run_retry"],
      snapshot: baseSnapshot,
      syncedAssignmentIds: ["assignment_unit"],
      trustEvidence: { status: "ready" }
    };
    const mirrorEnterpriseLearningStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production LMS readiness must not use operational mirror fallback.");
    });
    const runEnterpriseLmsReadinessHardeningWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseAuditLog?: EnterpriseStateFile["auditLog"];
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistLmsReadinessMutationToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseAuditLog).toEqual([]);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          note: "Production repository LMS readiness"
        });
        expect(input.dependencies.persistLmsReadinessMutationToPostgres).toBeDefined();
        await input.dependencies.persistLmsReadinessMutationToPostgres!({
          auditLog: [
            {
              action: "lms.readiness_hardened",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: baseSnapshot.tenant.id,
              entityType: "enterprise",
              id: "audit_lms_readiness",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return lmsReadinessResult;
      }
    );

    vi.doMock("./enterpriseLmsReadinessWorkflow", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseLmsReadinessWorkflow")>();

      return {
        ...original,
        runEnterpriseLmsReadinessHardeningWorkflow
      };
    });
    vi.doMock("./enterprisePostgresLearningWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresLearningWrites")>();

      return {
        ...original,
        mirrorEnterpriseLearningStateToPostgres
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres
      };
    });

    const { hardenEnterpriseLmsReadiness } = await loadRepository();

    const result = await hardenEnterpriseLmsReadiness(
      {
        note: "Production repository LMS readiness"
      },
      ownerActor,
      baseSnapshot
    );

    expect(result).toBe(lmsReadinessResult);
    expect(runEnterpriseLmsReadinessHardeningWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledWith(
      baseSnapshot,
      expect.arrayContaining([
        expect.objectContaining({
          action: "lms.readiness_hardened",
          tenantId: ownerActor.tenantId
        })
      ])
    );
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("routes production customer success mutations through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production customer success mutations must not use mirror fallback.");
    });
    const runTenantHealthReviewWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistCustomerSuccessMutationToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.dependencies.persistCustomerSuccessMutationToPostgres).toBeDefined();
        await input.dependencies.persistCustomerSuccessMutationToPostgres!({
          auditLog: [
            {
              action: "tenant.health.reviewed",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: baseSnapshot.tenant.id,
              entityType: "tenant_health",
              id: "audit_tenant_health_reviewed",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return baseSnapshot;
      }
    );
    const runCustomerSuccessMilestoneUpdateWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistCustomerSuccessMutationToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: unknown;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          id: "success_renewal_packet",
          status: "completed"
        });
        expect(input.dependencies.persistCustomerSuccessMutationToPostgres).toBeDefined();
        await input.dependencies.persistCustomerSuccessMutationToPostgres!({
          auditLog: [
            {
              action: "success.milestone.updated",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: "success_renewal_packet",
              entityType: "success_plan",
              id: "audit_success_renewal_packet",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return baseSnapshot;
      }
    );

    vi.doMock("./enterpriseCustomerSuccessMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseCustomerSuccessMutation")>();

      return {
        ...original,
        runCustomerSuccessMilestoneUpdateWorkflow,
        runTenantHealthReviewWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres
      };
    });

    const {
      reviewTenantHealth,
      updateCustomerSuccessMilestone
    } = await loadRepository();

    await expect(reviewTenantHealth(ownerActor, baseSnapshot)).resolves.toBe(baseSnapshot);
    await expect(
      updateCustomerSuccessMilestone(
        {
          id: "success_renewal_packet",
          status: "completed"
        },
        ownerActor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runTenantHealthReviewWorkflow).toHaveBeenCalledTimes(1);
    expect(runCustomerSuccessMilestoneUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(2);
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("routes PostgreSQL-backed report exports through delta authority without mirror fallback", async () => {
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const persistEnterpriseOperationalCollectionDeltaToPostgres = vi.fn(
      async ({ snapshot }: { snapshot: EnterpriseSnapshot }) => snapshot
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production report exports must not use mirror fallback.");
    });
    const runEnterpriseReportExportWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseAuditLog?: AuditLogEntry[];
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistEnterpriseReportExportToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: CreateEnterpriseReportExportInput;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseAuditLog).toEqual([]);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          format: "json",
          reportType: "enterprise_evidence_bundle"
        });
        expect(input.dependencies.persistEnterpriseReportExportToPostgres).toBeDefined();
        await input.dependencies.persistEnterpriseReportExportToPostgres!({
          auditLog: [
            {
              action: "report.export.completed",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: "report_enterprise_bundle",
              entityType: "report_export",
              id: "audit_report_enterprise_bundle",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return baseSnapshot;
      }
    );

    vi.doMock("./enterpriseReportExport", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseReportExport")>();

      return {
        ...original,
        runEnterpriseReportExportWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        persistEnterpriseOperationalCollectionDeltaToPostgres
      };
    });

    const { createEnterpriseReportExport } = await loadRepository();

    await expect(
      createEnterpriseReportExport(
        {
          format: "json",
          reportType: "enterprise_evidence_bundle"
        },
        ownerActor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runEnterpriseReportExportWorkflow).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledWith({
      auditLog: [expect.objectContaining({ action: "report.export.completed" })],
      collections: [{ field: "reportExports", recordType: "report_export" }],
      previousSnapshot: baseSnapshot,
      snapshot: baseSnapshot
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("routes production compliance policy rule updates through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const policyId = baseSnapshot.compliancePolicies[0]?.id ?? "policy_ai_generation_preflight";
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => {
      throw new Error("Production compliance policy updates must not use full operational mirror.");
    });
    const persistEnterpriseOperationalRecordsToPostgres = vi.fn(async () => []);
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production compliance policy updates must not use mirror fallback.");
    });
    const runCompliancePolicyRuleUpdateWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistCompliancePolicyRuleUpdateToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: UpdateCompliancePolicyRuleInput;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          effect: "block",
          id: policyId,
          severity: "critical",
          status: "enabled"
        });
        expect(input.dependencies.persistCompliancePolicyRuleUpdateToPostgres).toBeDefined();
        await input.dependencies.persistCompliancePolicyRuleUpdateToPostgres!({
          auditLog: [
            {
              action: "policy.rule.updated",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: policyId,
              entityType: "policy",
              id: `audit_${policyId}`,
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return baseSnapshot;
      }
    );

    vi.doMock("./enterpriseCompliancePolicyMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseCompliancePolicyMutation")>();

      return {
        ...original,
        runCompliancePolicyRuleUpdateWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        persistEnterpriseOperationalRecordsToPostgres
      };
    });

    const { updateCompliancePolicyRule } = await loadRepository();

    await expect(
      updateCompliancePolicyRule(
        {
          effect: "block",
          id: policyId,
          severity: "critical",
          status: "enabled"
        },
        ownerActor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runCompliancePolicyRuleUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled();
    expect(persistEnterpriseOperationalRecordsToPostgres).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseOperationalRecordsToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "policy.rule.updated",
          entityId: policyId
        })
      ],
      records: [
        expect.objectContaining({
          externalKey: policyId,
          recordType: "compliance_policy"
        })
      ],
      tenantExternalKey: baseSnapshot.tenant.id
    });
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("routes production admin notification updates through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production admin notification updates must not use mirror fallback.");
    });
    const runAdminNotificationStatusUpdateWorkflow = vi.fn(
      async (input: {
        actor: EnterpriseActor;
        baseSnapshot?: EnterpriseSnapshot;
        dependencies: {
          persistAdminNotificationStatusUpdateToPostgres?: (input: {
            auditLog: AuditLogEntry[];
            snapshot: EnterpriseSnapshot;
          }) => Promise<EnterpriseSnapshot>;
        };
        request: UpdateAdminNotificationInput;
      }) => {
        expect(input.actor).toBe(ownerActor);
        expect(input.baseSnapshot).toBe(baseSnapshot);
        expect(input.request).toEqual({
          id: "notification_launch",
          status: "read"
        });
        expect(input.dependencies.persistAdminNotificationStatusUpdateToPostgres).toBeDefined();
        await input.dependencies.persistAdminNotificationStatusUpdateToPostgres!({
          auditLog: [
            {
              action: "admin.notification.updated",
              actorId: ownerActor.id,
              actorName: ownerActor.name,
              actorRoles: ownerActor.roles,
              createdAt: "2026-06-18T00:00:00.000Z",
              entityId: "notification_launch",
              entityType: "notification",
              id: "audit_notification_launch",
              metadata: {},
              tenantId: ownerActor.tenantId
            }
          ],
          snapshot: baseSnapshot
        });

        return baseSnapshot;
      }
    );

    vi.doMock("./enterpriseOperationalStatusMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseOperationalStatusMutation")>();

      return {
        ...original,
        runAdminNotificationStatusUpdateWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres
      };
    });

    const { updateAdminNotificationStatus } = await loadRepository();

    await expect(
      updateAdminNotificationStatus(
        {
          id: "notification_launch",
          status: "read"
        },
        ownerActor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runAdminNotificationStatusUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("hardens adoption by completing launch milestones and publishing student-visible assignments", async () => {
    const { hardenEnterpriseAdoptionReadiness } = await loadRepository();

    const result = await hardenEnterpriseAdoptionReadiness(
      {
        note: "Vitest adoption readiness hardening"
      },
      ownerActor
    );

    const milestoneStatuses = new Map(
      result.snapshot.customerSuccessPlan.milestones.map((milestone) => [
        milestone.id,
        milestone.status
      ])
    );
    const publishedAssignments = result.snapshot.assignments.filter((assignment) =>
      result.publishedAssignmentIds.includes(assignment.id)
    );

    expect(milestoneStatuses.get("success_launch_gate")).toBe("completed");
    expect(milestoneStatuses.get("success_teacher_enablement")).toBe("completed");
    expect(result.publishedAssignmentIds.length).toBeGreaterThan(0);
    expect(result.skippedAssignmentIds).toEqual([]);
    expect(result.lmsReadiness?.lmsSyncQueue.failed).toBe(0);
    expect(result.snapshot.securityPolicy.allowStudentSelfAccess).toBe(true);
    expect(publishedAssignments).toHaveLength(result.publishedAssignmentIds.length);

    for (const assignment of publishedAssignments) {
      expect(assignment.deliveryStatus).toBe("delivered");
      expect(assignment.studentVisible).toBe(true);
      expect(assignment.approvalStatus).toBe("approved");
      expect(assignment.resource?.governance?.status).toBe("cleared");
    }
  });

  it("hardens renewal readiness and exports a complete enterprise evidence bundle", async () => {
    const {
      createEnterpriseReportExport,
      hardenEnterpriseRenewalReadiness
    } = await loadRepository();

    const renewal = await hardenEnterpriseRenewalReadiness(
      {
        note: "Vitest renewal readiness hardening"
      },
      ownerActor
    );
    const expectedRenewalExports = new Set([
      "renewal_evidence",
      "procurement_readiness",
      "trust_evidence"
    ]);
    const renewalExports = renewal.snapshot.reportExports.filter((report) =>
      renewal.reportExportIds.includes(report.id)
    );

    expect(renewal.renewalEvidence.readinessStatus).toBe("ready");
    expect(renewal.renewalEvidence.requiredActions).toEqual([]);
    expect(renewal.renewalEvidence.riskRegister.critical).toBe(0);
    expect(renewal.reportExportIds).toHaveLength(3);
    expect(renewal.adoptionReadiness.lmsReadiness?.lmsSyncQueue.failed).toBe(0);
    expect(new Set(renewalExports.map((report) => report.reportType))).toEqual(
      expectedRenewalExports
    );

    const snapshotWithBundle = await createEnterpriseReportExport(
      {
        reportType: "enterprise_evidence_bundle",
        format: "json"
      },
      ownerActor
    );
    const bundle = snapshotWithBundle.reportExports[0];

    expect(bundle.reportType).toBe("enterprise_evidence_bundle");
    expect(bundle.status).toBe("completed");
    expect(bundle.recordCount).toBeGreaterThan(
      Math.max(...renewalExports.map((report) => report.recordCount))
    );
    expect(bundle.criticalRiskCount).toBe(0);
    expect(bundle.remediationActionCount).toBe(0);
  });

  it("hardens LMS readiness by retrying failed syncs and completing LMS checklist evidence", async () => {
    const { getEnterpriseSnapshot, hardenEnterpriseLmsReadiness } = await loadRepository();
    const before = await getEnterpriseSnapshot();
    const connectedIntegration = before.integrations.find(
      (integration) => integration.status === "connected"
    );
    const retryableRuns = before.lmsSyncRuns.filter(
      (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
    );
    const openLmsChecklist = before.implementationChecklist.filter(
      (item) => item.category === "lms" && item.status !== "completed"
    );

    expect(connectedIntegration).toBeDefined();
    expect(retryableRuns.length).toBeGreaterThan(0);
    expect(openLmsChecklist.length).toBeGreaterThan(0);

    const result = await hardenEnterpriseLmsReadiness(
      {
        integrationId: connectedIntegration?.id,
        note: "Vitest LMS readiness hardening",
        retryFailedRuns: true,
        syncDeliveredAssignments: true,
        completeChecklist: true
      },
      ownerActor
    );
    const retriedRuns = result.snapshot.lmsSyncRuns.filter((run) =>
      result.retriedRunIds.includes(run.id)
    );
    const completedChecklist = result.snapshot.implementationChecklist.filter((item) =>
      result.completedChecklistItemIds.includes(item.id)
    );

    expect(result.integrationId).toBe(connectedIntegration?.id);
    expect(result.retriedRunIds).toHaveLength(retryableRuns.length);
    expect(result.completedChecklistItemIds).toHaveLength(openLmsChecklist.length);
    expect(result.lmsSyncQueue.failed).toBe(0);
    expect(
      retriedRuns.every(
        (run) => run.status === "synced" && run.integrationId === connectedIntegration?.id
      )
    ).toBe(true);
    expect(completedChecklist.every((item) => item.status === "completed")).toBe(true);
    expect(result.procurementReadiness.evidenceItems.length).toBeGreaterThan(0);
    expect(result.trustEvidence.controls.length).toBeGreaterThan(0);
  });
});
