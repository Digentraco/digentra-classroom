import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseServiceHealthCheck,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseServiceHealthSummary,
  normalizeEnterpriseServiceHealthChecks,
  serviceHealthPriority,
  upsertEnterpriseStorageServiceHealthCheck
} from "./enterpriseServiceHealth";

const now = new Date("2026-06-14T12:00:00.000Z");

function check(overrides: Partial<EnterpriseServiceHealthCheck>): EnterpriseServiceHealthCheck {
  return {
    category: "core_api",
    checkedAt: "2026-06-14T10:00:00.000Z",
    evidence: [],
    id: "service_check",
    latencyMs: 100,
    name: "Service",
    ownerRole: "owner",
    status: "operational",
    tenantId: "tenant_unit",
    uptimePercent: 99.9,
    ...overrides
  };
}

function snapshot(checks: EnterpriseServiceHealthCheck[]): EnterpriseSnapshot {
  return {
    serviceHealthChecks: checks,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise service health", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes service health metrics into bounded enterprise evidence", () => {
    const [normalized] = normalizeEnterpriseServiceHealthChecks(
      [
        {
          ...check({
            action: undefined,
            checkedAt: "",
            evidence: undefined as unknown as string[],
            latencyMs: 123.6,
            status: "down",
            tenantId: undefined as unknown as string,
            uptimePercent: 101
          })
        }
      ],
      "tenant_normalized"
    );

    expect(normalized).toMatchObject({
      action: "Open an incident and route ownership to operations.",
      checkedAt: now.toISOString(),
      evidence: [],
      latencyMs: 124,
      tenantId: "tenant_normalized",
      uptimePercent: 100
    });
  });

  it("prioritizes worse service health states first", () => {
    expect(serviceHealthPriority("down")).toBeGreaterThan(serviceHealthPriority("degraded"));
    expect(serviceHealthPriority("degraded")).toBeGreaterThan(serviceHealthPriority("maintenance"));
    expect(serviceHealthPriority("maintenance")).toBeGreaterThan(serviceHealthPriority("operational"));
  });

  it("summarizes service status, uptime, latency, and remediation actions", () => {
    const summary = buildEnterpriseServiceHealthSummary(
      snapshot([
        check({ id: "api", latencyMs: 80, name: "API", status: "operational", uptimePercent: 99.9 }),
        check({ id: "lms", latencyMs: 220, name: "LMS Sync", status: "degraded", uptimePercent: 98.5 }),
        check({ id: "pdf", latencyMs: 400, name: "PDF Export", status: "down", uptimePercent: 96.1 }),
        check({ id: "queue", latencyMs: 120, name: "Queue", status: "maintenance", uptimePercent: 99.1 })
      ])
    );

    expect(summary).toMatchObject({
      averageUptimePercent: 98.4,
      degraded: 1,
      down: 1,
      maintenance: 1,
      operational: 1,
      p95LatencyMs: 400,
      servicesTotal: 4,
      status: "down",
      tenantId: "tenant_unit"
    });
    expect(summary.checks.map((item) => item.id)).toEqual(["pdf", "lms", "queue", "api"]);
    expect(summary.recommendedActions).toEqual([
      "Open an incident and route ownership to operations.",
      "Monitor service health and attach remediation evidence if degradation persists.",
      "Review Queue health evidence."
    ]);
  });

  it("upserts runtime storage evidence into the local storage service check", () => {
    const [storageCheck] = upsertEnterpriseStorageServiceHealthCheck(
      [
        check({
          evidence: ["Old static storage evidence."],
          id: "svc_storage",
          name: "Local Storage Ledger"
        })
      ],
      {
        inspection: {
          backupExists: true,
          backupWriteId: "write_100_aaaa",
          current: true,
          format: "partitioned_v2",
          releaseCount: 3,
          releaseDir: "/tmp/state.parts/releases",
          stateFilePath: "/tmp/state.json",
          writeId: "write_100_aaaa"
        },
        tenantId: "tenant_unit"
      }
    );

    expect(storageCheck).toMatchObject({
      action: undefined,
      category: "storage",
      id: "svc_storage",
      status: "operational"
    });
    expect(storageCheck?.evidence).toEqual([
      "State storage format: partitioned_v2.",
      "Active state write release: write_100_aaaa.",
      "Retained state release folders: 3.",
      "State manifest backup available for write_100_aaaa."
    ]);
  });
});
