import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Assignment,
  AssignmentRubric,
  AuditLogEntry,
  CurriculumStandard,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyAssignmentRubricStatePatch,
  assertKnownAssignmentRubricStandards,
  assignmentRubricRequestedStandardIds,
  assignmentRubricUpdatedAuditMetadata,
  buildAssignmentRubric,
  normalizeAssignmentRubric,
  normalizeEnterpriseAssignments,
  runAssignmentRubricUpsertWorkflow,
  type AssignmentRubricUpsertWorkflowDependencies
} from "./enterpriseAssignmentRubricNormalization";

const now = new Date("2026-06-15T10:30:00.000Z");

function rubric(overrides: Partial<AssignmentRubric> = {}): AssignmentRubric {
  return {
    assignmentId: "assignment_old",
    createdAt: "",
    criteria: [
      {
        description: "  Explains the concept clearly.  ",
        id: "",
        label: "  Explanation  ",
        maxScore: 3.6,
        standardIds: ["std_criterion", "std_criterion"]
      },
      {
        description: "Uses evidence.",
        id: "crit_existing",
        label: "Evidence",
        maxScore: 0,
        standardIds: []
      }
    ],
    id: "rubric_unit",
    standardIds: ["std_rubric", "std_shared"],
    tenantId: undefined,
    title: "   ",
    ...overrides
  };
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: false,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: false,
      warnings: []
    },
    deliveryStatus: "ready",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    title: "Unit Assignment",
    ...overrides
  };
}

