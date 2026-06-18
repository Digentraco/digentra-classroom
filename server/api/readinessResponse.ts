export interface ReadinessCheck {
  details?: unknown;
  name: string;
  required: boolean;
  status: "fail" | "pass" | "skip";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value.filter((item): item is string => typeof item === "string");
}

function statementTimeoutConfigured(value: unknown): boolean | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  return !["0", "0ms", "0s"].includes(value.trim().toLowerCase());
}

function sanitizePool(pool: unknown) {
  if (!isRecord(pool)) {
    return undefined;
  }

  return {
    configured: Boolean(pool.configured),
    initialized: Boolean(pool.initialized),
    status: typeof pool.status === "string" ? pool.status : "unknown"
  };
}

function sanitizeDatabaseEvidence(evidence: unknown) {
  if (!isRecord(evidence)) {
    return undefined;
  }

  const migrations = isRecord(evidence.migrations) ? evidence.migrations : undefined;
  const rls = isRecord(evidence.rls) ? evidence.rls : undefined;
  const runtime = isRecord(evidence.runtime) ? evidence.runtime : undefined;
  const missingRlsTables = stringArray(rls?.missingRlsTables) ?? [];
  const missingForceRlsTables = stringArray(rls?.missingForceRlsTables) ?? [];
  const missingPolicyTables = stringArray(rls?.missingPolicyTables) ?? [];

  return {
    migrations: migrations
      ? {
          appliedCount: numberValue(migrations.appliedCount),
          dirtyCount: numberValue(migrations.dirtyCount),
          expectedCount: numberValue(migrations.expectedCount),
          pendingCount: numberValue(migrations.pendingCount)
        }
      : undefined,
    rls: rls
      ? {
          forceRlsTableCount: numberValue(rls.forceRlsTables),
          missingForceRlsTableCount: missingForceRlsTables.length,
          missingPolicyTableCount: missingPolicyTables.length,
          missingRlsTableCount: missingRlsTables.length,
          policyTables: numberValue(rls.policyTables),
          rlsEnabledTables: numberValue(rls.rlsEnabledTables),
          tenantScopedTables: numberValue(rls.tenantScopedTables)
        }
      : undefined,
    runtime: runtime
      ? {
          statementTimeoutConfigured: statementTimeoutConfigured(runtime.statementTimeout)
        }
      : undefined
  };
}

function sanitizeDatabaseDetails(details: unknown) {
  if (!isRecord(details)) {
    return details;
  }

  return {
    evidence: sanitizeDatabaseEvidence(details.evidence),
    failureCount: stringArray(details.failures)?.length ?? 0,
    failures: stringArray(details.failures),
    latencyMs: numberValue(details.latencyMs),
    message:
      typeof details.message === "string"
        ? "Database readiness details are redacted in production."
        : undefined,
    pool: sanitizePool(details.pool)
  };
}

export function sanitizeReadinessCheckForResponse(
  check: ReadinessCheck,
  isProduction: boolean
): ReadinessCheck {
  if (!isProduction || check.name !== "database") {
    return check;
  }

  return {
    ...check,
    details: sanitizeDatabaseDetails(check.details)
  };
}

export function sanitizeReadinessChecksForResponse(
  checks: ReadinessCheck[],
  isProduction: boolean
): ReadinessCheck[] {
  return checks.map((check) => sanitizeReadinessCheckForResponse(check, isProduction));
}
