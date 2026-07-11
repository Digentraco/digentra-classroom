import { describe, expect, it, vi } from "vitest";
import {
  createDataGovernanceWriteModel,
  type DataGovernanceWriteModelDependencies,
  type OperationalRecordDigestRow,
  type WorkerDataExportCreateInput,
  type WorkerDataGovernanceHardeningInput,
  type WorkerDataRetentionRunInput,
  type WorkerDataSubjectRequestCreateInput,
  type WorkerDataSubjectRequestStatusInput,
  type WorkerReportExportCreateInput,
  type WorkerSessionAuthority
} from "./dataGovernanceWriteModel";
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
    status: "ready";
  };
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "admin_001";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["owner"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function dataRetentionInput(overrides: Partial<WorkerDataRetentionRunInput> = {}): WorkerDataRetentionRunInput {
  return {
    mode: "dry_run",
    ...overrides
  };
}

function dataExportInput(overrides: Partial<WorkerDataExportCreateInput> = {}): WorkerDataExportCreateInput {
  return {
    format: "json",
    scope: "tenant",
    ...overrides
  };
}

function reportExportInput(overrides: Partial<WorkerReportExportCreateInput> = {}): WorkerReportExportCreateInput {
  return {
    format: "json",
    reportType: "trust_evidence",
    ...overrides
  };
}

function subjectRequestInput(
  overrides: Partial<WorkerDataSubjectRequestCreateInput> = {}
): WorkerDataSubjectRequestCreateInput {
  return {
    requestType: "export",
    requesterName: "Parent Guardian",
    studentId: "student_001",
    ...overrides
  };
}

function subjectRequestStatusInput(
  overrides: Partial<WorkerDataSubjectRequestStatusInput> = {}
): WorkerDataSubjectRequestStatusInput {
  return {
    status: "fulfilled",
    ...overrides
  };
}

function hardeningInput(
  overrides: Partial<WorkerDataGovernanceHardeningInput> = {}
): WorkerDataGovernanceHardeningInput {
  return {
    subjectRequestStatus: "fulfilled",
    ...overrides
  };
}

function dsrPayload(overrides: Record<string, unknown> = {}) {
  return {
    createdAt: "2023-12-15T00:00:00.000Z",
    id: "dsr_existing_001",
    requestType: "export",
    requesterName: "Parent Guardian",
    status: "open",
    studentId: "student_001",
    studentName: "Grace Hopper",
    tenantId: tenantExternalKey,
    updatedAt: "2023-12-15T00:00:00.000Z",
    ...overrides
  };
}

function dsrRow(overrides: Record<string, unknown> = {}): OperationalRecordDigestRow & {
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
} {
  const payload = dsrPayload(overrides.payload as Record<string, unknown> | undefined);

  return {
    external_key: payload.id as string,
    payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: "digest",
    record_type: "data_subject_request",
    status: payload.status as string,
    title: "Data request: export",
    updated_at: payload.updatedAt as string,
    ...overrides
  } as OperationalRecordDigestRow & {
    status: string | null;
    title: string | null;
    updated_at: Date | string | null;
  };
}

function studentRow(overrides: Record<string, unknown> = {}) {
  return {
    has_student_role: true,
    organization_unit_external_key: "ou_001",
    student_external_key: "student_001",
    student_name: "Grace Hopper",
    student_status: "active",
    student_user_type: "student",
    ...overrides
  };
}

type FakeClientOptions = {
  cleanupThrows?: boolean;
  dataExportRecordCount?: number | string | null;
  hardeningRows?: Record<string, unknown>[];
  organizationUnitScopeRow?: Record<string, unknown> | null;
  retentionPolicyRow?: Record<string, unknown> | null;
  retentionSummaryRow?: Record<string, unknown> | null;
  studentRow?: Record<string, unknown> | null;
  subjectRequestRow?: Record<string, unknown> | null;
  subjectScopeRow?: Record<string, unknown> | null;
};

function createFakeClient(options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      queries.push({ text, values });

      if (text === "BEGIN" || text === "BEGIN ISOLATION LEVEL SERIALIZABLE" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("data_retention_tenant_policy_for_update")) {
        return {
          rows: options.retentionPolicyRow === undefined
            ? [{ settings: { securityPolicy: { dataRetentionDays: 90, legalHoldEnabled: false } } }]
            : options.retentionPolicyRow
              ? [options.retentionPolicyRow]
              : []
        };
      }

      if (text.includes("data_retention_summary")) {
        return {
          rows: options.retentionSummaryRow === undefined
            ? [{
                audit_log: "10",
                expired_invitations: "3",
                expired_sessions: "2",
                policy_decisions: "4",
                policy_violations: "5"
              }]
            : options.retentionSummaryRow
              ? [options.retentionSummaryRow]
              : []
        };
      }

      if (text.includes("data_retention_policy_violation_soft_delete")) {
        if (options.cleanupThrows) {
          throw new Error("cleanup_failed");
        }

        return { rows: [{ removed_count: "5" }] };
      }

      if (text.includes("data_retention_expired_session_delete")) {
        return { rows: [{ removed_count: "2" }] };
      }

      if (text.includes("data_retention_expired_invitation_soft_delete")) {
        return { rows: [{ removed_count: "3" }] };
      }

      if (text.includes("data_export_student_for_scope")) {
        return {
          rows: options.subjectScopeRow === undefined
            ? [{ student_external_key: values?.[1] ?? "student_001" }]
            : options.subjectScopeRow
              ? [options.subjectScopeRow]
              : []
        };
      }

      if (text.includes("data_export_organization_unit_for_scope")) {
        return {
          rows: options.organizationUnitScopeRow === undefined
            ? [{ organization_unit_external_key: values?.[1] ?? "ou_001" }]
            : options.organizationUnitScopeRow
              ? [options.organizationUnitScopeRow]
              : []
        };
      }

      if (
        text.includes("data_export_students_record_count") ||
        text.includes("data_export_resources_record_count") ||
        text.includes("data_export_audit_record_count") ||
        text.includes("data_export_tenant_record_count")
      ) {
        return { rows: [{ record_count: options.dataExportRecordCount ?? "42" }] };
      }

      if (text.includes("data_subject_request_create_student_for_update")) {
        return {
          rows: options.studentRow === undefined
            ? [studentRow()]
            : options.studentRow
              ? [options.studentRow]
              : []
        };
      }

      if (text.includes("data_subject_requests_for_hardening_for_update")) {
        return {
          rows: options.hardeningRows ?? [
            dsrRow(),
            dsrRow({
              payload: dsrPayload({
                id: "dsr_existing_002",
                requestType: "deletion",
                studentId: "student_002",
                studentName: "Katherine Johnson"
              })
            })
          ]
        };
      }

      if (text.includes("record_type = 'data_subject_request'") && text.includes("external_key = $2")) {
        return {
          rows: options.subjectRequestRow === undefined
            ? [dsrRow()]
            : options.subjectRequestRow
              ? [options.subjectRequestRow]
              : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(
  overrides: Partial<DataGovernanceWriteModelDependencies<TestConfig, TestEvidencePackets>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const assertOperationalRecordPayloadDigest = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const generatedReportExportExternalKey = vi.fn(() => "report_001");
  const reportExportPeriod = vi.fn((input: {
    now: Date;
    requestBody: WorkerReportExportCreateInput;
  }) => {
    if (input.requestBody.periodStart && input.requestBody.periodEnd) {
      return {
        periodEnd: input.requestBody.periodEnd,
        periodStart: input.requestBody.periodStart
      };
    }

    return {
      periodEnd: input.now.toISOString(),
      periodStart: new Date(input.now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
    };
  });
  const readReportExportMetrics = vi.fn(async () => ({
    criticalRiskCount: 1,
    recordCount: 15,
    remediationActionCount: 2,
    riskCount: 5
  }));
  const buildReportExport = vi.fn((input: {
    authority: WorkerSessionAuthority;
    id: string;
    metrics: {
      criticalRiskCount: number;
      recordCount: number;
      remediationActionCount: number;
      riskCount: number;
    };
    now: string;
    periodEnd: string;
    periodStart: string;
    requestBody: WorkerReportExportCreateInput;
    tenantExternalKey: string;
  }) => ({
    completedAt: input.now,
    createdAt: input.now,
    criticalRiskCount: input.metrics.criticalRiskCount,
    downloadUrl: `digentra://reports/${input.tenantExternalKey}/${input.id}.${input.requestBody.format}`,
    format: input.requestBody.format,
    id: input.id,
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recordCount: input.metrics.recordCount,
    remediationActionCount: input.metrics.remediationActionCount,
    reportType: input.requestBody.reportType,
    requestedById: input.authority.userExternalKey,
    requestedByName: input.authority.userName,
    riskCount: input.metrics.riskCount,
    status: "completed" as const,
    tenantId: input.tenantExternalKey
  }));
  const reportExportRecordWrite = vi.fn((input: {
    occurredAt: string;
    reportExport: ReturnType<typeof buildReportExport>;
  }) => ({
    completedAt: input.reportExport.completedAt,
    externalKey: input.reportExport.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.reportExport },
    recordType: "report_export",
    relatedEntityId: input.reportExport.reportType,
    relatedEntityType: "report_export_type",
    status: input.reportExport.status,
    title: `Report export: ${input.reportExport.reportType}`
  }));
  const reportExportCompletedAuditMetadata = vi.fn((reportExport: ReturnType<typeof buildReportExport>) => ({
    criticalRiskCount: reportExport.criticalRiskCount,
    format: reportExport.format,
    recordCount: reportExport.recordCount,
    remediationActionCount: reportExport.remediationActionCount,
    reportType: reportExport.reportType,
    riskCount: reportExport.riskCount
  }));
  const reportExportRequestedAuditMetadata = vi.fn((reportExport: ReturnType<typeof buildReportExport>) => ({
    format: reportExport.format,
    periodEnd: reportExport.periodEnd,
    periodStart: reportExport.periodStart,
    reportType: reportExport.reportType
  }));
  const readPolicyReadinessEvidencePacketsInTransaction = vi.fn(async () => ({
    procurementReadiness: { status: "ready" as const },
    trustEvidence: { status: "ready" as const }
  }));
  const upsertOperationalRecord = vi.fn(async () => undefined);

  const dependencies: DataGovernanceWriteModelDependencies<TestConfig, TestEvidencePackets> = {
    appendAuditLogEntry,
    assertOperationalRecordPayloadDigest,
    authorizeWorkerSessionForRoute,
    buildReportExport,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    generatedReportExportExternalKey,
    readPolicyReadinessEvidencePacketsInTransaction,
    readReportExportMetrics,
    reportExportCompletedAuditMetadata,
    reportExportPeriod,
    reportExportRecordWrite,
    reportExportRequestedAuditMetadata,
    requiredSessionProof: () => "session_proof_001",
    serviceName: "data-governance-write-model-test",
    tenantExternalKeyToUuid: async () => tenantUuid,
    tenantSecurityPolicyFromRow(row) {
      const securityPolicy = (row?.settings as Record<string, unknown> | undefined)
        ?.securityPolicy as Record<string, unknown> | undefined;

      return {
        dataRetentionDays: (securityPolicy?.dataRetentionDays as number | undefined) ?? 90,
        legalHoldEnabled: (securityPolicy?.legalHoldEnabled as boolean | undefined) ?? false,
        ...(securityPolicy?.legalHoldReason ? { legalHoldReason: securityPolicy.legalHoldReason as string } : {})
      };
    },
    upsertOperationalRecord,
    ...overrides
  };

  return dependencies as DataGovernanceWriteModelDependencies<TestConfig, TestEvidencePackets> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    assertOperationalRecordPayloadDigest: typeof assertOperationalRecordPayloadDigest;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    buildReportExport: typeof buildReportExport;
    generatedReportExportExternalKey: typeof generatedReportExportExternalKey;
    readPolicyReadinessEvidencePacketsInTransaction: typeof readPolicyReadinessEvidencePacketsInTransaction;
    readReportExportMetrics: typeof readReportExportMetrics;
    reportExportCompletedAuditMetadata: typeof reportExportCompletedAuditMetadata;
    reportExportPeriod: typeof reportExportPeriod;
    reportExportRecordWrite: typeof reportExportRecordWrite;
    reportExportRequestedAuditMetadata: typeof reportExportRequestedAuditMetadata;
    upsertOperationalRecord: typeof upsertOperationalRecord;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/data-governance", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("createDataRetentionRunInPostgres", () => {
  it("sets tenant RLS before authorization and skips cleanup during dry runs", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const run = await model.createDataRetentionRunInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: dataRetentionInput() })
    );

    expect(client.queries[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [tenantUuid]
    });
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "data.manage",
        sessionProof: "session_proof_001",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(client.queries.some((query) => query.text.includes("data_retention_policy_violation_soft_delete"))).toBe(false);
    expect(run).toMatchObject({
      mode: "dry_run",
      removed: {
        auditLog: 0,
        expiredInvitations: 0,
        expiredSessions: 0,
        policyDecisions: 0,
        policyViolations: 0
      },
      retentionDays: 90,
      status: "completed",
      tenantId: tenantExternalKey
    });
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          recordType: "data_retention_run",
          relatedEntityId: "dry_run"
        })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "data.retention.run",
        metadata: expect.objectContaining({
          preservedAuditLog: 10,
          removedExpiredSessions: 0
        })
      })
    );
  });

  it("applies retention cleanup only when apply mode is not under legal hold", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const run = await model.createDataRetentionRunInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: dataRetentionInput({ mode: "apply" }) })
    );

    expect(client.queries.some((query) => query.text.includes("data_retention_policy_violation_soft_delete"))).toBe(true);
    expect(client.queries.some((query) => query.text.includes("data_retention_expired_session_delete"))).toBe(true);
    expect(client.queries.some((query) => query.text.includes("data_retention_expired_invitation_soft_delete"))).toBe(true);
    expect(run.removed).toEqual({
      auditLog: 0,
      expiredInvitations: 3,
      expiredSessions: 2,
      policyDecisions: 0,
      policyViolations: 5
    });
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          preservedAuditLog: 10,
          preservedPolicyDecisions: 4,
          removedPolicyViolations: 5
        })
      })
    );
  });

  it("rolls back and avoids audit writes when retention cleanup fails", async () => {
    const client = createFakeClient({ cleanupThrows: true });
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    await expect(
      model.createDataRetentionRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: dataRetentionInput({ mode: "apply" }) })
      )
    ).rejects.toThrow("cleanup_failed");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});

