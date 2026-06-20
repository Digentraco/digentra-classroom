import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Assignment,
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot,
  PolicyDecision,
  StudentAccount,
  StudentSubmission
} from "../../src/features/enterprise/types";
import {
  applyStudentSubmissionSnapshotPatch,
  assertAssignmentOpenForStudentSubmission,
  assertStudentSubmissionAllowed,
  assertStudentSubmissionReviewSource,
  assertStudentSubmissionSource,
  buildReviewedStudentSubmission,
  buildStudentSubmissionRecord,
  masteryBandFromScore,
  normalizeRubricScores,
  normalizeStudentSubmissions,
  runStudentSubmissionCreationWorkflow,
  runStudentSubmissionReviewWorkflow,
  studentSubmissionCreatedAuditMetadata,
  studentSubmissionReviewedAuditMetadata
} from "./enterpriseStudentSubmissionNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const now = new Date("2026-06-15T10:00:00.000Z");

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
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "delivered",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: true,
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 1,
    classroomId: "classroom_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Student Unit",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Grade 4 Science",
    organizationUnitId: "org_unit",
    studentCount: 24,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function submission(overrides: Partial<StudentSubmission> = {}): StudentSubmission {
  return {
    assignmentId: "assignment_unit",
    classroomId: "",
    id: "submission_unit",
    maxScore: 10,
    responseText: "",
    status: undefined as unknown as StudentSubmission["status"],
    studentId: "student_unit",
    studentName: "",
    submittedAt: "",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function snapshot(overrides: Partial<Pick<EnterpriseSnapshot, "tenant" | "students" | "assignments">> = {}) {
  return {
    assignments: [assignment()],
    students: [student()],
    tenant: {
      id: "tenant_unit"
    },
    ...overrides
  } as Pick<EnterpriseSnapshot, "tenant" | "students" | "assignments">;
}

function workflowState(
  snapshotOverrides: Partial<EnterpriseSnapshot> = {},
  auditLog: AuditLogEntry[] = []
): EnterpriseStateFile {
  return {
    auditLog,
    schemaVersion: 1,
    snapshot: {
      assignments: [assignment()],
      classrooms: [classroom()],
      studentSubmissions: [],
      students: [student()],
      tenant: {
        id: "tenant_unit"
      },
      ...snapshotOverrides
    } as EnterpriseSnapshot,
    updatedAt: now.toISOString()
  };
}

function allowedPolicyDecision(overrides: Partial<PolicyDecision> = {}): PolicyDecision {
  return {
    action: "student.access",
    actorId: "student_unit",
    actorName: "Student Unit",
    allowed: true,
    createdAt: now.toISOString(),
    effect: "allow",
    entityId: "assignment_unit",
    entityType: "assignment",
    id: "decision_unit",
    reasons: [],
    requiresApproval: false,
    ruleIds: [],
    tenantId: "tenant_unit",
    ...overrides
  };
}

describe("enterprise student submission normalization", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("derives mastery bands from finite score ratios", () => {
    expect(masteryBandFromScore(9, 10)).toBe("advanced");
    expect(masteryBandFromScore(7.5, 10)).toBe("secure");
    expect(masteryBandFromScore(undefined, 10)).toBeUndefined();
    expect(masteryBandFromScore(8, 0)).toBeUndefined();
  });

  it("normalizes submission identity, status, score, timestamps, and mastery", () => {
    const [normalized] = normalizeStudentSubmissions(
      [
        submission({
          score: 8
        })
      ],
      snapshot()
    );

    expect(normalized).toMatchObject({
      classroomId: "classroom_unit",
      maxScore: 10,
      masteryBand: "secure",
      responseText: "",
      score: 8,
      status: "reviewed",
      studentName: "Student Unit",
      submittedAt: now.toISOString(),
      tenantId: "tenant_unit"
    });
  });

  it("matches rubric scores to assignment criteria and clamps invalid score values", () => {
    const normalized = normalizeRubricScores(
      [
        {
          criterionId: "criterion_content",
          label: "",
          maxScore: 20,
          score: 30,
          standardIds: []
        }
      ],
      assignment({
        rubric: {
          assignmentId: "assignment_unit",
          createdAt: "2026-06-12T00:00:00.000Z",
          criteria: [
            {
              description: "Explain the key idea.",
              id: "criterion_content",
              label: "Content",
              maxScore: 4,
              standardIds: ["SCI.4.1"]
            }
          ],
          id: "rubric_unit",
          standardIds: ["SCI.4.1"],
          tenantId: "tenant_unit",
          title: "Science rubric"
        }
      })
    );

    expect(normalized).toEqual([
      {
        criterionId: "criterion_content",
        label: "Content",
        maxScore: 4,
        score: 4,
        standardIds: ["SCI.4.1"]
      }
    ]);
  });

  it("builds, upserts, and audits student submissions", () => {
    const source = assertStudentSubmissionSource({
      assignment: assignment(),
      student: student()
    });
    const actor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };

    expect(() =>
      assertStudentSubmissionSource({
        assignment: assignment()
      })
    ).toThrow("Student account was not found.");
    expect(() =>
      assertStudentSubmissionAllowed({
        actor: { ...actor, id: "other_student" },
        source
      })
    ).toThrow("Students can only submit their own work.");
    expect(() =>
      assertAssignmentOpenForStudentSubmission({
        assignment: assignment({ studentVisible: false }),
        student: student()
      })
    ).toThrow("Assignment is not open for student submissions.");

    const created = buildStudentSubmissionRecord({
      actor,
      now: now.toISOString(),
      request: {
        assignmentId: "assignment_unit",
        responseText: "  My answer  ",
        studentId: "student_unit"
      },
      source,
      submissionId: "submission_new"
    });
    const patched = applyStudentSubmissionSnapshotPatch({
      snapshot: {
        assignments: [source.assignment],
        studentSubmissions: [],
        students: [source.student],
        tenant: {
          id: "tenant_unit"
        }
      } as unknown as EnterpriseSnapshot,
      submission: created
    });

    expect(created).toMatchObject({
      id: "submission_new",
      responseText: "My answer",
      status: "submitted",
      studentId: "student_unit"
    });
    expect(patched.studentSubmissions[0].id).toBe("submission_new");
    expect(
      studentSubmissionCreatedAuditMetadata({
        classroomId: "classroom_unit",
        policyDecisionId: "decision_unit",
        studentId: "student_unit",
        submissionId: "submission_new"
      })
    ).toEqual({
      classroomId: "classroom_unit",
      policyDecisionId: "decision_unit",
      studentId: "student_unit",
      submissionId: "submission_new"
    });
  });

  it("runs creation workflow against the locked latest state before persisting", async () => {
    const actor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };
    const decision = allowedPolicyDecision();
    const existingSubmission = submission({
      classroomId: "classroom_unit",
      id: "submission_existing",
      responseText: "Old response",
      status: "submitted",
      studentName: "Student Unit",
      submittedAt: "2026-06-14T10:00:00.000Z",
      tenantId: "tenant_unit"
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: auditActor.roles,
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_submission_created",
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const updateState = vi.fn(
      async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
        mutator(
          workflowState({
            studentSubmissions: [existingSubmission]
          })
        )
    );

    const result = await runStudentSubmissionCreationWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => decision),
        assertPolicyAllowed: vi.fn(),
        assertTenantScoped: vi.fn(),
        createAuditLogEntry,
        loadState: vi.fn(async () => workflowState()),
        submissionIdFactory: vi.fn(() => "submission_new"),
        updateState
      },
      request: {
        assignmentId: "assignment_unit",
        responseText: " Updated response ",
        studentId: "student_unit"
      }
    });

    expect(result.studentSubmissions).toHaveLength(1);
    expect(result.studentSubmissions[0]).toMatchObject({
      id: "submission_existing",
      responseText: "Updated response",
      status: "submitted"
    });
    expect(createAuditLogEntry).toHaveBeenCalledWith(
      actor,
      "assignment.submission.created",
      "assignment",
      "assignment_unit",
      {
        classroomId: "classroom_unit",
        policyDecisionId: "decision_unit",
        studentId: "student_unit",
        submissionId: "submission_existing"
      }
    );
  });

  it("rejects malformed student submission creation input before state access", async () => {
    const actor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid submission input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(workflowState())
    );
    const applyPolicyDecision = vi.fn(async () => allowedPolicyDecision());
    const createAuditLogEntry = vi.fn();

    await expect(
      runStudentSubmissionCreationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          submissionIdFactory: vi.fn(() => "submission_invalid"),
          updateState
        },
        request: {
          assignmentId: "assignment_unit",
          responseText: "",
          studentId: "student_unit",
          tenantId: "tenant_spoof"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during submission creation", async () => {
    const actor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };
    const decision = allowedPolicyDecision();
    const staleState = workflowState({
      assignments: [
        assignment({
          deliveryStatus: "closed",
          status: "closed",
          studentVisible: false
        })
      ],
      studentSubmissions: [],
      students: []
    });
    const authoritativeSnapshot = workflowState().snapshot;

    const result = await runStudentSubmissionCreationWorkflow({
      actor,
      baseSnapshot: authoritativeSnapshot,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => decision),
        assertPolicyAllowed: vi.fn(),
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: vi.fn(
          (
            auditActor: typeof actor,
            action: AuditAction,
            entityType: AuditLogEntry["entityType"],
            entityId?: string,
            metadata?: AuditLogEntry["metadata"]
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: auditActor.roles,
            createdAt: now.toISOString(),
            entityId,
            entityType,
            id: "audit_submission_authoritative",
            metadata,
            tenantId: auditActor.tenantId
          })
        ),
        loadState: vi.fn(async () => staleState),
        submissionIdFactory: vi.fn(() => "submission_authoritative"),
        updateState: vi.fn(async (mutator) => mutator(staleState))
      },
      request: {
        assignmentId: "assignment_unit",
        responseText: " Authoritative response ",
        studentId: "student_unit"
      }
    });

    expect(result.studentSubmissions[0]).toMatchObject({
      assignmentId: "assignment_unit",
      id: "submission_authoritative",
      responseText: "Authoritative response",
      status: "submitted",
      studentId: "student_unit"
    });
    expect(result.assignments[0]).toMatchObject({
      id: "assignment_unit",
      status: "assigned",
      studentVisible: true
    });
  });

  it("builds reviewed submissions with rubric totals and audit metadata", () => {
    const assignmentWithRubric = assignment({
      rubric: {
        assignmentId: "assignment_unit",
        createdAt: "2026-06-12T00:00:00.000Z",
        criteria: [
          {
            description: "Explain the key idea.",
            id: "criterion_content",
            label: "Content",
            maxScore: 4,
            standardIds: ["SCI.4.1"]
          }
        ],
        id: "rubric_unit",
        standardIds: ["SCI.4.1"],
        tenantId: "tenant_unit",
        title: "Science rubric"
      }
    });
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const existingSubmission = submission({
      responseText: "My response",
      status: "submitted"
    });
    const reviewSource = assertStudentSubmissionReviewSource({
      actor,
      assignment: assignmentWithRubric,
      classroom: {
        gradeLevel: "Grade 4",
        id: "classroom_unit",
        name: "Grade 4 Science",
        studentCount: 24,
        subjectFocus: ["science"],
        teacherId: "teacher_unit",
        tenantId: "tenant_unit"
      },
      submission: existingSubmission
    });
    const reviewed = buildReviewedStudentSubmission({
      actor,
      assignment: reviewSource.assignment,
      now: now.toISOString(),
      request: {
        feedback: " Good work ",
        maxScore: 10,
        returnToStudent: true,
        rubricScores: [
          {
            criterionId: "criterion_content",
            score: 3
          }
        ],
        score: 8,
        submissionId: "submission_unit"
      },
      submission: reviewSource.submission
    });

    expect(reviewed).toMatchObject({
      feedback: "Good work",
      maxScore: 4,
      returnedAt: now.toISOString(),
      score: 3,
      status: "returned"
    });
    expect(reviewed.rubricScores?.[0]).toMatchObject({
      criterionId: "criterion_content",
      label: "Content",
      maxScore: 4,
      score: 3
    });
    expect(
      studentSubmissionReviewedAuditMetadata({
        maxScore: reviewed.maxScore,
        returned: true,
        rubricScores: reviewed.rubricScores,
        score: reviewed.score!,
        studentId: reviewed.studentId,
        submissionId: reviewed.id
      })
    ).toEqual({
      maxScore: 4,
      returned: true,
      rubricCriteria: 1,
      score: 3,
      studentId: "student_unit",
      submissionId: "submission_unit"
    });
  });

  it("runs review workflow against the locked latest submission state", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const existingSubmission = submission({
      classroomId: "classroom_unit",
      responseText: "Student response",
      status: "submitted",
      studentName: "Student Unit",
      submittedAt: "2026-06-14T10:00:00.000Z",
      tenantId: "tenant_unit"
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: auditActor.roles,
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_submission_reviewed",
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const state = workflowState({
      studentSubmissions: [existingSubmission]
    });

    const result = await runStudentSubmissionReviewWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry,
        loadState: vi.fn(async () => state),
        updateState: vi.fn(async (mutator) => mutator(state))
      },
      request: {
        feedback: " Strong answer ",
        maxScore: 10,
        returnToStudent: true,
        score: 8,
        submissionId: "submission_unit"
      }
    });

    expect(result.studentSubmissions[0]).toMatchObject({
      feedback: "Strong answer",
      returnedAt: now.toISOString(),
      reviewedById: "teacher_unit",
      score: 8,
      status: "returned"
    });
    expect(createAuditLogEntry).toHaveBeenCalledWith(
      actor,
      "assignment.submission.reviewed",
      "assignment",
      "assignment_unit",
      {
        maxScore: 10,
        returned: true,
        rubricCriteria: 0,
        score: 8,
        studentId: "student_unit",
        submissionId: "submission_unit"
      }
    );
  });

  it("rejects malformed student submission review input before state access", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid submission review input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(workflowState())
    );
    const createAuditLogEntry = vi.fn();

    await expect(
      runStudentSubmissionReviewWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          feedback: "Reviewed",
          maxScore: 10,
          resolvedByName: "spoofed",
          score: 11,
          submissionId: "submission_unit"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("uses authoritative base snapshot when file state is stale during submission review", async () => {
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const existingSubmission = submission({
      classroomId: "classroom_unit",
      responseText: "Student response",
      status: "submitted",
      studentName: "Student Unit",
      submittedAt: "2026-06-14T10:00:00.000Z",
      tenantId: "tenant_unit"
    });
    const staleState = workflowState({
      assignments: [],
      classrooms: [],
      studentSubmissions: []
    });
    const authoritativeSnapshot = workflowState({
      studentSubmissions: [existingSubmission]
    }).snapshot;

    const result = await runStudentSubmissionReviewWorkflow({
      actor,
      baseSnapshot: authoritativeSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: vi.fn(
          (
            auditActor: typeof actor,
            action: AuditAction,
            entityType: AuditLogEntry["entityType"],
            entityId?: string,
            metadata?: AuditLogEntry["metadata"]
          ): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: auditActor.roles,
            createdAt: now.toISOString(),
            entityId,
            entityType,
            id: "audit_submission_review_authoritative",
            metadata,
            tenantId: auditActor.tenantId
          })
        ),
        loadState: vi.fn(async () => staleState),
        updateState: vi.fn(async (mutator) => mutator(staleState))
      },
      request: {
        feedback: " Nice work ",
        maxScore: 10,
        returnToStudent: true,
        score: 9,
        submissionId: "submission_unit"
      }
    });

    expect(result.studentSubmissions[0]).toMatchObject({
      feedback: "Nice work",
      id: "submission_unit",
      returnedAt: now.toISOString(),
      score: 9,
      status: "returned"
    });
    expect(result.assignments[0]).toMatchObject({
      id: "assignment_unit",
      studentCompletionRate: 0.04
    });
  });

  it("persists production student submission mutations through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const studentActor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };
    const teacherActor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = workflowState({
      studentSubmissions: [
        submission({
          classroomId: "classroom_unit",
          responseText: "Student response",
          status: "submitted",
          studentName: "Student Unit",
          submittedAt: "2026-06-14T10:00:00.000Z",
          tenantId: "tenant_unit"
        })
      ]
    }).snapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production student submission must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production student submission must not mutate JSON state.");
      }
    );
    const persistStudentSubmissionMutationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog).toHaveLength(1);
        expect(auditLog[0].action).toMatch(/^assignment\.submission\./);
        expect(snapshot.studentSubmissions.length).toBeGreaterThan(0);
        return snapshot;
      }
    );
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof studentActor | typeof teacherActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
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
      })
    );

    const created = await runStudentSubmissionCreationWorkflow({
      actor: studentActor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => allowedPolicyDecision()),
        assertPolicyAllowed: vi.fn(),
        assertTenantScoped: vi.fn(),
        createAuditLogEntry,
        loadState,
        persistStudentSubmissionMutationToPostgres,
        submissionIdFactory: () => "submission_created_prod",
        updateState
      },
      request: {
        assignmentId: "assignment_unit",
        responseText: "  Production answer  ",
        studentId: "student_unit"
      }
    });

    expect(created.studentSubmissions[0]).toMatchObject({
      id: "submission_unit",
      responseText: "Production answer"
    });

    const reviewed = await runStudentSubmissionReviewWorkflow({
      actor: teacherActor,
      baseSnapshot: created,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry,
        loadState,
        persistStudentSubmissionMutationToPostgres,
        updateState
      },
      request: {
        feedback: " Great ",
        maxScore: 10,
        returnToStudent: true,
        score: 9,
        submissionId: "submission_unit"
      }
    });

    expect(reviewed.studentSubmissions[0]).toMatchObject({
      feedback: "Great",
      score: 9,
      status: "returned"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistStudentSubmissionMutationToPostgres).toHaveBeenCalledTimes(2);
  });

  it("requires PostgreSQL authority before production student submission state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "student_unit",
      name: "Student Unit",
      roles: ["student" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production student submission must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production student submission must not mutate JSON state.");
      }
    );
    const applyPolicyDecision = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runStudentSubmissionCreationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          submissionIdFactory: () => "submission_prod",
          updateState
        },
        request: {
          assignmentId: "assignment_unit",
          responseText: "Production answer",
          studentId: "student_unit"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative student submission creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
