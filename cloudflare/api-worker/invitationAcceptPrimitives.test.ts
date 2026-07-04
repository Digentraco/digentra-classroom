import { describe, expect, it } from "vitest";
import {
  assertWorkerInvitationAcceptedPersisted,
  assertWorkerInvitationAcceptedStaffPersisted,
  assertWorkerInvitationSessionPersisted,
  invitationAcceptedAuditMetadata,
  invitationSessionCreatedAuditMetadata,
  type InvitationAcceptPersistenceErrorCode,
  type WorkerInvitationAcceptInvitation,
  type WorkerInvitationAcceptSession,
  type WorkerInvitationAcceptStaff
} from "./invitationAcceptPrimitives";

class TestInvitationAcceptError extends Error {
  readonly code: InvitationAcceptPersistenceErrorCode;

  constructor(code: InvitationAcceptPersistenceErrorCode) {
    super(code);
    this.code = code;
  }
}

function createError(code: InvitationAcceptPersistenceErrorCode): Error {
  return new TestInvitationAcceptError(code);
}

function acceptedStaff(
  overrides: Partial<WorkerInvitationAcceptStaff> = {}
): WorkerInvitationAcceptStaff {
  return {
    email: "teacher@northview.edu",
    externalKey: "teacher_northview_001",
    metadata: {
      source: "worker.invitation_acceptance"
    },
    status: "active",
    ...overrides
  };
}

function acceptedInvitation(
  overrides: Partial<WorkerInvitationAcceptInvitation> = {}
): WorkerInvitationAcceptInvitation {
  return {
    acceptedAt: "2026-07-05T16:10:00.000Z",
    acceptedByUserId: "teacher_northview_001",
    email: "teacher@northview.edu",
    id: "invitation_teacher_001",
    status: "accepted",
    ...overrides
  };
}

function acceptedSession(
  overrides: Partial<WorkerInvitationAcceptSession> = {}
): WorkerInvitationAcceptSession {
  return {
    id: "session_invitation_accept_001",
    status: "active",
    userId: "teacher_northview_001",
    ...overrides
  };
}

describe("Worker invitation accept primitives", () => {
  it("accepts persisted active staff with invitation acceptance metadata", () => {
    const staff = acceptedStaff();

    expect(
      assertWorkerInvitationAcceptedStaffPersisted({
        email: "teacher@northview.edu",
        errorFactory: createError,
        staff,
        staffExternalKey: "teacher_northview_001"
      })
    ).toBe(staff);
  });

  it("fails closed for staff rows that do not prove active invitation acceptance", () => {
    expect(() =>
      assertWorkerInvitationAcceptedStaffPersisted({
        email: "teacher@northview.edu",
        errorFactory: createError,
        staff: acceptedStaff({
          metadata: {
            source: "worker.invitation"
          }
        }),
        staffExternalKey: "teacher_northview_001"
      })
    ).toThrow("invitation_accept_staff_not_persisted");

    expect(() =>
      assertWorkerInvitationAcceptedStaffPersisted({
        email: "teacher@northview.edu",
        errorFactory: createError,
        staff: acceptedStaff({
          status: "invited"
        }),
        staffExternalKey: "teacher_northview_001"
      })
    ).toThrow("invitation_accept_staff_not_persisted");
  });

  it("accepts persisted invitation acceptance and rejects mismatched lifecycle fields", () => {
    const invitation = acceptedInvitation();

    expect(
      assertWorkerInvitationAcceptedPersisted({
        acceptedAt: "2026-07-05T16:10:00.000Z",
        acceptedByUserId: "teacher_northview_001",
        errorFactory: createError,
        invitation,
        invitationId: "invitation_teacher_001"
      })
    ).toBe(invitation);

    expect(() =>
      assertWorkerInvitationAcceptedPersisted({
        acceptedAt: "2026-07-05T16:10:00.000Z",
        acceptedByUserId: "teacher_northview_001",
        errorFactory: createError,
        invitation: acceptedInvitation({
          status: "pending"
        }),
        invitationId: "invitation_teacher_001"
      })
    ).toThrow("invitation_accept_not_persisted");
  });

  it("accepts active persisted sessions and rejects wrong session authority", () => {
    const session = acceptedSession();

    expect(
      assertWorkerInvitationSessionPersisted({
        errorFactory: createError,
        session,
        sessionId: "session_invitation_accept_001",
        userId: "teacher_northview_001"
      })
    ).toBe(session);

    expect(() =>
      assertWorkerInvitationSessionPersisted({
        errorFactory: createError,
        session: acceptedSession({
          userId: "other_teacher"
        }),
        sessionId: "session_invitation_accept_001",
        userId: "teacher_northview_001"
      })
    ).toThrow("invitation_accept_session_not_persisted");
  });

  it("builds sealed audit metadata without invitation tokens or raw session proof", () => {
    expect(
      invitationSessionCreatedAuditMetadata({
        deviceName: "Managed MacBook Pro",
        teacherId: "teacher_northview_001"
      })
    ).toEqual({
      deviceName: "Managed MacBook Pro",
      userId: "teacher_northview_001"
    });
    expect(
      invitationAcceptedAuditMetadata({
        invitation: acceptedInvitation(),
        teacherId: "teacher_northview_001"
      })
    ).toEqual({
      email: "teacher@northview.edu",
      teacherId: "teacher_northview_001"
    });
  });
});
