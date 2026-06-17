import { randomUUID } from "crypto";
import type {
  ApprovalStatus,
  CreateApprovalRequestInput,
  CreateAssignmentInput,
  CreateStudentSubmissionInput,
  EnterpriseSnapshot,
  ReviewStudentSubmissionInput,
  UpdateAssignmentDeliveryInput,
  UpsertAssignmentRubricInput
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";
import {
  computeAssignmentDeliveryReadiness,
  runAssignmentDeliveryUpdateWorkflow,
  resourceSafetyReviewFlags,
  resourceSafetyRiskForPolicy,
  resourceSafetyStatusForPolicy
} from "./enterpriseAssignmentDelivery";
import {
  runApprovalStatusUpdateWorkflow,
  runApprovalSubmissionWorkflow
} from "./enterpriseApprovalWorkflow";
import { runDirectAssignmentCreationWorkflow } from "./enterpriseAssignmentCreation";
import { runAssignmentRubricUpsertWorkflow } from "./enterpriseAssignmentRubricNormalization";
import {
  assertOperationalPolicyGateClear,
  assertPolicyAllowed
} from "./enterpriseOperationalPolicyGate";
import {
  applyPolicyDecision,
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import {
  organizationUnitNameFor,
  resolveScopedOrganizationUnitId
} from "./enterpriseSnapshotScope";
import {
  runStudentSubmissionCreationWorkflow,
  runStudentSubmissionReviewWorkflow
} from "./enterpriseStudentSubmissionNormalization";
import { maybeMirrorEnterpriseLearningSnapshotToPostgres } from "./enterprisePostgresLearningWrites";

export async function createStudentSubmission(
  input: CreateStudentSubmissionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runStudentSubmissionCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      submissionIdFactory: () => `sub_${Date.now()}_${randomUUID().slice(0, 8)}`,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function reviewStudentSubmission(
  input: ReviewStudentSubmissionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runStudentSubmissionReviewWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function upsertAssignmentRubric(
  input: UpsertAssignmentRubricInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runAssignmentRubricUpsertWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function createAssignment(
  input: CreateAssignmentInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDirectAssignmentCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      computeAssignmentDeliveryReadiness,
      createAuditLogEntry,
      loadState,
      resourceSafetyRiskForPolicy,
      resourceSafetyStatusForPolicy,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function updateAssignmentDelivery(
  input: UpdateAssignmentDeliveryInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  try {
    const snapshot = await runAssignmentDeliveryUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision,
        assertOperationalPolicyGateClear,
        assertPolicyAllowed,
        assertTenantScoped,
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: input
    });

    return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
  } catch (error) {
    const state = await loadState({ bypassCache: true });
    await maybeMirrorEnterpriseLearningSnapshotToPostgres(state.snapshot);
    throw error;
  }
}

export async function submitApprovalRequest(
  input: CreateApprovalRequestInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runApprovalSubmissionWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      applyPolicyDecision,
      createAuditLogEntry,
      loadState,
      organizationUnitNameFor,
      resolveScopedOrganizationUnitId,
      resourceSafetyReviewFlags,
      resourceSafetyRiskForPolicy,
      resourceSafetyStatusForPolicy,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function setApprovalStatus(
  id: string,
  status: ApprovalStatus,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runApprovalStatusUpdateWorkflow({
    actor,
    approvalId: id,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    status
  });

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}
