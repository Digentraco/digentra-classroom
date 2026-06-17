import type { EnterpriseActor } from "./enterpriseActor";
import type {
  AccessReviewResult,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  EnterpriseSnapshot,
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
import { maybeMirrorEnterpriseOperationalResultToPostgres } from "./enterprisePostgresOperationalRecords";

export async function createAccessReview(
  input: CreateAccessReviewInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<AccessReviewResult> {
  const result = await runAccessReviewCreationWorkflow({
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
  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function completeAccessReview(
  input: CompleteAccessReviewInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<AccessReviewResult> {
  const result = await runAccessReviewCompletionWorkflow({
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
  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseAccessReviewReadiness(
  input: HardenEnterpriseAccessReviewInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseAccessReviewResult> {
  return runAccessReviewReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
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
