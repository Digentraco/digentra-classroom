import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AccessReview,
  AccessReviewFinding,
  AuditLogEntry,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSession,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAccessReviewInput,
  RolePermissionMatrixItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  accessReviewCompletedAuditMetadata,
  accessReviewFindingsWithResolvedIds,
  applyAccessReviewCompletionStatePatch,
  assertAccessReviewCompletionAllowed,
  buildAccessReviewFindings,
  defaultAccessReviewCompletionNote,
  privilegedAccountCount,
  privilegedRolesForSnapshot,
  runAccessReviewCreationWorkflow,
  runAccessReviewCompletionWorkflow,
  runAccessReviewReadinessHardeningWorkflow
} from "./enterpriseAccessReview";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    deviceName: "Unit test device",
    expiresAt: "2026-06-21T00:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-14T00:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    userEmail: "unit@example.com",
    userId: "teacher_admin",
    userName: "Unit Teacher",
    ...overrides
  };
}

function rolePermission(
  overrides: Partial<RolePermissionMatrixItem>
): RolePermissionMatrixItem {
  return {
    description: "Unit role",
    label: "Unit role",
    permissions: [],
    role: "teacher",
    ...overrides
  };
}

function finding(overrides: Partial<AccessReviewFinding> = {}): AccessReviewFinding {
  return {
    id: "finding_unit",
    issue: "Privileged access needs attestation.",
    recommendedAction: "Confirm access is still required.",
    severity: "warning",
    status: "open",
    userType: "teacher",
    ...overrides
  };
}

function accessReview(overrides: Partial<AccessReview> = {}): AccessReview {
  return {
    activeSessions: 1,
    createdAt: "2026-06-14T00:00:00.000Z",
    deprovisionedAccounts: 0,
    findings: [],
    id: "access_review_unit",
    periodEnd: "2026-06-14T00:00:00.000Z",
    periodStart: "2026-03-14T00:00:00.000Z",
    privilegedAccounts: 1,
    reviewerId: "reviewer_unit",
    reviewerName: "Reviewer Unit",
    reviewerRoles: ["owner"],
    status: "open",
    tenantId: enterpriseSnapshot.tenant.id,
    totalStaffAccounts: 2,
    totalStudentAccounts: 1,
    ...overrides
  };
}

function procurementPacket(label: string): EnterpriseProcurementReadinessPacket {
  return { label } as unknown as EnterpriseProcurementReadinessPacket;
}

function trustPacket(label: string): EnterpriseTrustEvidencePacket {
  return { label } as unknown as EnterpriseTrustEvidencePacket;
}

function testSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    invitations: [
      {
        createdAt: "2026-05-01T00:00:00.000Z",
        email: "expired@school.example",
        expiresAt: "2026-05-15T00:00:00.000Z",
        id: "invite_expired",
        invitedById: "user_owner",
        invitedByName: "Owner",
        name: "Expired Invite",
        roles: ["teacher"],
        status: "pending",
        tenantId: "tenant_unit",
        tokenPreview: "exp..."
      }
    ],
    rolePermissions: [
      rolePermission({
        role: "owner",
        label: "Owner",
        permissions: ["security.manage", "billing.manage"]
      }),
      rolePermission({
        role: "school_admin",
        label: "School Admin",
        permissions: ["implementation.manage"]
      }),
      rolePermission({
        role: "teacher",
        label: "Teacher",
        permissions: ["reports.export"]
      }),
      rolePermission({
        role: "student",
        label: "Student",
        permissions: []
      })
    ],
    sessions: [
      session({
        expiresAt: "2026-05-01T00:00:00.000Z",
        id: "session_expired",
        userId: "teacher_admin",
        userName: "Admin Teacher"
      }),
      session({
        id: "session_inactive_teacher",
        userId: "teacher_inactive",
        userName: "Inactive Teacher"
      }),
      session({
        id: "session_inactive_student",
        roles: ["student"],
        userId: "student_inactive",
        userName: "Inactive Student"
      })
    ],
    students: [
      {
        activeAssignments: 0,
        classroomId: "class_unit",
        gradeLevel: "Grade 4",
        id: "student_inactive",
        name: "Inactive Student",
        organizationUnitId: "school_unit",
        status: "deprovisioned",
        tenantId: "tenant_unit"
      }
    ],
    teachers: [
      {
        email: "admin@school.example",
        id: "teacher_admin",
        lastActiveAt: "2026-06-14T00:00:00.000Z",
        name: "Admin Teacher",
        organizationUnitId: "school_unit",
        resourcesCreated: 0,
        roles: ["school_admin", "teacher"],
        status: "active",
        tenantId: "tenant_unit"
      },
      {
        email: "inactive@school.example",
        id: "teacher_inactive",
        lastActiveAt: "2026-06-14T00:00:00.000Z",
        name: "Inactive Teacher",
        organizationUnitId: "school_unit",
        resourcesCreated: 0,
        roles: ["teacher"],
        status: "deprovisioned",
        tenantId: "tenant_unit"
      }
    ],
    tenant: {
      ...snapshot.tenant,
      id: "tenant_unit"
    },
    user: {
      ...snapshot.user,
      roles: ["owner"]
    }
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

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-15T00:00:00.000Z"
  };
}

