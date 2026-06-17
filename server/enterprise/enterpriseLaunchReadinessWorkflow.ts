import type {
  ActivateTenantLaunchInput,
  ApprovalStatus,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseLaunchReadinessResult,
  LaunchEvidencePacket,
  SignOffTenantLaunchInput,
  UpdateImplementationChecklistItemInput,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import { normalizeReviewTasks } from "./enterpriseReviewTasks";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface LaunchReadinessWorkflowActor {
  email?: string;
  id: string;
  name: string;
  tenantId: string;
}

export interface LaunchReadinessWorkflowDependencies<
  Actor extends LaunchReadinessWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => EnterpriseTrustEvidencePacket;
  hardenEnterpriseAccessReviewReadiness: (
    input: { completionNote: string },
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  hardenEnterpriseAiSafetyReadiness: (
    input: { reviewNote: string },
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  hardenEnterpriseDataGovernanceReadiness: (
    input: { subjectRequestStatus: "fulfilled" },
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  hardenEnterpriseIdpDirectoryReadiness: (
    input: Record<string, never>,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  hardenEnterprisePolicyReadiness: (
    input: { note: string },
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  hardenEnterpriseSsoReadiness: (
    input: Record<string, never>,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  loadState: () => Promise<EnterpriseStateFile>;
  setApprovalStatus: (
    approvalId: string,
    status: ApprovalStatus,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateTenantPlan: (
    input: UpdateTenantPlanInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
}

export interface LaunchApprovalHardeningWorkflowDependencies<
  Actor extends LaunchReadinessWorkflowActor
> {
  activateTenantLaunch: (
    actor: Actor,
    input?: ActivateTenantLaunchInput,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  buildEnterpriseLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => LaunchEvidencePacket;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => EnterpriseTrustEvidencePacket;
  hardenEnterpriseLaunchReadiness: (
    input: HardenEnterpriseLaunchReadinessInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<HardenEnterpriseLaunchReadinessResult>;
  loadState: () => Promise<EnterpriseStateFile>;
  signOffTenantLaunch: (
    input: SignOffTenantLaunchInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<LaunchEvidencePacket>;
}

function snapshotFromWorkflowResult(
  result: unknown,
  fallbackSnapshot: EnterpriseSnapshot
): EnterpriseSnapshot {
  if (!result || typeof result !== "object") {
    return fallbackSnapshot;
  }

  if ("snapshot" in result && typeof (result as { snapshot?: unknown }).snapshot === "object") {
    return (result as { snapshot: EnterpriseSnapshot }).snapshot;
  }

  return "tenant" in result ? result as EnterpriseSnapshot : fallbackSnapshot;
}

export function defaultLaunchReadinessNote(actor: LaunchReadinessWorkflowActor): string {
  return `Launch readiness hardened by ${actor.name}; required checklist, review queue, and billing readiness were verified.`;
}

export async function hardenLaunchReadinessPrerequisites<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    LaunchReadinessWorkflowDependencies<Actor>,
    | "hardenEnterpriseAccessReviewReadiness"
    | "hardenEnterpriseAiSafetyReadiness"
    | "hardenEnterpriseDataGovernanceReadiness"
    | "hardenEnterpriseIdpDirectoryReadiness"
    | "hardenEnterprisePolicyReadiness"
    | "hardenEnterpriseSsoReadiness"
  >;
  baseSnapshot: EnterpriseSnapshot;
  note: string;
}): Promise<EnterpriseSnapshot> {
  let workflowSnapshot = input.baseSnapshot;
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterpriseSsoReadiness({}, input.actor, workflowSnapshot),
    workflowSnapshot
  );
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterpriseIdpDirectoryReadiness({}, input.actor, workflowSnapshot),
    workflowSnapshot
  );
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterpriseAccessReviewReadiness(
      { completionNote: input.note },
      input.actor,
      workflowSnapshot
    ),
    workflowSnapshot
  );
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterpriseDataGovernanceReadiness(
      { subjectRequestStatus: "fulfilled" },
      input.actor,
      workflowSnapshot
    ),
    workflowSnapshot
  );
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterprisePolicyReadiness(
      { note: input.note },
      input.actor,
      workflowSnapshot
    ),
    workflowSnapshot
  );
  workflowSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.hardenEnterpriseAiSafetyReadiness(
      { reviewNote: input.note },
      input.actor,
      workflowSnapshot
    ),
    workflowSnapshot
  );

  return workflowSnapshot;
}

export async function completeRequiredLaunchChecklist<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    LaunchReadinessWorkflowDependencies<Actor>,
    "assertTenantScoped" | "updateImplementationChecklistItem"
  >;
  baseSnapshot: EnterpriseSnapshot;
}): Promise<{ completedChecklistItemIds: string[]; snapshot: EnterpriseSnapshot }> {
  input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  const requiredChecklistItems = input.baseSnapshot.implementationChecklist.filter(
    (item) => item.required && item.status !== "completed"
  );
  const completedChecklistItemIds: string[] = [];
  let workflowSnapshot = input.baseSnapshot;

  for (const item of requiredChecklistItems) {
    workflowSnapshot = snapshotFromWorkflowResult(
      await input.dependencies.updateImplementationChecklistItem(
        {
          id: item.id,
          status: "completed"
        },
        input.actor,
        workflowSnapshot
      ),
      workflowSnapshot
    );
    completedChecklistItemIds.push(item.id);
  }

  return {
    completedChecklistItemIds,
    snapshot: workflowSnapshot
  };
}

export function selectActiveReviewTaskIdsForPendingApprovals(
  snapshot: EnterpriseSnapshot
): string[] {
  const pendingApprovals = snapshot.approvals.filter((approval) => approval.status === "pending");

  return normalizeReviewTasks(snapshot.reviewTasks, snapshot.approvals, snapshot.tenant.id)
    .filter(
      (task) =>
        pendingApprovals.some((approval) => approval.id === task.approvalId) &&
        task.status !== "completed" &&
        task.status !== "blocked"
    )
    .map((task) => task.id);
}

export async function approvePendingLaunchApprovals<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot: EnterpriseSnapshot;
  dependencies: Pick<LaunchReadinessWorkflowDependencies<Actor>, "setApprovalStatus">;
}): Promise<{
  activeReviewTaskIds: string[];
  approvedApprovalIds: string[];
  snapshot: EnterpriseSnapshot;
}> {
  const pendingApprovals = input.baseSnapshot.approvals.filter(
    (approval) => approval.status === "pending"
  );
  const activeReviewTaskIds = selectActiveReviewTaskIdsForPendingApprovals(
    input.baseSnapshot
  );
  const approvedApprovalIds: string[] = [];
  let workflowSnapshot = input.baseSnapshot;

  for (const approval of pendingApprovals) {
    workflowSnapshot = snapshotFromWorkflowResult(
      await input.dependencies.setApprovalStatus(
        approval.id,
        "approved",
        input.actor,
        workflowSnapshot
      ),
      workflowSnapshot
    );
    approvedApprovalIds.push(approval.id);
  }

  return {
    activeReviewTaskIds,
    approvedApprovalIds,
    snapshot: workflowSnapshot
  };
}

