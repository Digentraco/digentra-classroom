import { describe, expect, it, vi } from "vitest";
import {
  createOperationalSummaryReadModel,
  type OperationalSummaryReadModelDependencies
} from "./operationalSummaryReadModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T12:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/service-health", {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function queryKind(text: string): string {
  if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
    return text;
  }

  if (text === "SELECT set_config('app.tenant_id', $1, true)") {
    return "set_config";
  }

  if (text.includes("service_health_check")) {
    return "service_health";
  }

  if (text.includes("record_type = ANY")) {
    return "continuity";
  }

  if (text.includes("support_case")) {
    return "support_sla";
  }

  if (text.includes("accessibility_artifact")) {
    return "accessibility";
  }

  if (text.includes("legal_document")) {
    return "legal_privacy";
  }

  return "unknown";
}

type FakeClientOptions = {
  accessibilityRows?: PostgresQueryResult["rows"];
  continuityRows?: PostgresQueryResult["rows"];
  failOnKind?: string;
  legalRows?: PostgresQueryResult["rows"];
  serviceRows?: PostgresQueryResult["rows"];
  supportRows?: PostgresQueryResult["rows"];
};

function createFakeClient(events: string[], options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  const client: PostgresClientLike & { queries: QueryCall[] } = {
    queries,
    async connect() {
      events.push("connect");
    },
    async end() {
      events.push("end");
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const kind = queryKind(text);
      events.push(`query:${kind}`);
      queries.push({ text, values });

      if (kind === options.failOnKind) {
        throw new Error(`simulated failure for ${connectionString}`);
      }

      if (kind === "BEGIN" || kind === "COMMIT" || kind === "ROLLBACK" || kind === "set_config") {
        return { rows: [] };
      }

      if (kind === "service_health") {
        return { rows: options.serviceRows ?? [] };
      }

      if (kind === "continuity") {
        return { rows: options.continuityRows ?? [] };
      }

      if (kind === "support_sla") {
        return { rows: options.supportRows ?? [] };
      }

      if (kind === "accessibility") {
        return { rows: options.accessibilityRows ?? [] };
      }

      if (kind === "legal_privacy") {
        return { rows: options.legalRows ?? [] };
      }

      return { rows: [] };
    }
  };

  return client;
}

function createModel(options: FakeClientOptions = {}) {
  const events: string[] = [];
  const client = createFakeClient(events, options);
  const dependencies: OperationalSummaryReadModelDependencies<TestConfig> = {
    authorizeWorkerSessionForRoute: vi.fn(async () => {
      events.push("authorize:enterprise.read");
      return {};
    }),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid)
  };

  const model = createOperationalSummaryReadModel(dependencies);
  const input = {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString,
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    tenantExternalKey
  };

  return { client, dependencies, events, input, model };
}

