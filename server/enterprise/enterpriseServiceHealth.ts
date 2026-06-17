import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseServiceHealthCheck,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateStorageInspection } from "./enterpriseStatePersistence";

export interface EnterpriseStorageServiceHealthInput {
  errorMessage?: string;
  inspection?: EnterpriseStateStorageInspection;
  tenantId: string;
}

export const ENTERPRISE_STORAGE_SERVICE_CHECK_ID = "svc_storage";

export function normalizeEnterpriseServiceHealthChecks(
  checks: EnterpriseServiceHealthCheck[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseServiceHealthCheck[] {
  return (checks ?? enterpriseSnapshot.serviceHealthChecks ?? []).map((check) => ({
    ...check,
    tenantId: check.tenantId ?? tenantId,
    status: check.status ?? "operational",
    uptimePercent:
      typeof check.uptimePercent === "number" && Number.isFinite(check.uptimePercent)
        ? Math.max(0, Math.min(100, check.uptimePercent))
        : 99.9,
    latencyMs:
      typeof check.latencyMs === "number" && Number.isFinite(check.latencyMs)
        ? Math.max(0, Math.round(check.latencyMs))
        : 0,
    checkedAt: check.checkedAt || new Date().toISOString(),
    ownerRole: check.ownerRole ?? "owner",
    evidence: check.evidence ?? [],
    action:
      check.action ??
      (check.status === "down"
        ? "Open an incident and route ownership to operations."
        : check.status === "degraded"
          ? "Monitor service health and attach remediation evidence if degradation persists."
          : undefined)
  }));
}

export function serviceHealthPriority(status: EnterpriseServiceHealthCheck["status"]): number {
  if (status === "down") {
    return 4;
  }

  if (status === "degraded") {
    return 3;
  }

  if (status === "maintenance") {
    return 2;
  }

  return 1;
}

export function upsertEnterpriseStorageServiceHealthCheck(
  checks: EnterpriseServiceHealthCheck[],
  input: EnterpriseStorageServiceHealthInput
): EnterpriseServiceHealthCheck[] {
  const existingCheck = checks.find((check) => check.id === ENTERPRISE_STORAGE_SERVICE_CHECK_ID);
  const healthyStorage =
    Boolean(input.inspection?.current) &&
    input.inspection?.format === "partitioned_v2" &&
    Boolean(input.inspection?.writeId) &&
    Boolean(input.inspection?.backupExists);
  const status: EnterpriseServiceHealthCheck["status"] = healthyStorage ? "operational" : "degraded";
  const evidence = input.inspection
    ? [
        `State storage format: ${input.inspection.format}.`,
        `Active state write release: ${input.inspection.writeId ?? "unavailable"}.`,
        `Retained state release folders: ${input.inspection.releaseCount}.`,
        input.inspection.backupExists
          ? `State manifest backup available${input.inspection.backupWriteId ? ` for ${input.inspection.backupWriteId}` : ""}.`
          : "State manifest backup is not available yet."
      ]
    : [
        "State storage inspection failed.",
        input.errorMessage ?? "State storage inspection error was not provided."
      ];
  const storageCheck: EnterpriseServiceHealthCheck = {
    id: ENTERPRISE_STORAGE_SERVICE_CHECK_ID,
    tenantId: existingCheck?.tenantId ?? input.tenantId,
    name: existingCheck?.name ?? "Local Storage Ledger",
    category: "storage",
    status,
    uptimePercent: existingCheck?.uptimePercent ?? 99.9,
    latencyMs: existingCheck?.latencyMs ?? 95,
    checkedAt: new Date().toISOString(),
    ownerRole: existingCheck?.ownerRole ?? "owner",
    evidence,
    action: healthyStorage
      ? undefined
      : input.inspection
        ? "Migrate enterprise state storage to the current partitioned release format and confirm backups."
        : "Inspect enterprise state storage before continuing rollout."
  };

  return [
    ...checks.filter((check) => check.id !== ENTERPRISE_STORAGE_SERVICE_CHECK_ID),
    storageCheck
  ];
}

export function enterpriseStorageServiceHealthCheck(
  summary: Pick<EnterpriseServiceHealthSummary, "checks">
): EnterpriseServiceHealthCheck | undefined {
  return summary.checks.find((check) => check.id === ENTERPRISE_STORAGE_SERVICE_CHECK_ID);
}

export function enterpriseStorageServiceEvidence(
  summary: Pick<EnterpriseServiceHealthSummary, "checks">,
  limit = 2
): string[] {
  const storageCheck = enterpriseStorageServiceHealthCheck(summary);
  return storageCheck?.evidence.slice(0, limit).map((item) => `Storage ledger: ${item}`) ?? [];
}

export function enterpriseStorageServiceAction(
  summary: Pick<EnterpriseServiceHealthSummary, "checks">
): string | undefined {
  const storageCheck = enterpriseStorageServiceHealthCheck(summary);
  if (!storageCheck || storageCheck.status === "operational") {
    return undefined;
  }

  return storageCheck.action ?? `Review ${storageCheck.name} health evidence.`;
}

function roundServiceMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildEnterpriseServiceHealthSummary(
  snapshot: EnterpriseSnapshot
): EnterpriseServiceHealthSummary {
  const checks = normalizeEnterpriseServiceHealthChecks(
    snapshot.serviceHealthChecks,
    snapshot.tenant.id
  ).sort((first, second) => {
    const priority = serviceHealthPriority(second.status) - serviceHealthPriority(first.status);
    if (priority !== 0) {
      return priority;
    }

    return first.name.localeCompare(second.name);
  });
  const operational = checks.filter((check) => check.status === "operational").length;
  const degraded = checks.filter((check) => check.status === "degraded").length;
  const down = checks.filter((check) => check.status === "down").length;
  const maintenance = checks.filter((check) => check.status === "maintenance").length;
  const averageUptimePercent = checks.length
    ? roundServiceMetric(
        checks.reduce((sum, check) => sum + check.uptimePercent, 0) / checks.length
      )
    : 100;
  const latencyValues = checks.map((check) => check.latencyMs).sort((a, b) => a - b);
  const p95Index = latencyValues.length ? Math.max(0, Math.ceil(latencyValues.length * 0.95) - 1) : 0;
  const status: EnterpriseServiceHealthSummary["status"] =
    down > 0 ? "down" : degraded > 0 ? "degraded" : maintenance > 0 ? "maintenance" : "operational";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    servicesTotal: checks.length,
    operational,
    degraded,
    down,
    maintenance,
    averageUptimePercent,
    p95LatencyMs: latencyValues[p95Index] ?? 0,
    checks,
    recommendedActions: checks
      .filter((check) => check.status !== "operational")
      .map((check) => check.action ?? `Review ${check.name} health evidence.`)
      .slice(0, 6)
  };
}
