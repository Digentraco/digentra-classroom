import type {
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

type EnterpriseSessionIdentitySnapshot = Pick<
  Partial<EnterpriseSnapshot>,
  "user" | "teachers" | "students"
>;

export function normalizeEnterpriseSessions(
  sessions: EnterpriseSession[] | undefined,
  snapshot: EnterpriseSessionIdentitySnapshot,
  options: {
    fallbackSessions?: EnterpriseSession[];
    tenantId: string;
  }
): EnterpriseSession[] {
  const teacherById = new Map((snapshot.teachers ?? []).map((teacher) => [teacher.id, teacher]));
  const studentById = new Map((snapshot.students ?? []).map((student) => [student.id, student]));

  return (sessions ?? options.fallbackSessions ?? []).map((session) => {
    if (session.userId === snapshot.user?.id) {
      return {
        ...session,
        tenantId: session.tenantId ?? options.tenantId,
        userName: snapshot.user.name,
        userEmail: snapshot.user.email,
        roles: snapshot.user.roles
      };
    }

    const teacher = teacherById.get(session.userId);
    if (teacher) {
      return {
        ...session,
        tenantId: session.tenantId ?? options.tenantId,
        userName: teacher.name,
        userEmail: teacher.email,
        roles: teacher.roles ?? (["teacher"] as EnterpriseRole[])
      };
    }

    const student = studentById.get(session.userId);
    if (student) {
      return {
        ...session,
        tenantId: session.tenantId ?? options.tenantId,
        userName: student.name,
        roles: ["student"] as EnterpriseRole[]
      };
    }

    return {
      ...session,
      tenantId: session.tenantId ?? options.tenantId
    };
  });
}