describe("createDataExportInPostgres", () => {
  it("validates scope references before record counting and writes completed/requested audits", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const dataExport = await model.createDataExportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: dataExportInput({
          organizationUnitId: "ou_001",
          scope: "students",
          studentId: "student_001"
        })
      })
    );

    const studentScopeIndex = client.queries.findIndex((query) => query.text.includes("data_export_student_for_scope"));
    const orgScopeIndex = client.queries.findIndex((query) => query.text.includes("data_export_organization_unit_for_scope"));
    const countIndex = client.queries.findIndex((query) => query.text.includes("data_export_students_record_count"));

    expect(studentScopeIndex).toBeGreaterThan(1);
    expect(orgScopeIndex).toBeGreaterThan(studentScopeIndex);
    expect(countIndex).toBeGreaterThan(orgScopeIndex);
    expect(dataExport).toMatchObject({
      organizationUnitId: "ou_001",
      recordCount: 42,
      scope: "students",
      status: "completed",
      studentId: "student_001"
    });
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          recordType: "data_export",
          relatedEntityId: "student_001",
          relatedEntityType: "student"
        })
      })
    );
    const auditCalls = harness.appendAuditLogEntry.mock.calls as unknown as [{
      action: string;
    }][];

    expect(auditCalls.map(([entry]) => entry.action)).toEqual([
      "data.export.completed",
      "data.export.requested"
    ]);
  });

  it("fails closed and rolls back when a scoped student is missing", async () => {
    const client = createFakeClient({ subjectScopeRow: null });
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    await expect(
      model.createDataExportInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: dataExportInput({ scope: "students", studentId: "missing_student" })
        })
      )
    ).rejects.toMatchObject({
      code: "data_export_student_not_found",
      status: 404
    });

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});

