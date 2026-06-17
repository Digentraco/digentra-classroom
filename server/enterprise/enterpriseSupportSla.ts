import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  EnterpriseSupportCase,
  EnterpriseSupportSlaSummary
} from "../../src/features/enterprise/types";

export function supportCaseSlaStatus(caseItem: EnterpriseSupportCase): EnterpriseSupportCase["slaStatus"] {
  if (caseItem.status === "resolved" || caseItem.status === "closed") {
    return "resolved";
  }

  if (caseItem.slaStatus) {
    return caseItem.slaStatus;
  }

  const now = Date.now();
  const firstResponseDue = new Date(caseItem.firstResponseDueAt).getTime();
  const resolutionDue = new Date(caseItem.resolutionDueAt).getTime();
  const dueAt = caseItem.firstRespondedAt ? resolutionDue : Math.min(firstResponseDue, resolutionDue);

  if (Number.isFinite(dueAt) && dueAt < now) {
    return "breached";
  }

  if (Number.isFinite(dueAt) && dueAt - now <= 24 * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

export function supportCasePriorityScore(priority: EnterpriseSupportCase["priority"]): number {
  if (priority === "p1") {
    return 4;
  }

  if (priority === "p2") {
    return 3;
  }

  if (priority === "p3") {
    return 2;
  }

  return 1;
}

export function normalizeEnterpriseSupportCases(
  cases: EnterpriseSupportCase[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseSupportCase[] {
  return (cases ?? enterpriseSnapshot.supportCases ?? []).map((caseItem) => {
    const normalized: EnterpriseSupportCase = {
      ...caseItem,
      tenantId: caseItem.tenantId ?? tenantId,
      category: caseItem.category ?? "technical",
      priority: caseItem.priority ?? "p3",
      status: caseItem.status ?? "open",
      channel: caseItem.channel ?? "admin_portal",
      requesterRole: caseItem.requesterRole ?? "teacher",
      ownerRole: caseItem.ownerRole ?? "school_admin",
      firstResponseDueAt: caseItem.firstResponseDueAt || caseItem.createdAt,
      resolutionDueAt: caseItem.resolutionDueAt || caseItem.createdAt,
      evidence: caseItem.evidence ?? [],
      escalationLevel:
        typeof caseItem.escalationLevel === "number" && Number.isFinite(caseItem.escalationLevel)
          ? Math.max(0, Math.round(caseItem.escalationLevel))
          : 0
    };

    const slaStatus = supportCaseSlaStatus(normalized);

    return {
      ...normalized,
      slaStatus,
      action:
        normalized.action ??
        (slaStatus === "breached"
          ? "Escalate the support case and attach remediation evidence."
          : slaStatus === "due_soon"
            ? "Confirm owner response before the support SLA expires."
            : undefined)
    };
  });
}

export function buildEnterpriseSupportSlaSummary(snapshot: EnterpriseSnapshot): EnterpriseSupportSlaSummary {
  const cases = normalizeEnterpriseSupportCases(snapshot.supportCases, snapshot.tenant.id).sort(
    (first, second) => {
      const priority = supportCasePriorityScore(second.priority) - supportCasePriorityScore(first.priority);
      if (priority !== 0) {
        return priority;
      }

      return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
    }
  );
  const activeCases = cases.filter((caseItem) => caseItem.status !== "resolved" && caseItem.status !== "closed");
  const resolved = cases.filter((caseItem) => caseItem.status === "resolved" || caseItem.status === "closed").length;
  const p1 = activeCases.filter((caseItem) => caseItem.priority === "p1").length;
  const p2 = activeCases.filter((caseItem) => caseItem.priority === "p2").length;
  const dueSoon = activeCases.filter((caseItem) => caseItem.slaStatus === "due_soon").length;
  const breached = activeCases.filter((caseItem) => caseItem.slaStatus === "breached").length;
  const latestCaseAt = cases.map((caseItem) => caseItem.createdAt).sort().at(-1);
  const firstResponseMinutes = cases
    .filter((caseItem) => caseItem.firstRespondedAt)
    .map((caseItem) => {
      const respondedAt = new Date(caseItem.firstRespondedAt ?? "").getTime();
      const createdAt = new Date(caseItem.createdAt).getTime();
      return Number.isFinite(respondedAt) && Number.isFinite(createdAt)
        ? Math.max(0, Math.round((respondedAt - createdAt) / 60_000))
        : undefined;
    })
    .filter((value): value is number => typeof value === "number");
  const averageFirstResponseMinutes = firstResponseMinutes.length
    ? Math.round(firstResponseMinutes.reduce((sum, value) => sum + value, 0) / firstResponseMinutes.length)
    : undefined;
  const status: EnterpriseSupportSlaSummary["status"] =
    breached > 0 || p1 > 0
      ? "blocked"
      : dueSoon > 0 || p2 > 0 || cases.length === 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    casesTotal: cases.length,
    active: activeCases.length,
    resolved,
    p1,
    p2,
    dueSoon,
    breached,
    averageFirstResponseMinutes,
    latestCaseAt,
    cases,
    recommendedActions: [
      ...(breached ? ["Escalate breached support cases and attach remediation evidence."] : []),
      ...(p1 ? ["Resolve active P1 support cases before district expansion."] : []),
      ...(dueSoon ? ["Confirm owners for support cases due within 24 hours."] : []),
      ...(p2 ? ["Review active P2 support cases during launch standup."] : []),
      ...(!cases.length ? ["Create support coverage evidence before procurement review."] : [])
    ].slice(0, 6)
  };
}
