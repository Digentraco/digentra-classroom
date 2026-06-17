import type {
  AuditAction,
  AuditLogEntry,
  CreatePolicyViolationWorkOrdersInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterprisePolicyReadinessResult,
  PolicyViolation,
  PolicyViolationWorkOrderResult,
  UpdateLaunchWorkOrderInput,
  UpdatePolicyViolationStatusInput
} from "../../src/features/enterprise/types";
import {
  buildPolicyReadinessWorkOrderCompletionInput,
  buildPolicyViolationResolutionInput,
  countOpenPolicyViolations,
  defaultEnterprisePolicyReadinessNote,
  policyReadinessCreatedWorkOrderIds,
  resolvedPolicyReadinessViolationIds,
  selectActivePolicyWorkOrders,
  selectUnresolvedPolicyViolations
} from "../../src/features/enterprise/enterprisePolicyReadiness";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface PolicyViolationWorkflowActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface PolicyViolationStatusWorkflowDependencies<
  Actor extends PolicyViolationWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface PolicyReadinessHardeningWorkflowDependencies<
  Actor extends PolicyViolationWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  createPolicyViolationWorkOrders: (
    input: CreatePolicyViolationWorkOrdersInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<PolicyViolationWorkOrderResult>;
  loadState: () => Promise<EnterpriseStateFile>;
  updateLaunchWorkOrder: (
    input: UpdateLaunchWorkOrderInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  updatePolicyViolationStatus: (
    violationId: string,
    input: UpdatePolicyViolationStatusInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
}

function assertPolicyViolationStatusUpdateAllowed(
  violation: PolicyViolation,
  input: UpdatePolicyViolationStatusInput
): void {
  if (violation.status === "resolved") {
    throw new EnterpriseRepositoryError(409, "Resolved policy violations cannot be updated.");
  }

  if (input.status === "resolved" && !input.resolutionNote?.trim()) {
    throw new EnterpriseRepositoryError(400, "Resolution note is required.");
  }
}

function policyViolationStatusAuditAction(
  input: UpdatePolicyViolationStatusInput
): AuditAction {
  return input.status === "resolved"
    ? "policy.violation.resolved"
    : "policy.violation.acknowledged";
}

function updatedPolicyViolation(
  violation: PolicyViolation,
  input: UpdatePolicyViolationStatusInput,
  actor: PolicyViolationWorkflowActor,
  updatedAt: string
): PolicyViolation {
  return {
    ...violation,
    status: input.status,
    acknowledgedAt: input.status === "acknowledged" ? updatedAt : violation.acknowledgedAt,
    acknowledgedBy: input.status === "acknowledged" ? actor.name : violation.acknowledgedBy,
    resolvedAt: input.status === "resolved" ? updatedAt : violation.resolvedAt,
    resolvedBy: input.status === "resolved" ? actor.name : violation.resolvedBy,
    resolutionNote:
      input.status === "resolved"
        ? input.resolutionNote?.trim()
        : violation.resolutionNote
  };
}

export async function runPolicyViolationStatusUpdateWorkflow<
  Actor extends PolicyViolationWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: PolicyViolationStatusWorkflowDependencies<Actor>;
  request: UpdatePolicyViolationStatusInput;
  violationId: string;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const violation = baselineSnapshot.policyViolations.find(
    (item) => item.id === input.violationId
  );

  if (!violation) {
    throw new EnterpriseRepositoryError(404, "Policy violation was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, violation.tenantId);
  assertPolicyViolationStatusUpdateAllowed(violation, input.request);

  const updatedAt = new Date().toISOString();
  const action = policyViolationStatusAuditAction(input.request);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          policyViolations: input.baseSnapshot.policyViolations
        }
      : stateToUpdate.snapshot;
    const liveViolation = liveSnapshot.policyViolations.find(
      (item) => item.id === input.violationId
    );

    if (!liveViolation) {
      throw new EnterpriseRepositoryError(404, "Policy violation was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveViolation.tenantId);
    assertPolicyViolationStatusUpdateAllowed(liveViolation, input.request);

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        policyViolations: liveSnapshot.policyViolations.map((item) =>
          item.id === input.violationId
            ? updatedPolicyViolation(item, input.request, input.actor, updatedAt)
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          action,
          "policy_violation",
          input.violationId,
          {
            action: liveViolation.action,
            severity: liveViolation.severity,
            status: input.request.status,
            resolutionNote: input.request.resolutionNote?.trim() || null
          }
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export function defaultPolicyReadinessNote(actor: PolicyViolationWorkflowActor): string {
  return defaultEnterprisePolicyReadinessNote(actor.name);
}

export async function runPolicyReadinessHardeningWorkflow<
  Actor extends PolicyViolationWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: PolicyReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterprisePolicyReadinessInput;
}): Promise<HardenEnterprisePolicyReadinessResult> {
  const note = input.request.note?.trim() || defaultPolicyReadinessNote(input.actor);
  const createdResult = await input.dependencies.createPolicyViolationWorkOrders(
    { note },
    input.actor,
    input.baseSnapshot
  );
  let currentState = await input.dependencies.loadState();
  currentState = {
    ...currentState,
    snapshot: createdResult.snapshot ?? input.baseSnapshot ?? currentState.snapshot
  };
  input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);

  const activePolicyWorkOrders = selectActivePolicyWorkOrders(
    currentState.snapshot.launchWorkOrders
  );
  const completedWorkOrderIds: string[] = [];

  for (const workOrder of activePolicyWorkOrders) {
    const updatedSnapshot = await input.dependencies.updateLaunchWorkOrder(
      buildPolicyReadinessWorkOrderCompletionInput(workOrder, note),
      input.actor,
      currentState.snapshot
    );
    completedWorkOrderIds.push(workOrder.id);
    currentState = {
      ...(await input.dependencies.loadState()),
      snapshot: updatedSnapshot
    };
  }

  currentState = {
    ...(await input.dependencies.loadState()),
    snapshot: currentState.snapshot
  };
  input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);

  const remainingViolations = selectUnresolvedPolicyViolations(
    currentState.snapshot.policyViolations
  );
  const directlyResolvedViolationIds: string[] = [];

  for (const violation of remainingViolations) {
    const updatedSnapshot = await input.dependencies.updatePolicyViolationStatus(
      violation.id,
      buildPolicyViolationResolutionInput(note),
      input.actor,
      currentState.snapshot
    );
    directlyResolvedViolationIds.push(violation.id);
    currentState = {
      ...(await input.dependencies.loadState()),
      snapshot: updatedSnapshot
    };
  }

  const finalState = {
    ...(await input.dependencies.loadState()),
    snapshot: currentState.snapshot
  };
  input.dependencies.assertTenantScoped(input.actor, finalState.snapshot.tenant.id);
  const resolvedViolationIds = resolvedPolicyReadinessViolationIds({
    directlyResolvedViolationIds,
    snapshot: finalState.snapshot,
    workOrders: activePolicyWorkOrders
  });
  const openPolicyViolations = countOpenPolicyViolations(finalState.snapshot.policyViolations);

  return {
    snapshot: finalState.snapshot,
    createdWorkOrderIds: policyReadinessCreatedWorkOrderIds(createdResult),
    completedWorkOrderIds,
    resolvedViolationIds,
    openPolicyViolations,
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      finalState.snapshot,
      finalState.auditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      finalState.snapshot,
      finalState.auditLog
    )
  };
}