describe("createReportExportInPostgres", () => {
  it("authorizes report exports with reports.export and delegates shared metric helpers", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const reportExport = await model.createReportExportInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: reportExportInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "reports.export"
      })
    );
    expect(harness.reportExportPeriod).toHaveBeenCalledWith({
      now,
      requestBody: reportExportInput()
    });
    expect(harness.readReportExportMetrics).toHaveBeenCalledWith({
      client,
      periodEnd: now.toISOString(),
      periodStart: "2023-12-02T00:00:00.000Z",
      reportType: "trust_evidence",
      tenantExternalKey,
      tenantUuid
    });
    expect(reportExport).toMatchObject({
      criticalRiskCount: 1,
      recordCount: 15,
      remediationActionCount: 2,
      reportType: "trust_evidence",
      riskCount: 5,
      status: "completed"
    });
    const auditCalls = harness.appendAuditLogEntry.mock.calls as unknown as [{
      action: string;
    }][];

    expect(auditCalls.map(([entry]) => entry.action)).toEqual([
      "report.export.completed",
      "report.export.requested"
    ]);
  });

  it("passes explicit report export periods through to the shared helper", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const reportExport = await model.createReportExportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: reportExportInput({
          periodEnd: "2024-01-31T00:00:00.000Z",
          periodStart: "2024-01-01T00:00:00.000Z",
          reportType: "usage_summary"
        })
      })
    );

    expect(harness.readReportExportMetrics).toHaveBeenCalledWith(
      expect.objectContaining({
        periodEnd: "2024-01-31T00:00:00.000Z",
        periodStart: "2024-01-01T00:00:00.000Z",
        reportType: "usage_summary",
        tenantExternalKey
      })
    );
    expect(reportExport).toMatchObject({
      criticalRiskCount: 1,
      recordCount: 15,
      remediationActionCount: 2,
      riskCount: 5
    });
  });
});

