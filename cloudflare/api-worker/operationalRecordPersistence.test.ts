import { describe, expect, it, vi } from "vitest";
import { operationalRecordPayloadDigest } from "./cryptoPrimitives";
import {
  assertOperationalRecordPayloadDigest,
  operationalRecordPayloadIntegrityVersion,
  upsertWorkerOperationalRecord,
  workerOperationalRecordUpsertSql,
  type WorkerOperationalRecordWrite
} from "./operationalRecordPersistence";
import { WorkerAuthorizationError } from "./workerErrors";

function client() {
  return {
    connect: vi.fn(async () => undefined),
    end: vi.fn(async () => undefined),
    query: vi.fn(async (_text: string, _values?: readonly unknown[]) => ({ rows: [] }))
  };
}

function record(overrides: Partial<WorkerOperationalRecordWrite> = {}): WorkerOperationalRecordWrite {
  return {
    externalKey: "record_001",
    orderIndex: 7,
    payload: { safe: true },
    recordType: "governance_evidence",
    ...overrides
  };
}

describe("operationalRecordPersistence", () => {
  it("accepts only the authoritative payload digest and integrity version", async () => {
    const payload = { nested: { b: 2, a: 1 } };

    await expect(assertOperationalRecordPayloadDigest({
      external_key: "record_001",
      payload,
      payload_integrity_version: operationalRecordPayloadIntegrityVersion,
      payload_sha256: await operationalRecordPayloadDigest(payload),
      record_type: "governance_evidence"
    })).resolves.toBeUndefined();
  });

  it("fails closed for unsupported, missing, and mismatched digests", async () => {
    const base = {
      external_key: "record_001",
      payload: { safe: true },
      payload_integrity_version: operationalRecordPayloadIntegrityVersion,
      payload_sha256: await operationalRecordPayloadDigest({ safe: true }),
      record_type: "governance_evidence"
    };

    await expect(assertOperationalRecordPayloadDigest({
      ...base,
      payload_integrity_version: "legacy-v0"
    })).rejects.toThrow("unsupported_operational_record_payload_integrity_version");
    await expect(assertOperationalRecordPayloadDigest({
      ...base,
      payload_sha256: null
    })).rejects.toThrow("missing_operational_record_payload_digest");
    await expect(assertOperationalRecordPayloadDigest({
      ...base,
      payload_sha256: "0".repeat(64)
    })).rejects.toThrow("operational_record_payload_digest_mismatch");
  });

  it("binds the exact full operational record contract and authoritative digest", async () => {
    const database = client();
    const payload = { controls: ["rls", "audit"], safe: true };
    const inputRecord = record({
      completedAt: "2026-07-11T11:00:00.000Z",
      dueAt: "2026-07-12T11:00:00.000Z",
      externalKey: "record_full",
      occurredAt: "2026-07-11T10:30:00.000Z",
      payload,
      recordType: "security_evidence",
      relatedEntityId: "assignment_001",
      relatedEntityType: "assignment",
      severity: "critical",
      startedAt: "2026-07-11T10:00:00.000Z",
      status: "passed",
      title: "Security evidence"
    });

    await upsertWorkerOperationalRecord({
      client: database,
      organizationUnitUuid: "unit-uuid",
      record: inputRecord,
      tenantUuid: "tenant-uuid"
    });

    expect(database.query).toHaveBeenCalledTimes(1);
    expect(database.query).toHaveBeenCalledWith(workerOperationalRecordUpsertSql, [
      "ed082678-5856-53a5-8d9e-d57a3eb0e613",
      "tenant-uuid",
      "record_full",
      "security_evidence",
      "passed",
      "Security evidence",
      "critical",
      "unit-uuid",
      "assignment",
      "assignment_001",
      7,
      "2026-07-12T11:00:00.000Z",
      "2026-07-11T10:00:00.000Z",
      "2026-07-11T11:00:00.000Z",
      "2026-07-11T10:30:00.000Z",
      payload,
      "7b5d631f9f570f827148b9ca68e0a85e8fb58a9f17a9ddb48a3ac57b771fa43b",
      operationalRecordPayloadIntegrityVersion
    ]);
  });

  it("preserves exact null and title defaults without mutating the record", async () => {
    const database = client();
    const inputRecord = record({ externalKey: "record_defaults" });
    const before = structuredClone(inputRecord);

    await upsertWorkerOperationalRecord({
      client: database,
      record: inputRecord,
      tenantUuid: "tenant-uuid"
    });

    expect(database.query.mock.calls[0]?.[1]).toEqual([
      "2820fc43-13a8-563b-b469-06101530b0d9",
      "tenant-uuid",
      "record_defaults",
      "governance_evidence",
      null,
      "record_defaults",
      null,
      null,
      null,
      null,
      7,
      null,
      null,
      null,
      null,
      { safe: true },
      "13f513fe32a8991557ebf28941b75597641e94717c08569b7723d998c7428423",
      operationalRecordPayloadIntegrityVersion
    ]);
    expect(inputRecord).toEqual(before);
  });

  it("rejects nested secret fields before any PostgreSQL query", async () => {
    const database = client();

    await expect(upsertWorkerOperationalRecord({
      client: database,
      record: record({ payload: { nested: { api_key: "raw-secret" } } }),
      tenantUuid: "tenant-uuid"
    })).rejects.toMatchObject({
      code: "invalid_operational_record_payload",
      status: 400
    });
    expect(database.query).not.toHaveBeenCalled();
  });

  it("permits only the boolean IdP secret-configured flag", async () => {
    const database = client();

    await expect(upsertWorkerOperationalRecord({
      client: database,
      record: record({
        payload: { webhookSecretConfigured: true },
        recordType: "idp_directory_sync_job"
      }),
      tenantUuid: "tenant-uuid"
    })).resolves.toBeUndefined();
    expect(database.query).toHaveBeenCalledTimes(1);
    expect(database.query.mock.calls[0]?.[1]?.[15]).toEqual({
      webhookSecretConfigured: true
    });

    for (const payload of [
      { webhookSecretConfigured: "true" },
      { webhookSecretConfigured: true, webhookSecret: "raw-secret" }
    ]) {
      const rejectedClient = client();
      const rejection = upsertWorkerOperationalRecord({
        client: rejectedClient,
        record: record({ payload, recordType: "idp_directory_sync_job" }),
        tenantUuid: "tenant-uuid"
      });

      await expect(rejection).rejects.toBeInstanceOf(WorkerAuthorizationError);
      await expect(rejection).rejects.toMatchObject({
        code: "invalid_operational_record_payload",
        status: 400
      });
      expect(rejectedClient.query).not.toHaveBeenCalled();
    }
  });

  it("rejects the IdP-only boolean secret flag for every other record type", async () => {
    const database = client();

    await expect(upsertWorkerOperationalRecord({
      client: database,
      record: record({ payload: { webhookSecretConfigured: true } }),
      tenantUuid: "tenant-uuid"
    })).rejects.toMatchObject({
      code: "invalid_operational_record_payload",
      status: 400
    });
    expect(database.query).not.toHaveBeenCalled();
  });

  it("propagates digest failures before any PostgreSQL query", async () => {
    const database = client();

    await expect(upsertWorkerOperationalRecord({
      client: database,
      record: record({ payload: { unsafeBigInt: 1n } }),
      tenantUuid: "tenant-uuid"
    })).rejects.toThrow();
    expect(database.query).not.toHaveBeenCalled();
  });

  it("propagates PostgreSQL persistence failures without a fallback write", async () => {
    const database = client();
    database.query.mockRejectedValueOnce(new Error("query_failed"));

    await expect(upsertWorkerOperationalRecord({
      client: database,
      record: record(),
      tenantUuid: "tenant-uuid"
    })).rejects.toThrow("query_failed");
    expect(database.query).toHaveBeenCalledTimes(1);
  });
});
