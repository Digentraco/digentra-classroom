import {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyRemediationEvidence
} from "./types";

function localPolicySeverityRank(severity: EnterpriseSnapshot["policyViolations"][number]["severity"]) {
  if (severity === "critical") {
    return 0;
  }

  return severity === "warning" ? 1 : 2;
}

export function buildLocalPolicyRemediationEvidence(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): PolicyRemediationEvidence {
  const policyWorkOrders = snapshot.launchWorkOrders.filter((workOrder) =>
    Boolean(workOrder.sourcePolicyViolationId)
  );
  const activeWorkOrders = policyWorkOrders.filter((workOrder) => workOrder.status !== "completed");
  const completedWorkOrders = policyWorkOrders.filter((workOrder) => workOrder.status === "completed");
  const workOrdersByViolationId = new Map<string, LaunchWorkOrder[]>();

  for (const workOrder of policyWorkOrders) {
    if (!workOrder.sourcePolicyViolationId) {
      continue;
    }

    workOrdersByViolationId.set(workOrder.sourcePolicyViolationId, [
      ...(workOrdersByViolationId.get(workOrder.sourcePolicyViolationId) ?? []),
      workOrder
    ]);
  }

  const workOrderCreatedAuditByViolationId = new Map<string, AuditLogEntry>();
  const resolutionAuditByViolationId = new Map<string, AuditLogEntry>();

  for (const entry of auditLog) {
    if (
      entry.action === "launch.work_order.created" &&
      typeof entry.metadata?.sourcePolicyViolationId === "string" &&
      !workOrderCreatedAuditByViolationId.has(entry.metadata.sourcePolicyViolationId)
    ) {
      workOrderCreatedAuditByViolationId.set(entry.metadata.sourcePolicyViolationId, entry);
    }

    if (
      entry.action === "policy.violation.resolved" &&
      entry.entityId &&
      !resolutionAuditByViolationId.has(entry.entityId)
    ) {
      resolutionAuditByViolationId.set(entry.entityId, entry);
    }
  }

  const openViolations = snapshot.policyViolations.filter((violation) => violation.status !== "resolved");
  const resolvedViolations = snapshot.policyViolations.filter((violation) => violation.status === "resolved");
  const unresolvedWithoutWorkOrder = openViolations.filter((violation) =>
    !(workOrdersByViolationId.get(violation.id) ?? []).some((workOrder) => workOrder.status !== "completed")
  );
  const latestResolutionAt = resolvedViolations
    .map((violation) => violation.resolvedAt)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];

  const items = [...snapshot.policyViolations]
    .sort((a, b) => {
      const openDelta = (a.status === "resolved" ? 1 : 0) - (b.status === "resolved" ? 1 : 0);
      if (openDelta !== 0) {
        return openDelta;
      }

      const severityDelta = localPolicySeverityRank(a.severity) - localPolicySeverityRank(b.severity);
      if (severityDelta !== 0) {
        return severityDelta;
      }

      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    })
    .slice(0, 16)
    .map((violation) => {
      const workOrders = workOrdersByViolationId.get(violation.id) ?? [];
      const workOrder =
        workOrders.find((item) => item.status !== "completed") ??
        [...workOrders].sort(
          (a, b) =>
            Date.parse(b.completedAt ?? b.updatedAt ?? b.createdAt) -
            Date.parse(a.completedAt ?? a.updatedAt ?? a.createdAt)
        )[0];
      const workOrderAudit = workOrderCreatedAuditByViolationId.get(violation.id);
      const resolutionAudit = resolutionAuditByViolationId.get(violation.id);

      return {
        violationId: violation.id,
        decisionId: violation.decisionId,
        action: violation.action,
        severity: violation.severity,
        status: violation.status,
        actorName: violation.actorName,
        entityType: violation.entityType,
        entityId: violation.entityId,
        reasons: violation.reasons,
        createdAt: violation.createdAt,
        acknowledgedAt: violation.acknowledgedAt,
        resolvedAt: violation.resolvedAt,
        resolvedBy: violation.resolvedBy,
        resolutionNote: violation.resolutionNote,
        workOrderId: workOrder?.id,
        workOrderTitle: workOrder?.title,
        workOrderStatus: workOrder?.status,
        workOrderPriority: workOrder?.priority,
        workOrderOwnerName: workOrder?.ownerName,
        workOrderDueAt: workOrder?.dueAt,
        workOrderCompletedAt: workOrder?.completedAt,
        workOrderAuditId: workOrderAudit?.id,
        workOrderAuditAt: workOrderAudit?.createdAt,
        resolutionAuditId: resolutionAudit?.id,
        resolutionAuditAt: resolutionAudit?.createdAt
      };
    });

  return {
    openViolations: openViolations.length,
    criticalOpenViolations: openViolations.filter((violation) => violation.severity === "critical").length,
    resolvedViolations: resolvedViolations.length,
    activeWorkOrders: activeWorkOrders.length,
    completedWorkOrders: completedWorkOrders.length,
    unresolvedWithoutWorkOrder: unresolvedWithoutWorkOrder.length,
    latestResolutionAt,
    items
  };
}
