import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalEnterpriseIdpDirectoryReadinessSummary,
  buildLocalEnterpriseSsoReadinessSummary,
  buildLocalIdpDirectoryHardeningUsers,
  localIdentityProviderDirectoryAdapterFromName,
  localOrganizationScopeIds,
  runLocalIdpDirectoryReadinessHardening,
  runLocalSsoReadinessHardening,
  upsertLocalSsoReadinessMapping
} from "./enterpriseLocalIdentityReadiness";
import {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun,
  RunIdentityProviderDirectorySyncInput
} from "./types";

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"],
  createdAt = "2026-06-16T12:00:00.000Z"
): AuditLogEntry {
  return {
    id: `audit_${action}_${createdAt}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt,
    metadata
  };
}

const syncSummary = {
  usersSeen: 24,
  staffToCreate: 2,
  staffToUpdate: 3,
  staffToDeprovision: 1,
  sessionsToRevoke: 0,
  skipped: 0,
  warnings: 1,
  errors: 0
};

function cloneSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function syncRun(
  overrides: Partial<IdentityProviderDirectorySyncRun>
): IdentityProviderDirectorySyncRun {
  return {
    id: "run_idp_default",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Google Workspace SCIM",
    mode: "dry_run",
    trigger: "manual",
    status: "completed",
    summary: syncSummary,
    issues: [],
    requestedById: enterpriseSnapshot.user.id,
    requestedByName: enterpriseSnapshot.user.name,
    createdAt: "2026-06-16T12:00:00.000Z",
    ...overrides
  };
}

function procurementPacket(
  status: EnterpriseProcurementReadinessPacket["status"],
  requiredActions: string[] = []
): EnterpriseProcurementReadinessPacket {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    tenantName: enterpriseSnapshot.tenant.name,
    generatedAt: "2026-06-16T12:00:00.000Z",
    status,
    score: status === "ready" ? 100 : 52,
    buyerSummary: [],
    evidenceItems: [],
    requiredActions,
    legalPrivacy: {} as EnterpriseProcurementReadinessPacket["legalPrivacy"],
    accessibility: {} as EnterpriseProcurementReadinessPacket["accessibility"],
    supportSla: {} as EnterpriseProcurementReadinessPacket["supportSla"],
    serviceHealth: {} as EnterpriseProcurementReadinessPacket["serviceHealth"],
    continuity: {} as EnterpriseProcurementReadinessPacket["continuity"],
    auditIntegrity: {} as EnterpriseProcurementReadinessPacket["auditIntegrity"],
    trustEvidenceScore: 100
  };
}

describe("enterprise local identity readiness", () => {
  it("builds SSO readiness from snapshot state and audit evidence", () => {
    const summary = buildLocalEnterpriseSsoReadinessSummary({
      snapshot: enterpriseSnapshot,
      generatedAt: "2026-06-16T12:05:00.000Z",
      auditLog: [
        auditEntry("session.created", "session", "session_1", { source: "sso" }, "2026-06-16T12:00:00.000Z"),
        auditEntry("sso.claims.evaluated", "sso_claim_mapping", "mapping_1", undefined, "2026-06-16T11:55:00.000Z"),
        auditEntry("session.blocked", "session", "session_2", { reason: "SSO claim missing" }, "2026-06-16T11:50:00.000Z")
      ]
    });

    expect(summary).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      generatedAt: "2026-06-16T12:05:00.000Z",
      status: "ready",
      provider: "Google Workspace",
      providerStatus: "connected",
      enabledMappings: 2,
      staffMappings: 2,
      adminMappings: 1,
      blockedSessionAttempts: 1,
      latestEvaluationAt: "2026-06-16T11:55:00.000Z",
      latestSsoSessionAt: "2026-06-16T12:00:00.000Z"
    });
    expect(summary.recommendedActions).toContain("Review blocked SSO/session attempts in the audit log.");
  });

  it("blocks IdP directory readiness when dead-lettered events are present", () => {
    const job: IdentityProviderDirectorySyncJob = {
      id: "job_google_directory",
      tenantId: enterpriseSnapshot.tenant.id,
      providerName: "Google Workspace",
      adapter: "google_workspace",
      enabled: true,
      frequency: "daily",
      mode: "apply",
      status: "scheduled",
      deprovisionMissingUsers: false,
      webhookEnabled: true,
      webhookSecretConfigured: true,
      sampleUsers: [],
      updatedAt: "2026-06-16T10:00:00.000Z"
    };
    const run: IdentityProviderDirectorySyncRun = {
      id: "run_google_directory",
      tenantId: enterpriseSnapshot.tenant.id,
      jobId: job.id,
      providerName: "Google Workspace",
      mode: "apply",
      trigger: "scheduled",
      status: "completed",
      summary: syncSummary,
      issues: [],
      requestedById: enterpriseSnapshot.user.id,
      requestedByName: enterpriseSnapshot.user.name,
      createdAt: "2026-06-16T10:05:00.000Z",
      appliedAt: "2026-06-16T10:08:00.000Z"
    };
    const event: IdentityProviderDirectoryEventQueueItem = {
      id: "event_google_directory",
      tenantId: enterpriseSnapshot.tenant.id,
      jobId: job.id,
      providerName: "Google Workspace",
      adapter: "google_workspace",
      trigger: "webhook",
      mode: "apply",
      status: "dead_letter",
      users: [],
      deprovisionMissingUsers: false,
      payloadHash: "hash_dead_letter",
      userCount: 0,
      attempts: 3,
      maxAttempts: 3,
      createdAt: "2026-06-16T10:10:00.000Z",
      updatedAt: "2026-06-16T10:15:00.000Z"
    };
    const summary = buildLocalEnterpriseIdpDirectoryReadinessSummary(
      {
        ...enterpriseSnapshot,
        idpDirectorySyncJobs: [job],
        idpDirectorySyncRuns: [run],
        idpDirectoryEventQueue: [event]
      },
      "2026-06-16T12:00:00.000Z"
    );

    expect(summary).toMatchObject({
      generatedAt: "2026-06-16T12:00:00.000Z",
      status: "blocked",
      jobsTotal: 1,
      enabledJobs: 1,
      completedRuns: 1,
      deadLetterEvents: 1,
      webhookConfigured: true,
      latestRunStatus: "completed",
      latestRunAt: "2026-06-16T10:08:00.000Z"
    });
    expect(summary.recommendedActions).toContain("Resolve dead-lettered IdP directory events.");
  });

  it("resolves adapter, org scope, and hardening users without API state coupling", () => {
    expect(localIdentityProviderDirectoryAdapterFromName("Microsoft Entra ID")).toBe("microsoft_entra");
    expect(localIdentityProviderDirectoryAdapterFromName("Okta SCIM")).toBe("okta_scim");
    expect(localIdentityProviderDirectoryAdapterFromName("Google Workspace")).toBe("google_workspace");
    expect(localIdentityProviderDirectoryAdapterFromName("Custom provider")).toBe("generic_scim");

    const users = buildLocalIdpDirectoryHardeningUsers(enterpriseSnapshot, {
      staffEmailDomain: "@Northview.EDU",
      adminGroup: "district-admins"
    });
    expect(users[0]).toMatchObject({
      email: "directory.admin@northview.edu",
      groups: ["district-admins"]
    });
    expect(users[1]?.email).toMatch(/@northview\.edu$/);

    expect(Array.from(localOrganizationScopeIds(enterpriseSnapshot, "org_district_northview"))).toEqual([
      "org_district_northview",
      "org_school_northview_elementary",
      "org_school_northview_middle"
    ]);
  });

  it("runs IdP directory hardening dry-run before applying clean results", async () => {
    let snapshot = cloneSnapshot();
    const syncInputs: RunIdentityProviderDirectorySyncInput[] = [];

    const result = await runLocalIdpDirectoryReadinessHardening({
      buildProcurementReadiness: () => procurementPacket("ready"),
      getSnapshot: () => snapshot,
      input: {
        providerName: "Google Workspace",
        staffEmailDomain: "northview.edu"
      },
      runDirectorySync: async (input) => {
        syncInputs.push(input);
        const run = syncRun({
          id: `run_${input.mode}`,
          mode: input.mode,
          appliedAt: input.mode === "apply" ? "2026-06-16T12:05:00.000Z" : undefined
        });

        snapshot = {
          ...snapshot,
          idpDirectorySyncRuns: [run, ...snapshot.idpDirectorySyncRuns]
        };

        return {
          snapshot,
          syncRun: run
        };
      }
    });

    expect(syncInputs).toHaveLength(2);
    expect(syncInputs.map((input) => input.mode)).toEqual(["dry_run", "apply"]);
    expect(syncInputs[0]).toMatchObject({
      providerName: "Google Workspace",
      adapter: "google_workspace",
      deprovisionMissingUsers: false,
      trigger: "manual"
    });
    expect(syncInputs[0].users[0]?.email).toBe("directory.admin@northview.edu");
    expect(result.dryRun.id).toBe("run_dry_run");
    expect(result.applyRun?.id).toBe("run_apply");
    expect(result.idpDirectoryReadiness.latestRunStatus).toBe("completed");
    expect(result.procurementReadiness.status).toBe("ready");
  });

  it("skips IdP directory apply when the dry-run is blocked", async () => {
    let snapshot = cloneSnapshot();
    const syncInputs: RunIdentityProviderDirectorySyncInput[] = [];

    const result = await runLocalIdpDirectoryReadinessHardening({
      buildProcurementReadiness: () => procurementPacket("blocked", ["Fix directory claims."]),
      getSnapshot: () => snapshot,
      runDirectorySync: async (input) => {
        syncInputs.push(input);
        const run = syncRun({
          id: "run_dry_run_blocked",
          mode: "dry_run",
          status: "blocked",
          summary: {
            ...syncSummary,
            errors: 1
          },
          issues: [
            {
              rowIndex: 0,
              level: "error",
              email: "blocked@northview.edu",
              message: "Missing admin group."
            }
          ]
        });

        snapshot = {
          ...snapshot,
          idpDirectorySyncRuns: [run, ...snapshot.idpDirectorySyncRuns]
        };

        return {
          snapshot,
          syncRun: run
        };
      }
    });

    expect(syncInputs).toHaveLength(1);
    expect(syncInputs[0]?.mode).toBe("dry_run");
    expect(result.dryRun.status).toBe("blocked");
    expect(result.applyRun).toBeUndefined();
    expect(result.snapshot.idpDirectorySyncRuns[0]?.id).toBe("run_dry_run_blocked");
    expect(result.idpDirectoryReadiness.status).toBe("blocked");
  });

  it("upserts SSO hardening mappings idempotently and records audit evidence", () => {
    const organizationUnit = enterpriseSnapshot.organizationUnits.find(
      (unit) => unit.id === "org_school_northview_elementary"
    );

    const result = upsertLocalSsoReadinessMapping({
      snapshot: {
        ...enterpriseSnapshot,
        ssoClaimMappings: []
      },
      auditLog: [],
      id: "local_sso_map_admin_group",
      matchType: "group",
      claimKey: "groups",
      matchValue: "district-admins",
      assignedRoles: ["teacher", "school_admin", "teacher"],
      organizationUnit,
      now: "2026-06-16T12:00:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(result.changed).toBe(true);
    expect(result.mapping).toMatchObject({
      id: "local_sso_map_admin_group",
      status: "enabled",
      matchType: "group",
      matchValue: "district-admins",
      assignedRoles: ["teacher", "school_admin"],
      organizationUnitName: "Northview Elementary",
      updatedAt: "2026-06-16T12:00:00.000Z"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "sso.claim_mapping.upserted",
      entityType: "sso_claim_mapping",
      entityId: "local_sso_map_admin_group",
      metadata: {
        hardening: true,
        roleCount: 2
      }
    });

    const noChange = upsertLocalSsoReadinessMapping({
      snapshot: result.snapshot,
      auditLog: result.auditLog,
      id: "local_sso_map_admin_group",
      matchType: "group",
      claimKey: "groups",
      matchValue: "district-admins",
      assignedRoles: ["teacher", "school_admin"],
      organizationUnit,
      now: "2026-06-16T12:05:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(noChange.changed).toBe(false);
    expect(noChange.auditLog).toHaveLength(1);
    expect(noChange.snapshot.ssoClaimMappings).toHaveLength(1);
  });

  it("hardens SSO readiness by connecting provider and creating staff/admin mappings", () => {
    const result = runLocalSsoReadinessHardening({
      input: {
        provider: "Microsoft Entra ID",
        staffEmailDomain: "@School.Example",
        adminGroup: "district-admins",
        organizationUnitId: "org_school_northview_elementary"
      },
      snapshot: {
        ...enterpriseSnapshot,
        sso: {
          ...enterpriseSnapshot.sso,
          provider: "Google Workspace",
          status: "not_connected",
          enforcedForStaff: false
        },
        ssoClaimMappings: []
      },
      auditLog: [],
      now: "2026-06-16T12:10:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.sso).toMatchObject({
      provider: "Microsoft Entra ID",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: enterpriseSnapshot.sso.enforcedForStudents
    });
    expect(result.snapshot.ssoClaimMappings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "local_sso_map_staff_domain_school_example",
          matchType: "email_domain",
          matchValue: "school.example",
          assignedRoles: ["teacher"],
          organizationUnitName: "Northview Elementary"
        }),
        expect.objectContaining({
          id: "local_sso_map_admin_group_district_admins",
          matchType: "group",
          claimKey: "groups",
          matchValue: "district-admins",
          assignedRoles: ["school_admin", "teacher"],
          organizationUnitName: "Northview Elementary"
        })
      ])
    );
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "sso.claim_mapping.upserted",
      "sso.claim_mapping.upserted",
      "sso.updated"
    ]);
    expect(result.auditLog[2]).toMatchObject({
      action: "sso.updated",
      metadata: {
        provider: "Microsoft Entra ID",
        status: "connected",
        enforcedForStaff: true,
        hardening: true
      }
    });
  });
});
