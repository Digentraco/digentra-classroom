import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Assignment,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot,
  LmsIntegration,
  PolicyDecision,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type {
  GeneratedResource,
  ResourceGovernanceMetadata
} from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyAssignmentDeliveryAction,
  assertAssignmentDeliveryActionAllowed,
  assignmentDeliveryAuditMetadata,
  computeAssignmentDeliveryReadiness,
  resourceSafetyGateForDelivery,
  resourceSafetyReviewFlags,
  resourceSafetyRiskForPolicy,
  resourceSafetyStatusForPolicy,
  runAssignmentDeliveryUpdateWorkflow,
  runAssignmentDeliveryPolicyPreflight
} from "./enterpriseAssignmentDelivery";

const now = new Date("2026-06-14T12:00:00.000Z");

function governance(overrides: Partial<ResourceGovernanceMetadata>): ResourceGovernanceMetadata {
  return {
    checkedAt: now.toISOString(),
    copyrightNotice: "No copyrighted source text was reproduced.",
    evaluationId: "eval_unit",
    flags: [],
    modelProvider: "openai",
    provenance: {
      inputFingerprint: "fingerprint_unit",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      source: "structured_prompt"
    },
    riskLevel: "low",
    safetyNotice: "Teacher review required before classroom use.",
    status: "cleared",
    teacherReviewRequired: false,
    ...overrides
  };
}

function resource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    answerKey: [],
    createdAt: now.toISOString(),
    gradeLevel: "Grade 4",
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
    questions: [],
    resourceType: "Worksheet",
    sections: [],
    subject: "Science",
    title: "Water Cycle",
    vocabulary: [],
    ...overrides
  } as GeneratedResource;
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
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

function integration(overrides: Partial<LmsIntegration> = {}): LmsIntegration {
  return {
    description: "Google Classroom connector",
    id: "integration_unit",
    name: "Google Classroom",
    status: "connected",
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
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: false,
      warnings: []
    },
    deliveryStatus: "ready",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resource: resource({ governance: governance({}) }),
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    classrooms: [classroom()],
    integrations: [integration()],
    securityPolicy: {
      allowStudentSelfAccess: true,
      requireApprovalBeforeSharing: true
    },
    tenant: { id: "tenant_unit" },
    ...overrides
  } as EnterpriseSnapshot;
}

