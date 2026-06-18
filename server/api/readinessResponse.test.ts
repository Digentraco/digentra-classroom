import { describe, expect, it } from "vitest";
import {
  sanitizeReadinessCheckForResponse,
  sanitizeReadinessChecksForResponse,
  type ReadinessCheck
} from "./readinessResponse";

function databaseCheck(): ReadinessCheck {
  return {
    details: {
      evidence: {
        migrations: {
          appliedCount: 17,
          dirtyCount: 1,
          expectedCount: 18,
          latestAppliedAt: "2026-06-18T00:00:00.000Z",
          pendingCount: 1
        },
        rls: {
          forceRlsTables: 22,
          missingForceRlsTables: ["enterprise_audit_log"],
          missingPolicyTables: ["enterprise_assignments"],
          missingRlsTables: ["enterprise_users"],
          policyTables: 23,
          rlsEnabledTables: 23,
          tenantScopedTables: 24
        },
        runtime: {
          applicationName: "digentra-prod-api",
          databaseName: "digentra_classroom_prod",
          statementTimeout: "0",
          userName: "digentra_app"
        }
      },
      failures: [
        "pending-applied-migrations",
        "dirty-migration-history",
        "tenant-table-rls-disabled",
        "tenant-table-force-rls-missing",
        "tenant-table-policy-missing"
      ],
      latencyMs: 12,
      message: "relation enterprise_schema_migrations does not exist",
      pool: {
        configured: true,
        idleCount: 1,
        initialized: true,
        status: "healthy",
        totalCount: 2,
        waitingCount: 0
      }
    },
    name: "database",
    required: true,
    status: "fail"
  };
}

describe("readiness response sanitization", () => {
  it("redacts database internals from production readiness responses while preserving posture evidence", () => {
    const sanitized = sanitizeReadinessCheckForResponse(databaseCheck(), true);
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain("enterprise_assignments");
    expect(serialized).not.toContain("enterprise_audit_log");
    expect(serialized).not.toContain("enterprise_users");
    expect(serialized).not.toContain("digentra_classroom_prod");
    expect(serialized).not.toContain("digentra_app");
    expect(serialized).not.toContain("enterprise_schema_migrations");
    expect(sanitized).toMatchObject({
      details: {
        evidence: {
          migrations: {
            appliedCount: 17,
            dirtyCount: 1,
            expectedCount: 18,
            pendingCount: 1
          },
          rls: {
            missingPolicyTableCount: 1,
            missingForceRlsTableCount: 1,
            missingRlsTableCount: 1,
            forceRlsTableCount: 22,
            policyTables: 23,
            rlsEnabledTables: 23,
            tenantScopedTables: 24
          },
          runtime: {
            statementTimeoutConfigured: false
          }
        },
        failureCount: 5,
        failures: expect.arrayContaining(["dirty-migration-history"]),
        latencyMs: 12,
        message: "Database readiness details are redacted in production.",
        pool: {
          configured: true,
          initialized: true,
          status: "healthy"
        }
      },
      name: "database",
      status: "fail"
    });
  });

  it("preserves raw database details outside production for local diagnosis", () => {
    const raw = databaseCheck();

    expect(sanitizeReadinessCheckForResponse(raw, false)).toBe(raw);
  });

  it("only sanitizes database checks in a mixed readiness response", () => {
    const stateCheck: ReadinessCheck = {
      name: "enterprise-state",
      required: true,
      status: "pass"
    };
    const checks = sanitizeReadinessChecksForResponse([databaseCheck(), stateCheck], true);

    expect(checks[1]).toBe(stateCheck);
    expect(JSON.stringify(checks[0])).not.toContain("digentra-prod-api");
  });
});
