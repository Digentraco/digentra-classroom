import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  PlanUsageSnapshot,
  RosterSyncJob,
  RunRosterImportInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyRosterImportApplicationStatePatch,
  applyRosterImportRunToSnapshot,
  applyRosterSyncRunToSnapshot,
  assertRosterSyncJobRunnable,
  assertRosterImportHasRows,
  buildRosterImportApplicationArtifacts,
  buildRosterImportReplayArtifacts,
  buildRosterSyncJobFromUpsert,
  buildRosterSyncRun,
  buildRosterImportRun,
  ensureRosterSyncPayload,
  nextRosterSyncRunAt,
  notificationForRosterImport,
  resolveRosterImportReplay,
  runRosterImportWorkflow,
  runRosterSyncJobUpsertWorkflow,
  rosterImportAuditAction,
  rosterImportAuditMetadata,
  rosterImportIssueQueueItems,
  rosterImportReplayAuditMetadata,
  rosterImportPayloadHash,
  runRosterSyncJobWorkflow,
  rosterSyncJobScheduledAuditMetadata,
  rosterSyncRunAuditMetadata,
  validateRunRosterImportInput,
  validateUpsertRosterSyncJobInput,
  type RosterImportDependencies,
  type RosterImportWorkflowDependencies,
  type RosterSyncJobUpsertWorkflowDependencies
} from "./enterpriseRosterImport";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  const organizationUnit = {
    ...enterpriseSnapshot.organizationUnits[0],
    id: "school_unit",
    name: "Northview Unit",
    teacherSeatLimit: 20,
    studentLimit: 200
  };

  return {
    ...clone(enterpriseSnapshot),
    assignments: [],
    classrooms: [],
    organizationUnits: [organizationUnit],
    students: [],
    teachers: [],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit",
      seatLimit: 50,
      studentLimit: 500
    },
    ...overrides
  };
}

function highCapacityUsage(snapshot: EnterpriseSnapshot): PlanUsageSnapshot {
  return {
    tenantId: snapshot.tenant.id,
    plan: snapshot.tenant.plan,
    billingStatus: snapshot.tenant.billingStatus,
    teacherSeatsUsed: 0,
    activeTeacherSeats: 0,
    invitedTeacherSeats: 0,
    teacherSeatLimit: 50,
    studentsUsed: 0,
    studentLimit: 500,
    organizationUsage: snapshot.organizationUnits.map((unit) => ({
      organizationUnitId: unit.id,
      organizationUnitName: unit.name,
      teacherSeatsUsed: 0,
      teacherSeatLimit: unit.teacherSeatLimit,
      studentsUsed: 0,
      studentLimit: unit.studentLimit
    })),
    updatedAt: "2026-06-14T00:00:00.000Z"
  };
}

function dependencies(
  overrides: Partial<RosterImportDependencies> = {}
): RosterImportDependencies {
  return {
    computePlanUsage: highCapacityUsage,
    normalizeStaffRoles: (roles: EnterpriseRole[]) => {
      const normalized = Array.from(new Set(roles)).filter((role) => role !== "student");

      if (!normalized.length) {
        throw new Error("At least one staff role is required.");
      }

      if (normalized.includes("owner")) {
        throw new Error("Owner role can only belong to the tenant owner.");
      }

      return normalized;
    },
    resolveOrganizationUnitId: (snapshot, organizationUnitId) => {
      if (!organizationUnitId) {
        return snapshot.organizationUnits[0]?.id;
      }

      const unit = snapshot.organizationUnits.find((item) => item.id === organizationUnitId);

      if (!unit) {
        throw new Error("Organization unit was not found.");
      }

      return unit.id;
    },
    ...overrides
  };
}

function actor() {
  return {
    id: "user_unit",
    tenantId: "tenant_unit",
    name: "Unit Admin"
  };
}

