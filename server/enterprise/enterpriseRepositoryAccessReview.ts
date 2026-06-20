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
import {
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres
} from "./enterprisePostgresOperationalRecords";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

function shouldUsePostgresAuthoritativeAccessReviewWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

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
      persistAccessReviewMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });
  if (shouldUsePostgresAuthoritativeAccessReviewWrites()) {
    return result;
  }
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
      persistAccessReviewMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });
  if (shouldUsePostgresAuthoritativeAccessReviewWrites()) {
    return result;
  }
  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function hardenEnterpriseAccessReviewReadiness(
  input: HardenEnterpriseAccessReviewInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseAccessReviewResult> {
  return runAccessReviewReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeAccessReviewWrites()
      ? []
      : undefined,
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
