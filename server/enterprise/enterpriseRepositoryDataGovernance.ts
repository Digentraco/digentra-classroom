import type { EnterpriseActor } from "./enterpriseActor";
import type {
  AuditLogEntry,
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
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres,
  persistEnterpriseOperationalCollectionDeltaToPostgres
} from "./enterprisePostgresOperationalRecords";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

function shouldUsePostgresAuthoritativeDataGovernanceWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

const dataGovernanceLifecycleCollections = [
  { field: "dataExports", recordType: "data_export" },
  { field: "retentionRuns", recordType: "data_retention_run" },
  { field: "dataSubjectRequests", recordType: "data_subject_request" }
] as const satisfies {
  field: keyof EnterpriseSnapshot;
  recordType: string;
}[];

async function persistDataGovernanceOperationalMutationToPostgres(input: {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}): Promise<EnterpriseSnapshot> {
  await mirrorEnterpriseOperationalStateToPostgres(input.snapshot, input.auditLog);
  return input.snapshot;
}

function persistDataGovernanceLifecycleMutationToPostgres(
  previousSnapshot?: EnterpriseSnapshot
): (input: {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}) => Promise<EnterpriseSnapshot> {
  return (input) =>
    persistEnterpriseOperationalCollectionDeltaToPostgres({
      auditLog: input.auditLog,
      collections: dataGovernanceLifecycleCollections,
      previousSnapshot: previousSnapshot!,
      snapshot: input.snapshot
    });
}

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
      persistDataExportRequestToPostgres:
        persistDataGovernanceLifecycleMutationToPostgres(baseSnapshot),
      recordCountForDataExport,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function runDataRetention(
  input: RunDataRetentionInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runDataRetentionWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeDataGovernanceWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      persistDataRetentionRunToPostgres:
        persistDataGovernanceLifecycleMutationToPostgres(baseSnapshot),
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {
    return snapshot;
  }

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
      persistDataSubjectRequestMutationToPostgres:
        persistDataGovernanceLifecycleMutationToPostgres(baseSnapshot),
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {
    return snapshot;
  }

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
      persistDataSubjectRequestMutationToPostgres:
        persistDataGovernanceLifecycleMutationToPostgres(baseSnapshot),
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function hardenEnterpriseDataGovernanceReadiness(
  input: HardenEnterpriseDataGovernanceInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<HardenEnterpriseDataGovernanceResult> {
  const result = await runDataGovernanceReadinessHardeningWorkflow({
    actor,
    baseAuditLog: shouldUsePostgresAuthoritativeDataGovernanceWrites()
      ? []
      : undefined,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry,
      loadState,
      persistDataGovernanceReadinessMutationToPostgres:
        persistDataGovernanceOperationalMutationToPostgres,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeDataGovernanceWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}
