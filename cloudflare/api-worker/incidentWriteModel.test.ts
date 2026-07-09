import { describe, expect, it, vi } from "vitest";
import {
  createIncidentWriteModel,
  type EnterpriseIncident,
  type IncidentWriteModelDependencies,
  type LaunchWorkOrder,
  type WorkerAdminNotification,
  type WorkerEnterpriseIncidentCreateInput,
  type WorkerEnterpriseIncidentTargetOwner,
  type WorkerEnterpriseIncidentUpdateInput,
  type WorkerOrganizationUnit,
  type WorkerOperationalRecordWrite,
  type WorkerSessionAuthority
} from "./incidentWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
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
const nowIso = now.toISOString();
const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const organizationUnitUuid = "22222222-2222-2222-2222-222222222222";
const incidentQueueReadModelSql = "incident_queue_read_model";
const incidentForUpdateSql = "incident_for_update";
const launchWorkOrderForUpdateSql = "launch_work_order_for_update";
const launchWorkOrderOrganizationUnitsSql = "launch_work_order_organization_units";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-09T13:00:00.000Z",
    externalKey: "session_001",
    organizationUnitId: "district_001",
    organizationUnitName: "Northview District",
    roles: ["owner"],
    userExternalKey: "admin_001",
    userName: "Ada Lovelace",
    userUuid: "33333333-3333-3333-3333-333333333333",
    ...overrides
  };
}

