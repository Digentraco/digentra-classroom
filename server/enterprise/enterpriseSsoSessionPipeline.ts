import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseAuthResult,
  EnterpriseSession,
  EnterpriseRole,
  EnterpriseSnapshot,
  CreateEnterpriseSsoSessionInput,
  SsoClaimsEvaluation,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  blockedSessionAuditMetadata,
  buildBlockedSessionNotification
} from "./enterpriseBlockedSessionAttempt";
import {
  buildSsoClaimsEvaluation,
  normalizeDomain,
  uniqueRoles
} from "./enterpriseIdentityNormalization";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateCreateEnterpriseSsoSessionInput } from "./enterpriseIdentityAccessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface EnterpriseSsoSessionSubject {
  email?: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
}

export interface EnterpriseSsoTeacherUpsertInput {
  contextTenantId: string;
  existingTeacher?: TeacherSeat;
  input: Pick<CreateEnterpriseSsoSessionInput, "email" | "name">;
  normalizedEmail: string;
  now: string;
  organizationUnitId?: string;
  owner?: EnterpriseSnapshot["user"];
  staffRoles: EnterpriseRole[];
}

export interface EnterpriseSsoSessionCandidate {
  blockedSubject: EnterpriseSsoSessionSubject;
  evaluation: SsoClaimsEvaluation;
  existingTeacher?: TeacherSeat;
  normalizedEmail: string;
  owner?: EnterpriseSnapshot["user"];
  staffRoles: EnterpriseRole[];
}

export interface EnterpriseSsoSessionProvisioningPlan {
  organizationUnitId?: string;
  ssoTeacher?: TeacherSeat;
  subject: EnterpriseSsoSessionSubject;
  teacherName: string;
}

export interface EnterpriseSsoSessionBlock {
  reason: string;
  status: 403 | 409;
  subject: EnterpriseSsoSessionSubject;
}

export interface EnterpriseSsoSessionBlockedPreparation {
  candidate: EnterpriseSsoSessionCandidate;
  preflightBlock: EnterpriseSsoSessionBlock;
}

export interface EnterpriseSsoSessionAllowedPreparation {
  candidate: EnterpriseSsoSessionCandidate;
  capacitySubject: EnterpriseSsoSessionSubject;
  organizationUnitId?: string;
  preflightBlock?: undefined;
  provisioningPlan: EnterpriseSsoSessionProvisioningPlan;
  shouldReserveStaffSeat: boolean;
}

export type EnterpriseSsoSessionPreparation =
  | EnterpriseSsoSessionBlockedPreparation
  | EnterpriseSsoSessionAllowedPreparation;

export interface ApplySsoSessionCreationInput {
  existingTeacher?: TeacherSeat;
  session: EnterpriseSession;
  snapshot: EnterpriseSnapshot;
  ssoTeacher?: TeacherSeat;
}

export interface ApplySsoSessionCreationStatePatchInput {
  auditEntries: AuditLogEntry[];
  existingTeacher?: TeacherSeat;
  session: EnterpriseSession;
  state: EnterpriseStateFile;
  ssoTeacher?: TeacherSeat;
}

export interface SsoSessionCreationAuditPayloads {
  claimsEvaluatedEntityId: string;
  claimsEvaluatedMetadata: Record<string, string | boolean | number | null>;
  sessionCreatedMetadata: Record<string, string | boolean | number>;
}

export interface SsoSessionAuthoritativePersistenceInput {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}

export interface SsoSessionRequestContext {
  ipAddress?: string;
  requestId?: string;
  tenantId: string;
  userAgent?: string;
}

export interface SsoSessionActorContext {
  email?: string;
  id: string;
  ipAddress?: string;
  name: string;
  organizationUnitId?: string;
  requestId?: string;
  roles: EnterpriseRole[];
  sessionId?: string;
  tenantId: string;
  userAgent?: string;
}

export interface SsoSessionCreationWorkflowDependencies<
  Actor extends SsoSessionActorContext
