import { describe, expect, it } from "vitest";
import {
  DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS,
  evaluateDataGovernanceLifecycleStaticContract,
  evaluateDataGovernanceOperationalRecordPayloads,
  type DataGovernanceOperationalRecordRow
} from "./dataGovernanceLifecycleContract";

const now = "2026-06-18T10:00:00.000Z";

function sourceWithFragments(fragments: readonly string[]): string {
  return fragments.join("\n");
}

function validRows(): DataGovernanceOperationalRecordRow[] {
  return [
    {
      completed_at: new Date(now),
      external_key: "export_contract",
      occurred_at: new Date(now),
      payload: {
        completedAt: now,
        createdAt: now,
        downloadUrl: "digentra://exports/tenant_contract/export_contract.json",
        format: "json",
        id: "export_contract",
        recordCount: 3,
        requestedById: "privacy_admin",
        requestedByName: "Privacy Admin",
        scope: "students",
        status: "completed",
        tenantId: "tenant_contract"
      },
      record_type: "data_export",
      status: "completed"
    },
    {
      completed_at: new Date(now),
      external_key: "retention_contract",
      occurred_at: new Date(now),
      payload: {
        completedAt: now,
        createdAt: now,
        cutoffDate: "2026-05-19T10:00:00.000Z",
        id: "retention_contract",
        legalHoldEnabled: true,
        legalHoldReason: "Litigation hold",
        mode: "apply",
        removed: {
          auditLog: 0,
          expiredInvitations: 0,
          expiredSessions: 0,
          policyDecisions: 0,
          policyViolations: 0
        },
        retentionDays: 30,
        startedById: "privacy_admin",
        startedByName: "Privacy Admin",
        status: "completed",
        summary: {
          auditLog: 2,
          expiredInvitations: 1,
          expiredSessions: 1,
          policyDecisions: 2,
          policyViolations: 1
        },
        tenantId: "tenant_contract"
      },
      record_type: "data_retention_run",
      status: "completed"
    },
    {
      completed_at: new Date(now),
      external_key: "dsr_contract",
      occurred_at: new Date(now),
      payload: {
        createdAt: "2026-06-17T10:00:00.000Z",
        id: "dsr_contract",
        requestType: "export",
        requesterName: "Parent Reviewer",
        resolvedAt: now,
        resolvedByName: "Privacy Admin",
        status: "fulfilled",
        studentId: "student_contract",
        studentName: "Contract Student",
        tenantId: "tenant_contract",
        updatedAt: now
      },
      record_type: "data_subject_request",
      status: "fulfilled"
    }
  ];
}

describe("data governance lifecycle contract", () => {
  it("accepts static source and migration wiring for data exports, retention, and DSR records", () => {
    const evaluation = evaluateDataGovernanceLifecycleStaticContract({
      dataExportWorkflowSource: sourceWithFragments([
        "validateCreateDataExportRequestInput",
        "assertDataExportScopeAllowed",
        "recordCountForDataExport",
        "data.export.requested",
        "data.export.completed",
        "downloadUrl",
        "completedAt"
      ]),
      dataSubjectRequestWorkflowSource: sourceWithFragments([
        "validateCreateDataSubjectRequestInput",
        "validateUpdateDataSubjectRequestInput",
        "findStudentOrThrow",
        "findDataSubjectRequestOrThrow",
        "assertTenantScoped",
        "data.subject_request.created",
        "data.subject_request.updated",
        "resolvedAt",
        "resolvedByName"
      ]),
      migrationSql: DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS
        .map((contract) => `'${contract.recordType}'`)
        .join(", "),
      operationalCollectionDefinitions: DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS,
      operationalRecordsSource: sourceWithFragments([
        "dataExports",
        "retentionRuns",
        "dataSubjectRequests",
        "statusForRecord",
        "completedAtForRecord",
        "occurredAtForRecord",
        "normalizeJsonPayload(input.payload)"
      ]),
      retentionWorkflowSource: sourceWithFragments([
        "validateRunDataRetentionInput",
        "calculateRetentionSummary",
        "shouldApplyRemoval",
        "legalHoldEnabled",
        "legalHoldReason",
        "cutoffDate",
        "dataRetentionRunAuditMetadata",
        "expiredSessions",
        "expiredInvitations"
      ])
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.missingMigrationRecordTypes).toEqual([]);
    expect(evaluation.missingOperationalCollections).toEqual([]);
  });

  it("reports missing static data governance wiring", () => {
    const evaluation = evaluateDataGovernanceLifecycleStaticContract({
      dataExportWorkflowSource: "",
      dataSubjectRequestWorkflowSource: "",
      migrationSql: "'data_export'",
      operationalCollectionDefinitions: [
        { field: "dataExports", recordType: "data_export" }
      ],
      operationalRecordsSource: "",
      retentionWorkflowSource: ""
    });

    expect(evaluation.failures).toEqual(
      expect.arrayContaining([
        "missing-data-governance-operational-collections",
        "missing-data-governance-migration-record-types",
        "missing-data-governance-workflow-fragments"
      ])
    );
    expect(evaluation.missingMigrationRecordTypes).toEqual([
      "data_retention_run",
      "data_subject_request"
    ]);
    expect(evaluation.missingOperationalCollections).toEqual([
      "retentionRuns",
      "dataSubjectRequests"
    ]);
  });

  it("accepts enterprise data governance operational record payloads", () => {
    const evaluation = evaluateDataGovernanceOperationalRecordPayloads(validRows());

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.checkedRecords).toBe(3);
    expect(evaluation.checkedRecordTypes).toEqual([
      "data_export",
      "data_retention_run",
      "data_subject_request"
    ]);
  });

  it("flags lifecycle payload regressions", () => {
    const rows = validRows();
    rows[1] = {
      ...rows[1],
      payload: {
        ...(rows[1].payload as Record<string, unknown>),
        removed: {
          auditLog: 1,
          expiredInvitations: 0,
          expiredSessions: 0,
          policyDecisions: 0,
          policyViolations: 0
        }
      }
    };
    rows[2] = {
      ...rows[2],
      payload: {
        ...(rows[2].payload as Record<string, unknown>),
        resolvedAt: undefined,
        resolvedByName: undefined
      }
    };

    const evaluation = evaluateDataGovernanceOperationalRecordPayloads(rows);

    expect(evaluation.failures).toEqual([
      "invalid-data-governance-operational-records"
    ]);
    expect(evaluation.invalidRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          externalKey: "retention_contract",
          failures: expect.arrayContaining(["legal-hold-removed-records"])
        }),
        expect.objectContaining({
          externalKey: "dsr_contract",
          failures: expect.arrayContaining([
            "missing-dsr-resolved-at",
            "missing-dsr-resolver-name"
          ])
        })
      ])
    );
  });
});
