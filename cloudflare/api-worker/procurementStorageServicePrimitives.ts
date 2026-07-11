import type { buildServiceHealthSummary } from "./operationalSummaryReadModel";

type ServiceHealthSummary = ReturnType<typeof buildServiceHealthSummary>;

export function storageServiceEvidence(
  summary: ServiceHealthSummary,
  limit = 2
): string[] {
  const check = summary.checks.find((item) => item.id === "svc_storage");

  return check?.evidence.slice(0, limit).map((item) => `Storage ledger: ${item}`) ?? [];
}

export function storageServiceAction(
  summary: ServiceHealthSummary
): string | undefined {
  const check = summary.checks.find((item) => item.id === "svc_storage");

  if (!check || check.status === "operational") {
    return undefined;
  }

  return check.action ?? `Review ${check.name} health evidence.`;
}