describe("createDataSubjectRequestInPostgres", () => {
  it("locks the student row and writes an open data subject request", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const request = await model.createDataSubjectRequestInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: subjectRequestInput({ reason: "Need student export package." })
      })
    );

    expect(client.queries.some((query) => query.text.includes("data_subject_request_create_student_for_update"))).toBe(true);
    expect(request).toMatchObject({
      reason: "Need student export package.",
      requestType: "export",
      requesterName: "Parent Guardian",
      status: "open",
      studentId: "student_001",
      studentName: "Grace Hopper"
    });
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          recordType: "data_subject_request",
          status: "open"
        })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "data.subject_request.created",
        metadata: expect.objectContaining({
          requestType: "export",
          status: "open",
          studentId: "student_001"
        })
      })
    );
  });

  it("rejects inactive students without writing an operational record", async () => {
    const client = createFakeClient({ studentRow: studentRow({ student_status: "inactive" }) });
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    await expect(
      model.createDataSubjectRequestInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: subjectRequestInput() })
      )
    ).rejects.toMatchObject({
      code: "data_subject_request_student_inactive",
      status: 409
    });

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });
});

describe("updateDataSubjectRequestStatusInPostgres", () => {
  it("verifies the existing payload digest and stamps terminal resolution metadata", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const request = await model.updateDataSubjectRequestStatusInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: subjectRequestStatusInput({ status: "fulfilled" }),
        subjectRequestId: "dsr_existing_001"
      })
    );

    expect(harness.assertOperationalRecordPayloadDigest).toHaveBeenCalled();
    expect(request).toMatchObject({
      id: "dsr_existing_001",
      resolvedAt: now.toISOString(),
      resolvedByName: "Ada Lovelace",
      status: "fulfilled",
      updatedAt: now.toISOString()
    });
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          externalKey: "dsr_existing_001",
          status: "fulfilled"
        })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "data.subject_request.updated",
        metadata: {
          resolvedAt: now.toISOString(),
          status: "fulfilled"
        }
      })
    );
  });

  it("returns a scoped 404 when the DSR row does not exist", async () => {
    const client = createFakeClient({ subjectRequestRow: null });
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    await expect(
      model.updateDataSubjectRequestStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: subjectRequestStatusInput(),
          subjectRequestId: "missing_dsr"
        })
      )
    ).rejects.toMatchObject({
      code: "data_subject_request_not_found",
      status: 404
    });

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("rolls back when the persisted DSR request type is unsupported", async () => {
    const client = createFakeClient({
      subjectRequestRow: dsrRow({
        payload: dsrPayload({ requestType: "download" })
      })
    });
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    await expect(
      model.updateDataSubjectRequestStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: subjectRequestStatusInput(),
          subjectRequestId: "dsr_existing_001"
        })
      )
    ).rejects.toThrowError("invalid_data_subject_request_operational_payload");

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});

describe("hardenDataGovernanceReadinessInPostgres", () => {
  it("uses serializable isolation, resolves every open DSR, and returns readiness evidence", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createDataGovernanceWriteModel(harness);

    const result = await model.hardenDataGovernanceReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput({ subjectRequestStatus: "rejected" }) })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(2);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
    const auditCalls = harness.appendAuditLogEntry.mock.calls as unknown as [{
      metadata: Record<string, unknown>;
    }][];

    expect(auditCalls.every(([entry]) => entry.metadata.hardening === true)).toBe(true);
    expect(harness.readPolicyReadinessEvidencePacketsInTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(result).toEqual({
      openDataSubjectRequests: 0,
      procurementReadiness: { status: "ready" },
      trustEvidence: { status: "ready" },
      updatedRequestIds: ["dsr_existing_001", "dsr_existing_002"]
    });
  });
});