describe("enterprise assignment rubric normalization", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("normalizes rubric fields and preserves unique standard coverage", () => {
    const normalized = normalizeAssignmentRubric(
      rubric(),
      "assignment_unit",
      "tenant_unit",
      ["std_fallback", "std_shared"]
    );

    expect(normalized).toMatchObject({
      assignmentId: "assignment_unit",
      createdAt: now.toISOString(),
      standardIds: ["std_rubric", "std_shared", "std_fallback", "std_criterion"],
      tenantId: "tenant_unit",
      title: "Assignment Rubric"
    });
    expect(normalized?.criteria).toEqual([
      {
        description: "Explains the concept clearly.",
        id: "crit_1",
        label: "Explanation",
        maxScore: 4,
        standardIds: ["std_criterion"]
      },
      {
        description: "Uses evidence.",
        id: "crit_existing",
        label: "Evidence",
        maxScore: 1,
        standardIds: []
      }
    ]);
  });

  it("backfills tenant and rubric standards while normalizing assignments", () => {
    const [normalized] = normalizeEnterpriseAssignments({
      assignments: [
        assignment({
          rubric: rubric({
            createdAt: "2026-06-01T00:00:00.000Z",
            standardIds: ["std_rubric"]
          }),
          standardIds: ["std_assignment", "std_assignment"],
          tenantId: undefined
        })
      ],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      standardIds: ["std_assignment"],
      tenantId: "tenant_unit"
    });
    expect(normalized?.rubric).toMatchObject({
      assignmentId: "assignment_unit",
      createdAt: "2026-06-01T00:00:00.000Z",
      standardIds: ["std_rubric", "std_assignment", "std_criterion"],
      tenantId: "tenant_unit"
    });
  });

  it("builds and applies rubric upsert artifacts", () => {
    const targetAssignment = assignment({
      id: "assignment_unit",
      rubric: rubric({
        createdAt: "2026-06-01T00:00:00.000Z",
        id: "rubric_existing"
      }),
      standardIds: ["std_existing"],
      tenantId: "tenant_unit"
    });
    const request = {
      assignmentId: targetAssignment.id,
      criteria: [
        {
          description: "  Clear explanation  ",
          label: "  Explanation ",
          maxScore: 3.4,
          standardIds: ["std_criterion", "std_criterion"]
        }
      ],
      standardIds: ["std_request"],
      title: "  Updated rubric "
    };
    const requestedStandardIds = assignmentRubricRequestedStandardIds(request);
    const standards: Pick<CurriculumStandard, "id">[] = requestedStandardIds.map((id) => ({ id }));
    const built = buildAssignmentRubric({
      assignment: targetAssignment,
      input: request,
      now: now.toISOString(),
      requestedStandardIds,
      rubricIdFactory: () => "rubric_new",
      tenantId: "tenant_unit"
    });
    const auditEntry: AuditLogEntry = {
      action: "assignment.rubric.updated",
      actorId: "teacher_unit",
      actorName: "Teacher Unit",
      actorRoles: ["teacher"],
      createdAt: now.toISOString(),
      entityId: targetAssignment.id,
      entityType: "assignment",
      id: "audit_rubric",
      metadata: assignmentRubricUpdatedAuditMetadata(built),
      tenantId: "tenant_unit"
    };
    const state = applyAssignmentRubricStatePatch({
      assignmentId: targetAssignment.id,
      auditEntries: [auditEntry],
      rubric: built,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          assignments: [targetAssignment]
        } as EnterpriseSnapshot,
        updatedAt: now.toISOString()
      }
    });

    expect(() =>
      assertKnownAssignmentRubricStandards({
        curriculumStandards: standards,
        requestedStandardIds
      })
    ).not.toThrow();
    expect(() =>
      assertKnownAssignmentRubricStandards({
        curriculumStandards: [{ id: "std_request" }],
        requestedStandardIds
      })
    ).toThrow("Unknown curriculum standard id(s): std_criterion");
    expect(built).toMatchObject({
      assignmentId: "assignment_unit",
      createdAt: "2026-06-01T00:00:00.000Z",
      id: "rubric_existing",
      standardIds: ["std_request", "std_criterion"],
      title: "Updated rubric",
      updatedAt: now.toISOString()
    });
    expect(built.criteria[0]).toMatchObject({
      description: "Clear explanation",
      label: "Explanation",
      maxScore: 3,
      standardIds: ["std_criterion"]
    });
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.assignments[0]).toMatchObject({
      rubric: built,
      standardIds: built.standardIds
    });
  });

  it("runs assignment rubric upsert workflow with teacher ownership and audit evidence", async () => {
    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        assignments: [
          assignment({
            classroomId: "classroom_unit",
            id: "assignment_unit",
            tenantId: "tenant_unit"
          })
        ],
        classrooms: [
          {
            id: "classroom_unit",
            teacherId: "teacher_unit"
          }
        ],
        curriculumStandards: [{ id: "std_request" }, { id: "std_criterion" }]
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const dependencies: AssignmentRubricUpsertWorkflowDependencies<typeof workflowActor> = {
      assertTenantScoped: vi.fn((actor, tenantId) => {
        expect(actor.tenantId).toBe(tenantId);
      }),
      createAuditLogEntry: vi.fn((actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: "Teacher Unit",
        actorRoles: ["teacher"],
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_rubric_workflow",
        metadata,
        tenantId: actor.tenantId
      })),
      loadState: async () => state,
      now: () => now.toISOString(),
      rubricIdFactory: () => "rubric_workflow",
      updateState: async (mutator) => {
        state = mutator(state);
        return state;
      }
    };

    const result = await runAssignmentRubricUpsertWorkflow({
      actor: workflowActor,
      dependencies,
      request: {
        assignmentId: "assignment_unit",
        criteria: [
          {
            description: "Clear explanation",
            label: "Explanation",
            maxScore: 4,
            standardIds: ["std_criterion"]
          }
        ],
        standardIds: ["std_request"],
        title: "Water Cycle Rubric"
      }
    });

    expect(result.assignments[0].rubric).toMatchObject({
      assignmentId: "assignment_unit",
      id: "rubric_workflow",
      standardIds: ["std_request", "std_criterion"],
      title: "Water Cycle Rubric",
      updatedAt: now.toISOString()
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.rubric.updated",
      entityId: "assignment_unit",
      metadata: {
        criteria: 1,
        rubricId: "rubric_workflow",
        standards: 2
      }
    });
  });

  it("rejects malformed rubric input before state access", async () => {
    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid rubric input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          assignments: [assignment({ tenantId: "tenant_unit" })],
          classrooms: [{ id: "classroom_unit", teacherId: "teacher_unit" }],
          curriculumStandards: [{ id: "std_request" }]
        } as EnterpriseSnapshot,
        updatedAt: now.toISOString()
      })
    );
    const createAuditLogEntry = vi.fn();

    await expect(
      runAssignmentRubricUpsertWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          now: () => now.toISOString(),
          rubricIdFactory: vi.fn(() => "rubric_invalid"),
          updateState
        },
        request: {
          assignmentId: "assignment_unit",
          criteria: [
            {
              description: "Invalid criterion",
              label: "Invalid",
              maxScore: 0,
              standardIds: []
            }
          ],
          standardIds: ["std_request"],
          tenantId: "tenant_spoof",
          title: "Water Cycle Rubric"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed rubric actors before state access or PostgreSQL persistence", async () => {
    const malformedActor = {
      id: "teacher_unit\nspoof",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid rubric actor");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          assignments: [assignment({ tenantId: "tenant_unit" })],
          classrooms: [{ id: "classroom_unit", teacherId: "teacher_unit" }],
          curriculumStandards: [{ id: "std_request" }]
        } as EnterpriseSnapshot,
        updatedAt: now.toISOString()
      })
    );
    const createAuditLogEntry = vi.fn();
    const persistAssignmentRubricMutationToPostgres = vi.fn();

    await expect(
      runAssignmentRubricUpsertWorkflow({
        actor: malformedActor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          now: () => now.toISOString(),
          persistAssignmentRubricMutationToPostgres,
          rubricIdFactory: vi.fn(() => "rubric_invalid_actor"),
          updateState
        },
        request: {
          assignmentId: "assignment_unit",
          criteria: [],
          standardIds: ["std_request"],
          title: "Water Cycle Rubric"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise assignment rubric actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(persistAssignmentRubricMutationToPostgres).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during rubric writes", async () => {
    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        assignments: [],
        classrooms: [],
        curriculumStandards: []
      } as unknown as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const authoritativeSnapshot = {
      assignments: [
        assignment({
          classroomId: "classroom_unit",
          id: "assignment_unit",
          tenantId: "tenant_unit"
        })
      ],
      classrooms: [
        {
          id: "classroom_unit",
          teacherId: "teacher_unit"
        }
      ],
      curriculumStandards: [{ id: "std_request" }]
    } as EnterpriseSnapshot;
    const dependencies: AssignmentRubricUpsertWorkflowDependencies<typeof workflowActor> = {
      assertTenantScoped: vi.fn(),
      createAuditLogEntry: vi.fn((actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: "Teacher Unit",
        actorRoles: ["teacher"],
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_rubric_authoritative",
        metadata,
        tenantId: actor.tenantId
      })),
      loadState: async () => staleState,
      now: () => now.toISOString(),
      rubricIdFactory: () => "rubric_authoritative",
      updateState: async (mutator) => mutator(staleState)
    };

    const result = await runAssignmentRubricUpsertWorkflow({
      actor: workflowActor,
      baseSnapshot: authoritativeSnapshot,
      dependencies,
      request: {
        assignmentId: "assignment_unit",
        criteria: [],
        standardIds: ["std_request"],
        title: "Authoritative Rubric"
      }
    });

    expect(result.assignments[0]).toMatchObject({
      id: "assignment_unit",
      rubric: {
        id: "rubric_authoritative",
        title: "Authoritative Rubric"
      },
      standardIds: ["std_request"]
    });
    expect(dependencies.createAuditLogEntry).toHaveBeenCalledWith(
      workflowActor,
      "assignment.rubric.updated",
      "assignment",
      "assignment_unit",
      {
        criteria: 0,
        rubricId: "rubric_authoritative",
        standards: 1
      }
    );
  });

  it("rechecks classroom ownership before writing rubric audits", async () => {
    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        assignments: [
          assignment({
            classroomId: "classroom_unit",
            id: "assignment_unit",
            tenantId: "tenant_unit"
          })
        ],
        classrooms: [
          {
            id: "classroom_unit",
            teacherId: "teacher_unit"
          }
        ],
        curriculumStandards: [{ id: "std_request" }]
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const createAuditLogEntry = vi.fn(
      (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: "Teacher Unit",
        actorRoles: ["teacher"],
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_rubric_workflow",
        metadata,
        tenantId: actor.tenantId
      })
    );
    const dependencies: AssignmentRubricUpsertWorkflowDependencies<typeof workflowActor> = {
      assertTenantScoped: () => undefined,
      createAuditLogEntry,
      loadState: async () => state,
      now: () => now.toISOString(),
      rubricIdFactory: () => "rubric_workflow",
      updateState: async (mutator) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            classrooms: [
              {
                id: "classroom_unit",
                teacherId: "teacher_other"
              }
            ]
          } as EnterpriseSnapshot
        };
        state = mutator(state);
        return state;
      }
    };

    await expect(
      runAssignmentRubricUpsertWorkflow({
        actor: workflowActor,
        dependencies,
        request: {
          assignmentId: "assignment_unit",
          criteria: [],
          standardIds: ["std_request"],
          title: "Water Cycle Rubric"
        }
      })
    ).rejects.toThrow("Teachers can only update rubrics for their own classroom assignments.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("persists production assignment rubrics through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      assignments: [
        assignment({
          classroomId: "classroom_unit",
          id: "assignment_unit",
          tenantId: "tenant_unit"
        })
      ],
      classrooms: [
        {
          id: "classroom_unit",
          teacherId: "teacher_unit"
        }
      ],
      curriculumStandards: [{ id: "std_request" }, { id: "std_criterion" }]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment rubric must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment rubric must not mutate JSON state.");
      }
    );
    const persistAssignmentRubricMutationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.action)).toEqual([
          "assignment.rubric.updated"
        ]);
        expect(snapshot.assignments[0].rubric).toMatchObject({
          id: "rubric_prod",
          title: "Production Rubric"
        });
        return snapshot;
      }
    );

    const result = await runAssignmentRubricUpsertWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: vi.fn((actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: "Teacher Unit",
          actorRoles: ["teacher"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_rubric_prod",
          metadata,
          tenantId: actor.tenantId
        })),
        loadState,
        now: () => now.toISOString(),
        persistAssignmentRubricMutationToPostgres,
        rubricIdFactory: () => "rubric_prod",
        updateState
      },
      request: {
        assignmentId: "assignment_unit",
        criteria: [],
        standardIds: ["std_request"],
        title: "Production Rubric"
      }
    });

    expect(result.assignments[0].rubric).toMatchObject({
      id: "rubric_prod",
      title: "Production Rubric"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAssignmentRubricMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production assignment rubric state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor = {
      id: "teacher_unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment rubric must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment rubric must not mutate JSON state.");
      }
    );
    const createAuditLogEntry = vi.fn();

    await expect(
      runAssignmentRubricUpsertWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          now: () => now.toISOString(),
          rubricIdFactory: () => "rubric_prod",
          updateState
        },
        request: {
          assignmentId: "assignment_unit",
          criteria: [],
          standardIds: ["std_request"],
          title: "Production Rubric"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative assignment rubric upsert requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
