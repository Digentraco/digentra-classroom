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
      },
      {
        external_key: "analytics",
        payload: {
          activeStudents: 444,
          activeTeachers: 77,
          approvalQueueCount: 9,
          averageGenerationSeconds: 12,
          byResourceType: [],
          pdfExportsThisMonth: 33,
          resourcesGeneratedThisMonth: 222
        },
        record_type: "analytics_snapshot"
      },
      {
        external_key: "launchReadiness",
        payload: {
          blockers: 0,
          checks: [],
          completedRequiredSteps: 12,
          generatedAt: "2026-06-17T12:00:00.000Z",
          ready: true,
          requiredSteps: 12,
          warnings: 1
        },
        record_type: "launch_readiness"
      }
    ];

    expect(buildEnterpriseOperationalSnapshotPatch(rows)).toMatchObject({
      adminNotifications: [
        { id: "notification_001", status: "unread", title: "Review roster" }
      ],
      analytics: {
        activeStudents: 444,
        activeTeachers: 77,
        resourcesGeneratedThisMonth: 222
      },
      launchReadiness: {
        ready: true,
        completedRequiredSteps: 12,
        requiredSteps: 12,
        warnings: 1
      },
      tenantHealth: { status: "healthy", score: 96 }
    });
  });
});
