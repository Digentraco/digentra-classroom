export type InvitationAcceptPersistenceErrorCode =
  | "invitation_accept_not_persisted"
  | "invitation_accept_session_not_persisted"
  | "invitation_accept_staff_not_persisted";

export type InvitationAcceptPersistenceErrorFactory = (
  code: InvitationAcceptPersistenceErrorCode
) => Error;

export type WorkerInvitationAcceptStaff = {
  email: string;
  externalKey: string;
  metadata: Record<string, unknown>;
  status: string;
};

export type WorkerInvitationAcceptInvitation = {
  acceptedAt?: string;
  acceptedByUserId?: string;
  email: string;
  id: string;
  status: string;
};

export type WorkerInvitationAcceptSession = {
  id: string;
  status: string;
  userId: string;
};

export function assertWorkerInvitationAcceptedStaffPersisted<
  Staff extends WorkerInvitationAcceptStaff
>(input: {
  email: string;
  errorFactory: InvitationAcceptPersistenceErrorFactory;
  staff: Staff | undefined;
  staffExternalKey: string;
}): Staff {
  if (
    !input.staff ||
    input.staff.externalKey !== input.staffExternalKey ||
    input.staff.email.toLowerCase() !== input.email ||
    input.staff.status !== "active"
  ) {
    throw input.errorFactory("invitation_accept_staff_not_persisted");
  }

  if (input.staff.metadata.source !== "worker.invitation_acceptance") {
    throw input.errorFactory("invitation_accept_staff_not_persisted");
  }

  return input.staff;
}

export function assertWorkerInvitationAcceptedPersisted<
  Invitation extends WorkerInvitationAcceptInvitation
>(input: {
  acceptedAt: string;
  acceptedByUserId: string;
  errorFactory: InvitationAcceptPersistenceErrorFactory;
  invitation: Invitation | undefined;
  invitationId: string;
}): Invitation {
  if (
    !input.invitation ||
    input.invitation.id !== input.invitationId ||
    input.invitation.status !== "accepted" ||
    input.invitation.acceptedAt !== input.acceptedAt ||
    input.invitation.acceptedByUserId !== input.acceptedByUserId
  ) {
    throw input.errorFactory("invitation_accept_not_persisted");
  }

  return input.invitation;
}

export function invitationAcceptedAuditMetadata(input: {
  invitation: WorkerInvitationAcceptInvitation;
  teacherId: string;
}): Record<string, string | number | boolean | null> {
  return {
    email: input.invitation.email,
    teacherId: input.teacherId
  };
}

export function invitationSessionCreatedAuditMetadata(input: {
  deviceName: string;
  teacherId: string;
}): Record<string, string | number | boolean | null> {
  return {
    deviceName: input.deviceName,
    userId: input.teacherId
  };
}

export function assertWorkerInvitationSessionPersisted<
  Session extends WorkerInvitationAcceptSession
>(input: {
  errorFactory: InvitationAcceptPersistenceErrorFactory;
  session: Session | undefined;
  sessionId: string;
  userId: string;
}): Session {
  if (
    !input.session ||
    input.session.id !== input.sessionId ||
    input.session.userId !== input.userId ||
    input.session.status !== "active"
  ) {
    throw input.errorFactory("invitation_accept_session_not_persisted");
  }

  return input.session;
}
