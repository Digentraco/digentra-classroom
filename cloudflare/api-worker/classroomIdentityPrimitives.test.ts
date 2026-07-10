import { describe, expect, it } from "vitest";

import {
  createClassroomInputFromRequest,
  workerClassroomGradeLevel,
  workerClassroomStudentCount,
  workerClassroomSubjectFocus
} from "./classroomIdentityPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/classrooms", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected classroom identity body rejection");
}

describe("Worker classroom identity primitives", () => {
  it("normalizes classroom fields and deduplicates subject focus", async () => {
    await expect(
      createClassroomInputFromRequest(
        jsonRequest(JSON.stringify({
          gradeLevel: "  Grade 8  ",
          name: "  Science Lab  ",
          organizationUnitId: "  school.main  ",
          studentCount: 24,
          subjectFocus: ["science", "history", "science"],
          teacherId: "  teacher.primary:01  "
        }))
      )
    ).resolves.toEqual({
      gradeLevel: "Grade 8",
      name: "Science Lab",
      organizationUnitId: "school.main",
      studentCount: 24,
      subjectFocus: ["science", "history"],
      teacherId: "teacher.primary:01"
    });
  });

  it("defaults student count and omits an absent organization unit", async () => {
    await expect(
      createClassroomInputFromRequest(
        jsonRequest(JSON.stringify({
          gradeLevel: "8",
          name: "Science Lab",
          subjectFocus: ["science"],
          teacherId: "teacher_01"
        }))
      )
    ).resolves.toEqual({
      gradeLevel: "8",
      name: "Science Lab",
      studentCount: 0,
      subjectFocus: ["science"],
      teacherId: "teacher_01"
    });
  });

  it("accepts exact field boundaries and the complete subject vocabulary", async () => {
    const gradeLevel = "g".repeat(40);
    const name = "n".repeat(120);
    const organizationUnitId = "o".repeat(160);
    const teacherId = "t".repeat(160);
    const subjectFocus = [
      "science",
      "social_studies",
      "history",
      "geography",
      "english_language_arts",
      "esl",
      "general",
      "general"
    ];

    expect(workerClassroomGradeLevel(`  ${gradeLevel}  `)).toBe(gradeLevel);
    expect(workerClassroomStudentCount(5000)).toBe(5000);
    expect(workerClassroomSubjectFocus(subjectFocus)).toEqual(subjectFocus.slice(0, -1));
    await expect(
      createClassroomInputFromRequest(
        jsonRequest(JSON.stringify({
          gradeLevel,
          name,
          organizationUnitId,
          studentCount: 5000,
          subjectFocus,
          teacherId
        }))
      )
    ).resolves.toEqual({
      gradeLevel,
      name,
      organizationUnitId,
      studentCount: 5000,
      subjectFocus: subjectFocus.slice(0, -1),
      teacherId
    });
  });

  it("rejects invalid classroom names and grade levels", async () => {
    for (const name of [undefined, null, true, 0, {}, [], "", " ", "x", "n".repeat(121)]) {
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel: "8",
            name,
            subjectFocus: ["science"],
            teacherId: "teacher"
          }))
        )
      );
    }
    for (const gradeLevel of [undefined, null, true, 0, {}, [], "", " ", "g".repeat(41)]) {
      expect(() => workerClassroomGradeLevel(gradeLevel)).toThrow(WorkerAuthorizationError);
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel,
            name: "Science Lab",
            subjectFocus: ["science"],
            teacherId: "teacher"
          }))
        )
      );
    }
  });

  it("rejects invalid teacher and organization unit identifiers", async () => {
    for (const teacherId of [
      undefined,
      null,
      true,
      0,
      {},
      [],
      "",
      " ",
      "../teacher",
      "t".repeat(161)
    ]) {
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel: "8",
            name: "Science Lab",
            subjectFocus: ["science"],
            teacherId
          }))
        )
      );
    }
    for (const organizationUnitId of [
      null,
      true,
      0,
      {},
      [],
      "",
      " ",
      "../school",
      "o".repeat(161)
    ]) {
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel: "8",
            name: "Science Lab",
            organizationUnitId,
            subjectFocus: ["science"],
            teacherId: "teacher"
          }))
        )
      );
    }
  });

  it("rejects invalid student counts and subject focus collections", async () => {
    for (const studentCount of [null, true, "1", -1, 1.5, 5001]) {
      expect(() => workerClassroomStudentCount(studentCount)).toThrow(WorkerAuthorizationError);
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel: "8",
            name: "Science Lab",
            studentCount,
            subjectFocus: ["science"],
            teacherId: "teacher"
          }))
        )
      );
    }
    for (const subjectFocus of [
      undefined,
      null,
      true,
      {},
      [],
      Array.from({ length: 9 }, () => "science"),
      ["unknown"],
      ["science", 1]
    ]) {
      expect(() => workerClassroomSubjectFocus(subjectFocus)).toThrow(WorkerAuthorizationError);
      await expectInvalidBody(
        createClassroomInputFromRequest(
          jsonRequest(JSON.stringify({
            gradeLevel: "8",
            name: "Science Lab",
            subjectFocus,
            teacherId: "teacher"
          }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, secret fields, and invalid roots", async () => {
    for (const body of [
      { gradeLevel: "8", name: "Lab", subjectFocus: ["science"], teacherId: "teacher", unexpected: true },
      { gradeLevel: "8", name: "Lab", subjectFocus: ["science"], teacherId: "teacher", tenantId: "spoofed" },
      { gradeLevel: "8", name: "Lab", subjectFocus: ["science"], teacherId: "teacher", userId: "spoofed" },
      { apiKey: "fixture-value", gradeLevel: "8", name: "Lab", subjectFocus: ["science"], teacherId: "teacher" }
    ]) {
      await expectInvalidBody(
        createClassroomInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(createClassroomInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        createClassroomInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    const payload = JSON.stringify({
      gradeLevel: "8",
      name: "Science Lab",
      subjectFocus: ["science"],
      teacherId: "teacher"
    });
    await expectInvalidBody(
      createClassroomInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/classrooms", {
          body: payload,
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      createClassroomInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/classrooms", {
          headers: { "Content-Length": "8193" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      createClassroomInputFromRequest(jsonRequest(payload.padEnd(8193, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({
      gradeLevel: "8",
      name: "Science Lab",
      subjectFocus: ["science"],
      teacherId: "teacher"
    });
    const expected = {
      gradeLevel: "8",
      name: "Science Lab",
      studentCount: 0,
      subjectFocus: ["science"],
      teacherId: "teacher"
    };

    await expect(
      createClassroomInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/classrooms", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual(expected);
    await expect(
      createClassroomInputFromRequest(jsonRequest(payload.padEnd(8192, " ")))
    ).resolves.toEqual(expected);
    await expect(
      createClassroomInputFromRequest(jsonRequest(payload, { "Content-Length": "8192" }))
    ).resolves.toEqual(expected);
  });
});