function assertTenantScoped(
  scopedActor: { tenantId: string },
  tenantId?: string
): void {
  if (tenantId !== scopedActor.tenantId) {
    throw new Error("Tenant mismatch");
  }
}

describe("enterprise access review", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("derives privileged roles from the role permission matrix", () => {
    expect(Array.from(privilegedRolesForSnapshot(testSnapshot())).sort()).toEqual([
      "owner",
      "school_admin",
      "teacher"
    ]);
  });

  it("builds findings for stale sessions, inactive accounts, broad roles, and expired invitations", () => {
    const findings = buildAccessReviewFindings(
      testSnapshot(),
      new Date("2026-06-18T12:00:00.000Z").getTime()
    );

    expect(findings.map((finding) => finding.status)).toEqual(
      Array.from({ length: findings.length }, () => "open")
    );
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "warning",
          userType: "session",
          issue: "Active session has passed its expiration time."
        }),
        expect.objectContaining({
          severity: "critical",
          userType: "session",
          issue: "Active session is on an untrusted device.",
          recommendedAction: "Require device trust attestation or revoke the session before access review attestation."
        }),
        expect.objectContaining({
          severity: "critical",
          userId: "teacher_inactive",
          userType: "teacher",
          issue: "Inactive staff account still has active sessions."
        }),
        expect.objectContaining({
          severity: "info",
          userId: "teacher_admin",
          userType: "teacher",
          issue: "Staff account holds privileged role(s): school_admin, teacher."
        }),
        expect.objectContaining({
          severity: "critical",
          userId: "student_inactive",
          userType: "student",
          issue: "Inactive student account still has active sessions."
        }),
        expect.objectContaining({
          severity: "critical",
          userType: "role",
          issue: "teacher role includes privileged enterprise permission(s)."
        }),
        expect.objectContaining({
          severity: "warning",
          userName: "Expired Invite",
          userType: "teacher",
          issue: "Pending staff invitation is expired but still open."
        })
      ])
    );
  });

  it("uses the supplied review time when deciding whether pending invitations are expired", () => {
    const snapshot = testSnapshot();
    snapshot.sessions = [];
    snapshot.teachers = [];
    snapshot.students = [];
    snapshot.rolePermissions = [];
    snapshot.invitations = [
      {
        createdAt: "2026-05-01T00:00:00.000Z",
        email: "pending@school.example",
        expiresAt: "2026-05-15T00:00:00.000Z",
        id: "invite_pending_at_review_time",
        invitedById: "user_owner",
        invitedByName: "Owner",
        name: "Pending Invite",
        roles: ["teacher"],
        status: "pending",
        tenantId: "tenant_unit",
        tokenPreview: "pen..."
      }
    ];

    expect(
      buildAccessReviewFindings(snapshot, new Date("2026-05-10T12:00:00.000Z").getTime())
    ).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issue: "Pending staff invitation is expired but still open."
        })
      ])
    );
    expect(
      buildAccessReviewFindings(snapshot, new Date("2026-05-16T12:00:00.000Z").getTime())
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issue: "Pending staff invitation is expired but still open.",
          userName: "Pending Invite"
        })
      ])
    );
  });

  it("adds re-authentication findings for non-expired sessions past the re-auth deadline", () => {
    const snapshot = testSnapshot();
    snapshot.sessions = [
      session({
        deviceTrustLevel: "managed",
        expiresAt: "2026-06-21T00:00:00.000Z",
        id: "session_reauth_due",
        reauthRequiredAt: "2026-06-01T00:00:00.000Z"
      })
    ];
    snapshot.teachers = [];
    snapshot.students = [];
    snapshot.invitations = [];
    snapshot.rolePermissions = [];

    expect(buildAccessReviewFindings(snapshot, new Date("2026-06-18T12:00:00.000Z").getTime())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "warning",
          userType: "session",
          issue: "Active session is due for enterprise re-authentication.",
          recommendedAction: "Force IdP re-authentication before completing access review."
        })
      ])
    );
  });

  it("counts active privileged accounts without counting inactive staff", () => {
    expect(privilegedAccountCount(testSnapshot())).toBe(2);
  });

  it("runs access review creation through injected enterprise dependencies", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...testSnapshot(),
        accessReviews: [],
        adminNotifications: []
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewCreationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_access_review_created",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        notificationIdFactory: () => "notification_access_review_unit",
        reviewIdFactory: () => "access_review_created",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      }
    });

    expect(result.review).toMatchObject({
      id: "access_review_created",
      activeSessions: 3,
      periodEnd: "2026-06-15T00:00:00.000Z",
      periodStart: "2026-03-15T00:00:00.000Z",
      privilegedAccounts: 2,
      reviewerId: "reviewer_unit",
      status: "open"
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      entityId: "access_review_created",
      id: "notification_access_review_unit",
      severity: "critical"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "access.review.created",
      entityId: "access_review_created",
      metadata: {
        activeSessions: 3,
        criticalFindings: expect.any(Number),
        findingCount: result.review.findings.length,
        notificationId: "notification_access_review_unit",
        privilegedAccounts: 2
      }
    });
  });

  it("rejects malformed access review creation input before state access", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("Invalid access review creation input must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Invalid access review creation input must not update state.");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runAccessReviewCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          periodEnd: "2026-03-15T00:00:00.000Z",
          periodStart: "2026-06-15T00:00:00.000Z",
          tenantId: "attacker_tenant"
        } as unknown as CreateAccessReviewInput
      })
    ).rejects.toThrow("Enterprise access review creation input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("creates access reviews from the authoritative base snapshot when file state is stale", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...testSnapshot(),
      accessReviews: [],
      adminNotifications: []
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...testSnapshot(),
        accessReviews: [],
        adminNotifications: [],
        invitations: [],
        rolePermissions: [],
        sessions: [],
        students: [],
        teachers: [],
        tenant: {
          ...testSnapshot().tenant,
          id: "tenant_stale"
        }
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_base_access_review_created",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        notificationIdFactory: () => "notification_base_access_review",
        reviewIdFactory: () => "access_review_base",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      }
    });

    expect(result.review).toMatchObject({
      activeSessions: 3,
      id: "access_review_base",
      privilegedAccounts: 2,
      status: "open"
    });
    expect(result.review.findings.length).toBeGreaterThan(0);
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      entityId: "access_review_base",
      id: "notification_base_access_review"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "access.review.created",
      entityId: "access_review_base"
    });
  });

  it("persists production access review creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...testSnapshot(),
      accessReviews: [],
      adminNotifications: []
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production access review creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production access review creation must not mutate JSON state.");
    });
    const persistAccessReviewMutationToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => snapshot
    );

    const result = await runAccessReviewCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_pg_access_review_created",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        notificationIdFactory: () => "notification_pg_access_review",
        persistAccessReviewMutationToPostgres,
        reviewIdFactory: () => "access_review_pg_created",
        updateState
      },
      request: {
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      }
    });

    expect(result.review).toMatchObject({
      id: "access_review_pg_created",
      status: "open"
    });
    expect(persistAccessReviewMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "access.review.created",
          entityId: "access_review_pg_created"
        })
      ],
      snapshot: expect.objectContaining({
        accessReviews: expect.arrayContaining([
          expect.objectContaining({ id: "access_review_pg_created" })
        ]),
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production access review creation state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production access review creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production access review creation must not mutate JSON state.");
    });

    await expect(
      runAccessReviewCreationWorkflow({
        actor: {
          id: "reviewer_unit",
          name: "Reviewer Unit",
          roles: ["owner" as const],
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          periodEnd: "2026-06-15T00:00:00.000Z",
          periodStart: "2026-03-15T00:00:00.000Z"
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative access review creation requires a PostgreSQL-backed base snapshot and persistence dependency."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review creation final state before returning review", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let state = stateFile({
      ...testSnapshot(),
      accessReviews: [],
      adminNotifications: []
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action,
        entityType,
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: auditActor.roles,
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId,
        entityType,
        id: "audit_cross_tenant_creation",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runAccessReviewCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState: async () => state,
          reviewIdFactory: () => "access_review_cross_final",
          updateState: async (mutator) => {
            const nextState = mutator(state);
            state = {
              ...nextState,
              snapshot: snapshotWithTenant(nextState.snapshot, "tenant_escape")
            };
            return state;
          }
        },
        request: {
          periodEnd: "2026-06-15T00:00:00.000Z",
          periodStart: "2026-03-15T00:00:00.000Z"
        }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("prepares access review completion findings and metadata", () => {
    const review = accessReview({
      findings: [
        finding({ id: "finding_resolved" }),
        finding({ id: "finding_open", severity: "info" })
      ]
    });
    const nextFindings = accessReviewFindingsWithResolvedIds({
      review,
      resolvedFindingIds: new Set(["finding_resolved"])
    });
    const auditMetadata = accessReviewCompletedAuditMetadata({
      completionNote: "Reviewed privileged access.",
      nextFindings
    });
    const auditEntry: AuditLogEntry = {
      action: "access.review.completed",
      actorId: "reviewer_unit",
      actorName: "Reviewer Unit",
      actorRoles: ["owner"],
      createdAt: "2026-06-15T00:00:00.000Z",
      entityId: review.id,
      entityType: "enterprise",
      id: "audit_access_review_completed",
      metadata: auditMetadata,
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyAccessReviewCompletionStatePatch({
      auditEntry,
      completedAt: "2026-06-15T00:00:00.000Z",
      completionNote: "Reviewed privileged access.",
      nextFindings,
      reviewId: review.id,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...clone(enterpriseSnapshot),
          accessReviews: [review]
        },
        updatedAt: "2026-06-15T00:00:00.000Z"
      }
    });

    expect(nextFindings.map((item) => item.status)).toEqual(["resolved", "open"]);
    expect(() =>
      assertAccessReviewCompletionAllowed({
        completionNote: "",
        review,
        nextFindings
      })
    ).toThrow("Completion note is required.");
    expect(auditMetadata).toEqual({
      completionNote: "Reviewed privileged access.",
      findingCount: 2,
      openFindingCount: 1,
      resolvedFindingCount: 1
    });
    expect(state.snapshot.accessReviews[0]).toMatchObject({
      completedAt: "2026-06-15T00:00:00.000Z",
      completionNote: "Reviewed privileged access.",
      resolvedFindingCount: 1,
      status: "completed"
    });
    expect(state.auditLog[0]).toBe(auditEntry);
  });

  it("runs access review completion through injected enterprise dependencies", async () => {
    const review = accessReview({
      findings: [
        finding({ id: "finding_warning" }),
        finding({ id: "finding_critical", severity: "critical" })
      ]
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        accessReviews: [review]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewCompletionWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_access_review_completed",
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
        completionNote: "Reviewed privileged access.",
        id: review.id,
        resolvedFindingIds: ["finding_critical"]
      }
    });

    expect(result.review).toMatchObject({
      completionNote: "Reviewed privileged access.",
      resolvedFindingCount: 1,
      status: "completed"
    });
    expect(result.review.findings.find((item) => item.id === "finding_critical")).toMatchObject({
      status: "resolved"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "access.review.completed",
      metadata: {
        findingCount: 2,
        openFindingCount: 1,
        resolvedFindingCount: 1
      }
    });
  });

  it("rejects malformed access review completion input before state access", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("Invalid access review completion input must not load state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Invalid access review completion input must not update state.");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runAccessReviewCompletionWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          completionNote: "x",
          id: "../review",
          resolvedFindingIds: Array.from({ length: 201 }, (_item, index) => `finding_${index}`),
          tenantId: "attacker_tenant"
        } as unknown as CompleteAccessReviewInput
      })
    ).rejects.toThrow("Enterprise access review completion input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("completes access reviews from the authoritative base snapshot when file state is stale", async () => {
    const review = accessReview({
      findings: [
        finding({ id: "finding_warning" }),
        finding({ id: "finding_critical", severity: "critical" })
      ]
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      accessReviews: [review]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        accessReviews: []
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewCompletionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_base_access_review_completed",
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
        completionNote: "Reviewed privileged access.",
        id: review.id,
        resolvedFindingIds: ["finding_critical"]
      }
    });

    expect(result.review).toMatchObject({
      completionNote: "Reviewed privileged access.",
      id: review.id,
      resolvedFindingCount: 1,
      status: "completed"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "access.review.completed",
      entityId: review.id
    });
  });

  it("persists production access review completion through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const review = accessReview({
      findings: [finding({ id: "finding_warning" })],
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...testSnapshot(),
      accessReviews: [review]
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production access review completion must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production access review completion must not mutate JSON state.");
    });
    const persistAccessReviewMutationToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => snapshot
    );

    const result = await runAccessReviewCompletionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_pg_access_review_completed",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistAccessReviewMutationToPostgres,
        updateState
      },
      request: {
        completionNote: "Reviewed privileged access.",
        id: review.id,
        resolvedFindingIds: []
      }
    });

    expect(result.review).toMatchObject({
      completionNote: "Reviewed privileged access.",
      id: review.id,
      status: "completed"
    });
    expect(persistAccessReviewMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "access.review.completed",
          entityId: review.id
        })
      ],
      snapshot: expect.objectContaining({
        accessReviews: expect.arrayContaining([
          expect.objectContaining({
            id: review.id,
            status: "completed"
          })
        ]),
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review completion final state before returning review", async () => {
    const review = accessReview({
      findings: [finding({ id: "finding_warning" })],
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      tenantId: "tenant_unit"
    };
    let state = stateFile({
      ...testSnapshot(),
      accessReviews: [review]
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action,
        entityType,
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["owner"],
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId,
        entityType,
        id: "audit_cross_tenant_completion",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runAccessReviewCompletionWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            const nextState = mutator(state);
            state = {
              ...nextState,
              snapshot: snapshotWithTenant(nextState.snapshot, "tenant_escape")
            };
            return state;
          }
        },
        request: {
          completionNote: "Reviewed privileged access.",
          id: review.id,
          resolvedFindingIds: []
        }
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("returns existing completed access reviews without creating duplicate evidence", async () => {
    const completedReview = accessReview({
      id: "access_review_completed",
      status: "completed",
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let createCalled = false;
    let completeCalled = false;
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...testSnapshot(),
        accessReviews: [completedReview]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewReadinessHardeningWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseProcurementReadinessPacket: () => procurementPacket("existing"),
        buildEnterpriseTrustEvidencePacket: () => trustPacket("existing"),
        completeAccessReview: async () => {
          completeCalled = true;
          throw new Error("completion should not run");
        },
        createAccessReview: async () => {
          createCalled = true;
          throw new Error("creation should not run");
        },
        loadState: async () => state
      },
      request: {}
    });

    expect(result).toMatchObject({
      createdReview: false,
      completedReview: false,
      review: {
        id: "access_review_completed"
      }
    });
    expect(result.procurementReadiness).toEqual(procurementPacket("existing"));
    expect(result.trustEvidence).toEqual(trustPacket("existing"));
    expect(createCalled).toBe(false);
    expect(completeCalled).toBe(false);
  });

  it("reads completed access review readiness from the authoritative base snapshot", async () => {
    const completedReview = accessReview({
      id: "access_review_base_completed",
      status: "completed",
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let createCalled = false;
    let completeCalled = false;
    const baseSnapshot = {
      ...testSnapshot(),
      accessReviews: [completedReview]
    };
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...testSnapshot(),
        accessReviews: [],
        tenant: {
          ...testSnapshot().tenant,
          id: "tenant_stale"
        }
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewReadinessHardeningWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseProcurementReadinessPacket: () => procurementPacket("base"),
        buildEnterpriseTrustEvidencePacket: () => trustPacket("base"),
        completeAccessReview: async () => {
          completeCalled = true;
          throw new Error("completion should not run");
        },
        createAccessReview: async () => {
          createCalled = true;
          throw new Error("creation should not run");
        },
        loadState: async () => state
      },
      request: {}
    });

    expect(result).toMatchObject({
      createdReview: false,
      completedReview: false,
      review: {
        id: "access_review_base_completed"
      }
    });
    expect(result.procurementReadiness).toEqual(procurementPacket("base"));
    expect(result.trustEvidence).toEqual(trustPacket("base"));
    expect(createCalled).toBe(false);
    expect(completeCalled).toBe(false);
  });

  it("creates and completes access review readiness evidence through injected workflows", async () => {
    const openReview = accessReview({
      id: "access_review_open",
      findings: [
        finding({ id: "finding_one" }),
        finding({ id: "finding_two", severity: "info" })
      ],
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    let createRequest: CreateAccessReviewInput | undefined;
    let completeRequest: CompleteAccessReviewInput | undefined;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...testSnapshot(),
        accessReviews: []
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runAccessReviewReadinessHardeningWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseProcurementReadinessPacket: () => procurementPacket("created"),
        buildEnterpriseTrustEvidencePacket: () => trustPacket("created"),
        completeAccessReview: async (request) => {
          completeRequest = request;
          const completedReview = {
            ...openReview,
            completedAt: "2026-06-15T00:00:00.000Z",
            completionNote: request.completionNote,
            status: "completed" as const
          };
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              accessReviews: [completedReview]
            }
          };
          return {
            snapshot: state.snapshot,
            review: completedReview
          };
        },
        createAccessReview: async (request) => {
          createRequest = request;
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              accessReviews: [openReview]
            }
          };
          return {
            snapshot: state.snapshot,
            review: openReview
          };
        },
        loadState: async () => state
      },
      request: {
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      }
    });

    expect(createRequest).toEqual({
      periodEnd: "2026-06-15T00:00:00.000Z",
      periodStart: "2026-03-15T00:00:00.000Z"
    });
    expect(completeRequest).toEqual({
      completionNote: defaultAccessReviewCompletionNote(actor),
      id: "access_review_open",
      resolvedFindingIds: ["finding_one", "finding_two"]
    });
    expect(result).toMatchObject({
      createdReview: true,
      completedReview: true,
      review: {
        completionNote: defaultAccessReviewCompletionNote(actor),
        id: "access_review_open",
        status: "completed"
      }
    });
    expect(result.procurementReadiness).toEqual(procurementPacket("created"));
    expect(result.trustEvidence).toEqual(trustPacket("created"));
  });

  it("hardens production access review readiness through PostgreSQL child snapshots without file reloads", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const openReview = accessReview({
      id: "access_review_pg_open",
      findings: [
        finding({ id: "finding_pg_one" }),
        finding({ id: "finding_pg_two", severity: "info" })
      ],
      tenantId: "tenant_unit"
    });
    const completedReview = {
      ...openReview,
      completedAt: "2026-06-15T00:00:00.000Z",
      completionNote: "Reviewed privileged access.",
      status: "completed" as const
    };
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const baseAuditLog = [
      {
        action: "access.review.created",
        actorId: "reviewer_unit",
        actorName: "Reviewer Unit",
        actorRoles: ["owner"],
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId: "access_review_existing",
        entityType: "enterprise",
        id: "audit_access_review_existing",
        tenantId: "tenant_unit"
      }
    ] as AuditLogEntry[];
    const baseSnapshot = {
      ...testSnapshot(),
      accessReviews: []
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production access review readiness must not load JSON state.");
    });
    const createAccessReview = vi.fn(async () => ({
      review: openReview,
      snapshot: {
        ...baseSnapshot,
        accessReviews: [openReview]
      }
    }));
    const completeAccessReview = vi.fn(async () => ({
      review: completedReview,
      snapshot: {
        ...baseSnapshot,
        accessReviews: [completedReview]
      }
    }));
    const buildEnterpriseProcurementReadinessPacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot.accessReviews[0]).toMatchObject({
        id: "access_review_pg_open",
        status: "completed"
      });
      expect(auditLog).toBe(baseAuditLog);
      return procurementPacket("pg-readiness");
    });
    const buildEnterpriseTrustEvidencePacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot.accessReviews[0]).toMatchObject({
        id: "access_review_pg_open",
        status: "completed"
      });
      expect(auditLog).toBe(baseAuditLog);
      return trustPacket("pg-readiness");
    });

    const result = await runAccessReviewReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        buildEnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket,
        completeAccessReview,
        createAccessReview,
        loadState
      },
      request: {
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      }
    });

    expect(createAccessReview).toHaveBeenCalledTimes(1);
    expect(completeAccessReview).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      createdReview: true,
      completedReview: true,
      review: {
        id: "access_review_pg_open",
        status: "completed"
      }
    });
    expect(result.procurementReadiness).toEqual(procurementPacket("pg-readiness"));
    expect(result.trustEvidence).toEqual(trustPacket("pg-readiness"));
    expect(loadState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production access review readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production access review readiness must not load JSON state.");
    });
    const createAccessReview = vi.fn();
    const completeAccessReview = vi.fn();

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor: {
          id: "reviewer_unit",
          name: "Reviewer Unit",
          roles: ["owner" as const],
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          completeAccessReview,
          createAccessReview,
          loadState
        },
        request: {}
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative access review readiness hardening requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(createAccessReview).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("rejects malformed access review readiness hardening input before state access", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("Invalid access review readiness input must not load state.");
    });
    const createAccessReview = vi.fn(async () => {
      throw new Error("Invalid access review readiness input must not create a review.");
    });
    const completeAccessReview = vi.fn(async () => {
      throw new Error("Invalid access review readiness input must not complete a review.");
    });

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          completeAccessReview,
          createAccessReview,
          loadState
        },
        request: {
          completionNote: "No\u0000pe",
          periodEnd: "2026-03-15T00:00:00.000Z",
          periodStart: "2026-06-15T00:00:00.000Z",
          tenantId: "attacker_tenant"
        } as unknown as HardenEnterpriseAccessReviewInput
      })
    ).rejects.toThrow("Enterprise access review readiness input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(createAccessReview).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review readiness base snapshots before child workflows or evidence", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const createAccessReview = vi.fn();
    const completeAccessReview = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const state = stateFile(snapshotWithTenant(testSnapshot(), "tenant_escape"));

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          completeAccessReview,
          createAccessReview,
          loadState: async () => state
        },
        request: {}
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(createAccessReview).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review readiness creation snapshots before completion", async () => {
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const openReview = accessReview({
      id: "access_review_cross_creation",
      tenantId: "tenant_unit"
    });
    const completeAccessReview = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const state = stateFile({
      ...testSnapshot(),
      accessReviews: []
    });
    const createAccessReview = vi.fn(async () => ({
      review: openReview,
      snapshot: snapshotWithTenant(
        {
          ...state.snapshot,
          accessReviews: [openReview]
        },
        "tenant_escape"
      )
    }));

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          completeAccessReview,
          createAccessReview,
          loadState: async () => state
        },
        request: {}
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(createAccessReview).toHaveBeenCalledTimes(1);
    expect(completeAccessReview).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review readiness completion snapshots before final evidence state", async () => {
    const openReview = accessReview({
      id: "access_review_cross_completion",
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const state = stateFile({
      ...testSnapshot(),
      accessReviews: [openReview]
    });
    const completeAccessReview = vi.fn(async () => {
      const completedReview = {
        ...openReview,
        status: "completed" as const
      };

      return {
        review: completedReview,
        snapshot: snapshotWithTenant(
          {
            ...state.snapshot,
            accessReviews: [completedReview]
          },
          "tenant_escape"
        )
      };
    });

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          completeAccessReview,
          createAccessReview: vi.fn(),
          loadState: async () => state
        },
        request: {}
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(completeAccessReview).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant access review readiness final state before evidence packets", async () => {
    const openReview = accessReview({
      id: "access_review_cross_final",
      tenantId: "tenant_unit"
    });
    const actor = {
      id: "reviewer_unit",
      name: "Reviewer Unit",
      roles: ["owner" as const],
      tenantId: "tenant_unit"
    };
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const initialState = stateFile({
      ...testSnapshot(),
      accessReviews: [openReview]
    });
    let loadCount = 0;
    const completeAccessReview = vi.fn(async () => {
      const completedReview = {
        ...openReview,
        status: "completed" as const
      };

      return {
        review: completedReview,
        snapshot: {
          ...initialState.snapshot,
          accessReviews: [completedReview]
        }
      };
    });

    await expect(
      runAccessReviewReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          completeAccessReview,
          createAccessReview: vi.fn(),
          loadState: async () => {
            loadCount += 1;
            return loadCount === 1
              ? initialState
              : stateFile(snapshotWithTenant(initialState.snapshot, "tenant_escape"));
          }
        },
        request: {}
      })
    ).rejects.toThrow("Tenant mismatch");

    expect(completeAccessReview).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });
});
