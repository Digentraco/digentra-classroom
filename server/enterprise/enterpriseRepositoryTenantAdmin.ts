import type {
  CreateClassroomInput,
  CreateOrganizationUnitInput,
  CreateStudentInput,
  CreateTeacherSeatInput,
  EnterpriseSnapshot,
  EvaluateSsoClaimsInput,
  SsoClaimsEvaluation,
  UpdateOrganizationUnitInput,
  UpdateRolePermissionsInput,
  UpdateSchoolBrandingInput,
  UpdateSsoInput,
  UpdateTenantExportPolicyInput,
  UpdateTenantPlanInput,
  UpdateTenantSecurityInput,
  UpdateUserRolesInput,
  UpsertSsoClaimMappingInput,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";
import { runClassroomGroupCreationWorkflow } from "./enterpriseClassroomGroupMutation";
import {
  runOrganizationUnitCreationWorkflow,
  runOrganizationUnitUpdateWorkflow
} from "./enterpriseOrganizationUnitMutation";
import {
  runRolePermissionsUpdateWorkflow,
  runUserRolesUpdateWorkflow
} from "./enterpriseRbacMutation";
import {
  assertOrganizationPlanCapacity,
  assertStaffSeatCapacity,
  assertStudentCapacity,
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import { resolveOrganizationUnitId } from "./enterpriseSnapshotScope";
import {
  runSsoClaimsEvaluationWorkflow,
  runSsoClaimMappingUpsertWorkflow
} from "./enterpriseSsoClaimMappingMutation";
import { runSsoConfigurationUpdateWorkflow } from "./enterpriseSsoConfigurationMutation";
import { runStudentAccountCreationWorkflow } from "./enterpriseStudentAccountMutation";
import { runTeacherSeatInvitationWorkflow } from "./enterpriseTeacherSeatMutation";
import { runTenantExportPolicyUpdateWorkflow } from "./enterpriseTenantExportPolicyMutation";
import { runTenantPlanUpdateWorkflow } from "./enterpriseTenantPlanMutation";
import { runTenantSecurityPolicyUpdateWorkflow } from "./enterpriseTenantSecurityPolicyMutation";
import {
  runSchoolBrandingUpdateWorkflow,
  runWorkspaceModeUpdateWorkflow
} from "./enterpriseWorkspaceSettingsMutation";
import { maybeMirrorEnterpriseIdentitySnapshotToPostgres } from "./enterprisePostgresIdentityWrites";
import { maybeMirrorTenantAdminSnapshotToPostgres } from "./enterprisePostgresTenantAdminWrites";
import {
  maybeMirrorEnterpriseOperationalSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";

export async function updateWorkspaceMode(
  mode: WorkspaceMode,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runWorkspaceModeUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      updateState
    },
    mode
  });
  return maybeMirrorTenantAdminSnapshotToPostgres(snapshot);
}

export async function updateSsoConfiguration(
  input: UpdateSsoInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  return runSsoConfigurationUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      updateState
    },
    request: input
  });
}

export async function upsertSsoClaimMapping(
  input: UpsertSsoClaimMappingInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runSsoClaimMappingUpsertWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function evaluateSsoClaims(
  input: EvaluateSsoClaimsInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<SsoClaimsEvaluation> {
  const evaluation = await runSsoClaimsEvaluationWorkflow({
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
  const state = await loadState({ bypassCache: true });
  await maybeMirrorEnterpriseOperationalSnapshotToPostgres(state.snapshot);
  return evaluation;
}

export async function updateTenantSecurityPolicy(
  input: UpdateTenantSecurityInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantSecurityPolicyUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      createAuditLogEntry,
      updateState
    },
    request: input
  });
  return maybeMirrorTenantAdminSnapshotToPostgres(snapshot);
}

export async function updateTenantPlan(
  input: UpdateTenantPlanInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantPlanUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorTenantAdminSnapshotToPostgres(snapshot);
}

export async function updateSchoolBranding(
  input: UpdateSchoolBrandingInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runSchoolBrandingUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      updateState
    },
    request: input
  });
  return maybeMirrorTenantAdminSnapshotToPostgres(snapshot);
}

export async function updateTenantExportPolicy(
  input: UpdateTenantExportPolicyInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTenantExportPolicyUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      updateState
    },
    request: input
  });
  return maybeMirrorTenantAdminSnapshotToPostgres(snapshot);
}

export async function createOrganizationUnit(
  input: CreateOrganizationUnitInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runOrganizationUnitCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertOrganizationPlanCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function updateOrganizationUnit(
  input: UpdateOrganizationUnitInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runOrganizationUnitUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertOrganizationPlanCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function updateRolePermissions(
  input: UpdateRolePermissionsInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runRolePermissionsUpdateWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      createAuditLogEntry,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function updateUserRoles(
  input: UpdateUserRolesInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runUserRolesUpdateWorkflow({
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
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function inviteTeacherSeat(
  input: CreateTeacherSeatInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runTeacherSeatInvitationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertStaffSeatCapacity,
      createAuditLogEntry,
      loadState,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function createClassroomGroup(
  input: CreateClassroomInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runClassroomGroupCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function createStudentAccount(
  input: CreateStudentInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runStudentAccountCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertStudentCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}
