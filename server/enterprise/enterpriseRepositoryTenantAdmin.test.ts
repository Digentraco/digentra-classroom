import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function workspaceModeSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    user: {
      ...snapshot.user,
      mode: "teacher"
    }
  };
}

describe("enterprise repository tenant admin PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production workspace mode through PostgreSQL tenant-admin and identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = workspaceModeSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production workspace mode update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production workspace mode update must not update JSON state.");
    });
    const mirrorTenantAdminSnapshotToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _client?: unknown) => undefined
    );
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[], _client?: unknown) =>
        undefined
    );
    const maybeMirrorTenantAdminSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production workspace mode update must not use tenant-admin mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresTenantAdminWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresTenantAdminWrites")>();

      return {
        ...original,
        maybeMirrorTenantAdminSnapshotToPostgres,
        mirrorTenantAdminSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });

    const { updateWorkspaceMode } = await import("./enterpriseRepositoryTenantAdmin");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const snapshot = await updateWorkspaceMode("school", actor, baseSnapshot);

    expect(snapshot.user.mode).toBe("school");
    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id }),
        user: expect.objectContaining({
          id: baseSnapshot.user.id,
          mode: "school"
        })
      }),
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id }),
        user: expect.objectContaining({
          id: baseSnapshot.user.id,
          mode: "school"
        })
      }),
      [
        expect.objectContaining({
          action: "workspace.mode.updated",
          entityId: baseSnapshot.user.id
        })
      ],
      transactionClient
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorTenantAdminSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production school branding through PostgreSQL tenant-admin and identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = workspaceModeSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production school branding update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production school branding update must not update JSON state.");
    });
    const mirrorTenantAdminSnapshotToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _client?: unknown) => undefined
    );
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[], _client?: unknown) =>
        undefined
    );
    const maybeMirrorTenantAdminSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production school branding update must not use tenant-admin mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresTenantAdminWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresTenantAdminWrites")>();

      return {
        ...original,
        maybeMirrorTenantAdminSnapshotToPostgres,
        mirrorTenantAdminSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });

    const { updateSchoolBranding } = await import("./enterpriseRepositoryTenantAdmin");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const snapshot = await updateSchoolBranding(
      {
        displayName: "  Northview Academy  ",
        footerNote: "  Review before distribution.  ",
        primaryColor: " #123ABC "
      },
      actor,
      baseSnapshot
    );

    expect(snapshot.branding).toMatchObject({
      displayName: "Northview Academy",
      footerNote: "Review before distribution.",
      primaryColor: "#123abc"
    });
    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        branding: expect.objectContaining({
          displayName: "Northview Academy",
          primaryColor: "#123abc"
        }),
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        branding: expect.objectContaining({
          displayName: "Northview Academy",
          primaryColor: "#123abc"
        }),
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "branding.updated",
          entityId: "school-branding"
        })
      ],
      transactionClient
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorTenantAdminSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production tenant-admin policy, security, and plan settings through PostgreSQL authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = workspaceModeSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production tenant-admin settings update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant-admin settings update must not update JSON state.");
    });
    const mirrorTenantAdminSnapshotToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _client?: unknown) => undefined
    );
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[], _client?: unknown) =>
        undefined
    );
    const maybeMirrorTenantAdminSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production tenant-admin settings update must not use tenant-admin mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresTenantAdminWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresTenantAdminWrites")>();

      return {
        ...original,
        maybeMirrorTenantAdminSnapshotToPostgres,
        mirrorTenantAdminSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });

    const {
      updateTenantExportPolicy,
      updateTenantPlan,
      updateTenantSecurityPolicy
    } = await import("./enterpriseRepositoryTenantAdmin");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };

    const exportSnapshot = await updateTenantExportPolicy(
      {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: " District copy "
      },
      actor,
      baseSnapshot
    );
    const securitySnapshot = await updateTenantSecurityPolicy(
      {
        allowedEmailDomains: ["@school.edu", "district.org"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: true,
        legalHoldReason: " District matter ",
        requireApprovalBeforeSharing: true
      },
      actor,
      baseSnapshot
    );
    const planSnapshot = await updateTenantPlan(
      {
        billingEmail: " Billing@School.Example ",
        billingStatus: "active",
        plan: "district",
        renewalAt: "2027-06-15T00:00:00.000Z",
        seatLimit: 1000,
        studentLimit: 10000
      },
      actor,
      baseSnapshot
    );

    expect(exportSnapshot.exportPolicy).toMatchObject({
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      watermarkLabel: "District copy"
    });
    expect(securitySnapshot.securityPolicy).toMatchObject({
      allowedEmailDomains: ["school.edu", "district.org"],
      legalHoldEnabled: true,
      legalHoldReason: "District matter"
    });
    expect(planSnapshot.tenant).toMatchObject({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      seatLimit: 1000,
      studentLimit: 10000
    });
    expect(withPostgresTransaction).toHaveBeenCalledTimes(3);
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        exportPolicy: expect.objectContaining({
          defaultPaperSize: "a4",
          defaultPdfTheme: "low_ink"
        })
      }),
      transactionClient
    );
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        securityPolicy: expect.objectContaining({
          legalHoldEnabled: true,
          legalHoldReason: "District matter"
        })
      }),
      transactionClient
    );
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant: expect.objectContaining({
          billingEmail: "billing@school.example",
          plan: "district"
        })
      }),
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        exportPolicy: expect.objectContaining({
          defaultPdfTheme: "low_ink"
        })
      }),
      [
        expect.objectContaining({
          action: "export.policy.updated",
          entityId: "tenant-export-policy"
        })
      ],
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        securityPolicy: expect.objectContaining({
          legalHoldEnabled: true
        })
      }),
      [
        expect.objectContaining({
          action: "tenant.security.updated",
          entityId: "security-policy"
        })
      ],
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant: expect.objectContaining({
          plan: "district"
        })
      }),
      [
        expect.objectContaining({
          action: "billing.plan.updated",
          entityId: "tenant-plan"
        })
      ],
      transactionClient
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorTenantAdminSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production tenant-admin identity and SSO operations through PostgreSQL authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = workspaceModeSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production tenant-admin write must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant-admin write must not update JSON state.");
    });
    const assertOrganizationPlanCapacity = vi.fn(async () => undefined);
    const assertStaffSeatCapacity = vi.fn(async () => undefined);
    const assertStudentCapacity = vi.fn(async () => undefined);
    const mirrorTenantAdminSnapshotToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _client?: unknown) => undefined
    );
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[], _client?: unknown) =>
        undefined
    );
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const maybeMirrorTenantAdminSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production SSO configuration must not use tenant-admin mirror fallback.");
    });
    const maybeMirrorEnterpriseIdentitySnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production identity writes must not use identity mirror fallback.");
    });
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production SSO operations must not use operational mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
    });
    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertOrganizationPlanCapacity,
        assertStaffSeatCapacity,
        assertStudentCapacity,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresTenantAdminWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresTenantAdminWrites")>();

      return {
        ...original,
        maybeMirrorTenantAdminSnapshotToPostgres,
        mirrorTenantAdminSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        maybeMirrorEnterpriseIdentitySnapshotToPostgres,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const {
      createClassroomGroup,
      createOrganizationUnit,
      createStudentAccount,
      evaluateSsoClaims,
      inviteTeacherSeat,
      updateOrganizationUnit,
      updateRolePermissions,
      updateSsoConfiguration,
      updateUserRoles,
      upsertSsoClaimMapping
    } = await import("./enterpriseRepositoryTenantAdmin");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["owner", "school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };

    await expect(
      updateSsoConfiguration(
        {
          enforcedForStaff: true,
          enforcedForStudents: false,
          provider: "SAML",
          status: "connected"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      sso: {
        enforcedForStaff: true,
        provider: "SAML",
        status: "connected"
      }
    });
    await expect(
      upsertSsoClaimMapping(
        {
          allowStudentAccess: false,
          assignedRoles: ["teacher"],
          id: "sso_map_domain_northview_staff",
          matchType: "email_domain",
          matchValue: "northview.edu",
          organizationUnitId: "org_school_northview_elementary",
          status: "enabled"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      ssoClaimMappings: expect.arrayContaining([
        expect.objectContaining({
          id: "sso_map_domain_northview_staff",
          matchValue: "northview.edu"
        })
      ])
    });
    await expect(
      evaluateSsoClaims(
        {
          claims: { groups: ["northview-admins"] },
          email: "admin@northview.edu"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      allowed: true,
      assignedRoles: expect.arrayContaining(["school_admin"])
    });
    await expect(
      createOrganizationUnit(
        {
          adminUserIds: ["user_001"],
          domain: "pilot.northview.edu",
          gradeBands: ["Grade 9-12"],
          name: "Northview Pilot High",
          parentId: "org_district_northview",
          studentLimit: 900,
          teacherSeatLimit: 60,
          type: "school"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      organizationUnits: expect.arrayContaining([
        expect.objectContaining({
          name: "Northview Pilot High",
          tenantId: baseSnapshot.tenant.id
        })
      ])
    });
    await expect(
      updateOrganizationUnit(
        {
          adminUserIds: ["teacher_002"],
          domain: "middle.northview.edu",
          gradeBands: ["Grade 6-8"],
          id: "org_school_northview_middle",
          name: "Northview Middle",
          parentId: "org_district_northview",
          status: "active",
          studentLimit: 1500,
          teacherSeatLimit: 65,
          type: "school"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      organizationUnits: expect.arrayContaining([
        expect.objectContaining({
          id: "org_school_northview_middle",
          status: "active"
        })
      ])
    });
    await expect(
      updateRolePermissions(
        {
          permissions: ["enterprise.read", "workspace.manage"],
          role: "school_admin"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      rolePermissions: expect.arrayContaining([
        expect.objectContaining({
          role: "school_admin",
          permissions: ["enterprise.read", "workspace.manage"]
        })
      ])
    });
    await expect(
      updateUserRoles(
        {
          roles: ["teacher", "reviewer"],
          userId: "teacher_002"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      teachers: expect.arrayContaining([
        expect.objectContaining({
          id: "teacher_002",
          roles: ["teacher", "reviewer"]
        })
      ])
    });
    await expect(
      inviteTeacherSeat(
        {
          email: "new.teacher@northview.edu",
          name: "New Teacher",
          organizationUnitId: "org_school_northview_elementary",
          roles: ["teacher"]
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      teachers: [
        expect.objectContaining({
          email: "new.teacher@northview.edu",
          status: "invited"
        }),
        ...baseSnapshot.teachers
      ]
    });
    await expect(
      createClassroomGroup(
        {
          gradeLevel: "Grade 4",
          name: "Grade 4 Math Lab",
          organizationUnitId: "org_school_northview_elementary",
          studentCount: 0,
          subjectFocus: ["science"],
          teacherId: "teacher_001"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      classrooms: [
        expect.objectContaining({
          name: "Grade 4 Math Lab",
          teacherId: "teacher_001"
        }),
        ...baseSnapshot.classrooms
      ]
    });
    await expect(
      createStudentAccount(
        {
          classroomId: "class_004",
          gradeLevel: "Grade 4",
          name: "New Student",
          organizationUnitId: "org_school_northview_elementary"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({
      students: [
        expect.objectContaining({
          classroomId: "class_004",
          name: "New Student",
          status: "active"
        }),
        ...baseSnapshot.students
      ]
    });

    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        sso: expect.objectContaining({ provider: "SAML" })
      }),
      transactionClient
    );
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(2);
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledTimes(8);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorTenantAdminSnapshotToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseIdentitySnapshotToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