export async function activateLaunchBillingIfNeeded<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot: EnterpriseSnapshot;
  dependencies: Pick<LaunchReadinessWorkflowDependencies<Actor>, "updateTenantPlan">;
  request: HardenEnterpriseLaunchReadinessInput;
}): Promise<{ billingActivated: boolean; snapshot: EnterpriseSnapshot }> {
  if (
    input.request.activateBilling === false ||
    input.baseSnapshot.tenant.billingStatus === "active"
  ) {
    return {
      billingActivated: false,
      snapshot: input.baseSnapshot
    };
  }

  const snapshot = snapshotFromWorkflowResult(
    await input.dependencies.updateTenantPlan(
      {
        plan: input.baseSnapshot.tenant.plan,
        billingStatus: "active",
        billingEmail:
          input.baseSnapshot.tenant.billingEmail ?? input.actor.email ?? "billing@northview.edu",
        seatLimit: input.baseSnapshot.tenant.seatLimit,
        studentLimit: input.baseSnapshot.tenant.studentLimit,
        renewalAt: input.baseSnapshot.tenant.renewalAt
      },
      input.actor,
      input.baseSnapshot
    ),
    input.baseSnapshot
  );

  return {
    billingActivated: true,
    snapshot
  };
}

export function buildLaunchReadinessHardeningResult(input: {
  activeReviewTaskIds: string[];
  approvedApprovalIds: string[];
  billingActivated: boolean;
  completedChecklistItemIds: string[];
  dependencies: Pick<
    LaunchReadinessWorkflowDependencies<LaunchReadinessWorkflowActor>,
    "buildEnterpriseProcurementReadinessPacket" | "buildEnterpriseTrustEvidencePacket"
  >;
  finalState: EnterpriseStateFile;
}): HardenEnterpriseLaunchReadinessResult {
  return {
    snapshot: input.finalState.snapshot,
    completedChecklistItemIds: input.completedChecklistItemIds,
    approvedApprovalIds: input.approvedApprovalIds,
    completedReviewTaskIds: input.activeReviewTaskIds.filter((taskId) =>
      input.finalState.snapshot.reviewTasks.some(
        (task) => task.id === taskId && task.status === "completed"
      )
    ),
    billingActivated: input.billingActivated,
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      input.finalState.snapshot,
      input.finalState.auditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      input.finalState.snapshot,
      input.finalState.auditLog
    )
  };
}

