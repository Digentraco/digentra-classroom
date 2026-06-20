import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Assignment,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot,
  LmsIntegration,
  LmsSyncRun,
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyRetriedLmsSyncRun,
  applySyncedAssignmentToLmsStatePatch,
  assignmentsReadyForLmsSync,
  assertRetryableLmsSyncRun,
  buildLmsSyncQueueSummary,
  incompleteLmsChecklistItems,
  lmsAssignmentExternalUrl,
  lmsReadinessHardenedAuditMetadata,
  lmsSyncRetryAuditMetadata,
  lmsSyncedAuditMetadata,
  normalizeLmsSyncRuns,
  requireConnectedLmsIntegration,
  runAssignmentLmsSyncWorkflow,
  runLmsSyncRetryWorkflow,
  retryableLmsSyncRuns
} from "./enterpriseLmsSync";

const now = new Date("2026-06-14T12:00:00.000Z");

function assignment(overrides: Partial<Assignment>): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "delivered",
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "delivered",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0.5,
    studentVisible: true,
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup>): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Grade 4 Science",
    studentCount: 24,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function integration(overrides: Partial<LmsIntegration>): LmsIntegration {
  return {
    description: "Google Classroom connector",
    id: "integration_unit",
    name: "Google Classroom",
    status: "connected",
    ...overrides
  };
}

