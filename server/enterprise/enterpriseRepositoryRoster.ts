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

export async function runRosterImport(
  input: RunRosterImportInput,
  actor: EnterpriseActor
): Promise<RosterImportResult> {
  return runRosterImportWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      computePlanUsage,
      createAuditLogEntry,
      loadState,
      normalizeStaffRoles,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
}

export async function upsertRosterSyncJob(
  input: UpsertRosterSyncJobInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runRosterSyncJobUpsertWorkflow({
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

export async function runRosterSyncJob(
  input: RunRosterSyncJobInput,
  actor: EnterpriseActor
): Promise<RosterSyncJobRunResult> {
  return runRosterSyncJobWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      computePlanUsage,
      createAuditLogEntry,
      loadState,
      normalizeStaffRoles,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
}

export async function updateRosterImportIssueStatus(
  input: UpdateRosterImportIssueInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runRosterImportIssueStatusUpdateWorkflow({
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