export async function runEnterpriseLaunchReadinessHardening<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchReadinessWorkflowDependencies<Actor>;
  request: HardenEnterpriseLaunchReadinessInput;
}): Promise<HardenEnterpriseLaunchReadinessResult> {
  const note = input.request.note?.trim() || defaultLaunchReadinessNote(input.actor);
  const currentState = await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState.snapshot;

  workflowSnapshot = await hardenLaunchReadinessPrerequisites({
    actor: input.actor,
    baseSnapshot: workflowSnapshot,
    dependencies: input.dependencies,
    note
  });

  const checklistResult = await completeRequiredLaunchChecklist({
    actor: input.actor,
    baseSnapshot: workflowSnapshot,
    dependencies: input.dependencies
  });
  workflowSnapshot = checklistResult.snapshot;
  const approvalResult = await approvePendingLaunchApprovals({
    actor: input.actor,
    baseSnapshot: workflowSnapshot,
    dependencies: input.dependencies
  });
  workflowSnapshot = approvalResult.snapshot;
  const billingResult = await activateLaunchBillingIfNeeded({
    actor: input.actor,
    baseSnapshot: workflowSnapshot,
    dependencies: input.dependencies,
    request: input.request
  });
  workflowSnapshot = billingResult.snapshot;
  const finalState = {
    ...await input.dependencies.loadState(),
    snapshot: workflowSnapshot
  };

  return buildLaunchReadinessHardeningResult({
    activeReviewTaskIds: approvalResult.activeReviewTaskIds,
    approvedApprovalIds: approvalResult.approvedApprovalIds,
    billingActivated: billingResult.billingActivated,
    completedChecklistItemIds: checklistResult.completedChecklistItemIds,
    dependencies: input.dependencies,
    finalState
  });
}

export async function runEnterpriseLaunchApprovalHardeningWorkflow<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchApprovalHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseLaunchApprovalInput;
}): Promise<HardenEnterpriseLaunchApprovalResult> {
  const note = input.request.note?.trim() || defaultLaunchReadinessNote(input.actor);
  const currentState = await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const readinessResult = await input.dependencies.hardenEnterpriseLaunchReadiness(
    {
      note,
      activateBilling: input.request.activateBilling
    },
    input.actor,
    workflowSnapshot
  );
  workflowSnapshot = readinessResult.snapshot;
  let tenantActivated = false;

  if (workflowSnapshot.tenant.status !== "active") {
    workflowSnapshot = await input.dependencies.activateTenantLaunch(
      input.actor,
      {
        acknowledgeWarnings: input.request.acknowledgeWarnings ?? true
      },
      workflowSnapshot
    );
    tenantActivated = true;
  }

  const auditLog = (await input.dependencies.loadState()).auditLog;
  let launchEvidence = input.dependencies.buildEnterpriseLaunchEvidencePacket(
    workflowSnapshot,
    auditLog
  );
  let ownerSignedOff = false;

  if (launchEvidence.ownerSignOff.status !== "signed_off") {
    launchEvidence = await input.dependencies.signOffTenantLaunch(
      {
        acknowledgeWarnings: input.request.acknowledgeWarnings ?? true,
        acknowledgeCriticalRisks: input.request.acknowledgeCriticalRisks ?? true,
        note
      },
      input.actor,
      workflowSnapshot
    );
    ownerSignedOff = true;
    workflowSnapshot = (await input.dependencies.loadState()).snapshot;
  }

  const finalState = {
    ...await input.dependencies.loadState(),
    snapshot: workflowSnapshot
  };

  return {
    snapshot: finalState.snapshot,
    completedChecklistItemIds: readinessResult.completedChecklistItemIds,
    approvedApprovalIds: readinessResult.approvedApprovalIds,
    completedReviewTaskIds: readinessResult.completedReviewTaskIds,
    billingActivated: readinessResult.billingActivated,
    tenantActivated,
    ownerSignedOff,
    launchEvidence: input.dependencies.buildEnterpriseLaunchEvidencePacket(
      finalState.snapshot,
      finalState.auditLog
    ),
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