function request(path = "/api/enterprise/incidents") {
  return new Request(`https://api.digentra.example${path}`, {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function incident(overrides: Partial<EnterpriseIncident> = {}): EnterpriseIncident {
  return {
    category: "security",
    createdAt: "2026-07-09T11:00:00.000Z",
    description: "SSO failure rate exceeded the tenant threshold.",
    dueAt: "2026-07-09T15:00:00.000Z",
    id: "incident_security_001",
    impact: "Staff cannot sign in through the primary IdP.",
    notificationId: "notification_incident_001",
    ownerName: "Ada Lovelace",
    ownerRole: "school_admin",
    ownerUserId: "admin_001",
    runbookSteps: [
      {
        dueAt: "2026-07-09T12:30:00.000Z",
        id: "incident_step_ack",
        ownerRole: "school_admin",
        status: "pending",
        title: "Acknowledge and assign accountable owner"
      }
    ],
    severity: "sev1",
    slaStatus: "on_track",
    status: "open",
    tenantId: tenantExternalKey,
    timeline: [
      {
        actorId: "admin_001",
        actorName: "Ada Lovelace",
        createdAt: "2026-07-09T11:00:00.000Z",
        id: "incident_timeline_001",
        message: "Incident opened from enterprise command center.",
        type: "created"
      }
    ],
    title: "IdP login failures",
    updatedAt: "2026-07-09T11:00:00.000Z",
    ...overrides
  };
}

function incidentRow(input: EnterpriseIncident = incident()) {
  return {
    external_key: input.id,
    payload: input,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: "digest",
    record_type: "enterprise_incident",
    status: input.status,
    title: input.title,
    updated_at: input.updatedAt ?? input.createdAt
  };
}

function organizationUnit(overrides: Partial<WorkerOrganizationUnit> = {}): WorkerOrganizationUnit {
  return {
    id: "district_001",
    name: "Northview District",
    status: "active",
    type: "district",
    ...overrides
  };
}

function targetOwner(
  overrides: Partial<WorkerEnterpriseIncidentTargetOwner> = {}
): WorkerEnterpriseIncidentTargetOwner {
  return {
    id: "admin_002",
    name: "Grace Hopper",
    status: "active",
    ...overrides
  };
}

function notification(overrides: Partial<WorkerAdminNotification> = {}): WorkerAdminNotification {
  return {
    category: "incident_response",
    createdAt: nowIso,
    entityId: "incident_security_001",
    entityType: "enterprise_incident",
    id: "notification_incident_001",
    message: "SSO login failure spike.",
    severity: "critical",
    status: "unread",
    tenantId: tenantExternalKey,
    title: "SEV1 incident: IdP login failures",
    ...overrides
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    category: "incident_response",
    createdAt: nowIso,
    description: "SSO failure rate exceeded the tenant threshold.",
    dueAt: "2026-07-09T15:00:00.000Z",
    id: "launch_work_order_incident_001",
    organizationUnitId: "district_001",
    organizationUnitName: "Northview District",
    priority: "urgent",
    status: "open",
    tenantId: tenantExternalKey,
    title: "Incident response: IdP login failures",
    updatedAt: nowIso,
    ...overrides
  };
}

function recordWrite(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  status?: string | null;
  title?: string | null;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.externalKey,
    occurredAt: nowIso,
    orderIndex: 0,
    payload: input.payload,
    recordType: input.recordType,
    status: input.status ?? null,
    title: input.title ?? null
  };
}

type FakeClientOptions = {
  incidentRow?: ReturnType<typeof incidentRow> | null;
  queueRows?: ReturnType<typeof incidentRow>[];
  workOrderRow?: (ReturnType<typeof workOrder> & { organization_unit_uuid?: string | null }) | null;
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

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === incidentQueueReadModelSql) {
        return { rows: options.queueRows ?? [incidentRow(incident({ id: "incident_existing" }))] };
      }

      if (text === incidentForUpdateSql) {
        return {
          rows:
            options.incidentRow === null
              ? []
              : [
                  options.incidentRow ??
                    incidentRow(incident({ workOrderId: "launch_work_order_incident_001" }))
                ]
        };
      }

      if (text === launchWorkOrderOrganizationUnitsSql) {
        return { rows: [organizationUnit()] };
      }

      if (text === launchWorkOrderForUpdateSql) {
        return {
          rows:
            options.workOrderRow === null
              ? []
              : [
                  options.workOrderRow ?? {
                    ...workOrder(),
                    organization_unit_uuid: organizationUnitUuid
                  }
                ]
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(input: {
  client?: PostgresClientLike & { queries: QueryCall[] };
  targetOwner?: WorkerEnterpriseIncidentTargetOwner;
} = {}) {
  const client = input.client ?? createFakeClient();
  const dependencies: IncidentWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry: vi.fn(async () => undefined),
    applyWorkerEnterpriseIncidentUpdate: vi.fn(() => {
      const updated = incident({
        resolvedAt: nowIso,
        status: "resolved",
        updatedAt: nowIso,
        workOrderId: "launch_work_order_incident_001"
      });

      return {
        incident: updated,
        ownerChanged: false,
        runbookStepUpdated: true
      };
    }),
    assertOperationalRecordPayloadDigest: vi.fn(async () => undefined),
    authorizeWorkerSessionForRoute: vi.fn(async () => authority()),
    buildEnterpriseIncidentQueueSummary: vi.fn((incidents: EnterpriseIncident[]) => ({
      active: incidents.filter((item) => item.status !== "resolved").length,
      breached: 0,
      dueSoon: 0,
      generatedAt: nowIso,
      incidents,
      mitigating: incidents.filter((item) => item.status === "mitigating").length,
      open: incidents.filter((item) => item.status === "open").length,
      postmortemRequired: incidents.filter((item) => item.status === "postmortem_required").length,
      resolved: incidents.filter((item) => item.status === "resolved").length,
      sev1: incidents.filter((item) => item.severity === "sev1").length,
      sev2: incidents.filter((item) => item.severity === "sev2").length,
      tenantId: tenantExternalKey,
      total: incidents.length,
      triaging: incidents.filter((item) => item.status === "triaging").length
    })),
    buildWorkerIncidentCreateArtifacts: vi.fn(() => ({
      incident: incident(),
      notification: notification()
    })),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enterpriseIncidentFromRow: vi.fn((row) => row.payload as EnterpriseIncident),
    enterpriseIncidentRowFromQueryRow: vi.fn((row) => row as ReturnType<typeof incidentRow>),
    incidentCreatedAuditMetadata: vi.fn(() => ({
      severity: "sev1",
      status: "open",
      workOrderId: "launch_work_order_incident_001"
    })),
    incidentForUpdateSql,
    incidentQueueReadModelSql,
    incidentRunbookUpdatedAuditMetadata: vi.fn(() => ({
      runbookStepId: "incident_step_ack",
      runbookStepStatus: "completed"
    })),
    incidentUpdatedAuditMetadata: vi.fn(() => ({
      severity: "sev1",
      status: "resolved"
    })),
    incidentWorkOrderCreatedAuditMetadata: vi.fn(() => ({
      incidentId: "incident_security_001",
      severity: "sev1"
    })),
    launchWorkOrderForUpdateSql,
    launchWorkOrderFromRow: vi.fn((row) => row as LaunchWorkOrder),
    launchWorkOrderOrganizationUnitsSql,
    requiredSessionProof: vi.fn(() => "session_proof"),
    resolveLaunchWorkOrderOrganizationUnitUuid: vi.fn(async () => organizationUnitUuid),
    resolveWorkerEnterpriseIncidentTargetOwner: vi.fn(async () => input.targetOwner ?? targetOwner()),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    upsertOperationalRecord: vi.fn(async () => undefined),
    workerAdminNotificationRecordWrite: vi.fn(({ notification: entry }) =>
      recordWrite({
        externalKey: entry.id,
        payload: entry,
        recordType: "admin_notification",
        status: entry.status,
        title: entry.title
      })
    ),
    workerEnterpriseIncidentRecordWrite: vi.fn(({ incident: entry }) =>
      recordWrite({
        externalKey: entry.id,
        payload: entry,
        recordType: "enterprise_incident",
        status: entry.status,
        title: entry.title
      })
    ),
    workerIncidentWorkOrder: vi.fn(() => workOrder()),
    workerIncidentWorkOrderOrganizationUnit: vi.fn(() => organizationUnit()),
    workerOrganizationUnitFromRow: vi.fn((row) => row as WorkerOrganizationUnit),
    workerLaunchWorkOrderRecordWrite: vi.fn(({ workOrder: entry }) =>
      recordWrite({
        externalKey: entry.id,
        payload: entry,
        recordType: "launch_work_order",
        status: entry.status,
        title: entry.title
      })
    )
  };
  const model = createIncidentWriteModel(dependencies);

  return {
    client,
    dependencies,
    model
  };
}

function createInput(
  overrides: Partial<WorkerEnterpriseIncidentCreateInput> = {}
): WorkerEnterpriseIncidentCreateInput {
  return {
    category: "security",
    description: "SSO failure rate exceeded the tenant threshold.",
    impact: "Staff cannot sign in through the primary IdP.",
    severity: "sev1",
    title: "IdP login failures",
    ...overrides
  };
}

function updateInput(
  overrides: Partial<WorkerEnterpriseIncidentUpdateInput> = {}
): WorkerEnterpriseIncidentUpdateInput {
  return {
    runbookStepId: "incident_step_ack",
    runbookStepStatus: "completed",
    status: "resolved",
    ...overrides
  };
}

describe("incident write model", () => {
  it("creates an incident, admin notification, optional work order, audit records, and queue summary", async () => {
    const harness = createHarness();

    const result = await harness.model.createEnterpriseIncidentInPostgres({
      audience: "digentra-classroom-api",
      config: { sessionTokenAudience: "digentra-classroom-api" },
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: () => harness.client,
      now,
      request: request(),
      requestBody: createInput(),
      requestId: "req_incident_create",
      tenantExternalKey
    });

    expect(result.incident.id).toBe("incident_security_001");
    expect(result.workOrder?.id).toBe("launch_work_order_incident_001");
    expect(result.queue.incidents.map((item) => item.id)).toEqual([
      "incident_security_001",
      "incident_existing"
    ]);
    expect(harness.client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      launchWorkOrderOrganizationUnitsSql,
      incidentQueueReadModelSql,
      "COMMIT"
    ]);
    expect(harness.dependencies.requiredSessionProof).toHaveBeenCalledWith(expect.any(Request));
    expect(harness.dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session_proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(harness.dependencies.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.work_order.created",
        entityId: "launch_work_order_incident_001",
        entityType: "launch_work_order"
      })
    );
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.created",
        entityId: "incident_security_001",
        entityType: "enterprise_incident"
      })
    );
  });

  it("creates an incident without a launch work order when explicitly disabled", async () => {
    const harness = createHarness();

    const result = await harness.model.createEnterpriseIncidentInPostgres({
      audience: "digentra-classroom-api",
      config: { sessionTokenAudience: "digentra-classroom-api" },
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: () => harness.client,
      now,
      request: request(),
      requestBody: createInput({ createWorkOrder: false }),
      requestId: "req_incident_create",
      tenantExternalKey
    });

    expect(result.workOrder).toBeUndefined();
    expect(harness.client.queries.map((query) => query.text)).not.toContain(
      launchWorkOrderOrganizationUnitsSql
    );
    expect(harness.dependencies.workerLaunchWorkOrderRecordWrite).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).not.toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.work_order.created"
      })
    );
  });

  it("updates an incident and completes the linked launch work order when resolved", async () => {
    const harness = createHarness();

    const result = await harness.model.updateEnterpriseIncidentInPostgres({
      audience: "digentra-classroom-api",
      config: { sessionTokenAudience: "digentra-classroom-api" },
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: () => harness.client,
      incidentId: "incident_security_001",
      now,
      request: request("/api/enterprise/incidents/incident_security_001"),
      requestBody: updateInput(),
      requestId: "req_incident_update",
      tenantExternalKey
    });

    expect(result.incident.status).toBe("resolved");
    expect(result.workOrder).toEqual(
      expect.objectContaining({
        completedAt: nowIso,
        status: "completed",
        updatedAt: nowIso
      })
    );
    expect(harness.client.queries.map((query) => query.text)).toContain(incidentForUpdateSql);
    expect(harness.client.queries.map((query) => query.text)).toContain(launchWorkOrderForUpdateSql);
    expect(harness.dependencies.assertOperationalRecordPayloadDigest).toHaveBeenCalledWith(
      expect.objectContaining({
        external_key: "incident_security_001"
      })
    );
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.runbook_step.updated",
        entityId: "incident_security_001"
      })
    );
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.updated",
        entityId: "incident_security_001"
      })
    );
  });

  it("does not complete a launch work order when the incident update is not resolved", async () => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.applyWorkerEnterpriseIncidentUpdate).mockReturnValueOnce({
      incident: incident({
        status: "mitigating",
        updatedAt: nowIso,
        workOrderId: "launch_work_order_incident_001"
      }),
      ownerChanged: false,
      runbookStepUpdated: false
    });

    const result = await harness.model.updateEnterpriseIncidentInPostgres({
      audience: "digentra-classroom-api",
      config: { sessionTokenAudience: "digentra-classroom-api" },
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: () => harness.client,
      incidentId: "incident_security_001",
      now,
      request: request("/api/enterprise/incidents/incident_security_001"),
      requestBody: updateInput({ status: "mitigating" }),
      requestId: "req_incident_update",
      tenantExternalKey
    });

    expect(result.workOrder).toBeUndefined();
    expect(harness.client.queries.map((query) => query.text)).not.toContain(launchWorkOrderForUpdateSql);
    expect(harness.dependencies.workerLaunchWorkOrderRecordWrite).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).not.toHaveBeenCalledWith(
      expect.objectContaining({
        action: "incident.runbook_step.updated"
      })
    );
  });

  it("fails closed when an incident update target is missing", async () => {
    const client = createFakeClient({ incidentRow: null });
    const harness = createHarness({ client });

    await expect(
      harness.model.updateEnterpriseIncidentInPostgres({
        audience: "digentra-classroom-api",
        config: { sessionTokenAudience: "digentra-classroom-api" },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => harness.client,
        incidentId: "incident_missing",
        now,
        request: request("/api/enterprise/incidents/incident_missing"),
        requestBody: updateInput(),
        requestId: "req_incident_update",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "enterprise_incident_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("fails closed when an incident update crosses tenant or object scope", async () => {
    const client = createFakeClient({
      incidentRow: incidentRow(incident({ tenantId: "tenant_southview" }))
    });
    const harness = createHarness({ client });

    await expect(
      harness.model.updateEnterpriseIncidentInPostgres({
        audience: "digentra-classroom-api",
        config: { sessionTokenAudience: "digentra-classroom-api" },
        connectionString: "postgres://hyperdrive.internal/digentra_classroom",
        createPostgresClient: () => harness.client,
        incidentId: "incident_security_001",
        now,
        request: request("/api/enterprise/incidents/incident_security_001"),
        requestBody: updateInput(),
        requestId: "req_incident_update",
        tenantExternalKey
      })
    ).rejects.toMatchObject({
      code: "enterprise_incident_scope_denied",
      status: 403
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
  });
});
