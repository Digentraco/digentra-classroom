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

export async function createStudentSubmission(
  input: CreateStudentSubmissionInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runStudentSubmissionCreationWorkflow({
    actor,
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
}

export async function reviewStudentSubmission(
  input: ReviewStudentSubmissionInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runStudentSubmissionReviewWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
}

export async function upsertAssignmentRubric(
  input: UpsertAssignmentRubricInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runAssignmentRubricUpsertWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
}

export async function createAssignment(
  input: CreateAssignmentInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runDirectAssignmentCreationWorkflow({
    actor,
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
}

export async function updateAssignmentDelivery(
  input: UpdateAssignmentDeliveryInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runAssignmentDeliveryUpdateWorkflow({
    actor,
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
}

export async function submitApprovalRequest(
  input: CreateApprovalRequestInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runApprovalSubmissionWorkflow({
    actor,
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
}

export async function setApprovalStatus(
  id: string,
  status: ApprovalStatus,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runApprovalStatusUpdateWorkflow({
    actor,
    approvalId: id,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    status
  });
}
