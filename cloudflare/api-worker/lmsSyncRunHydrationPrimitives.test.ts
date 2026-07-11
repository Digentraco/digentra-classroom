import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildLmsSyncQueueSummary,
  lmsSyncRunFromRow,
  lmsSyncRunOperationalRowFromQueryRow,
  lmsSyncRunRowFromQueryRow,
  lmsSyncRunStatuses
} from "./lmsSyncRunHydrationPrimitives";
import type { LmsSyncRun } from "./lmsSyncWriteModel";

afterEach(() => {
  vi.useRealTimers();
});

describe("lmsSyncRunHydrationPrimitives", () => {
  it("normalizes query rows without mutating the source", () => {
    const source = {
      external_key: "  lms_run_001  ",
      payload: { id: "lms_run_001" },
      status: "  failed  ",
      title: "  Algebra review  ",
      updated_at: new Date("2026-07-11T08:00:00.000Z")
    };
    const before = structuredClone(source);

    expect(lmsSyncRunRowFromQueryRow(source)).toEqual({
      external_key: "lms_run_001",
      payload: { id: "lms_run_001" },
      status: "failed",
      title: "Algebra review",
      updated_at: new Date("2026-07-11T08:00:00.000Z")
    });
    expect(source).toEqual(before);
    expect(lmsSyncRunRowFromQueryRow({ payload: null })).toEqual({
      external_key: "unknown_lms_sync_run",
      payload: null,
      status: null,
      title: null,
      updated_at: null
    });
  });

  it("adds normalized digest metadata to the canonical query-row projection", () => {
    const source = {
      external_key: "lms_run_002",
      payload: { id: "lms_run_002" },
      payload_integrity_version: "  canonical-json-sha256-v1  ",
      payload_sha256: "  digest  ",
      record_type: "  lms_sync_run  ",
      status: "failed",
      title: "Retry",
      updated_at: "2026-07-11T09:00:00.000Z"
    };

    expect(lmsSyncRunOperationalRowFromQueryRow(source)).toEqual({
      external_key: "lms_run_002",
      payload: { id: "lms_run_002" },
      payload_integrity_version: "canonical-json-sha256-v1",
      payload_sha256: "digest",
      record_type: "lms_sync_run",
      status: "failed",
      title: "Retry",
      updated_at: "2026-07-11T09:00:00.000Z"
    });
    expect(lmsSyncRunOperationalRowFromQueryRow({
      external_key: "lms_run_003",
      payload: {},
      payload_integrity_version: "   ",
      payload_sha256: 42,
      record_type: null
    })).toMatchObject({
      payload_integrity_version: null,
      payload_sha256: null,
      record_type: null
    });
  });

  it("hydrates every supported LMS sync-run field while keeping tenant authority external", () => {
    const payload = {
      assignmentId: "assignment_001",
      assignmentTitle: "  Fractions  ",
      attempt: 2,
      classroomId: "classroom_001",
      classroomName: "  Grade 5  ",
      completedAt: "2026-07-11T10:00:00Z",
      errorMessage: "  provider timeout  ",
      externalUrl: "  https://classroom.example/assignment  ",
      id: "run_payload_001",
      integrationId: "integration_001",
      integrationName: "  Canvas  ",
      maxAttempts: 4,
      nextRetryAt: "2026-07-11T10:10:00Z",
      queuedAt: "2026-07-11T09:55:00Z",
      startedAt: "2026-07-11T09:56:00Z",
      status: "retrying",
      tenantId: "attacker_tenant",
      triggeredById: "teacher_001",
      triggeredByName: "  Ada Teacher  "
    };

    expect(lmsSyncRunFromRow({
      external_key: "row_run_001",
      payload,
      status: "failed",
      title: "Row title",
      updated_at: "2026-07-11T09:54:00Z"
    }, "tenant_authoritative")).toEqual({
      assignmentId: "assignment_001",
      assignmentTitle: "Fractions",
      attempt: 2,
      classroomId: "classroom_001",
      classroomName: "Grade 5",
      completedAt: "2026-07-11T10:00:00.000Z",
      errorMessage: "provider timeout",
      externalUrl: "https://classroom.example/assignment",
      id: "run_payload_001",
      integrationId: "integration_001",
      integrationName: "Canvas",
      maxAttempts: 4,
      nextRetryAt: "2026-07-11T10:10:00.000Z",
      queuedAt: "2026-07-11T09:55:00.000Z",
      startedAt: "2026-07-11T09:56:00.000Z",
      status: "retrying",
      tenantId: "tenant_authoritative",
      triggeredById: "teacher_001",
      triggeredByName: "Ada Teacher"
    });
  });

  it("preserves exact fallback and positive-integer behavior", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-11T12:00:00.000Z"));

    expect(lmsSyncRunFromRow({
      external_key: "row_run_002",
      payload: {
        assignmentTitle: "",
        attempt: -4,
        maxAttempts: Number.NaN,
        status: "unsupported",
        queuedAt: "not-a-date"
      },
      status: "synced",
      title: "  Row fallback title  ",
      updated_at: "2026-07-11T11:00:00Z"
    }, "tenant_001")).toEqual({
      assignmentId: "unknown_assignment",
      assignmentTitle: "  Row fallback title  ",
      attempt: 1,
      classroomId: undefined,
      classroomName: undefined,
      completedAt: undefined,
      errorMessage: undefined,
      externalUrl: undefined,
      id: "row_run_002",
      integrationId: "unknown_integration",
      integrationName: "Google Classroom",
      maxAttempts: 3,
      nextRetryAt: undefined,
      queuedAt: "2026-07-11T11:00:00.000Z",
      startedAt: undefined,
      status: "queued",
      tenantId: "tenant_001",
      triggeredById: undefined,
      triggeredByName: undefined
    });

    expect(lmsSyncRunFromRow({
      external_key: "row_run_fallback",
      payload: { status: "" },
      status: "retrying",
      title: null,
      updated_at: "2026-07-11T11:30:00Z"
    }, "tenant_001")).toMatchObject({
      queuedAt: "2026-07-11T11:30:00.000Z",
      status: "retrying"
    });

    expect(lmsSyncRunFromRow({
      external_key: "row_run_003",
      payload: [],
      status: null,
      title: null,
      updated_at: null
    }, "tenant_001")).toMatchObject({
      attempt: 1,
      assignmentTitle: "Assignment",
      maxAttempts: 3,
      queuedAt: "2026-07-11T12:00:00.000Z",
      status: "queued"
    });
  });

  it("exposes the exact status vocabulary", () => {
    expect([...lmsSyncRunStatuses]).toEqual(["queued", "synced", "failed", "retrying"]);
  });

  it("sorts queue runs deterministically and calculates every status count without mutation", () => {
    const runs: LmsSyncRun[] = [
      {
        assignmentId: "assignment_a",
        assignmentTitle: "A",
        attempt: 1,
        id: "run_b",
        integrationId: "integration_001",
        integrationName: "Canvas",
        maxAttempts: 3,
        queuedAt: "2026-07-11T08:00:00.000Z",
        status: "failed",
        tenantId: "tenant_001"
      },
      {
        assignmentId: "assignment_b",
        assignmentTitle: "B",
        attempt: 3,
        completedAt: "2026-07-11T10:00:00.000Z",
        id: "run_c",
        integrationId: "integration_001",
        integrationName: "Canvas",
        maxAttempts: 3,
        queuedAt: "2026-07-11T07:00:00.000Z",
        status: "failed",
        tenantId: "payload_tenant"
      },
      {
        assignmentId: "assignment_c",
        assignmentTitle: "C",
        attempt: 1,
        id: "run_a",
        integrationId: "integration_001",
        integrationName: "Canvas",
        maxAttempts: 3,
        queuedAt: "2026-07-11T08:00:00.000Z",
        status: "retrying",
        tenantId: "tenant_001"
      },
      {
        assignmentId: "assignment_d",
        assignmentTitle: "D",
        attempt: 1,
        id: "run_d",
        integrationId: "integration_001",
        integrationName: "Canvas",
        maxAttempts: 3,
        queuedAt: "2026-07-11T06:00:00.000Z",
        status: "synced",
        tenantId: "tenant_001"
      },
      {
        assignmentId: "assignment_e",
        assignmentTitle: "E",
        attempt: 1,
        id: "run_e",
        integrationId: "integration_001",
        integrationName: "Canvas",
        maxAttempts: 3,
        queuedAt: "2026-07-11T05:00:00.000Z",
        status: "queued",
        tenantId: "tenant_001"
      }
    ];
    const before = structuredClone(runs);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-11T12:00:00.000Z"));

    expect(buildLmsSyncQueueSummary(runs, "tenant_authoritative")).toEqual({
      failed: 2,
      generatedAt: "2026-07-11T12:00:00.000Z",
      queued: 1,
      retryable: 1,
      retrying: 1,
      runs: [runs[1], runs[2], runs[0], runs[3], runs[4]],
      synced: 1,
      tenantId: "tenant_authoritative"
    });
    expect(runs).toEqual(before);
  });

  it("returns an authoritative empty queue summary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-11T12:30:00.000Z"));

    expect(buildLmsSyncQueueSummary([], "tenant_001")).toEqual({
      failed: 0,
      generatedAt: "2026-07-11T12:30:00.000Z",
      queued: 0,
      retryable: 0,
      retrying: 0,
      runs: [],
      synced: 0,
      tenantId: "tenant_001"
    });
  });
});
