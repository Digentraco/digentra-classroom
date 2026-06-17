import type { EnterpriseActor } from "./enterpriseActor";
import type {
  CreateDataExportRequestInput,
  CreateDataSubjectRequestInput,
  EnterpriseSnapshot,
  HardenEnterpriseDataGovernanceInput,
  HardenEnterpriseDataGovernanceResult,
  RunDataRetentionInput,
  UpdateDataSubjectRequestInput
} from "../../src/features/enterprise/types";
import { runDataExportRequestWorkflow } from "./enterpriseDataExportWorkflow";
import { runDataGovernanceReadinessHardeningWorkflow } from "./enterpriseDataGovernanceReadiness";
import { runDataRetentionWorkflow } from "./enterpriseDataRetentionWorkflow";
import {
  runDataSubjectRequestCreationWorkflow,
  runDataSubjectRequestStatusUpdateWorkflow
} from "./enterpriseDataSubjectRequestMutation";
import { recordCountForDataExport } from "./enterpriseEvidenceRecordCounts";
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
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";

export async function createDataExportRequest(
  input: CreateDataExportRequestInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDataExportRequestWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      recordCountForDataExport,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function runDataRetention(
  input: RunDataRetentionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDataRetentionWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      createAuditLogEntry,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function createDataSubjectRequest(
  input: CreateDataSubjectRequestInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDataSubjectRequestCreationWorkflow({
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

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function updateDataSubjectRequestStatus(
  input: UpdateDataSubjectRequestInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDataSubjectRequestStatusUpdateWorkflow({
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

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function hardenEnterpriseDataGovernanceReadiness(
  input: HardenEnterpriseDataGovernanceInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseDataGovernanceResult> {
  const result = await runDataGovernanceReadinessHardeningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}