function auditEntry(
  auditActor: ReturnType<typeof actor>,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: auditActor.name,
    actorRoles: ["school_admin"],
    createdAt: "2026-06-15T12:00:00.000Z",
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

function rosterSyncJob(overrides: Partial<RosterSyncJob> = {}): RosterSyncJob {
  return {
    enabled: true,
    frequency: "daily",
    id: "roster_sync_job_unit",
    mode: "apply",
    providerName: "SIS",
    samplePayload: {
      classrooms: [],
      students: [],
      teachers: []
    },
    source: "sis",
    status: "scheduled",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

describe("enterprise roster import", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("guards empty imports and idempotent replay conflicts", () => {
    expect(() =>
      assertRosterImportHasRows({
        classrooms: [],
        mode: "apply",
        source: "manual",
        students: [],
        teachers: []
      })
    ).toThrow("Roster import must include at least one row.");

    const prepared = buildRosterImportRun(
      {
        source: "manual",
        mode: "apply",
        idempotencyKey: "import-1",
        teachers: [
          {
            name: "Ada",
            email: "ada@school.example"
          }
        ],
        classrooms: [],
        students: []
      },
      actor(),
      testSnapshot(),
      dependencies()
    );

    expect(
      resolveRosterImportReplay({
        idempotencyKey: "import-1",
        payloadHash: prepared.run.payloadHash!,
        runs: [prepared.run]
      })
    ).toEqual(prepared.run);
    expect(() =>
      resolveRosterImportReplay({
        idempotencyKey: "import-1",
        payloadHash: "different",
        runs: [prepared.run]
      })
    ).toThrow("Roster import idempotency key conflicts with a different payload.");
    expect(
      rosterImportReplayAuditMetadata({
        idempotencyKey: "import-1",
        payloadHash: prepared.run.payloadHash!,
        run: prepared.run
      })
    ).toMatchObject({
      idempotencyKey: "import-1",
      replayedImportRunId: prepared.run.id,
      status: prepared.run.status
    });
    expect(
      buildRosterImportReplayArtifacts({
        idempotencyKey: "import-1",
        payloadHash: prepared.run.payloadHash!,
        run: prepared.run
      })
    ).toMatchObject({
      auditMetadata: {
        idempotencyKey: "import-1",
        replayedImportRunId: prepared.run.id
      },
      importRun: {
        id: prepared.run.id,
        idempotentReplayOf: prepared.run.id
      }
    });
  });

  it("validates non-route roster import payloads with a strict boundary contract", () => {
    const validated = validateRunRosterImportInput({
      source: "manual",
      mode: "dry_run",
      teachers: [
        {
          name: " Ada Lovelace ",
          email: " Ada@School.EXAMPLE ",
          roles: ["teacher"]
        }
      ],
      classrooms: [],
      students: []
    });

    expect(validated).toMatchObject({
      source: "manual",
      mode: "dry_run",
      teachers: [
        {
          name: "Ada Lovelace",
          email: "Ada@School.EXAMPLE",
          roles: ["teacher"]
        }
      ]
    });
  });

  it("rejects unknown non-route roster import fields before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid roster import payloads.");
    });
    const updateState = vi.fn();

    await expect(
      runRosterImportWorkflow({
        actor: actor(),
        dependencies: {
          ...dependencies(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          source: "manual",
          mode: "dry_run",
          tenantId: "tenant_other",
          teachers: [
            {
              name: "Ada Lovelace",
              email: "ada@school.example",
              roles: ["teacher"],
              systemRole: "owner"
            }
          ],
          classrooms: [],
          students: []
        } as never
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Invalid roster import input"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("validates roster sync job sample payloads before persistence", () => {
    const validated = validateUpsertRosterSyncJobInput({
      enabled: true,
      frequency: "daily",
      mode: "apply",
      providerName: " SIS ",
      samplePayload: {
        teachers: [
          {
            name: " Ada Lovelace ",
            email: " ada@school.example ",
            roles: ["teacher"]
          }
        ]
      },
      source: "sis"
    });

    expect(validated).toMatchObject({
      enabled: true,
      providerName: "SIS",
      samplePayload: {
        teachers: [
          {
            name: "Ada Lovelace",
            email: "ada@school.example"
          }
        ]
      }
    });
  });

  it("rejects unknown roster sync job sample fields before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid roster sync job payloads.");
    });
    const updateState = vi.fn();

    await expect(
      runRosterSyncJobUpsertWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          enabled: true,
          frequency: "daily",
          mode: "apply",
          providerName: "SIS",
          samplePayload: {
            teachers: [
              {
                name: "Ada Lovelace",
                email: "ada@school.example",
                roles: ["teacher"],
                systemRole: "owner"
              }
            ]
          },
          source: "sis"
        } as never
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Invalid roster sync job input"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed roster sync job run input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid roster sync job run input.");
    });
    const updateState = vi.fn();
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runRosterSyncJobWorkflow({
        actor: actor(),
        dependencies: {
          ...dependencies(),
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          jobId: "../roster_sync_job\u0000"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Invalid roster sync job run input"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("prepares an applied roster import with linked teachers, classrooms, and students", () => {
    const input: RunRosterImportInput = {
      source: "manual",
      mode: "apply",
      idempotencyKey: " import-1 ",
      teachers: [
        {
          name: " Ada Lovelace ",
          email: " ADA@SCHOOL.EXAMPLE ",
          organizationUnitId: "school_unit",
          roles: ["teacher", "teacher"]
        }
      ],
      classrooms: [
        {
          name: " Grade 4 Science ",
          gradeLevel: " Grade 4 ",
          teacherEmail: "ada@school.example",
          subjectFocus: ["science"]
        }
      ],
      students: [
        {
          name: " Maya Chen ",
          gradeLevel: " Grade 4 ",
          classroomName: "Grade 4 Science"
        }
      ]
    };

    const prepared = buildRosterImportRun(input, actor(), testSnapshot(), dependencies());

    expect(prepared.run.status).toBe("applied");
    expect(prepared.run.idempotencyKey).toBe("import-1");
    expect(prepared.run.summary).toMatchObject({
      teachersToCreate: 1,
      classroomsToCreate: 1,
      studentsToCreate: 1,
      errors: 0,
      warnings: 0
    });
    expect(prepared.teachersToCreate[0]).toMatchObject({
      email: "ada@school.example",
      name: "Ada Lovelace",
      organizationUnitId: "school_unit",
      roles: ["teacher"]
    });
    expect(prepared.classroomsToCreate[0]).toMatchObject({
      name: "Grade 4 Science",
      teacherId: prepared.teachersToCreate[0].id
    });
    expect(prepared.studentsToCreate[0]).toMatchObject({
      classroomId: prepared.classroomsToCreate[0].id,
      name: "Maya Chen"
    });
    const appliedSnapshot = applyRosterImportRunToSnapshot({
      issueQueueItems: [],
      prepared,
      snapshot: testSnapshot()
    });

    expect(appliedSnapshot.teachers[0].id).toBe(prepared.teachersToCreate[0].id);
    expect(appliedSnapshot.classrooms[0]).toMatchObject({
      id: prepared.classroomsToCreate[0].id,
      studentCount: 1
    });
    expect(appliedSnapshot.students[0].id).toBe(prepared.studentsToCreate[0].id);
    expect(appliedSnapshot.rosterImportRuns[0].id).toBe(prepared.run.id);
    expect(rosterImportAuditAction(prepared.run)).toBe("roster.import.applied");
    expect(rosterImportAuditMetadata(prepared.run)).toMatchObject({
      mode: "apply",
      source: "manual",
      status: "applied",
      teachersToCreate: 1
    });
    expect(notificationForRosterImport(prepared.run, "roster_import")).toBeUndefined();
    const artifacts = buildRosterImportApplicationArtifacts(prepared, "roster_import");
    const auditEntry: AuditLogEntry = {
      id: "audit_roster_unit",
      actorId: "admin_unit",
      actorName: "Admin Unit",
      actorRoles: ["school_admin"],
      action: artifacts.action,
      entityType: "roster_import",
      entityId: prepared.run.id,
      createdAt: "2026-06-15T12:00:00.000Z",
      metadata: artifacts.auditMetadata
    };
    const patchedState = applyRosterImportApplicationStatePatch({
      artifacts,
      auditEntry,
      state: {
        schemaVersion: 1,
        updatedAt: "2026-06-15T12:00:00.000Z",
        snapshot: testSnapshot(),
        auditLog: []
      }
    });

    expect(artifacts).toMatchObject({
      action: "roster.import.applied",
      auditMetadata: {
        status: "applied",
        teachersToCreate: 1
      }
    });
    expect(patchedState.auditLog[0]).toEqual(auditEntry);
    expect(patchedState.snapshot.rosterImportRuns[0].id).toBe(prepared.run.id);
    expect(patchedState.snapshot.teachers[0].id).toBe(prepared.teachersToCreate[0].id);
  });

  it("runs roster import workflow with scoped persistence and audit", async () => {
    const runInput: RunRosterImportInput = {
      source: "manual",
      mode: "apply",
      idempotencyKey: "workflow-import",
      teachers: [
        {
          name: "Ada Lovelace",
          email: "ada@school.example",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        }
      ],
      classrooms: [],
      students: []
    };
    const workflowActor = actor();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runRosterImportWorkflow({
      actor: workflowActor,
      dependencies: {
        ...dependencies(),
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(workflowActor);
          expect(tenantId).toBe(workflowActor.tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_roster_import",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: runInput
    });

    expect(result.importRun).toMatchObject({
      idempotencyKey: "workflow-import",
      source: "manual",
      status: "applied"
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "ada@school.example",
      name: "Ada Lovelace"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "roster.import.applied",
      entityType: "roster_import",
      metadata: {
        idempotencyKey: "workflow-import",
        teachersToCreate: 1
      }
    });
  });

  it("uses authoritative base snapshot when file state is stale during roster imports", async () => {
    const workflowActor = actor();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        adminNotifications: [],
        organizationUnits: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: [],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "stale_tenant",
          seatLimit: 1,
          studentLimit: 1
        },
        teachers: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runRosterImportWorkflow({
      actor: workflowActor,
      baseSnapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: []
      }),
      dependencies: {
        ...dependencies(),
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(workflowActor);
          expect(tenantId).toBe(workflowActor.tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_roster_import_authoritative",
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
        source: "manual",
        mode: "apply",
        idempotencyKey: "workflow-authoritative-import",
        teachers: [
          {
            name: "Ada Lovelace",
            email: "ada@school.example",
            organizationUnitId: "school_unit",
            roles: ["teacher"]
          }
        ],
        classrooms: [],
        students: []
      }
    });

    expect(result.importRun).toMatchObject({
      idempotencyKey: "workflow-authoritative-import",
      status: "applied"
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "ada@school.example",
      organizationUnitId: "school_unit"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "roster.import.applied"
    });
  });

  it("returns idempotent replay from workflow without creating duplicate records", async () => {
    const runInput: RunRosterImportInput = {
      source: "manual",
      mode: "apply",
      idempotencyKey: "workflow-replay",
      teachers: [
        {
          name: "Ada Lovelace",
          email: "ada@school.example",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        }
      ],
      classrooms: [],
      students: []
    };
    const workflowActor = actor();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const workflowDependencies: RosterImportWorkflowDependencies<typeof workflowActor> = {
      ...dependencies(),
      assertTenantScoped: () => undefined,
      createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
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
    };

    const first = await runRosterImportWorkflow({
      actor: workflowActor,
      dependencies: workflowDependencies,
      request: runInput
    });
    const replay = await runRosterImportWorkflow({
      actor: workflowActor,
      dependencies: workflowDependencies,
      request: runInput
    });

    expect(replay.importRun).toMatchObject({
      id: first.importRun.id,
      idempotentReplayOf: first.importRun.id
    });
    expect(replay.snapshot.rosterImportRuns).toHaveLength(1);
    expect(replay.snapshot.teachers).toHaveLength(first.snapshot.teachers.length);
  });

  it("builds and applies roster sync runs on top of roster import application", () => {
    const prepared = buildRosterImportRun(
      {
        source: "sis",
        mode: "apply",
        teachers: [
          {
            name: "Ada",
            email: "ada@school.example"
          }
        ],
        classrooms: [],
        students: []
      },
      actor(),
      testSnapshot(),
      dependencies()
    );
    const job = assertRosterSyncJobRunnable(rosterSyncJob());
    const syncRun = buildRosterSyncRun({
      actorTenantId: "tenant_unit",
      completedAt: "2026-06-15T12:00:00.000Z",
      importRun: prepared.run,
      job,
      startedAt: "2026-06-15T11:59:00.000Z",
      syncRunId: "roster_sync_run_unit"
    });
    const patched = applyRosterSyncRunToSnapshot({
      issueQueueItems: [],
      job,
      prepared,
      snapshot: testSnapshot({
        rosterSyncJobs: [job],
        rosterSyncRuns: []
      }),
      syncRun
    });

    expect(nextRosterSyncRunAt("daily", new Date("2026-06-15T12:00:00.000Z"))).toBe(
      "2026-06-16T12:00:00.000Z"
    );
    expect(() => assertRosterSyncJobRunnable(rosterSyncJob({ enabled: false }))).toThrow(
      "Roster sync job is paused."
    );
    expect(syncRun).toMatchObject({
      importRunId: prepared.run.id,
      issueCount: 0,
      status: "completed"
    });
    expect(patched.rosterImportRuns[0].id).toBe(prepared.run.id);
    expect(patched.rosterSyncRuns[0].id).toBe("roster_sync_run_unit");
    expect(patched.rosterSyncJobs[0]).toMatchObject({
      lastRunStatus: "completed",
      nextRunAt: "2026-06-16T12:00:00.000Z",
      status: "scheduled"
    });
    expect(rosterSyncRunAuditMetadata({ job, syncRun })).toEqual({
      errors: 0,
      importRunId: prepared.run.id,
      jobId: job.id,
      providerName: "SIS",
      source: "sis",
      status: "completed",
      warnings: 0
    });
  });

  it("runs roster sync job upsert workflow with schedule audit evidence", async () => {
    const workflowActor = actor();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        rosterSyncJobs: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const workflowDependencies: RosterSyncJobUpsertWorkflowDependencies<typeof workflowActor> = {
      assertTenantScoped: vi.fn((scopedActor, tenantId) => {
        expect(scopedActor).toBe(workflowActor);
        expect(tenantId).toBe(workflowActor.tenantId);
      }),
      createAuditLogEntry: vi.fn((auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_roster_sync_scheduled",
        metadata,
        tenantId: auditActor.tenantId
      })),
      loadState: async () => state,
      now: () => "2026-06-15T12:00:00.000Z",
      rosterSyncJobIdFactory: () => "sync_sis_unit",
      updateState: async (mutator) => {
        state = mutator(state);
        return state;
      }
    };

    const result = await runRosterSyncJobUpsertWorkflow({
      actor: workflowActor,
      dependencies: workflowDependencies,
      request: {
        source: "sis",
        providerName: " SIS Provider ",
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        samplePayload: {
          teachers: [
            {
              name: "Ada",
              email: "ada@school.example"
            }
          ],
          classrooms: [],
          students: []
        }
      }
    });

    expect(result.rosterSyncJobs[0]).toMatchObject({
      id: "sync_sis_unit",
      nextRunAt: "2026-06-16T12:00:00.000Z",
      providerName: "SIS Provider",
      status: "scheduled",
      tenantId: workflowActor.tenantId,
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "roster.sync.scheduled",
      entityId: "sync_sis_unit",
      metadata: {
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        providerName: "SIS Provider",
        source: "sis"
      }
    });
  });

  it("uses authoritative base snapshot when file state is stale during roster sync job upserts", async () => {
    const workflowActor = actor();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        rosterSyncJobs: [],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "stale_tenant"
        }
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const workflowDependencies: RosterSyncJobUpsertWorkflowDependencies<typeof workflowActor> = {
      assertTenantScoped: vi.fn((scopedActor, tenantId) => {
        expect(scopedActor).toBe(workflowActor);
        expect(tenantId).toBe(workflowActor.tenantId);
      }),
      createAuditLogEntry: vi.fn((auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_roster_sync_scheduled_authoritative",
        metadata,
        tenantId: auditActor.tenantId
      })),
      loadState: async () => state,
      now: () => "2026-06-15T12:00:00.000Z",
      rosterSyncJobIdFactory: () => "sync_authoritative",
      updateState: async (mutator) => {
        state = mutator(state);
        return state;
      }
    };

    const result = await runRosterSyncJobUpsertWorkflow({
      actor: workflowActor,
      baseSnapshot: testSnapshot({
        rosterSyncJobs: []
      }),
      dependencies: workflowDependencies,
      request: {
        source: "sis",
        providerName: " SIS Provider ",
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        samplePayload: {
          teachers: [
            {
              name: "Ada",
              email: "ada@school.example"
            }
          ],
          classrooms: [],
          students: []
        }
      }
    });

    expect(result.rosterSyncJobs[0]).toMatchObject({
      id: "sync_authoritative",
      status: "scheduled",
      tenantId: workflowActor.tenantId
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "roster.sync.scheduled",
      entityId: "sync_authoritative"
    });
  });

  it("builds paused roster sync job upserts while preserving last run evidence", () => {
    expect(() =>
      ensureRosterSyncPayload({
        source: "sis",
        providerName: "SIS",
        enabled: true,
        frequency: "daily",
        mode: "apply",
        samplePayload: {
          teachers: [],
          classrooms: [],
          students: []
        }
      })
    ).toThrow("Enabled roster sync jobs need a sample payload for validation in this MVP.");
    const existingJob = rosterSyncJob({
      lastRunAt: "2026-06-15T00:00:00.000Z",
      lastRunStatus: "completed"
    });
    const job = buildRosterSyncJobFromUpsert({
      actorTenantId: "tenant_unit",
      existingJob,
      id: existingJob.id,
      now: new Date("2026-06-15T12:00:00.000Z"),
      request: {
        id: existingJob.id,
        source: "sis",
        providerName: " SIS ",
        enabled: false,
        frequency: "weekly",
        mode: "apply",
        samplePayload: {
          teachers: [],
          classrooms: [],
          students: []
        }
      }
    });

    expect(job).toMatchObject({
      enabled: false,
      lastRunAt: "2026-06-15T00:00:00.000Z",
      lastRunStatus: "completed",
      nextRunAt: undefined,
      providerName: "SIS",
      status: "paused"
    });
    expect(rosterSyncJobScheduledAuditMetadata(job)).toEqual({
      enabled: false,
      frequency: "weekly",
      mode: "apply",
      providerName: "SIS",
      source: "sis"
    });
  });

  it("rechecks live roster sync job existence before upsert writes", async () => {
    const workflowActor = actor();
    const job = rosterSyncJob();
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        rosterSyncJobs: [job]
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_roster_sync_scheduled",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runRosterSyncJobUpsertWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState: async () => staleState,
          now: () => "2026-06-15T12:00:00.000Z",
          updateState: async (mutator) =>
            mutator({
              ...staleState,
              snapshot: testSnapshot({
                rosterSyncJobs: []
              })
            })
        },
        request: {
          id: job.id,
          source: "sis",
          providerName: "SIS",
          enabled: false,
          frequency: "daily",
          mode: "apply",
          samplePayload: {
            teachers: [],
            classrooms: [],
            students: []
          }
        }
      })
    ).rejects.toThrow("Roster sync job was not found.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("runs roster sync job workflow with live snapshot, sync run, and audit evidence", async () => {
    const workflowActor = actor();
    const job = rosterSyncJob({
      samplePayload: {
        teachers: [
          {
            name: "Ada",
            email: "ada@school.example",
            organizationUnitId: "school_unit",
            roles: ["teacher"]
          }
        ],
        classrooms: [],
        students: []
      }
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: [],
        rosterSyncJobs: [job],
        rosterSyncRuns: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runRosterSyncJobWorkflow({
      actor: workflowActor,
      dependencies: {
        ...dependencies(),
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(workflowActor);
          expect(tenantId).toBe(workflowActor.tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_roster_sync",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        now: () => "2026-06-15T12:00:00.000Z",
        rosterSyncRunIdFactory: () => "roster_sync_run_workflow",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        jobId: job.id
      }
    });

    expect(result.syncRun).toMatchObject({
      id: "roster_sync_run_workflow",
      jobId: job.id,
      status: "completed"
    });
    expect(result.importRun).toMatchObject({
      source: "sis",
      status: "applied"
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "ada@school.example",
      name: "Ada"
    });
    expect(result.snapshot.rosterSyncJobs[0]).toMatchObject({
      lastRunStatus: "completed",
      nextRunAt: "2026-06-16T12:00:00.000Z",
      status: "scheduled"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "roster.sync.run",
      entityId: "roster_sync_run_workflow",
      metadata: {
        jobId: job.id,
        status: "completed"
      }
    });
  });

  it("uses authoritative base snapshot when file state is stale during roster sync runs", async () => {
    const workflowActor = actor();
    const job = rosterSyncJob({
      samplePayload: {
        teachers: [
          {
            name: "Ada",
            email: "ada@school.example",
            organizationUnitId: "school_unit",
            roles: ["teacher"]
          }
        ],
        classrooms: [],
        students: []
      }
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: [],
        rosterSyncJobs: [],
        rosterSyncRuns: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runRosterSyncJobWorkflow({
      actor: workflowActor,
      baseSnapshot: testSnapshot({
        adminNotifications: [],
        rosterImportIssueQueue: [],
        rosterImportRuns: [],
        rosterSyncJobs: [job],
        rosterSyncRuns: []
      }),
      dependencies: {
        ...dependencies(),
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(workflowActor);
          expect(tenantId).toBe(workflowActor.tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_roster_sync_authoritative",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        now: () => "2026-06-15T12:00:00.000Z",
        rosterSyncRunIdFactory: () => "roster_sync_run_authoritative",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        jobId: job.id
      }
    });

    expect(result.syncRun).toMatchObject({
      id: "roster_sync_run_authoritative",
      jobId: job.id,
      status: "completed"
    });
    expect(result.snapshot.rosterSyncJobs[0]).toMatchObject({
      id: job.id,
      lastRunStatus: "completed"
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "ada@school.example"
    });
  });

  it("rechecks live roster sync job status before workflow writes", async () => {
    const workflowActor = actor();
    const job = rosterSyncJob({
      samplePayload: {
        teachers: [
          {
            name: "Ada",
            email: "ada@school.example"
          }
        ],
        classrooms: [],
        students: []
      }
    });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        rosterSyncJobs: [job],
        rosterSyncRuns: []
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const liveState: EnterpriseStateFile = {
      ...staleState,
      snapshot: testSnapshot({
        rosterSyncJobs: [rosterSyncJob({ ...job, enabled: false, status: "paused" })],
        rosterSyncRuns: []
      })
    };

    await expect(
      runRosterSyncJobWorkflow({
        actor: workflowActor,
        dependencies: {
          ...dependencies(),
          assertTenantScoped: () => undefined,
          createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: ["school_admin"],
            createdAt: "2026-06-15T12:00:00.000Z",
            entityId,
            entityType,
            id: "audit_roster_sync",
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => staleState,
          updateState: async (mutator) => mutator(liveState)
        },
        request: {
          jobId: job.id
        }
      })
    ).rejects.toThrow("Roster sync job is paused.");
  });

  it("keeps duplicate roster warnings visible in review artifacts", () => {
    const snapshot = testSnapshot({
      teachers: [
        {
          id: "teacher_existing",
          tenantId: "tenant_unit",
          name: "Existing Teacher",
          email: "existing@school.example",
          organizationUnitId: "school_unit",
          roles: ["teacher"],
          status: "active",
          resourcesCreated: 0,
          lastActiveAt: "2026-06-14T00:00:00.000Z"
        }
      ]
    });
    const prepared = buildRosterImportRun(
      {
        source: "manual",
        mode: "apply",
        teachers: [
          { name: "Existing Teacher", email: "existing@school.example" },
          { name: "Duplicate One", email: "duplicate@school.example" },
          { name: "Duplicate Two", email: "duplicate@school.example" }
        ],
        classrooms: [],
        students: []
      },
      actor(),
      snapshot,
      dependencies()
    );
    const notification = notificationForRosterImport(prepared.run, "roster_import");
    const issueQueueItems = rosterImportIssueQueueItems(prepared.run);

    expect(prepared.run.status).toBe("applied");
    expect(prepared.run.summary).toMatchObject({
      teachersToCreate: 1,
      teachersSkipped: 2,
      warnings: 2,
      errors: 0,
      conflicts: 2
    });
    expect(notification).toMatchObject({
      category: "roster_import",
      severity: "warning",
      status: "unread",
      title: "Roster import needs review"
    });
    expect(issueQueueItems).toHaveLength(2);
    expect(issueQueueItems.every((item) => item.status === "open")).toBe(true);
  });

  it("blocks imports that would exceed tenant or organization capacity", () => {
    const prepared = buildRosterImportRun(
      {
        source: "manual",
        mode: "apply",
        teachers: [
          {
            name: "Capacity Teacher",
            email: "capacity@school.example",
            organizationUnitId: "school_unit"
          }
        ],
        classrooms: [],
        students: []
      },
      actor(),
      testSnapshot(),
      dependencies({
        computePlanUsage: (snapshot) => ({
          ...highCapacityUsage(snapshot),
          teacherSeatsUsed: 1,
          teacherSeatLimit: 1,
          organizationUsage: [
            {
              organizationUnitId: "school_unit",
              organizationUnitName: "Northview Unit",
              teacherSeatsUsed: 1,
              teacherSeatLimit: 1,
              studentsUsed: 0,
              studentLimit: 200
            }
          ]
        })
      })
    );

    expect(prepared.run.status).toBe("blocked");
    expect(prepared.run.issues.map((issue) => issue.field)).toEqual([
      "seatLimit",
      "organizationTeacherSeatLimit"
    ]);
  });

  it("hashes semantically equal idempotency payloads the same way", () => {
    const firstHash = rosterImportPayloadHash({
      source: "manual",
      mode: "apply",
      idempotencyKey: " import-a ",
      teachers: [
        {
          name: " Ada ",
          email: "ADA@SCHOOL.EXAMPLE",
          roles: ["teacher", "school_admin"]
        }
      ],
      classrooms: [],
      students: []
    });
    const secondHash = rosterImportPayloadHash({
      source: "manual",
      mode: "apply",
      idempotencyKey: "import-a",
      teachers: [
        {
          name: "Ada",
          email: "ada@school.example",
          roles: ["school_admin", "teacher"]
        }
      ],
      classrooms: [],
      students: []
    });

    expect(firstHash).toBe(secondHash);
  });

  it("persists production roster imports through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor = actor();
    const baseSnapshot = testSnapshot({
      adminNotifications: [],
      rosterImportIssueQueue: [],
      rosterImportRuns: []
    });
    const loadState = vi.fn(async () => {
      throw new Error("production roster import must not load JSON state");
    });
    const updateState = vi.fn(async () => {
      throw new Error("production roster import must not write JSON state");
    });
    const persistRosterImportToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runRosterImportWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        ...dependencies(),
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: auditEntry,
        loadState,
        persistRosterImportToPostgres,
        updateState
      },
      request: {
        source: "manual",
        mode: "apply",
        teachers: [
          {
            name: "Ada Lovelace",
            email: "ada@school.example",
            organizationUnitId: "school_unit",
            roles: ["teacher"]
          }
        ],
        classrooms: [],
        students: []
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRosterImportToPostgres).toHaveBeenCalledTimes(1);
    expect(persistRosterImportToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "roster.import.applied",
          entityType: "roster_import",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        teachers: expect.arrayContaining([
          expect.objectContaining({
            email: "ada@school.example",
            name: "Ada Lovelace"
          })
        ])
      })
    });
    expect(result.importRun.status).toBe("applied");
  });

  it("persists production roster sync job upserts through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor = actor();
    const baseSnapshot = testSnapshot({ rosterSyncJobs: [] });
    const loadState = vi.fn(async () => {
      throw new Error("production roster sync job upsert must not load JSON state");
    });
    const updateState = vi.fn(async () => {
      throw new Error("production roster sync job upsert must not write JSON state");
    });
    const persistRosterSyncJobUpsertToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runRosterSyncJobUpsertWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: auditEntry,
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        persistRosterSyncJobUpsertToPostgres,
        rosterSyncJobIdFactory: () => "sync_pg_unit",
        updateState
      },
      request: {
        source: "sis",
        providerName: "SIS Provider",
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        samplePayload: {
          teachers: [{ name: "Ada", email: "ada@school.example" }],
          classrooms: [],
          students: []
        }
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRosterSyncJobUpsertToPostgres).toHaveBeenCalledTimes(1);
    expect(result.rosterSyncJobs[0]).toMatchObject({
      id: "sync_pg_unit",
      tenantId: workflowActor.tenantId,
      status: "scheduled"
    });
  });

  it("persists production roster sync job runs through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor = actor();
    const job = rosterSyncJob({
      samplePayload: {
        teachers: [{ name: "Ada", email: "ada@school.example", roles: ["teacher"] }],
        classrooms: [],
        students: []
      }
    });
    const baseSnapshot = testSnapshot({
      adminNotifications: [],
      rosterImportIssueQueue: [],
      rosterImportRuns: [],
      rosterSyncJobs: [job],
      rosterSyncRuns: []
    });
    const loadState = vi.fn(async () => {
      throw new Error("production roster sync job run must not load JSON state");
    });
    const updateState = vi.fn(async () => {
      throw new Error("production roster sync job run must not write JSON state");
    });
    const persistRosterSyncJobRunToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runRosterSyncJobWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        ...dependencies(),
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: auditEntry,
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        persistRosterSyncJobRunToPostgres,
        rosterSyncRunIdFactory: () => "roster_sync_run_pg",
        updateState
      },
      request: {
        jobId: job.id
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRosterSyncJobRunToPostgres).toHaveBeenCalledTimes(1);
    expect(result.syncRun).toMatchObject({
      id: "roster_sync_run_pg",
      jobId: job.id,
      status: "completed"
    });
    expect(result.importRun.status).toBe("applied");
  });

  it("requires PostgreSQL authority before production roster state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run without roster authority");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run without roster authority");
    });

    await expect(
      runRosterImportWorkflow({
        actor: actor(),
        dependencies: {
          ...dependencies(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: auditEntry,
          loadState,
          persistRosterImportToPostgres: vi.fn(),
          updateState
        },
        request: {
          source: "manual",
          mode: "apply",
          teachers: [{ name: "Ada", email: "ada@school.example" }],
          classrooms: [],
          students: []
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative roster import requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