function run(overrides: Partial<LmsSyncRun>): LmsSyncRun {
  return {
    assignmentId: "assignment_unit",
    assignmentTitle: "Water cycle worksheet",
    attempt: 1,
    classroomId: "classroom_unit",
    classroomName: "Grade 4 Science",
    id: "lms_run_unit",
    integrationId: "integration_unit",
    integrationName: "Google Classroom",
    maxAttempts: 3,
    queuedAt: "2026-06-14T08:00:00.000Z",
    status: "queued",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(input: {
  assignments?: Assignment[];
  classrooms?: ClassroomGroup[];
  integrations?: LmsIntegration[];
  runs: LmsSyncRun[];
}): EnterpriseSnapshot {
  return {
    assignments: input.assignments ?? [assignment({})],
    classrooms: input.classrooms ?? [classroom({})],
    implementationChecklist: [
      {
        category: "lms",
        id: "check_lms",
        label: "Connect LMS",
        status: "open"
      },
      {
        category: "security",
        id: "check_security",
        label: "Review security",
        status: "open"
      }
    ],
    integrations: input.integrations ?? [integration({})],
    lmsSyncRuns: input.runs,
    securityPolicy: {
      allowStudentSelfAccess: true,
      requireApprovalBeforeSharing: true
    },
    tenant: { id: "tenant_unit" }
  } as unknown as EnterpriseSnapshot;
}

describe("enterprise LMS sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("normalizes LMS sync run defaults from assignment, classroom, and integration relations", () => {
    const [normalized] = normalizeLmsSyncRuns(
      [
        run({
          assignmentTitle: "",
          attempt: undefined as unknown as number,
          classroomId: undefined,
          classroomName: undefined,
          integrationName: undefined as unknown as LmsSyncRun["integrationName"],
          maxAttempts: undefined as unknown as number,
          queuedAt: "",
          status: undefined as unknown as LmsSyncRun["status"],
          tenantId: undefined
        })
      ],
      snapshot({
        assignments: [assignment({ id: "assignment_unit", title: "Generated fractions quiz" })],
        classrooms: [classroom({ id: "classroom_unit", name: "Grade 4 Math" })],
        integrations: [integration({ id: "integration_unit", name: "Canvas" })],
        runs: []
      }),
      "tenant_normalized"
    );

    expect(normalized).toMatchObject({
      assignmentTitle: "Generated fractions quiz",
      attempt: 1,
      classroomId: "classroom_unit",
      classroomName: "Grade 4 Math",
      integrationName: "Canvas",
      maxAttempts: 3,
      queuedAt: now.toISOString(),
      status: "queued",
      tenantId: "tenant_normalized"
    });
  });

  it("sorts LMS runs by latest operational timestamp", () => {
    const normalized = normalizeLmsSyncRuns(
      [
        run({ completedAt: "2026-06-14T09:00:00.000Z", id: "completed_old", status: "synced" }),
        run({ id: "queued_middle", queuedAt: "2026-06-14T10:00:00.000Z" }),
        run({ id: "started_new", startedAt: "2026-06-14T11:00:00.000Z", status: "retrying" })
      ],
      snapshot({ runs: [] }),
      "tenant_unit"
    );

    expect(normalized.map((item) => item.id)).toEqual(["started_new", "queued_middle", "completed_old"]);
  });

  it("summarizes queue status counts and retryable failures", () => {
    const summary = buildLmsSyncQueueSummary(
      snapshot({
        runs: [
          run({ id: "queued", status: "queued" }),
          run({ attempt: 1, id: "failed_retryable", maxAttempts: 3, status: "failed" }),
          run({ attempt: 3, id: "failed_terminal", maxAttempts: 3, status: "failed" }),
          run({ id: "retrying", status: "retrying" }),
          run({ id: "synced", status: "synced" })
        ]
      })
    );

    expect(summary).toMatchObject({
      failed: 2,
      queued: 1,
      retryable: 1,
      retrying: 1,
      synced: 1,
      tenantId: "tenant_unit"
    });
    expect(summary.runs).toHaveLength(5);
  });

  it("guards connected LMS integration readiness", () => {
    const connected = integration({ id: "integration_connected" });
    const readySnapshot = snapshot({
      integrations: [connected],
      runs: []
    });

    expect(
      requireConnectedLmsIntegration({
        snapshot: readySnapshot
      })
    ).toEqual(connected);
    expect(() =>
      requireConnectedLmsIntegration({
        integrationId: "missing",
        snapshot: readySnapshot
      })
    ).toThrow("Requested LMS integration was not found.");
    expect(() =>
      requireConnectedLmsIntegration({
        integrationId: "integration_disconnected",
        snapshot: snapshot({
          integrations: [integration({ id: "integration_disconnected", status: "needs_attention" })],
          runs: []
        })
      })
    ).toThrow("LMS integration must be connected before LMS readiness can be hardened.");
  });

  it("selects retryable runs, LMS-ready assignments, checklist items, and audit metadata", () => {
    const retryable = run({ attempt: 1, id: "run_retryable", maxAttempts: 3, status: "failed" });
    const terminal = run({ attempt: 3, id: "run_terminal", maxAttempts: 3, status: "failed" });
    const delivered = assignment({ id: "assignment_delivered" });
    const closed = assignment({
      deliveryStatus: "closed",
      id: "assignment_closed",
      studentVisible: false
    });
    const synced = assignment({
      id: "assignment_synced",
      lmsSyncStatus: "synced"
    });
    const readySnapshot = snapshot({
      assignments: [delivered, closed, synced],
      runs: [retryable, terminal]
    });

    expect(retryableLmsSyncRuns(readySnapshot.lmsSyncRuns).map((item) => item.id)).toEqual([
      "run_retryable"
    ]);
    expect(assignmentsReadyForLmsSync(readySnapshot).map((item) => item.id)).toEqual([
      "assignment_delivered"
    ]);
    expect(incompleteLmsChecklistItems(readySnapshot).map((item) => item.id)).toEqual([
      "check_lms"
    ]);
    expect(
      lmsReadinessHardenedAuditMetadata({
        completedChecklistItemIds: ["check_lms"],
        integration: integration({ id: "integration_unit" }),
        note: "Done",
        retriedRunIds: ["run_retryable"],
        syncedAssignmentIds: ["assignment_delivered"]
      })
    ).toEqual({
      completedChecklistItems: 1,
      integrationId: "integration_unit",
      integrationName: "Google Classroom",
      note: "Done",
      retriedRuns: 1,
      syncedAssignments: 1
    });
  });

  it("validates and applies a retried LMS sync run", () => {
    const syncRun = run({ attempt: 1, id: "run_retryable", maxAttempts: 3, status: "failed" });
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "failed" });
    const readySnapshot = snapshot({
      assignments: [targetAssignment],
      integrations: [connectedIntegration],
      runs: [syncRun]
    });
    const source = assertRetryableLmsSyncRun({
      assignment: targetAssignment,
      integration: connectedIntegration,
      run: syncRun
    });
    const externalUrl = lmsAssignmentExternalUrl(targetAssignment.id);
    const patched = applyRetriedLmsSyncRun({
      actor: {
        id: "teacher_unit",
        name: "Teacher Unit"
      },
      assignment: source.assignment,
      externalUrl,
      integration: source.integration,
      run: source.run,
      snapshot: readySnapshot,
      syncedAt: now.toISOString()
    });

    expect(() =>
      assertRetryableLmsSyncRun({
        assignment: targetAssignment,
        integration: connectedIntegration,
        run: run({ attempt: 3, maxAttempts: 3, status: "failed" })
      })
    ).toThrow("LMS sync run has reached the retry limit.");
    expect(patched.assignments[0]).toMatchObject({
      deliveryStatus: "delivered",
      lmsExternalUrl: externalUrl,
      lmsSyncStatus: "synced"
    });
    expect(patched.lmsSyncRuns[0]).toMatchObject({
      attempt: 2,
      completedAt: now.toISOString(),
      errorMessage: undefined,
      externalUrl,
      status: "synced",
      triggeredById: "teacher_unit"
    });
    expect(
      lmsSyncRetryAuditMetadata({
        integration: connectedIntegration,
        nextAttempt: 2,
        runId: syncRun.id
      })
    ).toEqual({
      attempt: 2,
      integrationId: "integration_unit",
      integrationName: "Google Classroom",
      runId: "run_retryable"
    });
    expect(
      lmsSyncedAuditMetadata({
        externalUrl,
        integration: connectedIntegration
      })
    ).toEqual({
      integrationId: "integration_unit",
      integrationName: "Google Classroom",
      lmsExternalUrl: externalUrl
    });
  });

  it("applies direct assignment LMS sync patches and audit entries", () => {
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "not_synced" });
    const syncRun = run({
      assignmentId: targetAssignment.id,
      id: "run_direct",
      integrationId: connectedIntegration.id,
      status: "synced"
    });
    const externalUrl = lmsAssignmentExternalUrl(targetAssignment.id);
    const auditEntry: AuditLogEntry = {
      action: "assignment.lms_synced",
      actorId: "teacher_unit",
      actorName: "Teacher Unit",
      actorRoles: ["teacher"],
      createdAt: now.toISOString(),
      entityId: targetAssignment.id,
      entityType: "assignment",
      id: "audit_lms_synced",
      metadata: lmsSyncedAuditMetadata({
        externalUrl,
        integration: connectedIntegration
      }),
      tenantId: "tenant_unit"
    };
    const state = applySyncedAssignmentToLmsStatePatch({
      assignmentId: targetAssignment.id,
      auditEntries: [auditEntry],
      externalUrl,
      integration: connectedIntegration,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: snapshot({
          assignments: [targetAssignment],
          integrations: [connectedIntegration],
          runs: []
        }),
        updatedAt: now.toISOString()
      },
      syncRun,
      syncedAt: now.toISOString()
    });

    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.assignments[0]).toMatchObject({
      deliveryStatus: "delivered",
      lmsExternalUrl: externalUrl,
      lmsIntegrationId: connectedIntegration.id,
      lmsSyncStatus: "synced"
    });
    expect(state.snapshot.lmsSyncRuns[0]).toBe(syncRun);
  });

  it("rejects malformed direct LMS sync input before state access", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({ runs: [] }),
      updatedAt: now.toISOString()
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runAssignmentLmsSyncWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          assignmentId: "../assignment_unit",
          integrationId: "integration_unit",
          tenantId: "tenant_escape"
        } as unknown as SyncAssignmentToLmsInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise LMS assignment sync input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed LMS sync retry input before state access", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({ runs: [] }),
      updatedAt: now.toISOString()
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runLmsSyncRetryWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          integrationId: "../integration_unit",
          runId: "../lms_run_unit",
          tenantId: "tenant_escape"
        } as unknown as RetryLmsSyncRunInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise LMS sync retry input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("runs direct assignment LMS sync workflow with audit evidence", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "not_synced" });
    let scopedTenantId: string | undefined;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [targetAssignment],
        integrations: [connectedIntegration],
        runs: []
      }),
      updatedAt: now.toISOString()
    };

    const result = await runAssignmentLmsSyncWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          scopedTenantId = tenantId;
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        syncRunIdFactory: () => "run_workflow",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        assignmentId: targetAssignment.id,
        integrationId: connectedIntegration.id
      }
    });

    expect(scopedTenantId).toBe("tenant_unit");
    expect(result.assignments[0]).toMatchObject({
      lmsIntegrationId: connectedIntegration.id,
      lmsSyncStatus: "synced"
    });
    expect(result.lmsSyncRuns[0]).toMatchObject({
      id: "run_workflow",
      status: "synced",
      triggeredById: actor.id
    });
    expect(state.auditLog).toHaveLength(1);
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.lms_synced",
      entityId: targetAssignment.id,
      metadata: {
        integrationId: connectedIntegration.id,
        lmsExternalUrl: lmsAssignmentExternalUrl(targetAssignment.id)
      }
    });
  });

  it("runs retry LMS sync workflow with retry and sync audit evidence", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "failed" });
    const failedRun = run({
      attempt: 1,
      id: "run_failed",
      maxAttempts: 3,
      status: "failed"
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [targetAssignment],
        integrations: [connectedIntegration],
        runs: [failedRun]
      }),
      updatedAt: now.toISOString()
    };

    const result = await runLmsSyncRetryWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        runId: failedRun.id
      }
    });

    expect(result.assignments[0]).toMatchObject({
      lmsSyncStatus: "synced"
    });
    expect(result.lmsSyncRuns[0]).toMatchObject({
      attempt: 2,
      id: failedRun.id,
      status: "synced"
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "assignment.lms_sync.retry",
      "assignment.lms_synced"
    ]);
    expect(state.auditLog[0].metadata).toMatchObject({
      attempt: 2,
      runId: failedRun.id
    });
  });

  it("uses authoritative base snapshot when the file state is stale during LMS sync writes", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "not_synced" });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [],
        classrooms: [],
        integrations: [],
        runs: []
      }),
      updatedAt: now.toISOString()
    };
    const authoritativeSnapshot = snapshot({
      assignments: [targetAssignment],
      integrations: [connectedIntegration],
      runs: []
    });

    const result = await runAssignmentLmsSyncWorkflow({
      actor,
      baseSnapshot: authoritativeSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => staleState,
        syncRunIdFactory: () => "run_authoritative",
        updateState: async (mutator) => mutator(staleState)
      },
      request: {
        assignmentId: targetAssignment.id,
        integrationId: connectedIntegration.id
      }
    });

    expect(result.assignments[0]).toMatchObject({
      id: targetAssignment.id,
      lmsIntegrationId: connectedIntegration.id,
      lmsSyncStatus: "synced"
    });
    expect(result.lmsSyncRuns[0]).toMatchObject({
      id: "run_authoritative",
      status: "synced"
    });
  });

  it("uses authoritative base snapshot when the file state is stale during LMS retry writes", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "failed" });
    const failedRun = run({
      attempt: 1,
      id: "run_failed",
      maxAttempts: 3,
      status: "failed"
    });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [],
        classrooms: [],
        integrations: [],
        runs: []
      }),
      updatedAt: now.toISOString()
    };
    const authoritativeSnapshot = snapshot({
      assignments: [targetAssignment],
      integrations: [connectedIntegration],
      runs: [failedRun]
    });

    const result = await runLmsSyncRetryWorkflow({
      actor,
      baseSnapshot: authoritativeSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => staleState,
        updateState: async (mutator) => mutator(staleState)
      },
      request: {
        runId: failedRun.id
      }
    });

    expect(result.assignments[0]).toMatchObject({
      id: targetAssignment.id,
      lmsSyncStatus: "synced"
    });
    expect(result.lmsSyncRuns[0]).toMatchObject({
      attempt: 2,
      id: failedRun.id,
      status: "synced"
    });
  });

  it("persists production direct LMS sync through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit" });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "not_synced" });
    const baseSnapshot = snapshot({
      assignments: [targetAssignment],
      integrations: [connectedIntegration],
      runs: []
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production LMS direct sync must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production LMS direct sync must not mutate JSON state.");
    });
    const persistLmsSyncMutationToPostgres = vi.fn(async ({ auditLog, snapshot }) => {
      expect(auditLog).toEqual([
        expect.objectContaining({
          action: "assignment.lms_synced",
          entityId: targetAssignment.id,
          tenantId: actor.tenantId
        })
      ]);
      expect(snapshot.assignments[0]).toMatchObject({
        id: targetAssignment.id,
        lmsIntegrationId: connectedIntegration.id,
        lmsSyncStatus: "synced"
      });
      return snapshot;
    });

    const result = await runAssignmentLmsSyncWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistLmsSyncMutationToPostgres,
        syncRunIdFactory: () => "run_prod_direct",
        updateState
      },
      request: {
        assignmentId: targetAssignment.id,
        integrationId: connectedIntegration.id
      }
    });

    expect(result.assignments[0]).toMatchObject({
      id: targetAssignment.id,
      lmsSyncStatus: "synced"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistLmsSyncMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production LMS sync state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production LMS direct sync must not load JSON state.");
    });

    await expect(
      runAssignmentLmsSyncWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState: vi.fn()
        },
        request: {
          assignmentId: "assignment_unit",
          integrationId: "integration_unit"
        }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative LMS assignment sync requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
  });

  it("rechecks live LMS integration state before direct sync writes", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const connectedIntegration = integration({ id: "integration_unit", status: "connected" });
    const disconnectedIntegration = integration({
      id: "integration_unit",
      status: "needs_attention"
    });
    const targetAssignment = assignment({ id: "assignment_unit", lmsSyncStatus: "not_synced" });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [targetAssignment],
        integrations: [connectedIntegration],
        runs: []
      }),
      updatedAt: now.toISOString()
    };
    const liveState: EnterpriseStateFile = {
      ...staleState,
      snapshot: snapshot({
        assignments: [targetAssignment],
        integrations: [disconnectedIntegration],
        runs: []
      })
    };

    await expect(
      runAssignmentLmsSyncWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: auditActor.roles,
            createdAt: now.toISOString(),
            entityId,
            entityType,
            id: `audit_${action}`,
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => staleState,
          updateState: async (mutator) => mutator(liveState)
        },
        request: {
          assignmentId: targetAssignment.id,
          integrationId: connectedIntegration.id
        }
      })
    ).rejects.toThrow("LMS integration must be connected before syncing assignments.");
  });
});
