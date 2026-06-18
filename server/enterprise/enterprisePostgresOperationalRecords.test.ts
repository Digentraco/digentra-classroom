import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  assertOperationalRecordPayloadDigest,
  buildEnterpriseOperationalSnapshotPatch,
  countOperationalRecords,
  operationalRecordPayloadDigest,
  operationalRecordPayloadIntegrityVersion,
  type OperationalRecordRow
} from "./enterprisePostgresOperationalRecords";

function sealedOperationalRecord(row: Omit<OperationalRecordRow, "payload_integrity_version" | "payload_sha256">): OperationalRecordRow {
  return {
    ...row,
    payload_integrity_version: operationalRecordPayloadIntegrityVersion,
    payload_sha256: operationalRecordPayloadDigest(row.payload)
  };
}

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
    const notificationPayload = { id: "notification_001", status: "unread", title: "Review roster" };
    const rows: OperationalRecordRow[] = [
      sealedOperationalRecord({
        external_key: "notification_001",
        payload: notificationPayload,
        record_type: "admin_notification"
      }),
      sealedOperationalRecord({
        external_key: "tenantHealth",
        payload: { status: "healthy", score: 96 },
        record_type: "tenant_health"
      }),
      sealedOperationalRecord({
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
      }),
      sealedOperationalRecord({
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
      })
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

  it("hashes operational record payloads canonically independent of object key order", () => {
    const first = operationalRecordPayloadDigest({
      id: "record_001",
      nested: { beta: 2, alpha: 1 },
      status: "completed"
    });
    const second = operationalRecordPayloadDigest({
      status: "completed",
      nested: { alpha: 1, beta: 2 },
      id: "record_001"
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).toBe(second);
  });

  it("rejects tampered operational record payloads before rebuilding read models", () => {
    const originalPayload = { id: "tenantHealth", score: 99, status: "healthy" };
    const tamperedRow: OperationalRecordRow = {
      external_key: "tenantHealth",
      payload: { ...originalPayload, score: 12 },
      payload_integrity_version: operationalRecordPayloadIntegrityVersion,
      payload_sha256: operationalRecordPayloadDigest(originalPayload),
      record_type: "tenant_health"
    };

    expect(() => assertOperationalRecordPayloadDigest(tamperedRow)).toThrow(
      /payload digest mismatch/
    );
    expect(() => buildEnterpriseOperationalSnapshotPatch([tamperedRow])).toThrow(
      /payload digest mismatch/
    );
  });

  it("fails closed when persisted operational records are missing payload digests", () => {
    const unsignedRow: OperationalRecordRow = {
      external_key: "tenantHealth",
      payload: { score: 99, status: "healthy" },
      payload_integrity_version: operationalRecordPayloadIntegrityVersion,
      payload_sha256: null,
      record_type: "tenant_health"
    };

    expect(() => assertOperationalRecordPayloadDigest(unsignedRow)).toThrow(
      /Missing operational record payload digest/
    );
    expect(() => buildEnterpriseOperationalSnapshotPatch([unsignedRow])).toThrow(
      /Missing operational record payload digest/
    );
  });
});
