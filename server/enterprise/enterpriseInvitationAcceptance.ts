import { randomUUID } from "crypto";
import type {
  AcceptEnterpriseInvitationInput,
  CreateEnterpriseInvitationInput,
  AuditAction,
  AuditLogEntry,
  EnterpriseAuthResult,
  EnterpriseInvitation,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface BuildAcceptedInvitationTeacherInput {
  contextTenantId: string;
  currentTeacher?: TeacherSeat;
  invitation: EnterpriseInvitation;
  now: string;
  teacherIdFactory?: () => string;
}

export interface InvitationAcceptanceSubject {
  email: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  roles: TeacherSeat["roles"];
}

export interface InvitationAcceptanceArtifacts {
  acceptedTeacher: TeacherSeat;
  subject: InvitationAcceptanceSubject;
}

export interface InvitationAcceptanceContext {
  ipAddress?: string;
  requestId?: string;
  tenantId: string;
  userAgent?: string;
}

export interface InvitationAcceptanceAuditActor {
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

export interface InvitationAcceptanceWorkflowDependencies<
  Actor extends InvitationAcceptanceAuditActor
> {
  actorFromSessionSubject: (
    context: InvitationAcceptanceContext,
    subject: InvitationAcceptanceSubject,
    sessionId?: string
  ) => Actor;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  createSessionRecord: (
    context: InvitationAcceptanceContext,
    subject: Pick<InvitationAcceptanceSubject, "email" | "id" | "name" | "roles">,
    deviceName: string
  ) => EnterpriseSession;
  loadState: () => Promise<EnterpriseStateFile>;
  recordBlockedSessionAttempt: (input: {
    context: InvitationAcceptanceContext;
    reason: string;
    snapshot: EnterpriseSnapshot;
    source: "invitation";
    subject: InvitationAcceptanceSubject;
  }) => Promise<void>;
  sessionPolicyBlockReason: (
    snapshot: EnterpriseSnapshot,
    subject: Pick<InvitationAcceptanceSubject, "email" | "roles">
  ) => string | undefined;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface InvitationCreationWorkflowActor {
  id: string;
  name: string;
  organizationUnitId?: string;
  tenantId: string;
}

export interface InvitationCreationWorkflowDependencies<
  Actor extends InvitationCreationWorkflowActor
> {
  assertStaffSeatCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    projectedAdditionalSeats: number,
    organizationUnitId?: string
  ) => Promise<void>;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  codeFactory?: () => string;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isBillableSeatStatus: (status: TeacherSeat["status"]) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  invitationIdFactory?: () => string;
  teacherIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface InvitationRevocationWorkflowDependencies<
  Actor extends InvitationCreationWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export type BuildInvitationAcceptanceArtifactsInput = BuildAcceptedInvitationTeacherInput;

export interface ApplyInvitationAcceptanceStatePatchInput {
  acceptedAt: string;
  acceptedTeacher: TeacherSeat;
  auditEntries: AuditLogEntry[];
  currentTeacher?: TeacherSeat;
  invitationId: string;
  session: EnterpriseSession;
  state: EnterpriseStateFile;
}

export interface BuildEnterpriseInvitationCreationArtifactsInput {
  actor: {
    id: string;
    name: string;
    tenantId: string;
  };
  codeFactory?: () => string;
  email: string;
  existingTeacher?: TeacherSeat;
  input: CreateEnterpriseInvitationInput;
  invitationIdFactory?: () => string;
  now: string;
  organizationUnitId?: string;
  roles: TeacherSeat["roles"];
  teacherIdFactory?: () => string;
}

export interface EnterpriseInvitationCreationArtifacts {
  invitation: EnterpriseInvitation;
  invitedTeacher: TeacherSeat;
}

export interface InvitationAcceptancePreflightReady {
  currentTeacher?: TeacherSeat;
  invitation: EnterpriseInvitation;
}

export interface InvitationAcceptancePreflightBlock {
  expiredInvitationId?: string;
  message: string;
  statusCode: 403 | 404 | 409;
}

function findEnterpriseInvitationOrThrow(
  snapshot: EnterpriseSnapshot,
  invitationId: string
): EnterpriseInvitation {
  const invitation = snapshot.invitations.find((item) => item.id === invitationId);

  if (!invitation) {
    throw new EnterpriseRepositoryError(404, "Invitation was not found.");
  }

  return invitation;
}

function assertEnterpriseInvitationRevocable(invitation: EnterpriseInvitation): void {
  if (invitation.status !== "pending") {
    throw new EnterpriseRepositoryError(409, "Only pending invitations can be revoked.");
  }
}

export function revokeEnterpriseInvitationState(input: {
  actorName: string;
  invitation: EnterpriseInvitation;
  revokedAt: string;
}): EnterpriseInvitation {
  return {
    ...input.invitation,
    status: "revoked",
    revokedAt: input.revokedAt,
    revokedByName: input.actorName
  };
}

export function invitationRevokedAuditMetadata(
  invitation: EnterpriseInvitation
): AuditLogEntry["metadata"] {
  return {
    email: invitation.email
  };
}

export function preflightInvitationAcceptance(input: {
  acceptance: AcceptEnterpriseInvitationInput;
  contextTenantId: string;
  nowMs?: number;
  snapshot: EnterpriseSnapshot;
}): InvitationAcceptancePreflightReady | InvitationAcceptancePreflightBlock {
  const invitation = input.snapshot.invitations.find(
    (item) => item.id === input.acceptance.invitationId
  );

  if (!invitation || invitation.tenantId !== input.contextTenantId) {
    return {
      message: "Invitation was not found.",
      statusCode: 404
    };
  }

  if (invitation.status !== "pending") {
    return {
      message: "Invitation is not pending.",
      statusCode: 409
    };
  }

  if (new Date(invitation.expiresAt).getTime() <= (input.nowMs ?? Date.now())) {
    return {
      expiredInvitationId: invitation.id,
      message: "Invitation has expired.",
      statusCode: 409
    };
  }

  if (input.acceptance.acceptanceCode.trim().toUpperCase() !== invitation.tokenPreview.toUpperCase()) {
    return {
      message: "Invitation code is invalid.",
      statusCode: 403
    };
  }

  return {
    currentTeacher: input.snapshot.teachers.find(
      (teacher) => teacher.email.toLowerCase() === invitation.email.toLowerCase()
    ),
    invitation
  };
}

export function isInvitationAcceptancePreflightBlock(
  result: InvitationAcceptancePreflightReady | InvitationAcceptancePreflightBlock
): result is InvitationAcceptancePreflightBlock {
  return "statusCode" in result;
}

export function applyExpiredInvitationAcceptance(
  snapshot: EnterpriseSnapshot,
  invitationId: string
): EnterpriseSnapshot {
  return {
    ...snapshot,
    invitations: snapshot.invitations.map((item) =>
      item.id === invitationId ? { ...item, status: "expired" as const } : item
    )
  };
}

export function buildEnterpriseInvitationCreationArtifacts(
  input: BuildEnterpriseInvitationCreationArtifactsInput
): EnterpriseInvitationCreationArtifacts {
  const teacherName = input.input.name?.trim() || input.email.split("@")[0] || "Invited teacher";
  const invitation: EnterpriseInvitation = {
    id: input.invitationIdFactory?.() ?? defaultInvitationId(),
    tenantId: input.actor.tenantId,
    email: input.email,
    name: input.input.name?.trim() || undefined,
    roles: input.roles,
    organizationUnitId: input.organizationUnitId,
    status: "pending",
    tokenPreview: input.codeFactory?.() ?? defaultInvitationCode(),
    invitedById: input.actor.id,
    invitedByName: input.actor.name,
    createdAt: input.now,
    expiresAt: new Date(
      new Date(input.now).getTime() + input.input.expiresInDays * 24 * 60 * 60 * 1000
    ).toISOString()
  };
  const invitedTeacher: TeacherSeat = input.existingTeacher
    ? {
        ...input.existingTeacher,
        name: input.input.name?.trim() || input.existingTeacher.name,
        organizationUnitId: input.organizationUnitId,
        roles: input.roles,
        status: "invited",
        lastActiveAt: input.now,
        deprovisionedAt: undefined,
        deprovisionedByName: undefined,
        deprovisionReason: undefined
      }
    : {
        id: input.teacherIdFactory?.() ?? defaultInvitedTeacherId(),
        tenantId: input.actor.tenantId,
        name: teacherName,
        email: input.email,
        organizationUnitId: input.organizationUnitId,
        roles: input.roles,
        status: "invited",
        resourcesCreated: 0,
        lastActiveAt: input.now
      };

  return {
    invitation,
    invitedTeacher
  };
}

export function applyEnterpriseInvitationCreationSnapshotPatch(input: {
  existingTeacher?: TeacherSeat;
  invitation: EnterpriseInvitation;
  invitedTeacher: TeacherSeat;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    invitations: [input.invitation, ...input.snapshot.invitations],
    teachers: input.existingTeacher
      ? input.snapshot.teachers.map((teacher) =>
          teacher.id === input.existingTeacher?.id ? input.invitedTeacher : teacher
        )
      : [input.invitedTeacher, ...input.snapshot.teachers]
  };
}

export function assertEnterpriseInvitationEmailDomain(
  snapshot: EnterpriseSnapshot,
  email: string
): void {
  const emailDomain = email.split("@")[1]?.toLowerCase();

  if (
    emailDomain &&
    snapshot.securityPolicy.allowedEmailDomains.length &&
    !snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain)
  ) {
    throw new EnterpriseRepositoryError(403, "Invitation email domain is not allowed for this tenant.");
  }
}

export function assertEnterpriseInvitationCreationAllowed(input: {
  existingPendingInvitation?: EnterpriseInvitation;
  existingTeacher?: TeacherSeat;
}): void {
  if (input.existingPendingInvitation) {
    throw new EnterpriseRepositoryError(409, "A pending invitation already exists for this email.");
  }

  if (input.existingTeacher?.status === "active") {
    throw new EnterpriseRepositoryError(409, "This staff member already has an active seat.");
  }
}

export function enterpriseInvitationCreatedAuditMetadata(input: {
  invitation: EnterpriseInvitation;
}): Record<string, null | string> {
  return {
    email: input.invitation.email,
    expiresAt: input.invitation.expiresAt,
    organizationUnitId: input.invitation.organizationUnitId || null,
    roles: input.invitation.roles.join(",")
  };
}

export async function runEnterpriseInvitationCreationWorkflow<
  Actor extends InvitationCreationWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: InvitationCreationWorkflowDependencies<Actor>;
  request: CreateEnterpriseInvitationInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const email = input.request.email.trim().toLowerCase();
  const roles = normalizeStaffRoles(input.request.roles, false);

  const organizationUnitId = input.dependencies.resolveOrganizationUnitId(
    baselineSnapshot,
    input.request.organizationUnitId || input.actor.organizationUnitId
  );

  assertEnterpriseInvitationEmailDomain(baselineSnapshot, email);

  const existingPendingInvitation = baselineSnapshot.invitations.find(
    (invitation) => invitation.email === email && invitation.status === "pending"
  );
  const existingTeacher = baselineSnapshot.teachers.find(
    (teacher) => teacher.email.toLowerCase() === email
  );

  assertEnterpriseInvitationCreationAllowed({
    existingPendingInvitation,
    existingTeacher
  });

  if (existingTeacher) {
    input.dependencies.assertTenantScoped(input.actor, existingTeacher.tenantId);
  }

  await input.dependencies.assertStaffSeatCapacity(
    baselineSnapshot,
    input.actor,
    !existingTeacher || !input.dependencies.isBillableSeatStatus(existingTeacher.status) ? 1 : 0,
    organizationUnitId
  );

  const now = new Date().toISOString();
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          invitations: input.baseSnapshot.invitations,
          organizationUnits: input.baseSnapshot.organizationUnits,
          securityPolicy: input.baseSnapshot.securityPolicy,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    const latestPendingInvitation = liveSnapshot.invitations.find(
      (invitation) => invitation.email === email && invitation.status === "pending"
    );
    const latestExistingTeacher = liveSnapshot.teachers.find(
      (teacher) => teacher.email.toLowerCase() === email
    );

    assertEnterpriseInvitationCreationAllowed({
      existingPendingInvitation: latestPendingInvitation,
      existingTeacher: latestExistingTeacher
    });

    if (latestExistingTeacher) {
      input.dependencies.assertTenantScoped(input.actor, latestExistingTeacher.tenantId);
    }

    const { invitation, invitedTeacher } = buildEnterpriseInvitationCreationArtifacts({
      actor: input.actor,
      codeFactory: input.dependencies.codeFactory,
      email,
      existingTeacher: latestExistingTeacher,
      input: input.request,
      invitationIdFactory: input.dependencies.invitationIdFactory,
      now,
      organizationUnitId,
      roles,
      teacherIdFactory: input.dependencies.teacherIdFactory
    });

    return {
      ...stateToUpdate,
      snapshot: applyEnterpriseInvitationCreationSnapshotPatch({
        existingTeacher: latestExistingTeacher,
        invitation,
        invitedTeacher,
        snapshot: liveSnapshot
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "invitation.created",
          "invitation",
          invitation.id,
          enterpriseInvitationCreatedAuditMetadata({ invitation })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export function buildAcceptedInvitationTeacher(
  input: BuildAcceptedInvitationTeacherInput
): TeacherSeat {
  return input.currentTeacher
    ? {
        ...input.currentTeacher,
        tenantId: input.contextTenantId,
        name: input.invitation.name || input.currentTeacher.name,
        organizationUnitId:
          input.invitation.organizationUnitId || input.currentTeacher.organizationUnitId,
        roles: input.invitation.roles,
        status: "active",
        lastActiveAt: input.now,
        deprovisionedAt: undefined,
        deprovisionedByName: undefined,
        deprovisionReason: undefined
      }
    : {
        id: (input.teacherIdFactory ?? defaultAcceptedTeacherId)(),
        tenantId: input.contextTenantId,
        name: input.invitation.name || input.invitation.email.split("@")[0] || "Teacher",
        email: input.invitation.email,
        organizationUnitId: input.invitation.organizationUnitId,
        roles: input.invitation.roles,
        status: "active",
        resourcesCreated: 0,
        lastActiveAt: input.now
      };
}

export function invitationAcceptanceSubject(
  teacher: TeacherSeat
): InvitationAcceptanceSubject {
  return {
    id: teacher.id,
    name: teacher.name,
    email: teacher.email,
    roles: teacher.roles,
    organizationUnitId: teacher.organizationUnitId
  };
}

export function buildInvitationAcceptanceArtifacts(
  input: BuildInvitationAcceptanceArtifactsInput
): InvitationAcceptanceArtifacts {
  const acceptedTeacher = buildAcceptedInvitationTeacher(input);

  return {
    acceptedTeacher,
    subject: invitationAcceptanceSubject(acceptedTeacher)
  };
}

export function applyInvitationAcceptance(input: {
  acceptedAt: string;
  acceptedTeacher: TeacherSeat;
  currentTeacher?: TeacherSeat;
  invitationId: string;
  session: EnterpriseSession;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    invitations: input.snapshot.invitations.map((item) =>
      item.id === input.invitationId
        ? {
            ...item,
            status: "accepted" as const,
            acceptedAt: input.acceptedAt,
            acceptedByUserId: input.acceptedTeacher.id
          }
        : item
    ),
    teachers: input.currentTeacher
      ? input.snapshot.teachers.map((teacher) =>
          teacher.id === input.currentTeacher?.id ? input.acceptedTeacher : teacher
        )
      : [input.acceptedTeacher, ...input.snapshot.teachers],
    sessions: [input.session, ...input.snapshot.sessions]
  };
}

export function applyInvitationAcceptanceStatePatch(
  input: ApplyInvitationAcceptanceStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyInvitationAcceptance({
      acceptedAt: input.acceptedAt,
      acceptedTeacher: input.acceptedTeacher,
      currentTeacher: input.currentTeacher,
      invitationId: input.invitationId,
      session: input.session,
      snapshot: input.state.snapshot
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export async function runInvitationAcceptanceWorkflow<
  Actor extends InvitationAcceptanceAuditActor
>(input: {
  acceptance: AcceptEnterpriseInvitationInput;
  baseSnapshot?: EnterpriseSnapshot;
  context: InvitationAcceptanceContext;
  dependencies: InvitationAcceptanceWorkflowDependencies<Actor>;
}): Promise<EnterpriseAuthResult> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const preflight = preflightInvitationAcceptance({
    acceptance: input.acceptance,
    contextTenantId: input.context.tenantId,
    snapshot: baselineSnapshot
  });

  if (isInvitationAcceptancePreflightBlock(preflight)) {
    const expiredInvitationId = preflight.expiredInvitationId;

    if (expiredInvitationId) {
      await input.dependencies.updateState((stateToUpdate) => {
        const liveSnapshot = input.baseSnapshot
          ? {
              ...stateToUpdate.snapshot,
              invitations: input.baseSnapshot.invitations
            }
          : stateToUpdate.snapshot;

        return {
          ...stateToUpdate,
          snapshot: applyExpiredInvitationAcceptance(
            liveSnapshot,
            expiredInvitationId
          )
        };
      });
    }

    throw new EnterpriseRepositoryError(preflight.statusCode, preflight.message);
  }

  const { currentTeacher, invitation } = preflight;
  const now = new Date().toISOString();
  const { acceptedTeacher, subject: acceptedSubject } = buildInvitationAcceptanceArtifacts({
    contextTenantId: input.context.tenantId,
    currentTeacher,
    invitation,
    now
  });
  const blockReason = input.dependencies.sessionPolicyBlockReason(
    baselineSnapshot,
    acceptedSubject
  );

  if (blockReason) {
    await input.dependencies.recordBlockedSessionAttempt({
      snapshot: baselineSnapshot,
      context: input.context,
      subject: acceptedSubject,
      reason: blockReason,
      source: "invitation"
    });
    throw new EnterpriseRepositoryError(409, blockReason);
  }

  const session = input.dependencies.createSessionRecord(
    input.context,
    {
      id: acceptedSubject.id,
      name: acceptedSubject.name,
      email: acceptedSubject.email,
      roles: acceptedSubject.roles
    },
    input.acceptance.deviceName
  );
  const actor = input.dependencies.actorFromSessionSubject(
    input.context,
    acceptedSubject,
    session.id
  );
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          invitations: input.baseSnapshot.invitations,
          sessions: input.baseSnapshot.sessions,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    return applyInvitationAcceptanceStatePatch({
      acceptedAt: now,
      acceptedTeacher,
      auditEntries: [
        input.dependencies.createAuditLogEntry(
          actor,
          "session.created",
          "session",
          session.id,
          invitationSessionCreatedAuditMetadata({
            deviceName: session.deviceName,
            teacherId: acceptedTeacher.id
          })
        ),
        input.dependencies.createAuditLogEntry(
          actor,
          "invitation.accepted",
          "invitation",
          invitation.id,
          invitationAcceptedAuditMetadata({
            invitation,
            teacherId: acceptedTeacher.id
          })
        )
      ],
      currentTeacher,
      invitationId: invitation.id,
      session,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  return {
    snapshot: state.snapshot,
    session
  };
}

export async function runEnterpriseInvitationRevocationWorkflow<
  Actor extends InvitationCreationWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: InvitationRevocationWorkflowDependencies<Actor>;
  invitationId: string;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const invitation = findEnterpriseInvitationOrThrow(
    baselineSnapshot,
    input.invitationId
  );

  input.dependencies.assertTenantScoped(input.actor, invitation.tenantId);
  assertEnterpriseInvitationRevocable(invitation);

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          invitations: input.baseSnapshot.invitations
        }
      : stateToUpdate.snapshot;
    const liveInvitation = findEnterpriseInvitationOrThrow(
      liveSnapshot,
      input.invitationId
    );

    input.dependencies.assertTenantScoped(input.actor, liveInvitation.tenantId);
    assertEnterpriseInvitationRevocable(liveInvitation);

    const revokedAt = new Date().toISOString();
    const revokedInvitation = revokeEnterpriseInvitationState({
      actorName: input.actor.name,
      invitation: liveInvitation,
      revokedAt
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        invitations: liveSnapshot.invitations.map((item) =>
          item.id === input.invitationId ? revokedInvitation : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "invitation.revoked",
          "invitation",
          input.invitationId,
          invitationRevokedAuditMetadata(liveInvitation)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export function invitationAcceptedAuditMetadata(input: {
  invitation: EnterpriseInvitation;
  teacherId: string;
}): Record<string, string> {
  return {
    email: input.invitation.email,
    teacherId: input.teacherId
  };
}

export function invitationSessionCreatedAuditMetadata(input: {
  deviceName: string;
  teacherId: string;
}): Record<string, string> {
  return {
    userId: input.teacherId,
    deviceName: input.deviceName
  };
}

function defaultAcceptedTeacherId(): string {
  return `teacher_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function defaultInvitationId(): string {
  return `invite_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function defaultInvitedTeacherId(): string {
  return `teacher_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function defaultInvitationCode(): string {
  return randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}
