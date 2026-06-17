import {
  AccessReviewFinding,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot
} from "./types";

const privilegedReviewPermissions = new Set([
  "security.manage",
  "data.manage",
  "billing.manage",
  "implementation.manage",
  "reports.export"
]);

export function privilegedRolesForSnapshot(snapshot: EnterpriseSnapshot): Set<EnterpriseRole> {
  return new Set(
    snapshot.rolePermissions
      .filter((item) => item.permissions.some((permission) => privilegedReviewPermissions.has(permission)))
      .map((item) => item.role)
  );
}

function createLocalAccessReviewFinding(
  input: Omit<AccessReviewFinding, "id" | "status">
): AccessReviewFinding {
  return {
    id: `local_access_finding_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    status: "open",
    ...input
  };
}

export function buildLocalAccessReviewFindings(snapshot: EnterpriseSnapshot): AccessReviewFinding[] {
  const findings: AccessReviewFinding[] = [];
  const privilegedRoles = privilegedRolesForSnapshot(snapshot);
  const activeSessions = snapshot.sessions.filter((session) => session.status === "active");
  const sessionsByUserId = new Map<string, EnterpriseSession[]>();

  activeSessions.forEach((session) => {
    sessionsByUserId.set(session.userId, [...(sessionsByUserId.get(session.userId) ?? []), session]);

    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      findings.push(
        createLocalAccessReviewFinding({
          severity: "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session",
          issue: "Active session has passed its expiration time.",
          recommendedAction: "Revoke or expire the stale session before completing access review."
        })
      );
    }
  });

  snapshot.teachers.forEach((teacher) => {
    const teacherSessions = sessionsByUserId.get(teacher.id) ?? [];

    if (teacher.status !== "active" && teacherSessions.length) {
      findings.push(
        createLocalAccessReviewFinding({
          severity: "critical",
          userId: teacher.id,
          userName: teacher.name,
          userType: "teacher",
          issue: "Inactive staff account still has active sessions.",
          recommendedAction: "Revoke active sessions or deprovision the account before attestation."
        })
      );
    }

    if (teacher.status === "active" && teacher.roles.some((role) => privilegedRoles.has(role))) {
      findings.push(
        createLocalAccessReviewFinding({
          severity: teacher.roles.includes("school_admin") || teacher.roles.includes("curriculum_lead")
            ? "info"
            : "warning",
          userId: teacher.id,
          userName: teacher.name,
          userType: "teacher",
          issue: `Staff account holds privileged role(s): ${teacher.roles
            .filter((role) => privilegedRoles.has(role))
            .join(", ")}.`,
          recommendedAction: "Confirm privileged access is still needed for this review period."
        })
      );
    }
  });

  snapshot.students.forEach((student) => {
    const studentSessions = sessionsByUserId.get(student.id) ?? [];

    if (student.status !== "active" && studentSessions.length) {
      findings.push(
        createLocalAccessReviewFinding({
          severity: "critical",
          userId: student.id,
          userName: student.name,
          userType: "student",
          issue: "Inactive student account still has active sessions.",
          recommendedAction: "Revoke active sessions before completing access review."
        })
      );
    }
  });

  snapshot.rolePermissions.forEach((roleItem) => {
    if (
      ["teacher", "student", "reviewer"].includes(roleItem.role) &&
      roleItem.permissions.some((permission) => privilegedReviewPermissions.has(permission))
    ) {
      findings.push(
        createLocalAccessReviewFinding({
          severity: "critical",
          userType: "role",
          issue: `${roleItem.role} role includes privileged enterprise permission(s).`,
          recommendedAction: "Remove privileged permissions from broad or student-facing roles."
        })
      );
    }
  });

  return findings;
}
