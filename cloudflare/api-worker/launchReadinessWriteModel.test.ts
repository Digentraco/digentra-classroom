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

function request() {
  return new Request(
    "https://api.digentra.example/api/enterprise/implementation/launch-readiness-hardening",
    {
      headers: {
        authorization: "Bearer session"
      }
    }
  );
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
    buildAuditIntegrityReportFromRows: async () =>
      unexpectedDependency("buildAuditIntegrityReportFromRows"),
    buildWorkerApprovalStatusArtifacts: () =>
      unexpectedDependency("buildWorkerApprovalStatusArtifacts"),
    buildWorkerLaunchEvidencePacket: async () =>
      unexpectedDependency("buildWorkerLaunchEvidencePacket"),
    buildWorkerRiskRegister: async () => unexpectedDependency("buildWorkerRiskRegister"),
    canManageAllLaunchWorkOrdersForAuthority: () => false,
    completeAdoptionReadinessMilestonesInTransaction: async () =>
      unexpectedDependency("completeAdoptionReadinessMilestonesInTransaction"),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    customerSuccessMilestoneRecordWrite: () =>
      unexpectedDependency("customerSuccessMilestoneRecordWrite"),
    customerSuccessPlanForUpdateSql: "customer_success_plan_for_update",
    customerSuccessPlanFromRowForUpdate: async () =>
      unexpectedDependency("customerSuccessPlanFromRowForUpdate"),
    defaultWorkerAdoptionReadinessNote: () =>
      unexpectedDependency("defaultWorkerAdoptionReadinessNote"),
    hardenLmsReadinessInTransaction: async () =>
      unexpectedDependency("hardenLmsReadinessInTransaction"),
    implementationChecklistAuditMetadata: () =>
      unexpectedDependency("implementationChecklistAuditMetadata"),
    implementationChecklistItemFromOperationalRow: async () =>
      unexpectedDependency("implementationChecklistItemFromOperationalRow"),
    launchEvidenceOperationalRecordTypes: ["launch_readiness"],
    launchEvidenceTenantProfileFromRow: () =>
      unexpectedDependency("launchEvidenceTenantProfileFromRow"),
    launchEvidenceTenantProfileSql: "launch_evidence_tenant_profile",
    launchOperationsPolicyFromRow: () => unexpectedDependency("launchOperationsPolicyFromRow"),
    launchOperationsPolicyReadModelSql: "launch_operations_policy_read_model",
    launchReadinessChecklistItemsForUpdateSql: "launch_readiness_checklist_items_for_update",
    launchReadinessPendingApprovalsForUpdateSql: "launch_readiness_pending_approvals_for_update",
    launchReadinessReviewTasksForPendingApprovalsForUpdateSql:
      "launch_readiness_review_tasks_for_pending_approvals_for_update",
    launchWorkOrderFromRow: () => unexpectedDependency("launchWorkOrderFromRow"),
    launchWorkOrderQueueReadModelSql: "launch_work_order_queue_read_model",
    launchWorkOrderRowFromQueryRow: () => unexpectedDependency("launchWorkOrderRowFromQueryRow"),
    publishAdoptionReadinessAssignmentsInTransaction: async () =>
      unexpectedDependency("publishAdoptionReadinessAssignmentsInTransaction"),
    readPolicyReadinessEvidencePacketsInTransaction: async () =>
      unexpectedDependency("readPolicyReadinessEvidencePacketsInTransaction"),
    requiredSessionProof: () => "session-proof",
    reviewTaskFromOperationalRecordRow: async () =>
      unexpectedDependency("reviewTaskFromOperationalRecordRow"),
    riskRegisterOperationalReadModelSql: "risk_register_operational_read_model",
    riskRegisterVerifiedOperationalRows: async () =>
      unexpectedDependency("riskRegisterVerifiedOperationalRows"),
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
    tenantLaunchSignOffAuditMetadata: () =>
      unexpectedDependency("tenantLaunchSignOffAuditMetadata"),
    tenantPlanForUpdateSql: "tenant_plan_for_update",
    tenantPlanFromRow: () => unexpectedDependency("tenantPlanFromRow"),
    tenantPlanUpdatedAuditMetadata: () => unexpectedDependency("tenantPlanUpdatedAuditMetadata"),
    tenantPlanUpdateSql: "tenant_plan_update",
    tenantPlanUsageFromRow: () => unexpectedDependency("tenantPlanUsageFromRow"),
    tenantPlanUsageSql: "tenant_plan_usage",
    upsertOperationalRecord: async () => unexpectedDependency("upsertOperationalRecord"),
    workerImplementationChecklistRecordWrite: () =>
      unexpectedDependency("workerImplementationChecklistRecordWrite"),
    workerLaunchReadinessWarningCheckTitles: () =>
      unexpectedDependency("workerLaunchReadinessWarningCheckTitles"),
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
});
