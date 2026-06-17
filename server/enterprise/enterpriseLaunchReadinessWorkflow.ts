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
    actor: Actor
  ) => Promise<unknown>;
  hardenEnterpriseAiSafetyReadiness: (
    input: { reviewNote: string },
    actor: Actor
  ) => Promise<unknown>;
  hardenEnterpriseDataGovernanceReadiness: (
    input: { subjectRequestStatus: "fulfilled" },
    actor: Actor
  ) => Promise<unknown>;
  hardenEnterpriseIdpDirectoryReadiness: (input: Record<string, never>, actor: Actor) => Promise<unknown>;
  hardenEnterprisePolicyReadiness: (
    input: { note: string },
    actor: Actor
  ) => Promise<unknown>;
  hardenEnterpriseSsoReadiness: (input: Record<string, never>, actor: Actor) => Promise<unknown>;
  loadState: () => Promise<EnterpriseStateFile>;
  setApprovalStatus: (
    approvalId: string,
    status: ApprovalStatus,
    actor: Actor
  ) => Promise<unknown>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput,
    actor: Actor
  ) => Promise<unknown>;
  updateTenantPlan: (input: UpdateTenantPlanInput, actor: Actor) => Promise<unknown>;
}

export interface LaunchApprovalHardeningWorkflowDependencies<
  Actor extends LaunchReadinessWorkflowActor
> {
  activateTenantLaunch: (
    actor: Actor,
    input?: ActivateTenantLaunchInput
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
    actor: Actor
  ) => Promise<HardenEnterpriseLaunchReadinessResult>;
  loadState: () => Promise<EnterpriseStateFile>;
  signOffTenantLaunch: (
    input: SignOffTenantLaunchInput,
    actor: Actor
  ) => Promise<LaunchEvidencePacket>;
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
  note: string;
}): Promise<void> {
  await input.dependencies.hardenEnterpriseSsoReadiness({}, input.actor);
  await input.dependencies.hardenEnterpriseIdpDirectoryReadiness({}, input.actor);
  await input.dependencies.hardenEnterpriseAccessReviewReadiness(
    { completionNote: input.note },
    input.actor
  );
  await input.dependencies.hardenEnterpriseDataGovernanceReadiness(
    { subjectRequestStatus: "fulfilled" },
    input.actor
  );
  await input.dependencies.hardenEnterprisePolicyReadiness({ note: input.note }, input.actor);
  await input.dependencies.hardenEnterpriseAiSafetyReadiness(
    { reviewNote: input.note },
    input.actor
  );
}

export async function completeRequiredLaunchChecklist<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    LaunchReadinessWorkflowDependencies<Actor>,
    "assertTenantScoped" | "loadState" | "updateImplementationChecklistItem"
  >;
}): Promise<string[]> {
  const currentState = await input.dependencies.loadState();
  input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);
  const requiredChecklistItems = currentState.snapshot.implementationChecklist.filter(
    (item) => item.required && item.status !== "completed"
  );
  const completedChecklistItemIds: string[] = [];

  for (const item of requiredChecklistItems) {
    await input.dependencies.updateImplementationChecklistItem(
      {
        id: item.id,
        status: "completed"
      },
      input.actor
    );
    completedChecklistItemIds.push(item.id);
  }

  return completedChecklistItemIds;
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
  dependencies: Pick<LaunchReadinessWorkflowDependencies<Actor>, "loadState" | "setApprovalStatus">;
}): Promise<{
  activeReviewTaskIds: string[];
  approvedApprovalIds: string[];
}> {
  const currentState = await input.dependencies.loadState();
  const pendingApprovals = currentState.snapshot.approvals.filter(
    (approval) => approval.status === "pending"
  );
  const activeReviewTaskIds = selectActiveReviewTaskIdsForPendingApprovals(
    currentState.snapshot
  );
  const approvedApprovalIds: string[] = [];

  for (const approval of pendingApprovals) {
    await input.dependencies.setApprovalStatus(approval.id, "approved", input.actor);
    approvedApprovalIds.push(approval.id);
  }

  return {
    activeReviewTaskIds,
    approvedApprovalIds
  };
}

