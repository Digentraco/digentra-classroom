import type { EnterpriseActor } from "./enterpriseActor";
import type {
  AccessReviewResult,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  HardenEnterpriseAccessReviewInput,
  HardenEnterpriseAccessReviewResult
} from "../../src/features/enterprise/types";
import {
  runAccessReviewCreationWorkflow,
  runAccessReviewCompletionWorkflow,
  runAccessReviewReadinessHardeningWorkflow
} from "./enterpriseAccessReview";
import {
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";
import {
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import { maybeMirrorEnterpriseIdentityResultToPostgres } from "./enterprisePostgresIdentityWrites";

export async function createAccessReview(
  input: CreateAccessReviewInput,
  actor: EnterpriseActor
): Promise<AccessReviewResult> {
  const result = await runAccessReviewCreationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function completeAccessReview(
  input: CompleteAccessReviewInput,
  actor: EnterpriseActor
): Promise<AccessReviewResult> {
  const result = await runAccessReviewCompletionWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function hardenEnterpriseAccessReviewReadiness(
  input: HardenEnterpriseAccessReviewInput,
  actor: EnterpriseActor
): Promise<HardenEnterpriseAccessReviewResult> {
  return runAccessReviewReadinessHardeningWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      completeAccessReview,
      createAccessReview,
      loadState
    },
    request: input
  });
}