> {
  actorFromSessionSubject: (
    context: SsoSessionRequestContext,
    subject: EnterpriseSsoSessionSubject,
    sessionId?: string
  ) => Actor;
  assertStaffSeatCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    projectedAdditionalSeats: number,
    organizationUnitId?: string
  ) => Promise<void>;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  createSessionRecord: (
    context: SsoSessionRequestContext,
    subject: EnterpriseSsoSessionSubject,
    deviceName: string
  ) => EnterpriseSession;
  loadState: () => Promise<EnterpriseStateFile>;
  recordBlockedSessionAttempt: (input: {
    context: SsoSessionRequestContext;
    reason: string;
    snapshot: EnterpriseSnapshot;
    source: "sso";
    subject: EnterpriseSsoSessionSubject;
  }) => Promise<void>;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  sessionPolicyBlockReason: (
    snapshot: EnterpriseSnapshot,
    subject: EnterpriseSsoSessionSubject
  ) => string | undefined;
  persistSsoSessionCreationToPostgres?: (
    input: SsoSessionAuthoritativePersistenceInput
  ) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function ssoStaffRoles(evaluation: SsoClaimsEvaluation): EnterpriseRole[] {
  return uniqueRoles(evaluation.assignedRoles.filter((role) => role !== "student"));
}

export function resolveSsoSessionCandidate(input: {
  request: CreateEnterpriseSsoSessionInput;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSsoSessionCandidate {
  const evaluation = buildSsoClaimsEvaluation(
    input.snapshot,
    input.request.email,
    input.request.claims
  );
  const normalizedEmail = evaluation.email;
  const owner =
    input.snapshot.user.email?.toLowerCase() === normalizedEmail
      ? input.snapshot.user
      : undefined;
  const existingTeacher = input.snapshot.teachers.find(
    (teacher) => teacher.email.toLowerCase() === normalizedEmail
  );
  const staffRoles = ssoStaffRoles(evaluation);
  const blockedSubject = buildBlockedSsoSessionSubject({
    evaluation,
    existingTeacher,
    normalizedEmail,
    owner,
    requestedName: input.request.name,
    staffRoles
  });

  return {
    blockedSubject,
    evaluation,
    existingTeacher,
    normalizedEmail,
    owner,
    staffRoles
  };
}

function assertSsoSessionSnapshotTenantScoped(
  context: SsoSessionRequestContext,
  snapshot: EnterpriseSnapshot
): void {
  if (snapshot.tenant.id !== context.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "SSO session snapshot is not scoped to the request tenant."
    );
  }
}

function assertSsoSessionCandidateTenantScoped(
  contextTenantId: string,
  candidate: EnterpriseSsoSessionCandidate
): void {
  if (candidate.evaluation.tenantId !== contextTenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "SSO claim evaluation is not scoped to the request tenant."
    );
  }

  if (candidate.owner?.tenantId && candidate.owner.tenantId !== contextTenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "SSO owner subject is not scoped to the request tenant."
    );
  }

  if (
    candidate.existingTeacher?.tenantId &&
    candidate.existingTeacher.tenantId !== contextTenantId
  ) {
    throw new EnterpriseRepositoryError(
      403,
      "SSO staff subject is not scoped to the request tenant."
    );
  }
}

function assertSsoSessionRecordTenantScoped(
  context: SsoSessionRequestContext,
  session: Pick<EnterpriseSession, "tenantId">,
  message: string
): void {
  if (session.tenantId !== context.tenantId) {
    throw new EnterpriseRepositoryError(403, message);
  }
}

function assertSsoSessionActorTenantScoped(
  context: SsoSessionRequestContext,
  actor: SsoSessionActorContext
): void {
  if (actor.tenantId !== context.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "SSO session actor is not scoped to the request tenant."
    );
  }
}

function assertSsoSessionLiveCapacityPlanCovered(input: {
  baseline: EnterpriseSsoSessionAllowedPreparation;
  live: EnterpriseSsoSessionAllowedPreparation;
}): void {
  if (!input.live.shouldReserveStaffSeat) {
    return;
  }

  if (
    !input.baseline.shouldReserveStaffSeat ||
    input.baseline.organizationUnitId !== input.live.organizationUnitId
  ) {
    throw new EnterpriseRepositoryError(
      409,
      "SSO session capacity must be rechecked against live tenant state."
    );
  }
}

