import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  buildIdentityUserMirrorRows,
  resolveInvitationTokenPreview
} from "./enterprisePostgresIdentityWrites";

describe("buildIdentityUserMirrorRows", () => {
  it("keeps duplicate staff emails canonical while preserving teacher identity metadata", () => {
    const snapshot = {
      students: [
        {
          activeAssignments: 2,
          classroomId: "class_001",
          gradeLevel: "5",
          id: "student_001",
          name: "Student One",
          status: "active"
        }
      ],
      teachers: [
        {
          email: "aylin.demir@northview.edu",
          id: "teacher_001",
          lastActiveAt: "2026-06-17T00:00:00.000Z",
          name: "Aylin Demir",
          resourcesCreated: 12,
          roles: ["teacher"],
          status: "active"
        }
      ],
      user: {
        email: "aylin.demir@northview.edu",
        id: "user_001",
        mode: "teacher",
        name: "Aylin Demir",
        roles: ["owner"]
      }
    } as unknown as EnterpriseSnapshot;

    const rows = buildIdentityUserMirrorRows(snapshot);
    const teacher = rows.find((row) => row.externalKey === "teacher_001");

    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.externalKey === "user_001")?.email).toBe(
      "aylin.demir@northview.edu"
    );
    expect(teacher?.email).toBeUndefined();
    expect(teacher?.metadata).toMatchObject({
      duplicateEmailOwnerId: "user_001",
      originalEmail: "aylin.demir@northview.edu"
    });
  });
});

describe("resolveInvitationTokenPreview", () => {
  it("preserves explicit invitation token previews for live acceptance flows", () => {
    expect(resolveInvitationTokenPreview({
      id: "invite_unit",
      tokenPreview: " ABC123 "
    })).toBe("ABC123");
  });

  it("derives a non-null legacy preview when stale snapshot invitations lack token previews", () => {
    expect(resolveInvitationTokenPreview({
      id: "invite_stale",
      tokenPreview: undefined as unknown as string
    })).toBe("legacy:invite_stale");
  });
});
