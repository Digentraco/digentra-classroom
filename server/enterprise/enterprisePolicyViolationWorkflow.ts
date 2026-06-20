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
import {
  validateHardenEnterprisePolicyReadinessInput,
  validatePolicyViolationId,
  validateUpdatePolicyViolationStatusInput
} from "./enterprisePolicyValidation";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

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
  persistPolicyViolationStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativePolicyViolationStatusPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertPolicyViolationStatusPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistPolicyViolationStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativePolicyViolationStatusPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative policy violation status update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistPolicyViolationStatusUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative policy violation status update persistence is required in production."
    );
  }

  return true;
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

function shouldUsePostgresAuthoritativePolicyReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertPolicyReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
}): boolean {
  if (!shouldUsePostgresAuthoritativePolicyReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative policy readiness hardening requires a PostgreSQL-backed base snapshot."
    );
  }

  return true;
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

function validatePolicyViolationWorkflowActor<
  Actor extends PolicyViolationWorkflowActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise policy violation workflow actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertPolicyViolationStatusSnapshotTenantScoped(input: {
  actor: PolicyViolationWorkflowActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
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
  const violationId = validatePolicyViolationId(input.violationId);
  const request = validateUpdatePolicyViolationStatusInput(input.request);
  const actor = validatePolicyViolationWorkflowActor(input.actor);
  if (input.baseSnapshot) {
    assertPolicyViolationStatusSnapshotTenantScoped({
      actor,
      label: "Policy violation status base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertPolicyViolationStatusPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistPolicyViolationStatusUpdateToPostgres:
        input.dependencies.persistPolicyViolationStatusUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertPolicyViolationStatusSnapshotTenantScoped({
    actor,
    label: "Policy violation status baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);
  const violation = baselineSnapshot.policyViolations.find(
    (item) => item.id === violationId
  );

  if (!violation) {
    throw new EnterpriseRepositoryError(404, "Policy violation was not found.");
  }

  input.dependencies.assertTenantScoped(actor, violation.tenantId);
  assertPolicyViolationStatusUpdateAllowed(violation, request);

  const updatedAt = new Date().toISOString();
  const action = policyViolationStatusAuditAction(request);

  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      policyViolations: baselineSnapshot.policyViolations.map((item) =>
        item.id === violationId
          ? updatedPolicyViolation(item, request, actor, updatedAt)
          : item
      )
    };
    assertPolicyViolationStatusSnapshotTenantScoped({
      actor,
      label: "Policy violation status persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        action,
        "policy_violation",
        violationId,
        {
          action: violation.action,
          severity: violation.severity,
          status: request.status,
          resolutionNote: request.resolutionNote?.trim() || null
        }
      )
    ];

    const persistedSnapshot =
      await input.dependencies.persistPolicyViolationStatusUpdateToPostgres!({
        auditLog,
        snapshot
      });
    assertPolicyViolationStatusSnapshotTenantScoped({
      actor,
      label: "Persisted policy violation status snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          policyViolations: input.baseSnapshot.policyViolations
        }
      : stateToUpdate.snapshot;
    assertPolicyViolationStatusSnapshotTenantScoped({
      actor,
      label: "Policy violation status live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    const liveViolation = liveSnapshot.policyViolations.find(
      (item) => item.id === violationId
    );

    if (!liveViolation) {
      throw new EnterpriseRepositoryError(404, "Policy violation was not found.");
    }

    input.dependencies.assertTenantScoped(actor, liveViolation.tenantId);
    assertPolicyViolationStatusUpdateAllowed(liveViolation, request);

    return {
      ...stateToUpdate,
      snapshot: {
        ...stateToUpdate.snapshot,
        policyViolations: liveSnapshot.policyViolations.map((item) =>
          item.id === violationId
            ? updatedPolicyViolation(item, request, actor, updatedAt)
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          action,
          "policy_violation",
          violationId,
          {
            action: liveViolation.action,
            severity: liveViolation.severity,
            status: request.status,
            resolutionNote: request.resolutionNote?.trim() || null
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

function assertPolicyReadinessSnapshotTenantScoped<
  Actor extends PolicyViolationWorkflowActor
>(
  dependencies: Pick<PolicyReadinessHardeningWorkflowDependencies<Actor>, "assertTenantScoped">,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

export async function runPolicyReadinessHardeningWorkflow<
  Actor extends PolicyViolationWorkflowActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: PolicyReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterprisePolicyReadinessInput;
}): Promise<HardenEnterprisePolicyReadinessResult> {
  const request = validateHardenEnterprisePolicyReadinessInput(input.request);
  const actor = validatePolicyViolationWorkflowActor(input.actor);
  const note = request.note?.trim() || defaultPolicyReadinessNote(actor);
  const usePostgresAuthoritativePersistence =
    assertPolicyReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot
    });
  const baselineSnapshot =
    input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;
  assertPolicyReadinessSnapshotTenantScoped(
    input.dependencies,
    actor,
    baselineSnapshot
  );
  const createdResult = await input.dependencies.createPolicyViolationWorkOrders(
    { note },
    actor,
    usePostgresAuthoritativePersistence ? baselineSnapshot : input.baseSnapshot
  );
  const createdSnapshot = createdResult.snapshot ?? baselineSnapshot;
  assertPolicyReadinessSnapshotTenantScoped(
    input.dependencies,
    actor,
    createdSnapshot
  );

  if (usePostgresAuthoritativePersistence) {
    let currentSnapshot = createdSnapshot;
    const completedWorkOrderIds: string[] = [];
    const directlyResolvedViolationIds: string[] = [];
    const activePolicyWorkOrders = selectActivePolicyWorkOrders(
      currentSnapshot.launchWorkOrders
    );

    for (const workOrder of activePolicyWorkOrders) {
      const updatedSnapshot = await input.dependencies.updateLaunchWorkOrder(
        buildPolicyReadinessWorkOrderCompletionInput(workOrder, note),
        actor,
        currentSnapshot
      );
      assertPolicyReadinessSnapshotTenantScoped(
        input.dependencies,
        actor,
        updatedSnapshot
      );
      completedWorkOrderIds.push(workOrder.id);
      currentSnapshot = updatedSnapshot;
    }

    const remainingViolations = selectUnresolvedPolicyViolations(
      currentSnapshot.policyViolations
    );

    for (const violation of remainingViolations) {
      const updatedSnapshot = await input.dependencies.updatePolicyViolationStatus(
        violation.id,
        buildPolicyViolationResolutionInput(note),
        actor,
        currentSnapshot
      );
      assertPolicyReadinessSnapshotTenantScoped(
        input.dependencies,
        actor,
        updatedSnapshot
      );
      directlyResolvedViolationIds.push(violation.id);
      currentSnapshot = updatedSnapshot;
    }

    assertPolicyReadinessSnapshotTenantScoped(
      input.dependencies,
      actor,
      currentSnapshot
    );
    const evidenceAuditLog = input.baseAuditLog ?? [];
    const resolvedViolationIds = resolvedPolicyReadinessViolationIds({
      directlyResolvedViolationIds,
      snapshot: currentSnapshot,
      workOrders: activePolicyWorkOrders
    });
    const openPolicyViolations = countOpenPolicyViolations(
      currentSnapshot.policyViolations
    );

    return {
      snapshot: currentSnapshot,
      createdWorkOrderIds: policyReadinessCreatedWorkOrderIds(createdResult),
      completedWorkOrderIds,
      resolvedViolationIds,
      openPolicyViolations,
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        currentSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        currentSnapshot,
        evidenceAuditLog
      )
    };
  }

  let currentState = await input.dependencies.loadState();
  currentState = {
    ...currentState,
    snapshot: createdSnapshot
  };
  assertPolicyReadinessSnapshotTenantScoped(
    input.dependencies,
    actor,
    currentState.snapshot
  );

  const activePolicyWorkOrders = selectActivePolicyWorkOrders(
    currentState.snapshot.launchWorkOrders
  );
  const completedWorkOrderIds: string[] = [];

  for (const workOrder of activePolicyWorkOrders) {
    const updatedSnapshot = await input.dependencies.updateLaunchWorkOrder(
      buildPolicyReadinessWorkOrderCompletionInput(workOrder, note),
      actor,
      currentState.snapshot
    );
    assertPolicyReadinessSnapshotTenantScoped(
      input.dependencies,
      actor,
      updatedSnapshot
    );
    completedWorkOrderIds.push(workOrder.id);
    currentState = {
      ...(await input.dependencies.loadState()),
      snapshot: updatedSnapshot
    };
    assertPolicyReadinessSnapshotTenantScoped(
      input.dependencies,
      actor,
      currentState.snapshot
    );
  }

  currentState = {
    ...(await input.dependencies.loadState()),
    snapshot: currentState.snapshot
  };
  assertPolicyReadinessSnapshotTenantScoped(
    input.dependencies,
    actor,
    currentState.snapshot
  );

  const remainingViolations = selectUnresolvedPolicyViolations(
    currentState.snapshot.policyViolations
  );
  const directlyResolvedViolationIds: string[] = [];

  for (const violation of remainingViolations) {
    const updatedSnapshot = await input.dependencies.updatePolicyViolationStatus(
      violation.id,
      buildPolicyViolationResolutionInput(note),
      actor,
      currentState.snapshot
    );
    assertPolicyReadinessSnapshotTenantScoped(
      input.dependencies,
      actor,
      updatedSnapshot
    );
    directlyResolvedViolationIds.push(violation.id);
    currentState = {
      ...(await input.dependencies.loadState()),
      snapshot: updatedSnapshot
    };
    assertPolicyReadinessSnapshotTenantScoped(
      input.dependencies,
      actor,
      currentState.snapshot
    );
  }

  const finalState = {
    ...(await input.dependencies.loadState()),
    snapshot: currentState.snapshot
  };
  assertPolicyReadinessSnapshotTenantScoped(
    input.dependencies,
    actor,
    finalState.snapshot
  );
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