function shouldUsePostgresAuthoritativeSsoSessionPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertSsoSessionPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistSsoSessionCreationToPostgres?: (
    input: SsoSessionAuthoritativePersistenceInput
  ) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeSsoSessionPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative SSO session creation requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistSsoSessionCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative SSO session persistence is required before creating enterprise SSO sessions in production."
    );
  }

  return true;
}

export function buildBlockedSsoSessionSubject(input: {
  evaluation: SsoClaimsEvaluation;
  existingTeacher?: TeacherSeat;
  normalizedEmail: string;
  owner?: EnterpriseSnapshot["user"];
  requestedName?: string;
  staffRoles: EnterpriseRole[];
}): EnterpriseSsoSessionSubject {
  return {
    id: input.existingTeacher?.id ?? input.owner?.id ?? input.normalizedEmail,
    name:
      input.requestedName?.trim() ||
      input.existingTeacher?.name ||
      input.owner?.name ||
      input.normalizedEmail.split("@")[0],
    email: input.normalizedEmail,
    roles: input.staffRoles.length ? input.staffRoles : ["teacher"],
    organizationUnitId: input.evaluation.organizationUnitId ?? input.existingTeacher?.organizationUnitId
  };
}

export function ssoSessionPreflightBlock(input: {
  candidate: EnterpriseSsoSessionCandidate;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSsoSessionBlock | undefined {
  if (input.snapshot.sso.status !== "connected") {
    return {
      reason: "SSO provider is not connected.",
      status: 409,
      subject: input.candidate.blockedSubject
    };
  }

  if (!input.candidate.evaluation.allowed || !input.candidate.staffRoles.length) {
    return {
      reason:
        input.candidate.evaluation.blockReason ??
        "SSO claim mapping did not assign a staff role.",
      status: 403,
      subject: input.candidate.blockedSubject
    };
  }

  if (input.candidate.existingTeacher?.status === "deprovisioned") {
    return {
      reason: "Deprovisioned staff cannot create an SSO session.",
      status: 409,
      subject: input.candidate.blockedSubject
    };
  }

  return undefined;
}

export function shouldReserveSsoStaffSeat(candidate: EnterpriseSsoSessionCandidate): boolean {
  return Boolean(
    !candidate.owner &&
      (!candidate.existingTeacher ||
        !["active", "invited", "suspended"].includes(candidate.existingTeacher.status))
  );
}

export function ssoSessionCapacitySubject(input: {
  blockedSubject: EnterpriseSsoSessionSubject;
  organizationUnitId?: string;
}): EnterpriseSsoSessionSubject {
  return {
    ...input.blockedSubject,
    organizationUnitId: input.organizationUnitId
  };
}

export function prepareSsoSessionCreation(input: {
  contextTenantId: string;
  now: string;
  request: CreateEnterpriseSsoSessionInput;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSsoSessionPreparation {
  const candidate = resolveSsoSessionCandidate({
    request: input.request,
    snapshot: input.snapshot
  });
  assertSsoSessionCandidateTenantScoped(input.contextTenantId, candidate);
  const preflightBlock = ssoSessionPreflightBlock({
    candidate,
    snapshot: input.snapshot
  });

  if (preflightBlock) {
    return {
      candidate,
      preflightBlock
    };
  }

  const organizationUnitId = input.resolveOrganizationUnitId(
    input.snapshot,
    candidate.evaluation.organizationUnitId ?? candidate.existingTeacher?.organizationUnitId
  );

  return {
    candidate,
    capacitySubject: ssoSessionCapacitySubject({
      blockedSubject: candidate.blockedSubject,
      organizationUnitId
    }),
    organizationUnitId,
    provisioningPlan: buildSsoSessionProvisioningPlan({
      contextTenantId: input.contextTenantId,
      existingTeacher: candidate.existingTeacher,
      normalizedEmail: candidate.normalizedEmail,
      now: input.now,
      organizationUnitId,
      owner: candidate.owner,
      request: input.request,
      staffRoles: candidate.staffRoles
    }),
    shouldReserveStaffSeat: shouldReserveSsoStaffSeat(candidate)
  };
}

export function buildSsoTeacherUpsert(
  input: EnterpriseSsoTeacherUpsertInput
): TeacherSeat | undefined {
  if (input.owner) {
    return undefined;
  }

  const teacherName =
    input.input.name?.trim() || input.existingTeacher?.name || input.normalizedEmail.split("@")[0];

  return input.existingTeacher
    ? {
        ...input.existingTeacher,
        tenantId: input.contextTenantId,
        name: teacherName,
        organizationUnitId: input.organizationUnitId,
        roles: input.staffRoles,
        status: "active",
        lastActiveAt: input.now,
        deprovisionedAt: undefined,
        deprovisionedByName: undefined,
        deprovisionReason: undefined
      }
    : {
        id: `teacher_sso_${Date.now()}_${randomUUID().slice(0, 8)}`,
        tenantId: input.contextTenantId,
        name: teacherName,
        email: input.normalizedEmail,
        organizationUnitId: input.organizationUnitId,
        roles: input.staffRoles,
        status: "active",
        resourcesCreated: 0,
        lastActiveAt: input.now
      };
}

export function buildSsoSessionSubject(input: {
  normalizedEmail: string;
  organizationUnitId?: string;
  owner?: EnterpriseSnapshot["user"];
  ssoTeacher?: TeacherSeat;
  staffRoles: EnterpriseRole[];
  teacherName: string;
}): EnterpriseSsoSessionSubject {
  return input.owner
    ? {
        id: input.owner.id,
        name: input.owner.name,
        email: input.owner.email,
        roles: input.owner.roles,
        organizationUnitId: undefined
      }
    : {
        id: input.ssoTeacher?.id ?? input.normalizedEmail,
        name: input.ssoTeacher?.name ?? input.teacherName,
        email: input.normalizedEmail,
        roles: input.staffRoles,
        organizationUnitId: input.organizationUnitId
      };
}

export function buildSsoSessionProvisioningPlan(input: {
  contextTenantId: string;
  existingTeacher?: TeacherSeat;
  request: CreateEnterpriseSsoSessionInput;
  normalizedEmail: string;
  now: string;
  organizationUnitId?: string;
  owner?: EnterpriseSnapshot["user"];
  staffRoles: EnterpriseRole[];
}): EnterpriseSsoSessionProvisioningPlan {
  const teacherName =
    input.request.name?.trim() || input.existingTeacher?.name || input.normalizedEmail.split("@")[0];
  const ssoTeacher = buildSsoTeacherUpsert({
    contextTenantId: input.contextTenantId,
    existingTeacher: input.existingTeacher,
    input: input.request,
    normalizedEmail: input.normalizedEmail,
    now: input.now,
    organizationUnitId: input.organizationUnitId,
    owner: input.owner,
    staffRoles: input.staffRoles
  });

  return {
    organizationUnitId: input.organizationUnitId,
    ssoTeacher,
    subject: buildSsoSessionSubject({
      normalizedEmail: input.normalizedEmail,
      organizationUnitId: input.organizationUnitId,
      owner: input.owner,
      ssoTeacher,
      staffRoles: input.staffRoles,
      teacherName
    }),
    teacherName
  };
}

export function upsertSsoTeacherSeat(input: {
  existingTeacher?: TeacherSeat;
  ssoTeacher?: TeacherSeat;
  teachers: TeacherSeat[];
}): TeacherSeat[] {
  if (!input.ssoTeacher) {
    return input.teachers;
  }

  return input.existingTeacher
    ? input.teachers.map((teacher) =>
        teacher.id === input.existingTeacher?.id ? input.ssoTeacher! : teacher
      )
    : [input.ssoTeacher, ...input.teachers];
}

export function applySsoSessionCreation(input: ApplySsoSessionCreationInput): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    teachers: upsertSsoTeacherSeat({
      existingTeacher: input.existingTeacher,
      ssoTeacher: input.ssoTeacher,
      teachers: input.snapshot.teachers
    }),
    sessions: [input.session, ...input.snapshot.sessions]
  };
}

export function applySsoSessionCreationStatePatch(
  input: ApplySsoSessionCreationStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applySsoSessionCreation({
      existingTeacher: input.existingTeacher,
      session: input.session,
      snapshot: input.state.snapshot,
      ssoTeacher: input.ssoTeacher
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function ssoSessionCreatedAuditMetadata(input: {
  evaluation: SsoClaimsEvaluation;
  existingTeacher?: TeacherSeat;
  sessionDeviceName: string;
  ssoTeacher?: TeacherSeat;
  subject: EnterpriseSsoSessionSubject;
}): Record<string, string | boolean | number> {
  return {
    userId: input.subject.id,
    deviceName: input.sessionDeviceName,
    source: "sso",
    jitProvisioned: Boolean(input.ssoTeacher && !input.existingTeacher),
    matchedMappingCount: input.evaluation.matchedMappingIds.length,
    assignedRoles: input.subject.roles.join(",")
  };
}

export function ssoClaimsEvaluatedAuditMetadata(
  evaluation: SsoClaimsEvaluation,
  normalizedEmail: string
): Record<string, string | boolean | number | null> {
  return {
    emailDomain: normalizeDomain(normalizedEmail.split("@")[1]) ?? "unknown",
    allowed: evaluation.allowed,
    matchedMappingCount: evaluation.matchedMappingIds.length,
    assignedRoles: evaluation.assignedRoles.join(","),
    blockReason: evaluation.blockReason ?? null
  };
}

export function buildSsoSessionCreationAuditPayloads(input: {
  evaluation: SsoClaimsEvaluation;
  existingTeacher?: TeacherSeat;
  normalizedEmail: string;
  sessionDeviceName: string;
  ssoTeacher?: TeacherSeat;
  subject: EnterpriseSsoSessionSubject;
}): SsoSessionCreationAuditPayloads {
  return {
    claimsEvaluatedEntityId: input.evaluation.matchedMappingIds[0] ?? "unmatched",
    claimsEvaluatedMetadata: ssoClaimsEvaluatedAuditMetadata(
      input.evaluation,
      input.normalizedEmail
    ),
    sessionCreatedMetadata: ssoSessionCreatedAuditMetadata({
      evaluation: input.evaluation,
      existingTeacher: input.existingTeacher,
      sessionDeviceName: input.sessionDeviceName,
      ssoTeacher: input.ssoTeacher,
      subject: input.subject
    })
  };
}

function createSsoSessionCreationArtifacts<Actor extends SsoSessionActorContext>(input: {
  context: SsoSessionRequestContext;
  dependencies: Pick<
    SsoSessionCreationWorkflowDependencies<Actor>,
    "actorFromSessionSubject" | "createAuditLogEntry" | "createSessionRecord"
  >;
  preparation: EnterpriseSsoSessionAllowedPreparation;
  request: CreateEnterpriseSsoSessionInput;
  snapshot: EnterpriseSnapshot;
}): {
  auditEntries: AuditLogEntry[];
  evaluation: SsoClaimsEvaluation;
  session: EnterpriseSession;
  snapshot: EnterpriseSnapshot;
} {
  const { evaluation, existingTeacher, normalizedEmail } = input.preparation.candidate;
  const { ssoTeacher, subject } = input.preparation.provisioningPlan;
  const session = input.dependencies.createSessionRecord(
    input.context,
    subject,
    input.request.deviceName
  );
  assertSsoSessionRecordTenantScoped(
    input.context,
    session,
    "SSO session record is not scoped to the request tenant."
  );
  const actor = input.dependencies.actorFromSessionSubject(
    input.context,
    subject,
    session.id
  );
  assertSsoSessionActorTenantScoped(input.context, actor);
  const auditPayloads = buildSsoSessionCreationAuditPayloads({
    evaluation,
    existingTeacher,
    normalizedEmail,
    sessionDeviceName: session.deviceName,
    ssoTeacher,
    subject
  });

  return {
    auditEntries: [
      input.dependencies.createAuditLogEntry(
        actor,
        "session.created",
        "session",
        session.id,
        auditPayloads.sessionCreatedMetadata
      ),
      input.dependencies.createAuditLogEntry(
        actor,
        "sso.claims.evaluated",
        "sso_claim_mapping",
        auditPayloads.claimsEvaluatedEntityId,
        auditPayloads.claimsEvaluatedMetadata
      )
    ],
    evaluation,
    session,
    snapshot: applySsoSessionCreation({
      existingTeacher,
      session,
      snapshot: input.snapshot,
      ssoTeacher
    })
  };
}

async function recordBlockedSsoSessionAttempt<Actor extends SsoSessionActorContext>(input: {
  context: SsoSessionRequestContext;
  dependencies: SsoSessionCreationWorkflowDependencies<Actor>;
  reason: string;
  snapshot: EnterpriseSnapshot;
  subject: EnterpriseSsoSessionSubject;
  usePostgresAuthoritativePersistence: boolean;
}): Promise<void> {
  if (!input.usePostgresAuthoritativePersistence) {
    await input.dependencies.recordBlockedSessionAttempt({
      snapshot: input.snapshot,
      context: input.context,
      subject: input.subject,
      reason: input.reason,
      source: "sso"
    });
    return;
  }

  if (!input.dependencies.persistSsoSessionCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative blocked SSO session persistence is required in production."
    );
  }

  const actor = input.dependencies.actorFromSessionSubject(input.context, input.subject);
  assertSsoSessionActorTenantScoped(input.context, actor);
  const now = new Date().toISOString();
  const notification = buildBlockedSessionNotification({
    tenantId: input.context.tenantId,
    subject: input.subject,
    reason: input.reason,
    now,
    idSuffix: `${Date.now()}_${randomUUID().slice(0, 8)}`
  });
  const auditEntry = input.dependencies.createAuditLogEntry(
    actor,
    "session.blocked",
    "session",
    input.subject.id,
    blockedSessionAuditMetadata({
      source: "sso",
      reason: input.reason,
      roles: input.subject.roles
    })
  );
  const persistedSnapshot = await input.dependencies.persistSsoSessionCreationToPostgres({
    auditLog: [auditEntry],
    snapshot: {
      ...input.snapshot,
      adminNotifications: [notification, ...input.snapshot.adminNotifications]
    }
  });

  assertSsoSessionSnapshotTenantScoped(input.context, persistedSnapshot);
}

export async function runSsoSessionCreationWorkflow<
  Actor extends SsoSessionActorContext
>(input: {
  baseSnapshot?: EnterpriseSnapshot;
  context: SsoSessionRequestContext;
  dependencies: SsoSessionCreationWorkflowDependencies<Actor>;
  request: CreateEnterpriseSsoSessionInput;
}): Promise<EnterpriseAuthResult> {
  const request = validateCreateEnterpriseSsoSessionInput(input.request);
  if (input.baseSnapshot) {
    assertSsoSessionSnapshotTenantScoped(input.context, input.baseSnapshot);
  }
  const usePostgresAuthoritativePersistence = assertSsoSessionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistSsoSessionCreationToPostgres:
      input.dependencies.persistSsoSessionCreationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertSsoSessionSnapshotTenantScoped(input.context, baselineSnapshot);
  const preparation = prepareSsoSessionCreation({
    contextTenantId: input.context.tenantId,
    now: new Date().toISOString(),
    request,
    resolveOrganizationUnitId: input.dependencies.resolveOrganizationUnitId,
    snapshot: baselineSnapshot
  });

  if (preparation.preflightBlock) {
    await recordBlockedSsoSessionAttempt({
      snapshot: baselineSnapshot,
      context: input.context,
      subject: preparation.preflightBlock.subject,
      reason: preparation.preflightBlock.reason,
      dependencies: input.dependencies,
      usePostgresAuthoritativePersistence
    });
    throw new EnterpriseRepositoryError(
      preparation.preflightBlock.status,
      preparation.preflightBlock.reason
    );
  }

  const capacityActor = input.dependencies.actorFromSessionSubject(
    input.context,
    preparation.capacitySubject
  );
  assertSsoSessionActorTenantScoped(input.context, capacityActor);

  if (preparation.shouldReserveStaffSeat) {
    await input.dependencies.assertStaffSeatCapacity(
      baselineSnapshot,
      capacityActor,
      1,
      preparation.organizationUnitId
    );
  }

  const policyBlockReason = input.dependencies.sessionPolicyBlockReason(
    baselineSnapshot,
    preparation.provisioningPlan.subject
  );

  if (policyBlockReason) {
    await recordBlockedSsoSessionAttempt({
      snapshot: baselineSnapshot,
      context: input.context,
      subject: preparation.provisioningPlan.subject,
      reason: policyBlockReason,
      dependencies: input.dependencies,
      usePostgresAuthoritativePersistence
    });
    throw new EnterpriseRepositoryError(409, policyBlockReason);
  }

  if (usePostgresAuthoritativePersistence) {
    const livePreparation = prepareSsoSessionCreation({
      contextTenantId: input.context.tenantId,
      now: new Date().toISOString(),
      request,
      resolveOrganizationUnitId: input.dependencies.resolveOrganizationUnitId,
      snapshot: baselineSnapshot
    });

    if (livePreparation.preflightBlock) {
      throw new EnterpriseRepositoryError(
        livePreparation.preflightBlock.status,
        livePreparation.preflightBlock.reason
      );
    }

    assertSsoSessionLiveCapacityPlanCovered({
      baseline: preparation,
      live: livePreparation
    });

    const livePolicyBlockReason = input.dependencies.sessionPolicyBlockReason(
      baselineSnapshot,
      livePreparation.provisioningPlan.subject
    );

    if (livePolicyBlockReason) {
      await recordBlockedSsoSessionAttempt({
        snapshot: baselineSnapshot,
        context: input.context,
        subject: livePreparation.provisioningPlan.subject,
        reason: livePolicyBlockReason,
        dependencies: input.dependencies,
        usePostgresAuthoritativePersistence
      });
      throw new EnterpriseRepositoryError(409, livePolicyBlockReason);
    }

    const artifacts = createSsoSessionCreationArtifacts({
      context: input.context,
      dependencies: input.dependencies,
      preparation: livePreparation,
      request,
      snapshot: baselineSnapshot
    });
    const persistedSnapshot =
      await input.dependencies.persistSsoSessionCreationToPostgres!({
        auditLog: artifacts.auditEntries,
        snapshot: artifacts.snapshot
      });
    assertSsoSessionSnapshotTenantScoped(input.context, persistedSnapshot);

    return {
      snapshot: persistedSnapshot,
      session: artifacts.session,
      ssoEvaluation: artifacts.evaluation
    };
  }

  let createdSession: EnterpriseSession | undefined;
  let finalEvaluation: SsoClaimsEvaluation | undefined;
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          organizationUnits: input.baseSnapshot.organizationUnits,
          sessions: input.baseSnapshot.sessions,
          sso: input.baseSnapshot.sso,
          ssoClaimMappings: input.baseSnapshot.ssoClaimMappings,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    assertSsoSessionSnapshotTenantScoped(input.context, liveSnapshot);
    const livePreparation = prepareSsoSessionCreation({
      contextTenantId: input.context.tenantId,
      now: new Date().toISOString(),
      request,
      resolveOrganizationUnitId: input.dependencies.resolveOrganizationUnitId,
      snapshot: liveSnapshot
    });

    if (livePreparation.preflightBlock) {
      throw new EnterpriseRepositoryError(
        livePreparation.preflightBlock.status,
        livePreparation.preflightBlock.reason
      );
    }

    assertSsoSessionLiveCapacityPlanCovered({
      baseline: preparation,
      live: livePreparation
    });

    const livePolicyBlockReason = input.dependencies.sessionPolicyBlockReason(
      liveSnapshot,
      livePreparation.provisioningPlan.subject
    );

    if (livePolicyBlockReason) {
      throw new EnterpriseRepositoryError(409, livePolicyBlockReason);
    }

    const artifacts = createSsoSessionCreationArtifacts({
      context: input.context,
      dependencies: input.dependencies,
      preparation: livePreparation,
      request,
      snapshot: liveSnapshot
    });
    createdSession = artifacts.session;
    finalEvaluation = artifacts.evaluation;

    return {
      ...stateToUpdate,
      snapshot: artifacts.snapshot,
      auditLog: [...artifacts.auditEntries, ...stateToUpdate.auditLog]
    };
  });

  if (!createdSession || !finalEvaluation) {
    throw new EnterpriseRepositoryError(500, "SSO session was not created.");
  }
  assertSsoSessionRecordTenantScoped(
    input.context,
    createdSession,
    "SSO session record is not scoped to the request tenant."
  );
  assertSsoSessionSnapshotTenantScoped(input.context, state.snapshot);

  return {
    snapshot: state.snapshot,
    session: createdSession,
    ssoEvaluation: finalEvaluation
  };
}
