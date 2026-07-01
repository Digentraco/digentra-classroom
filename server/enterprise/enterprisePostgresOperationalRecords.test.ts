import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditLogEntry, EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import {
  assertOperationalRecordsUpsertInput,
  assertOperationalRecordPayloadDigest,
  assertOperationalSnapshotMirrorPayloads,
  buildEnterpriseOperationalSnapshotPatch,
  countOperationalRecords,
  mirrorEnterpriseOperationalStateToPostgres,
  operationalRecordPayloadDigest,
  operationalRecordPayloadIntegrityVersion,
  persistEnterpriseRosterImportDeltaToPostgres,
  syncEnterpriseOperationalRecordsSnapshotToPostgres,
  type OperationalRecordRow
} from "./enterprisePostgresOperationalRecords";

const mirrorGovernanceStateToPostgres = vi.hoisted(() => vi.fn(async () => undefined));
const persistRosterIdentityDeltaToPostgres = vi.hoisted(() => vi.fn(async () => undefined));
const syncAuditLog = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("./enterprisePostgresGovernanceWrites", () => ({
  mirrorEnterpriseGovernanceStateToPostgres: mirrorGovernanceStateToPostgres
}));
vi.mock("./enterprisePostgresIdentityWrites", () => ({
  persistEnterpriseRosterIdentityDeltaToPostgres: persistRosterIdentityDeltaToPostgres,
  syncAuditLog
}));

function sealedOperationalRecord(row: Omit<OperationalRecordRow, "payload_integrity_version" | "payload_sha256">): OperationalRecordRow {
  return {
    ...row,
    payload_integrity_version: operationalRecordPayloadIntegrityVersion,
    payload_sha256: operationalRecordPayloadDigest(row.payload)
  };
}

function cloneSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function createCapturingOperationalClient() {
  const queries: { sql: string; values: unknown[] }[] = [];
  const tenantId = "00000000-0000-4000-8000-000000000001";
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });

      if (sql.includes("FROM enterprise_tenants")) {
        return { rowCount: 1, rows: [{ id: tenantId }] };
      }

      return { rowCount: 1, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

function sqlIncludes(query: { sql: string }, fragment: string): boolean {
  return query.sql.replace(/\s+/g, " ").includes(fragment.replace(/\s+/g, " "));
}

beforeEach(() => {
  mirrorGovernanceStateToPostgres.mockClear();
  persistRosterIdentityDeltaToPostgres.mockClear();
  syncAuditLog.mockClear();
});

describe("enterprise operational PostgreSQL records", () => {
  it("passes the active transaction client to nested governance and operational projections", async () => {
    const snapshot = cloneSnapshot();
    const { client, queries } = createCapturingOperationalClient();

    await mirrorEnterpriseOperationalStateToPostgres(snapshot, [], client);

    expect(mirrorGovernanceStateToPostgres).toHaveBeenCalledOnce();
    expect(mirrorGovernanceStateToPostgres).toHaveBeenCalledWith(snapshot, [], client);
    expect(queries.some((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_operational_records")
    )).toBe(true);
    expect(queries.some((query) =>
      sqlIncludes(query, "SELECT set_config('app.tenant_id', $1, true)")
    )).toBe(true);
  });

  it("persists roster import deltas without a full operational soft-delete sweep", async () => {
    const previousSnapshot = cloneSnapshot();
    const snapshot = cloneSnapshot();
    const { client, queries } = createCapturingOperationalClient();
    const auditLog: AuditLogEntry[] = [{
      action: "roster.import.applied",
      actorId: "user_001",
      actorName: "Avery Coleman",
      actorRoles: ["owner"],
      createdAt: "2026-06-18T00:00:00.000Z",
      entityId: "roster_import_delta",
      entityType: "roster_import",
      id: "audit_roster_import_delta",
      metadata: {},
      tenantId: snapshot.tenant.id
    }];

    snapshot.rosterImportRuns = [
      {
        id: "roster_import_delta",
        appliedAt: "2026-06-18T00:00:00.000Z",
        createdAt: "2026-06-18T00:00:00.000Z",
        mode: "apply",
        payloadHash: "a".repeat(64),
        requestedById: "user_001",
        requestedByName: "Avery Coleman",
        source: "sis",
        status: "applied",
        summary: {
          classroomsSkipped: 0,
          classroomsToCreate: 1,
          conflicts: 0,
          errors: 0,
          studentsSkipped: 0,
          studentsToCreate: 1,
          teachersSkipped: 0,
          teachersToCreate: 1,
          warnings: 0
        },
        issues: [],
        tenantId: snapshot.tenant.id
      },
      ...previousSnapshot.rosterImportRuns
    ];
    snapshot.rosterImportIssueQueue = [
      {
        id: "roster_issue_delta",
        createdAt: "2026-06-18T00:00:00.000Z",
        importRunId: "roster_import_delta",
        issue: {
          level: "warning",
          message: "Review roster warning",
          rowIndex: 0,
          rowType: "teacher"
        },
        status: "open",
        tenantId: snapshot.tenant.id
      },
      ...previousSnapshot.rosterImportIssueQueue
    ];
    snapshot.adminNotifications = [
      {
        id: "notification_delta",
        category: "roster_import",
        createdAt: "2026-06-18T00:00:00.000Z",
        entityId: "roster_import_delta",
        entityType: "roster_import",
        message: "Roster import completed.",
        severity: "info",
        status: "unread",
        title: "Roster import completed",
        tenantId: snapshot.tenant.id
      },
      ...previousSnapshot.adminNotifications
    ];

    await persistEnterpriseRosterImportDeltaToPostgres({
      auditLog,
      client,
      previousSnapshot,
      snapshot
    });

    const operationalUpserts = queries.filter((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_operational_records")
    );
    const softDeleteSweeps = queries.filter((query) =>
      sqlIncludes(query, "UPDATE enterprise_operational_records SET deleted_at")
    );

    expect(persistRosterIdentityDeltaToPostgres).toHaveBeenCalledWith({
      client,
      previousSnapshot,
      snapshot
    });
    expect(operationalUpserts.map((query) => query.values.slice(2, 4))).toEqual([
      ["notification_delta", "admin_notification"],
      ["roster_issue_delta", "roster_import_issue"],
      ["roster_import_delta", "roster_import_run"]
    ]);
    expect(softDeleteSweeps).toHaveLength(0);
    expect(syncAuditLog).toHaveBeenCalledOnce();
    expect(syncAuditLog).toHaveBeenCalledWith(expect.anything(), expect.any(String), auditLog);
  });

  it("persists roster import replay audit when no operational record changed", async () => {
    const snapshot = cloneSnapshot();
    const { client, queries } = createCapturingOperationalClient();
    const auditLog: AuditLogEntry[] = [{
      action: "roster.import.idempotent_replay",
      actorId: "user_001",
      actorName: "Avery Coleman",
      actorRoles: ["owner"],
      createdAt: "2026-06-18T00:00:00.000Z",
      entityId: "roster_import_existing",
      entityType: "roster_import",
      id: "audit_roster_import_replay",
      metadata: {},
      tenantId: snapshot.tenant.id
    }];

    await persistEnterpriseRosterImportDeltaToPostgres({
      auditLog,
      client,
      previousSnapshot: snapshot,
      snapshot
    });

    expect(queries.some((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_operational_records")
    )).toBe(false);
    expect(persistRosterIdentityDeltaToPostgres).toHaveBeenCalledOnce();
    expect(syncAuditLog).toHaveBeenCalledWith(expect.anything(), expect.any(String), auditLog);
  });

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
      rolePermissions: [{ role: "student", permissions: ["student.access"] }],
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
      collections: 7,
      records: 13,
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
      }),
      sealedOperationalRecord({
        external_key: "student",
        payload: {
          description: "Student access",
          label: "Student",
          permissions: ["student.access"],
          role: "student"
        },
        record_type: "role_permission"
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
      rolePermissions: [
        {
          description: "Student access",
          label: "Student",
          permissions: ["student.access"],
          role: "student"
        }
      ],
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

  it("accepts the current operational snapshot mirror payload shape", () => {
    expect(() => assertOperationalSnapshotMirrorPayloads(cloneSnapshot())).not.toThrow();
  });

  it("rejects non-array operational collections before mirror writes", () => {
    const snapshot = cloneSnapshot();
    (snapshot as unknown as { adminNotifications: unknown }).adminNotifications = {
      id: "notification_bad"
    };

    expect(() => assertOperationalSnapshotMirrorPayloads(snapshot)).toThrow(
      /Operational collection adminNotifications must be an array/
    );
  });

  it("rejects primitive operational collection records before mirror writes", () => {
    const snapshot = cloneSnapshot();
    (snapshot as unknown as { adminNotifications: unknown[] }).adminNotifications = [
      "notification_bad"
    ];

    expect(() => assertOperationalSnapshotMirrorPayloads(snapshot)).toThrow(
      /must be a JSON object/
    );
  });

  it("rejects operational collection records without stable external keys", () => {
    const snapshot = cloneSnapshot();
    snapshot.adminNotifications = [
      { title: "No stable id" } as unknown as EnterpriseSnapshot["adminNotifications"][number]
    ];

    expect(() => assertOperationalSnapshotMirrorPayloads(snapshot)).toThrow(
      /stable external key/
    );
  });

  it("rejects primitive operational singleton payloads before mirror writes", () => {
    const snapshot = cloneSnapshot();
    (snapshot as unknown as { tenantHealth: unknown }).tenantHealth = "healthy";

    expect(() => assertOperationalSnapshotMirrorPayloads(snapshot)).toThrow(
      /tenant_health\/tenantHealth must be a JSON object/
    );
  });

  it("rejects public operational upserts with invalid payload objects before transactions", () => {
    expect(() => assertOperationalRecordsUpsertInput({
      records: [
        {
          externalKey: "backup_001",
          payload: "bad" as unknown as Record<string, unknown>,
          recordType: "continuity_backup"
        }
      ],
      tenantExternalKey: "tenant_northview"
    })).toThrow(/must be a JSON object/);

    expect(() => assertOperationalRecordsUpsertInput({
      records: [
        {
          externalKey: "backup_001",
          payload: { id: "backup_001" },
          recordType: "unknown_record"
        }
      ],
      tenantExternalKey: "tenant_northview"
    })).toThrow(/Unsupported operational record type/);
  });

  it("rejects persisted operational read-model payloads without object shape", () => {
    const primitiveRow = sealedOperationalRecord({
      external_key: "tenantHealth",
      payload: "healthy",
      record_type: "tenant_health"
    });

    expect(() => buildEnterpriseOperationalSnapshotPatch([primitiveRow])).toThrow(
      /must be a JSON object/
    );
  });

  it("rejects persisted operational read-model payloads with mismatched stable external keys", () => {
    const mismatchedRow = sealedOperationalRecord({
      external_key: "notification_002",
      payload: { id: "notification_001", status: "unread" },
      record_type: "admin_notification"
    });

    expect(() => buildEnterpriseOperationalSnapshotPatch([mismatchedRow])).toThrow(
      /external key does not match payload stable external key/
    );
  });

  it("redacts secret-bearing operational payload JSON before PostgreSQL persistence", async () => {
    const snapshot = cloneSnapshot();
    snapshot.adminNotifications = [
      {
        id: "notification_secret_boundary",
        status: "unread",
        title: "Operational Secret Boundary",
        metadata: {
          apiKey: "sk-operational-api-secret",
          clientSecret: "raw-operational-client-secret",
          rawClaims: {
            id_token: "raw-operational-id-token"
          },
          sessionToken: "raw-operational-session-token",
          webhookSecret: "raw-operational-webhook-secret"
        }
      } as unknown as EnterpriseSnapshot["adminNotifications"][number]
    ];

    const { client, queries } = createCapturingOperationalClient();

    await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);

    const persisted = JSON.stringify(queries);
    expect(persisted).toContain("Operational Secret Boundary");
    expect(persisted).not.toContain("sk-operational-api-secret");
    expect(persisted).not.toContain("raw-operational-client-secret");
    expect(persisted).not.toContain("raw-operational-id-token");
    expect(persisted).not.toContain("raw-operational-session-token");
    expect(persisted).not.toContain("raw-operational-webhook-secret");
  });
});