describe("operationalSummaryReadModel", () => {
  it("reads service health with tenant RLS before authorization and projection", async () => {
    const { client, dependencies, events, input, model } = createModel({
      serviceRows: [
        {
          external_key: "svc_api",
          payload: {
            category: "core_api",
            latencyMs: 640,
            name: "API",
            status: "degraded",
            tenantId: tenantExternalKey,
            uptimePercent: 98.123
          },
          status: "degraded",
          title: "API",
          updated_at: "2026-07-09T11:00:00.000Z"
        }
      ]
    });

    const summary = await model.readServiceHealthSummaryFromPostgres(input);

    expect(events.slice(0, 5)).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:enterprise.read",
      "query:service_health"
    ]);
    expect(client.queries[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [tenantUuid]
    });
    expect(dependencies.requiredSessionProof).toHaveBeenCalledWith(input.request);
    expect(dependencies.tenantExternalKeyToUuid).toHaveBeenCalledWith(
      "enterprise_tenant",
      tenantExternalKey
    );
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "enterprise.read",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(summary).toMatchObject({
      degraded: 1,
      servicesTotal: 1,
      status: "degraded",
      tenantId: tenantExternalKey
    });
    expect(summary.checks[0]).toMatchObject({
      id: "svc_api",
      latencyMs: 640,
      name: "API",
      status: "degraded",
      tenantId: tenantExternalKey
    });
  });

  it("reads continuity backups and restore drills with bounded record types", async () => {
    const { client, input, model } = createModel({
      continuityRows: [
        {
          external_key: "backup_1",
          payload: {
            completedAt: "2026-07-09T10:00:00.000Z",
            encrypted: true,
            recordCount: 125,
            retentionUntil: "2026-10-09T10:00:00.000Z",
            rpoMinutes: 30,
            status: "completed",
            tenantId: tenantExternalKey
          },
          record_type: "continuity_backup",
          status: "completed",
          title: "Daily backup",
          updated_at: "2026-07-09T10:00:00.000Z"
        },
        {
          external_key: "restore_1",
          payload: {
            backupRunId: "backup_1",
            recoveredRecords: 125,
            rtoMinutes: 45,
            status: "passed",
            tenantId: tenantExternalKey,
            testedAt: "2026-07-09T11:00:00.000Z"
          },
          record_type: "restore_drill",
          status: "passed",
          title: "Restore drill",
          updated_at: "2026-07-09T11:00:00.000Z"
        }
      ]
    });

    const summary = await model.readContinuitySummaryFromPostgres(input);

    expect(client.queries.find((call) => queryKind(call.text) === "continuity")?.values).toEqual([
      tenantUuid,
      ["continuity_backup", "restore_drill"]
    ]);
    expect(summary).toMatchObject({
      backupRuns: 1,
      completedBackups: 1,
      restoreDrills: expect.arrayContaining([
        expect.objectContaining({
          backupRunId: "backup_1",
          status: "passed",
          tenantId: tenantExternalKey
        })
      ]),
      status: "ready",
      tenantId: tenantExternalKey
    });
  });

  it("projects support, accessibility, and legal summaries with tenant authority", async () => {
    const { input, model } = createModel({
      accessibilityRows: [{
        external_key: "a11y_ui",
        payload: {
          category: "wcag_ui",
          reviewedAt: "2026-07-08T12:00:00.000Z",
          status: "ready",
          tenantId: tenantExternalKey,
          title: "WCAG UI"
        },
        status: "ready",
        title: "WCAG UI",
        updated_at: "2026-07-08T12:00:00.000Z"
      }],
      legalRows: [{
        external_key: "dpa_2026",
        payload: {
          acceptedAt: "2026-07-08T12:00:00.000Z",
          category: "dpa",
          status: "accepted",
          tenantId: tenantExternalKey,
          title: "DPA",
          version: "2026.1"
        },
        status: "accepted",
        title: "DPA",
        updated_at: "2026-07-08T12:00:00.000Z"
      }],
      supportRows: [{
        external_key: "case_1",
        payload: {
          category: "technical",
          createdAt: "2026-07-09T10:00:00.000Z",
          firstResponseDueAt: "2026-07-10T10:00:00.000Z",
          priority: "p3",
          requesterName: "Ada",
          resolutionDueAt: "2026-07-12T10:00:00.000Z",
          status: "open",
          tenantId: tenantExternalKey,
          title: "Login support"
        },
        status: "open",
        title: "Login support",
        updated_at: "2026-07-09T10:00:00.000Z"
      }]
    });

    await expect(model.readSupportSlaSummaryFromPostgres(input)).resolves.toMatchObject({
      active: 1,
      tenantId: tenantExternalKey
    });
    await expect(model.readAccessibilitySummaryFromPostgres(input)).resolves.toMatchObject({
      artifactsTotal: 1,
      tenantId: tenantExternalKey
    });
    await expect(model.readLegalPrivacySummaryFromPostgres(input)).resolves.toMatchObject({
      documentsTotal: 1,
      tenantId: tenantExternalKey
    });
  });

  it("fails closed when an operational record payload belongs to another tenant", async () => {
    const { input, model } = createModel({
      accessibilityRows: [{
        external_key: "a11y_ui",
        payload: {
          status: "ready",
          tenantId: "tenant_other"
        },
        status: "ready",
        title: "WCAG UI",
        updated_at: "2026-07-08T12:00:00.000Z"
      }]
    });

    await expect(model.readAccessibilitySummaryFromPostgres(input)).rejects.toThrow(
      "invalid_accessibility_artifact_tenant"
    );
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({ failOnKind: "service_health" });

    await expect(model.readServiceHealthSummaryFromPostgres(input)).rejects.toThrow(
      "simulated failure"
    );

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
