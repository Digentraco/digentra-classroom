import type { EnterpriseActor } from "./enterpriseActor";
import type {
  EnterpriseSnapshot,
  RosterImportResult,
  RosterSyncJobRunResult,
  RunRosterImportInput,
  RunRosterSyncJobInput,
  UpdateRosterImportIssueInput,
  UpsertRosterSyncJobInput
} from "../../src/features/enterprise/types";
import {
  runRosterImportWorkflow,
  runRosterSyncJobUpsertWorkflow,
  runRosterSyncJobWorkflow
} from "./enterpriseRosterImport";
import { runRosterImportIssueStatusUpdateWorkflow } from "./enterpriseOperationalStatusMutation";
import { computePlanUsage } from "./enterprisePlanUsage";
import {
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import { resolveOrganizationUnitId } from "./enterpriseSnapshotScope";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";
import {
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres,
  persistEnterpriseRosterImportDeltaToPostgres
} from "./enterprisePostgresOperationalRecords";
import {
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

function shouldUsePostgresAuthoritativeRosterWrites(): boolean {
  return shouldUsePostgresEnterpriseState();
}

export async function runRosterImport(
  input: RunRosterImportInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<RosterImportResult> {
  const result = await runRosterImportWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      computePlanUsage,
      createAuditLogEntry,
      loadState,
      normalizeStaffRoles,
      persistRosterImportToPostgres: async ({ auditLog, snapshot }) => {
        return persistEnterpriseRosterImportDeltaToPostgres({
          auditLog,
          previousSnapshot: baseSnapshot!,
          snapshot
        });
      },
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRosterWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function upsertRosterSyncJob(
  input: UpsertRosterSyncJobInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runRosterSyncJobUpsertWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistRosterSyncJobUpsertToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRosterWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function runRosterSyncJob(
  input: RunRosterSyncJobInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<RosterSyncJobRunResult> {
  const result = await runRosterSyncJobWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      computePlanUsage,
      createAuditLogEntry,
      loadState,
      normalizeStaffRoles,
      persistRosterSyncJobRunToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRosterWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function updateRosterImportIssueStatus(
  input: UpdateRosterImportIssueInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runRosterImportIssueStatusUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistRosterImportIssueStatusUpdateToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeRosterWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}