describe("enterprise assignment delivery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("maps resource safety policy defaults and review flags", () => {
    const blocked = resource({
      governance: governance({
        flags: [{ code: "unsafe", message: "Unsafe claim", severity: "critical" }],
        riskLevel: "high",
        status: "blocked"
      })
    });

    expect(resourceSafetyStatusForPolicy(undefined)).toBe("needs_review");
    expect(resourceSafetyRiskForPolicy(undefined)).toBe("medium");
    expect(resourceSafetyReviewFlags(undefined)).toEqual([
      "AI safety evaluation missing; curriculum review must verify suitability."
    ]);
    expect(resourceSafetyReviewFlags(blocked)).toEqual(["AI safety blocked: Unsafe claim"]);
    expect(resourceSafetyReviewFlags(resource({ governance: governance({ flags: [] }) }))).toEqual([
      "AI safety cleared: low risk."
    ]);
  });

  it("builds delivery safety gates for missing, blocked, and reviewed resources", () => {
    const noGovernance = resource({ governance: undefined });
    const blocked = resource({
      governance: governance({
        flags: [{ code: "unsafe", message: "Unsafe claim", severity: "critical" }],
        status: "blocked"
      })
    });
    const reviewed = resource({
      governance: governance({
        flags: [{ code: "bias", message: "Needs bias review", severity: "warning" }],
        status: "needs_review"
      })
    });

    expect(resourceSafetyGateForDelivery(undefined)).toEqual({
      blockers: [],
      recommendedActions: [],
      warnings: []
    });
    expect(resourceSafetyGateForDelivery(noGovernance, "pending")).toMatchObject({
      blockers: ["AI safety evaluation is missing; curriculum review is required before delivery."],
      warnings: ["Resource has no AI safety provenance metadata."]
    });
    expect(resourceSafetyGateForDelivery(noGovernance, "approved").blockers).toEqual([]);
    expect(resourceSafetyGateForDelivery(blocked, "approved")).toMatchObject({
      blockers: ["AI safety blocked this resource: Unsafe claim"],
      recommendedActions: ["Revise the source prompt or create a safer replacement resource."]
    });
    expect(resourceSafetyGateForDelivery(reviewed, "approved")).toMatchObject({
      blockers: [],
      warnings: ["AI safety flags were reviewed through the approval workflow."]
    });
  });

  it("marks a clean delivered assignment as student-visible", () => {
    const readiness = computeAssignmentDeliveryReadiness(
      snapshot(),
      assignment({
        approvalStatus: "approved",
        deliveryStatus: "delivered",
        lmsSyncStatus: "not_synced"
      })
    );

    expect(readiness).toMatchObject({
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      resourceReady: true,
      status: "delivered",
      studentVisible: true,
      warnings: []
    });
  });

  it("keeps delivered assignments visible after the due date has passed", () => {
    const readiness = computeAssignmentDeliveryReadiness(
      snapshot(),
      assignment({
        approvalStatus: "approved",
        deliveredAt: "2026-06-13T12:00:00.000Z",
        deliveryStatus: "delivered",
        dueAt: "2026-06-01T00:00:00.000Z",
        lmsSyncStatus: "synced",
        studentVisible: true
      })
    );

    expect(readiness).toMatchObject({
      blockers: [],
      dueDateReady: false,
      status: "delivered",
      studentVisible: true
    });
  });

  it("blocks unsafe or incomplete delivery readiness and deduplicates actions", () => {
    const readiness = computeAssignmentDeliveryReadiness(
      snapshot({
        classrooms: [],
        integrations: [integration({ status: "not_connected" })],
        securityPolicy: {
          allowStudentSelfAccess: false,
          requireApprovalBeforeSharing: true
        } as EnterpriseSnapshot["securityPolicy"]
      }),
      assignment({
        approvalStatus: "pending",
        deliveryStatus: "ready",
        dueAt: "2026-06-01T00:00:00.000Z",
        resource: undefined,
        studentVisible: false
      })
    );

    expect(readiness).toMatchObject({
      approvalReady: false,
      dueDateReady: false,
      lmsReady: false,
      resourceReady: false,
      status: "not_ready",
      studentVisible: false
    });
    expect(readiness.blockers).toEqual([
      "Classroom is missing.",
      "Attach a generated resource before delivery.",
      "Approved curriculum review is required before students can see this assignment.",
      "Student self-access is disabled for this tenant.",
      "Due date must be in the future before publishing."
    ]);
    expect(readiness.warnings).toEqual(["LMS is not connected or synced."]);
    expect(readiness.recommendedActions).toEqual([
      "Open the assignment draft and attach a classroom-ready resource.",
      "Submit or approve the resource before publishing.",
      "Enable student access in tenant security policy or deliver through LMS only.",
      "Set a future due date.",
      "Connect or sync an LMS integration before classroom handoff."
    ]);
  });

  it("guards publish and reminder actions before mutation", () => {
    expect(() =>
      assertAssignmentDeliveryActionAllowed({
        action: "publish",
        assignment: assignment(),
        readiness: {
          approvalReady: false,
          blockers: ["Approved curriculum review is required before students can see this assignment."],
          dueDateReady: true,
          lmsReady: true,
          recommendedActions: [],
          resourceReady: true,
          status: "not_ready",
          studentVisible: false,
          warnings: []
        }
      })
    ).toThrow(
      "Assignment is not ready for student delivery: Approved curriculum review is required before students can see this assignment."
    );

    expect(() =>
      assertAssignmentDeliveryActionAllowed({
        action: "remind",
        assignment: assignment({ studentVisible: false }),
        readiness: computeAssignmentDeliveryReadiness(snapshot(), assignment())
      })
    ).toThrow("Assignment must be delivered before reminders can be sent.");
  });

  it("runs assignment delivery policy preflight only for publish actions", async () => {
    const sourceAssignment = assignment({ approvalStatus: "approved" });
    const policyDecision = {
      id: "decision_unit",
      allowed: true
    } as PolicyDecision;
    const policyGateViolations = [{ id: "violation_unit" }] as PolicyViolation[];
    const applyPolicyDecision = vi.fn(async () => policyDecision);
    const assertPolicyAllowed = vi.fn();
    const assertOperationalPolicyGateClear = vi.fn(() => policyGateViolations);
    const publish = await runAssignmentDeliveryPolicyPreflight({
      action: "publish",
      actor: { id: "admin_unit" },
      assignment: sourceAssignment,
      dependencies: {
        applyPolicyDecision,
        assertOperationalPolicyGateClear,
        assertPolicyAllowed
      },
      snapshot: snapshot({
        classrooms: [classroom({ organizationUnitId: "unit_science" })]
      } as Partial<EnterpriseSnapshot>)
    });

    expect(applyPolicyDecision).toHaveBeenCalledWith(
      "assignment.deliver",
      { id: "admin_unit" },
      expect.objectContaining({
        approvalStatus: "approved",
        classroomId: "classroom_unit",
        entityId: "assignment_unit",
        entityType: "assignment",
        hasResource: true,
        organizationUnitId: "unit_science",
        resourceId: "resource_unit",
        resourceSafetyRiskLevel: "low",
        resourceSafetyStatus: "cleared"
      })
    );
    expect(assertPolicyAllowed).toHaveBeenCalledWith(policyDecision);
    expect(assertOperationalPolicyGateClear).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        actions: ["assignment.deliver"],
        entityId: "assignment_unit",
        entityType: "assignment",
        label: "assignment delivery"
      })
    );
    expect(publish).toEqual({
      policyDecision,
      policyGateViolations
    });

    applyPolicyDecision.mockClear();
    const close = await runAssignmentDeliveryPolicyPreflight({
      action: "close",
      actor: { id: "admin_unit" },
      assignment: sourceAssignment,
      dependencies: {
        applyPolicyDecision,
        assertOperationalPolicyGateClear,
        assertPolicyAllowed
      },
      snapshot: snapshot()
    });

    expect(close).toEqual({ policyGateViolations: [] });
    expect(applyPolicyDecision).not.toHaveBeenCalled();
  });

  it("applies publish and close delivery mutations with audit metadata", () => {
    const sourceAssignment = assignment({
      approvalStatus: "approved",
      deliveryStatus: "ready",
      status: "draft",
      studentVisible: false
    });
    const published = applyAssignmentDeliveryAction({
      assignment: sourceAssignment,
      input: {
        action: "publish",
        assignmentId: sourceAssignment.id,
        note: "  Ready for students  "
      },
      now: now.toISOString(),
      snapshot: snapshot({ assignments: [sourceAssignment] } as Partial<EnterpriseSnapshot>)
    });

    expect(published.auditAction).toBe("assignment.delivery.updated");
    expect(published.assignment).toMatchObject({
      deliveredAt: now.toISOString(),
      deliveryNote: "Ready for students",
      deliveryStatus: "delivered",
      status: "assigned",
      studentVisible: true
    });
    expect(
      assignmentDeliveryAuditMetadata({
        action: "publish",
        complianceGateViolationIds: ["violation_1", "violation_2"],
        deliveryStatus: published.deliveryStatus,
        note: "  Ready for students  ",
        policyDecisionId: "decision_1",
        studentVisible: published.studentVisible
      })
    ).toEqual({
      action: "publish",
      complianceGateViolationIds: "violation_1,violation_2",
      deliveryStatus: "delivered",
      note: "Ready for students",
      policyDecisionId: "decision_1",
      studentVisible: true
    });

    const closed = applyAssignmentDeliveryAction({
      assignment: published.assignment,
      input: {
        action: "close",
        assignmentId: sourceAssignment.id
      },
      now: now.toISOString(),
      snapshot: {
        ...published.snapshot,
        assignments: [published.assignment]
      }
    });

    expect(closed.assignment).toMatchObject({
      closedAt: now.toISOString(),
      deliveryStatus: "closed",
      status: "closed",
      studentVisible: false
    });
    expect(closed.assignment.deliveryReadiness).toMatchObject({
      status: "closed",
      studentVisible: false
    });
  });

  it("runs assignment delivery workflow with policy and audit evidence", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const sourceAssignment = assignment({
      approvalStatus: "approved",
      deliveryStatus: "ready",
      status: "draft",
      studentVisible: false
    });
    const policyDecision = {
      id: "decision_delivery",
      allowed: true
    } as PolicyDecision;
    let scopedTenantId: string | undefined;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [sourceAssignment],
        policyViolations: []
      } as Partial<EnterpriseSnapshot>),
      updatedAt: now.toISOString()
    };

    const result = await runAssignmentDeliveryUpdateWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => policyDecision),
        assertOperationalPolicyGateClear: vi.fn(() => []),
        assertPolicyAllowed: vi.fn(),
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
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        action: "publish",
        assignmentId: sourceAssignment.id,
        note: "  Ready now  "
      }
    });

    expect(scopedTenantId).toBe("tenant_unit");
    expect(result.assignments[0]).toMatchObject({
      deliveryNote: "Ready now",
      deliveryStatus: "delivered",
      status: "assigned",
      studentVisible: true
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.delivery.updated",
      entityId: sourceAssignment.id,
      metadata: {
        action: "publish",
        note: "Ready now",
        policyDecisionId: "decision_delivery",
        studentVisible: true
      }
    });
  });

  it("rejects malformed assignment delivery input before state access", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid assignment delivery input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: snapshot({
          assignments: [assignment()]
        } as Partial<EnterpriseSnapshot>),
        updatedAt: now.toISOString()
      })
    );
    const applyPolicyDecision = vi.fn(async () => ({ allowed: true, id: "decision_unit" }) as PolicyDecision);

    await expect(
      runAssignmentDeliveryUpdateWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertOperationalPolicyGateClear: vi.fn(() => []),
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          action: "publish",
          assignmentId: "assignment_unit",
          note: "bad\u0000note",
          tenantId: "tenant_spoof"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
  });

  it("uses the authoritative snapshot for delivery preflight when file assignment state is stale", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const staleAssignment = assignment({
      approvalStatus: "approved",
      deliveryStatus: "not_ready",
      resource: undefined
    });
    const authoritativeAssignment = assignment({
      approvalStatus: "approved",
      deliveryStatus: "ready",
      status: "draft"
    });
    const policyDecision = {
      id: "decision_delivery",
      allowed: true
    } as PolicyDecision;
    const applyPolicyDecision = vi.fn(async () => policyDecision);
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [staleAssignment],
        policyViolations: []
      } as Partial<EnterpriseSnapshot>),
      updatedAt: now.toISOString()
    };
    const baseSnapshot = snapshot({
      assignments: [authoritativeAssignment],
      policyViolations: []
    } as Partial<EnterpriseSnapshot>);

    const result = await runAssignmentDeliveryUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision,
        assertOperationalPolicyGateClear: vi.fn(() => []),
        assertPolicyAllowed: vi.fn(),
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
        action: "publish",
        assignmentId: authoritativeAssignment.id
      }
    });

    expect(applyPolicyDecision).toHaveBeenCalledWith(
      "assignment.deliver",
      actor,
      expect.objectContaining({
        hasResource: true,
        resourceId: "resource_unit"
      })
    );
    expect(result.assignments[0]).toMatchObject({
      deliveryStatus: "delivered",
      status: "assigned",
      studentVisible: true
    });
    expect(state.snapshot.assignments[0].resource?.id).toBe("resource_unit");
  });

  it("rechecks live assignment readiness before delivery workflow writes", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const staleAssignment = assignment({
      approvalStatus: "approved",
      dueAt: "2026-06-20T00:00:00.000Z"
    });
    const liveAssignment = assignment({
      approvalStatus: "approved",
      dueAt: "2026-06-01T00:00:00.000Z"
    });
    const staleState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        assignments: [staleAssignment],
        policyViolations: []
      } as Partial<EnterpriseSnapshot>),
      updatedAt: now.toISOString()
    };
    const liveState: EnterpriseStateFile = {
      ...staleState,
      snapshot: snapshot({
        assignments: [liveAssignment],
        policyViolations: []
      } as Partial<EnterpriseSnapshot>)
    };

    await expect(
      runAssignmentDeliveryUpdateWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision: vi.fn(async () => ({ allowed: true, id: "decision_delivery" }) as PolicyDecision),
          assertOperationalPolicyGateClear: vi.fn(() => []),
          assertPolicyAllowed: vi.fn(),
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
          action: "publish",
          assignmentId: staleAssignment.id
        }
      })
    ).rejects.toThrow("Assignment is not ready for student delivery");
  });

  it("persists production assignment delivery through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const sourceAssignment = assignment({
      approvalStatus: "approved",
      deliveryStatus: "ready",
      status: "draft",
      studentVisible: false
    });
    const baseSnapshot = snapshot({
      assignments: [sourceAssignment],
      policyViolations: []
    } as Partial<EnterpriseSnapshot>);
    const policyDecision = {
      id: "decision_delivery_prod",
      allowed: true
    } as PolicyDecision;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment delivery must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment delivery must not mutate JSON state.");
      }
    );
    const persistAssignmentDeliveryMutationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.action)).toEqual([
          "assignment.delivery.updated"
        ]);
        expect(snapshot.assignments[0]).toMatchObject({
          deliveryStatus: "delivered",
          status: "assigned",
          studentVisible: true
        });
        return snapshot;
      }
    );

    const result = await runAssignmentDeliveryUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => policyDecision),
        assertOperationalPolicyGateClear: vi.fn(() => []),
        assertPolicyAllowed: vi.fn(),
        assertTenantScoped: vi.fn(),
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
        persistAssignmentDeliveryMutationToPostgres,
        updateState
      },
      request: {
        action: "publish",
        assignmentId: sourceAssignment.id,
        note: " Production publish "
      }
    });

    expect(result.assignments[0]).toMatchObject({
      deliveryNote: "Production publish",
      deliveryStatus: "delivered",
      studentVisible: true
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAssignmentDeliveryMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production assignment delivery state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment delivery must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment delivery must not mutate JSON state.");
      }
    );
    const applyPolicyDecision = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runAssignmentDeliveryUpdateWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertOperationalPolicyGateClear: vi.fn(),
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          action: "publish",
          assignmentId: "assignment_unit"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative assignment delivery update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
