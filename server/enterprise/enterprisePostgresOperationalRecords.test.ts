import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  buildEnterpriseOperationalSnapshotPatch,
  countOperationalRecords,
  type OperationalRecordRow
} from "./enterprisePostgresOperationalRecords";

describe("enterprise operational PostgreSQL records", () => {
  it("counts operational collection and singleton records", () => {
    const snapshot = {
      accessibilityArtifacts: [{ id: "a11y_001" }],
      adminNotifications: [{ id: "notification_001" }, { id: "notification_002" }],
      analytics: {},
      approvals: [],
      compliancePolicies: [],
      continuityBackups: [],
      curriculumStandards: [],
      customerSuccessPlan: {},
      dataExports: [],
      dataSubjectRequests: [],
      enterpriseIncidents: [],
      idpDirectoryEventQueue: [],
      idpDirectorySyncJobs: [],
      idpDirectorySyncRuns: [],
      implementationChecklist: [],
      implementationSummary: {},
      launchReadiness: {},
      launchSlaDigests: [],
      launchWorkOrders: [{ id: "work_order_001" }],
      legalDocuments: [],
      lmsSyncRuns: [{ id: "lms_sync_001" }],
      planLimitEvents: [],
      planUsage: {},
      policyViolations: [],
      reportExports: [{ id: "report_001" }],
      restoreDrills: [],
      retentionRuns: [],
      reviewTasks: [],
      rosterImportIssueQueue: [],
      rosterImportRuns: [],
      rosterSyncJobs: [],
      rosterSyncRuns: [],
      serviceHealthChecks: [],
      ssoClaimMappings: [],
      supportCases: [],
      tenantHealth: {}
    } as unknown as EnterpriseSnapshot;

    expect(countOperationalRecords(snapshot)).toEqual({
      collections: 6,
      records: 12,
      singletons: 6
    });
  });

  it("rebuilds operational snapshot fields from persisted rows", () => {
    const rows: OperationalRecordRow[] = [
      {
        external_key: "notification_001",
        payload: { id: "notification_001", status: "unread", title: "Review roster" },
        record_type: "admin_notification"
      },
      {
        external_key: "tenantHealth",
        payload: { status: "healthy", score: 96 },
        record_type: "tenant_health"
      }
    ];

    expect(buildEnterpriseOperationalSnapshotPatch(rows)).toMatchObject({
      adminNotifications: [
        { id: "notification_001", status: "unread", title: "Review roster" }
      ],
      tenantHealth: { status: "healthy", score: 96 }
    });
  });
});
