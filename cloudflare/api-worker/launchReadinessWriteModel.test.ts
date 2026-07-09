import { describe, expect, it, vi } from "vitest";
import {
  createLaunchReadinessWriteModel,
  type LaunchReadinessWriteModelDependencies,
  type WorkerSessionAuthority
} from "./launchReadinessWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestEvidencePackets = {
  procurementReadiness: {
    status: "ready";
  };
  trustEvidence: {
    status: "clear";
  };
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2026-07-09T12:00:00.000Z");
const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-09T13:00:00.000Z",
    externalKey: "session_001",
    organizationUnitId: "district_001",
    organizationUnitName: "Northview District",
    roles: ["reviewer"],
    userExternalKey: "admin_001",
    userName: "Ada Lovelace",
    userUuid: "33333333-3333-3333-3333-333333333333",
    ...overrides
  };
}

function request(path = "/api/enterprise/implementation/launch-readiness-hardening") {
  return new Request(`https://api.digentra.example${path}`, {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function createFakeClient() {
  const queries: QueryCall[] = [];

  const client: PostgresClientLike & { queries: QueryCall[] } = {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      queries.push({ text, values });

      return {
        rows: []
      };
    }
  };

  return client;
}

function unexpectedDependency(name: string): never {
  throw new Error(`unexpected_dependency_call:${name}`);
}

function createDependencies(
  overrides: Partial<LaunchReadinessWriteModelDependencies<TestConfig, TestEvidencePackets>> = {}
): LaunchReadinessWriteModelDependencies<TestConfig, TestEvidencePackets> {
  return {
    adoptionReadinessHardenedAuditMetadata: () => unexpectedDependency("adoptionReadinessHardenedAuditMetadata"),
    aiSafetyEvaluationFromRow: () => unexpectedDependency("aiSafetyEvaluationFromRow"),
    aiSafetyEvaluationRowFromQueryRow: () => unexpectedDependency("aiSafetyEvaluationRowFromQueryRow"),
    aiSafetyEvaluationsReadModelSql: "ai_safety_evaluations_read_model",
    appendAuditLogEntry: async () => unexpectedDependency("appendAuditLogEntry"),
    applyWorkerImplementationChecklistStatusUpdate: () =>
      unexpectedDependency("applyWorkerImplementationChecklistStatusUpdate"),
    approvalRequestFromOperationalRow: async () =>
      unexpectedDependency("approvalRequestFromOperationalRow"),
    approvalStatusAuditMetadata: () => unexpectedDependency("approvalStatusAuditMetadata"),
    assertTenantPlanCapacity: () => unexpectedDependency("assertTenantPlanCapacity"),
    assertWorkerPermission: async () => unexpectedDependency("assertWorkerPermission"),
    auditLogEntriesFromRows: () => unexpectedDependency("auditLogEntriesFromRows"),
    auditLogIntegrityReadModelSql: "audit_log_integrity_read_model",
    authorizeWorkerSessionForRoute: async () => authority(),
    analyticsReadModelSql: "analytics_read_model",
    applyWorkerCustomerSuccessMilestoneUpdate: () =>
      unexpectedDependency("applyWorkerCustomerSuccessMilestoneUpdate"),
    applyWorkerLaunchWorkOrderUpdate: () =>
      unexpectedDependency("applyWorkerLaunchWorkOrderUpdate"),
    applyWorkerPolicyViolationStatusUpdate: () =>
      unexpectedDependency("applyWorkerPolicyViolationStatusUpdate"),
    applyWorkerTenantHealthReview: () => unexpectedDependency("applyWorkerTenantHealthReview"),
    buildLaunchWorkOrderQueueSummary: () =>
      unexpectedDependency("buildLaunchWorkOrderQueueSummary"),
    buildAuditIntegrityReportFromRows: async () =>
      unexpectedDependency("buildAuditIntegrityReportFromRows"),
    buildWorkerApprovalStatusArtifacts: () =>
      unexpectedDependency("buildWorkerApprovalStatusArtifacts"),
    buildWorkerLaunchEvidencePacket: async () =>
      unexpectedDependency("buildWorkerLaunchEvidencePacket"),
    buildWorkerLaunchApprovalRequirementWorkOrder: () =>
      unexpectedDependency("buildWorkerLaunchApprovalRequirementWorkOrder"),
    buildWorkerPolicyRemediationEvidence: () =>
      unexpectedDependency("buildWorkerPolicyRemediationEvidence"),
    buildWorkerPolicyViolationWorkOrder: () =>
      unexpectedDependency("buildWorkerPolicyViolationWorkOrder"),
    buildWorkerRenewalEvidencePacket: () =>
      unexpectedDependency("buildWorkerRenewalEvidencePacket"),
    buildWorkerReportExport: () => unexpectedDependency("buildWorkerReportExport"),
    buildWorkerRiskRegister: async () => unexpectedDependency("buildWorkerRiskRegister"),
    canManageAllLaunchWorkOrdersForAuthority: () => false,
    commitTenantLaunchGateAuditAndReject: async () =>
      unexpectedDependency("commitTenantLaunchGateAuditAndReject"),
    completeAdoptionReadinessMilestonesInTransaction: async () =>
      unexpectedDependency("completeAdoptionReadinessMilestonesInTransaction"),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    customerSuccessMilestoneUpdatedAuditMetadata: () =>
      unexpectedDependency("customerSuccessMilestoneUpdatedAuditMetadata"),
    customerSuccessMilestoneRecordWrite: () =>
      unexpectedDependency("customerSuccessMilestoneRecordWrite"),
    customerSuccessPlanForUpdateSql: "customer_success_plan_for_update",
    customerSuccessPlanFromRow: async () => unexpectedDependency("customerSuccessPlanFromRow"),
    customerSuccessPlanFromRowForUpdate: async () =>
      unexpectedDependency("customerSuccessPlanFromRowForUpdate"),
    defaultWorkerAdoptionReadinessNote: () =>
      unexpectedDependency("defaultWorkerAdoptionReadinessNote"),
    defaultWorkerPolicyReadinessNote: () =>
      unexpectedDependency("defaultWorkerPolicyReadinessNote"),
    generatedWorkerReportExportExternalKey: () =>
      unexpectedDependency("generatedWorkerReportExportExternalKey"),
    hardenLmsReadinessInTransaction: async () =>
      unexpectedDependency("hardenLmsReadinessInTransaction"),
    implementationReadinessFromRow: async () =>
      unexpectedDependency("implementationReadinessFromRow"),
    implementationReadinessReadModelSql: "implementation_readiness_read_model",
    implementationReadinessRowFromQueryRow: () =>
      unexpectedDependency("implementationReadinessRowFromQueryRow"),
    implementationChecklistAuditMetadata: () =>
      unexpectedDependency("implementationChecklistAuditMetadata"),
    implementationChecklistItemFromOperationalRow: async () =>
      unexpectedDependency("implementationChecklistItemFromOperationalRow"),
    launchApprovalWorkOrderCreatedAuditMetadata: () =>
      unexpectedDependency("launchApprovalWorkOrderCreatedAuditMetadata"),
    launchApprovalWorkOrdersCreatedAuditMetadata: () =>
      unexpectedDependency("launchApprovalWorkOrdersCreatedAuditMetadata"),
    launchEvidenceOperationalRecordTypes: ["launch_readiness"],
    launchEvidenceTenantProfileFromRow: () =>
      unexpectedDependency("launchEvidenceTenantProfileFromRow"),
    launchEvidenceTenantProfileSql: "launch_evidence_tenant_profile",
    launchOperationsPolicyFromRow: () => unexpectedDependency("launchOperationsPolicyFromRow"),
    launchOperationsPolicyReadModelSql: "launch_operations_policy_read_model",
    isLaunchWorkOrderVisibleToAuthority: () =>
      unexpectedDependency("isLaunchWorkOrderVisibleToAuthority"),
    launchReadinessChecklistItemsForUpdateSql: "launch_readiness_checklist_items_for_update",
    launchReadinessPendingApprovalsForUpdateSql: "launch_readiness_pending_approvals_for_update",
    launchReadinessReviewTasksForPendingApprovalsForUpdateSql:
      "launch_readiness_review_tasks_for_pending_approvals_for_update",
    launchWorkOrderOrganizationUnitsSql: "launch_work_order_organization_units",
    launchWorkOrderFromRow: () => unexpectedDependency("launchWorkOrderFromRow"),
    launchWorkOrderQueueReadModelSql: "launch_work_order_queue_read_model",
    launchWorkOrderRowFromQueryRow: () => unexpectedDependency("launchWorkOrderRowFromQueryRow"),
    launchWorkOrderSlaReviewForUpdateSql: "launch_work_order_sla_review_for_update",
    launchWorkOrderUpdatedAuditMetadata: () =>
      unexpectedDependency("launchWorkOrderUpdatedAuditMetadata"),
    policyViolationForStatusForUpdateSql: "policy_violation_for_status_for_update",
    policyViolationFromRow: async () => unexpectedDependency("policyViolationFromRow"),
    policyViolationRecordWrite: () => unexpectedDependency("policyViolationRecordWrite"),
    policyViolationStatusAuditAction: () =>
      unexpectedDependency("policyViolationStatusAuditAction"),
    policyViolationStatusAuditMetadata: () =>
      unexpectedDependency("policyViolationStatusAuditMetadata"),
    policyViolationsForWorkOrdersForUpdateSql: "policy_violations_for_work_orders_for_update",
    policyViolationWorkOrderCreatedAuditMetadata: () =>
      unexpectedDependency("policyViolationWorkOrderCreatedAuditMetadata"),
    policyViolationWorkOrdersCreatedAuditMetadata: () =>
      unexpectedDependency("policyViolationWorkOrdersCreatedAuditMetadata"),
    publishAdoptionReadinessAssignmentsInTransaction: async () =>
      unexpectedDependency("publishAdoptionReadinessAssignmentsInTransaction"),
    readPolicyReadinessEvidencePacketsInTransaction: async () =>
      unexpectedDependency("readPolicyReadinessEvidencePacketsInTransaction"),
    readWorkerReportExportMetrics: async () =>
      unexpectedDependency("readWorkerReportExportMetrics"),
    renewalEvidenceCustomerSuccessPlanSql: "renewal_evidence_customer_success_plan",
    renewalEvidenceOperationalRecordTypes: ["renewal_evidence"],
    requiredSessionProof: () => "session-proof",
    resolveLaunchWorkOrderOrganizationUnitUuid: async () =>
      unexpectedDependency("resolveLaunchWorkOrderOrganizationUnitUuid"),
    resolvedWorkerPolicyReadinessViolationIds: () =>
      unexpectedDependency("resolvedWorkerPolicyReadinessViolationIds"),
    reviewTaskFromOperationalRecordRow: async () =>
      unexpectedDependency("reviewTaskFromOperationalRecordRow"),
    riskRegisterTenantProfileFromRow: () => unexpectedDependency("riskRegisterTenantProfileFromRow"),
    riskRegisterTenantProfileSql: "risk_register_tenant_profile",
    riskRegisterOperationalReadModelSql: "risk_register_operational_read_model",
    riskRegisterVerifiedOperationalRows: async () =>
      unexpectedDependency("riskRegisterVerifiedOperationalRows"),
    selectActiveWorkerPolicyWorkOrders: () =>
      unexpectedDependency("selectActiveWorkerPolicyWorkOrders"),
    selectUnresolvedWorkerPolicyViolations: () =>
      unexpectedDependency("selectUnresolvedWorkerPolicyViolations"),
    selectWorkerLaunchApprovalRequirementsForWorkOrders: () =>
      unexpectedDependency("selectWorkerLaunchApprovalRequirementsForWorkOrders"),
    selectWorkerPolicyViolationsForWorkOrders: () =>
      unexpectedDependency("selectWorkerPolicyViolationsForWorkOrders"),
    serviceName: "digentra-classroom-api",
    syncWorkerTemplateApprovalStatus: async () =>
      unexpectedDependency("syncWorkerTemplateApprovalStatus"),
    templateAssignmentConnectedLmsIntegrationSql: "template_assignment_connected_lms_integration",
    tenantExternalKeyToUuid: async () => tenantUuid,
    tenantLaunchActivatedAuditMetadata: () =>
      unexpectedDependency("tenantLaunchActivatedAuditMetadata"),
    tenantLaunchActivationTenantProfileForUpdateSql:
      "tenant_launch_activation_tenant_profile_for_update",
    tenantLaunchActivationUpdateSql: "tenant_launch_activation_update",
    tenantLaunchBlockedAuditMetadata: () =>
      unexpectedDependency("tenantLaunchBlockedAuditMetadata"),
    tenantLaunchCriticalRiskBlockedAuditMetadata: () =>
      unexpectedDependency("tenantLaunchCriticalRiskBlockedAuditMetadata"),
    tenantLaunchSignOffAuditMetadata: () =>
      unexpectedDependency("tenantLaunchSignOffAuditMetadata"),
    tenantLaunchWarningAcknowledgementAuditMetadata: () =>
      unexpectedDependency("tenantLaunchWarningAcknowledgementAuditMetadata"),
    tenantHealthForUpdateSql: "tenant_health_for_update",
    tenantHealthFromRowForUpdate: async () =>
      unexpectedDependency("tenantHealthFromRowForUpdate"),
    tenantHealthRecordWrite: () => unexpectedDependency("tenantHealthRecordWrite"),
    tenantHealthReviewAuditMetadata: () =>
      unexpectedDependency("tenantHealthReviewAuditMetadata"),
    tenantPlanForUpdateSql: "tenant_plan_for_update",
    tenantPlanFromRow: () => unexpectedDependency("tenantPlanFromRow"),
    tenantPlanUpdatedAuditMetadata: () => unexpectedDependency("tenantPlanUpdatedAuditMetadata"),
    tenantPlanUpdateSql: "tenant_plan_update",
    tenantPlanUsageFromRow: () => unexpectedDependency("tenantPlanUsageFromRow"),
    tenantPlanUsageSql: "tenant_plan_usage",
    upsertOperationalRecord: async () => unexpectedDependency("upsertOperationalRecord"),
    usageOperationalRecordRowFromQueryRow: () =>
      unexpectedDependency("usageOperationalRecordRowFromQueryRow"),
    usageReportAuditActionActivitySql: "usage_report_audit_action_activity",
    usageReportAuditCountSql: "usage_report_audit_count",
    usageReportAuditRoleActivitySql: "usage_report_audit_role_activity",
    usageReportBlockedPlanEventsCountSql: "usage_report_blocked_plan_events_count",
    usageReportFromRows: async () => unexpectedDependency("usageReportFromRows"),
    usageReportOpenPolicyViolationsCountSql: "usage_report_open_policy_violations_count",
    usageReportPlanUsageSql: "usage_report_plan_usage",
    usageReportRecentAuditSql: "usage_report_recent_audit",
    usageReportRecentPlanLimitEventsSql: "usage_report_recent_plan_limit_events",
    usageReportRecentPolicyViolationsSql: "usage_report_recent_policy_violations",
    workerImplementationChecklistRecordWrite: () =>
      unexpectedDependency("workerImplementationChecklistRecordWrite"),
    workerAdminNotificationRecordWrite: () =>
      unexpectedDependency("workerAdminNotificationRecordWrite"),
    workerLaunchApprovalWorkOrderNotification: () =>
      unexpectedDependency("workerLaunchApprovalWorkOrderNotification"),
    workerLaunchReadinessBlockedCheckTitles: () =>
      unexpectedDependency("workerLaunchReadinessBlockedCheckTitles"),
    workerLaunchReadinessWarningCheckTitles: () =>
      unexpectedDependency("workerLaunchReadinessWarningCheckTitles"),
    workerLaunchWorkOrderRecordWrite: () =>
      unexpectedDependency("workerLaunchWorkOrderRecordWrite"),
    workerTenantHealthReviewNotification: async () =>
      unexpectedDependency("workerTenantHealthReviewNotification"),
    workerPolicyViolationRecordWrite: () =>
      unexpectedDependency("workerPolicyViolationRecordWrite"),
    workerPolicyViolationWorkOrderNotification: () =>
      unexpectedDependency("workerPolicyViolationWorkOrderNotification"),
    workerReportExportPeriod: () => unexpectedDependency("workerReportExportPeriod"),
    workerReportExportRecordWrite: () => unexpectedDependency("workerReportExportRecordWrite"),
    reportExportCompletedAuditMetadata: () =>
      unexpectedDependency("reportExportCompletedAuditMetadata"),
    reportExportRequestedAuditMetadata: () =>
      unexpectedDependency("reportExportRequestedAuditMetadata"),
    timestampMs: () => unexpectedDependency("timestampMs"),
    workerOrganizationUnitFromRow: () => unexpectedDependency("workerOrganizationUnitFromRow"),
    ...overrides
  };
}

describe("launch readiness write model", () => {
  it("sets tenant RLS context and rolls back before side effects when launch scope is denied", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const canManageAllLaunchWorkOrdersForAuthority = vi.fn(() => false);
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        authorizeWorkerSessionForRoute,
        canManageAllLaunchWorkOrdersForAuthority
      })
    );

    await expect(
      model.hardenLaunchReadinessInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request(),
        requestBody: {
          note: "Harden launch readiness before go-live."
        },
        requestId: "req_launch_readiness_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "launch_readiness_hardening_scope_denied",
      status: 403
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN ISOLATION LEVEL SERIALIZABLE",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(canManageAllLaunchWorkOrdersForAuthority).toHaveBeenCalledWith(authority());
  });

  it("sets tenant RLS context and rolls back when renewal adoption hardening fails", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const assertWorkerPermission = vi.fn(async () => {
      throw new TestAuthorizationError(409, "renewal_adoption_dependency_failed");
    });
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        assertWorkerPermission,
        authorizeWorkerSessionForRoute,
        defaultWorkerAdoptionReadinessNote: () => "Adoption readiness renewal dependency probe."
      })
    );

    await expect(
      model.hardenRenewalReadinessInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request("/api/enterprise/implementation/renewal-readiness-hardening"),
        requestBody: {
          note: "Harden renewal evidence before procurement review."
        },
        requestId: "req_renewal_readiness_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "renewal_adoption_dependency_failed",
      status: 409
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN ISOLATION LEVEL SERIALIZABLE",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(assertWorkerPermission).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        tenantUuid
      })
    );
  });

  it("sets tenant RLS context and rolls back when policy readiness scope is denied", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const canManageAllLaunchWorkOrdersForAuthority = vi.fn(() => false);
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        authorizeWorkerSessionForRoute,
        canManageAllLaunchWorkOrdersForAuthority
      })
    );

    await expect(
      model.hardenPolicyReadinessInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request("/api/enterprise/policies/readiness-hardening"),
        requestBody: {
          note: "Close policy launch evidence."
        },
        requestId: "req_policy_readiness_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "policy_readiness_hardening_scope_denied",
      status: 403
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "security.manage",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(canManageAllLaunchWorkOrdersForAuthority).toHaveBeenCalledWith(authority());
  });

  it("sets tenant RLS context and rolls back when launch approval work-order scope is denied", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const canManageAllLaunchWorkOrdersForAuthority = vi.fn(() => false);
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        authorizeWorkerSessionForRoute,
        canManageAllLaunchWorkOrdersForAuthority
      })
    );

    await expect(
      model.createLaunchApprovalWorkOrdersInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request("/api/enterprise/implementation/launch-approval-work-orders"),
        requestBody: {
          note: "Create launch approval work orders."
        },
        requestId: "req_launch_approval_work_orders_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "launch_approval_work_order_scope_denied",
      status: 403
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
  });

  it("sets tenant RLS context and rolls back when tenant activation status is blocked", async () => {
    const client = createFakeClient();
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const launchEvidenceTenantProfileFromRow = vi.fn(() => ({
      status: "suspended"
    }));
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        authorizeWorkerSessionForRoute,
        launchEvidenceTenantProfileFromRow
      })
    );

    await expect(
      model.activateTenantLaunchInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request("/api/enterprise/implementation/tenant-launch-activation"),
        requestBody: {
          acknowledgeWarnings: true
        },
        requestId: "req_tenant_launch_activation_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "tenant_launch_activation_status_blocked",
      status: 409
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "tenant_launch_activation_tenant_profile_for_update",
      "ROLLBACK"
    ]);
    expect(launchEvidenceTenantProfileFromRow).toHaveBeenCalledWith(undefined, tenantExternalKey);
  });

  it("sets tenant RLS context and rolls back when launch sign-off gate is blocked", async () => {
    const client = createFakeClient();
    const readiness = {
      blockers: 0,
      checks: [],
      completedRequiredSteps: 0,
      generatedAt: now.toISOString(),
      ready: true,
      requiredSteps: 0,
      warnings: 0
    };
    const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
    const buildWorkerLaunchEvidencePacket = vi.fn(async () => ({
      approvalGate: {
        criticalRisks: 0,
        remediationActions: 0,
        status: "blocked",
        warnings: 0
      },
      launchReadiness: readiness,
      ownerSignOff: {
        status: "pending"
      }
    }));
    const model = createLaunchReadinessWriteModel(
      createDependencies({
        auditLogEntriesFromRows: () => [],
        authorizeWorkerSessionForRoute,
        buildAuditIntegrityReportFromRows: async () => ({}),
        buildWorkerLaunchEvidencePacket,
        buildWorkerRiskRegister: async () => ({}),
        implementationReadinessFromRow: async () => readiness,
        launchEvidenceTenantProfileFromRow: () => ({ status: "active" }),
        launchOperationsPolicyFromRow: () => ({}),
        riskRegisterVerifiedOperationalRows: async () => []
      })
    );

    await expect(
      model.signOffTenantLaunchInPostgres({
        audience: "digentra-classroom-api",
        config: {
          sessionTokenAudience: "digentra-classroom-api"
        },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => client,
        now,
        request: request("/api/enterprise/implementation/tenant-launch-sign-off"),
        requestBody: {
          acknowledgeCriticalRisks: true,
          acknowledgeWarnings: true
        },
        requestId: "req_tenant_launch_sign_off_write_model",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "tenant_launch_sign_off_gate_blocked",
      status: 409
    });

    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "tenant_launch_activation_tenant_profile_for_update",
      "launch_operations_policy_read_model",
      "implementation_readiness_read_model",
      "risk_register_operational_read_model",
      "launch_work_order_queue_read_model",
      "audit_log_integrity_read_model",
      "ai_safety_evaluations_read_model",
      "ROLLBACK"
    ]);
    expect(buildWorkerLaunchEvidencePacket).toHaveBeenCalledWith(
      expect.objectContaining({
        readiness,
        tenantExternalKey
      })
    );
    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
  });
});