export async function activateLaunchBillingIfNeeded<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  dependencies: Pick<LaunchReadinessWorkflowDependencies<Actor>, "loadState" | "updateTenantPlan">;
  request: HardenEnterpriseLaunchReadinessInput;
}): Promise<boolean> {
  const currentState = await input.dependencies.loadState();

  if (
    input.request.activateBilling === false ||
    currentState.snapshot.tenant.billingStatus === "active"
  ) {
    return false;
  }

  await input.dependencies.updateTenantPlan(
    {
      plan: currentState.snapshot.tenant.plan,
      billingStatus: "active",
      billingEmail:
        currentState.snapshot.tenant.billingEmail ?? input.actor.email ?? "billing@northview.edu",
      seatLimit: currentState.snapshot.tenant.seatLimit,
      studentLimit: currentState.snapshot.tenant.studentLimit,
      renewalAt: currentState.snapshot.tenant.renewalAt
    },
    input.actor
  );

  return true;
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
  dependencies: LaunchReadinessWorkflowDependencies<Actor>;
  request: HardenEnterpriseLaunchReadinessInput;
}): Promise<HardenEnterpriseLaunchReadinessResult> {
  const note = input.request.note?.trim() || defaultLaunchReadinessNote(input.actor);

  await hardenLaunchReadinessPrerequisites({
    actor: input.actor,
    dependencies: input.dependencies,
    note
  });

  const completedChecklistItemIds = await completeRequiredLaunchChecklist({
    actor: input.actor,
    dependencies: input.dependencies
  });
  const { activeReviewTaskIds, approvedApprovalIds } = await approvePendingLaunchApprovals({
    actor: input.actor,
    dependencies: input.dependencies
  });
  const billingActivated = await activateLaunchBillingIfNeeded({
    actor: input.actor,
    dependencies: input.dependencies,
    request: input.request
  });
  const finalState = await input.dependencies.loadState();

  return buildLaunchReadinessHardeningResult({
    activeReviewTaskIds,
    approvedApprovalIds,
    billingActivated,
    completedChecklistItemIds,
    dependencies: input.dependencies,
    finalState
  });
}

export async function runEnterpriseLaunchApprovalHardeningWorkflow<
  Actor extends LaunchReadinessWorkflowActor
>(input: {
  actor: Actor;
  dependencies: LaunchApprovalHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseLaunchApprovalInput;
}): Promise<HardenEnterpriseLaunchApprovalResult> {
  const note = input.request.note?.trim() || defaultLaunchReadinessNote(input.actor);
  const readinessResult = await input.dependencies.hardenEnterpriseLaunchReadiness(
    {
      note,
      activateBilling: input.request.activateBilling
    },
    input.actor
  );
  let currentState = await input.dependencies.loadState();
  let tenantActivated = false;

  if (currentState.snapshot.tenant.status !== "active") {
    await input.dependencies.activateTenantLaunch(input.actor, {
      acknowledgeWarnings: input.request.acknowledgeWarnings ?? true
    });
    tenantActivated = true;
    currentState = await input.dependencies.loadState();
  }

  let launchEvidence = input.dependencies.buildEnterpriseLaunchEvidencePacket(
    currentState.snapshot,
    currentState.auditLog
  );
  let ownerSignedOff = false;

  if (launchEvidence.ownerSignOff.status !== "signed_off") {
    await input.dependencies.signOffTenantLaunch(
      {
        acknowledgeWarnings: input.request.acknowledgeWarnings ?? true,
        acknowledgeCriticalRisks: input.request.acknowledgeCriticalRisks ?? true,
        note
      },
      input.actor
    );
    ownerSignedOff = true;
  }

  const finalState = await input.dependencies.loadState();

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
