import { describe, expect, it } from "vitest";

import {
  createStudentInputFromRequest,
  workerStudentIdentifier
} from "./studentIdentityPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/students", {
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

  throw new Error("expected student identity body rejection");
}

describe("Worker student identity primitives", () => {
  it("normalizes required student fields and optional organization unit ids", async () => {
    await expect(
      createStudentInputFromRequest(
        jsonRequest(JSON.stringify({
          classroomId: "  classroom.primary:01  ",
          gradeLevel: "  Grade 8  ",
          name: "  Ada Student  ",
          organizationUnitId: "  school.main  "
        }))
      )
    ).resolves.toEqual({
      classroomId: "classroom.primary:01",
      gradeLevel: "Grade 8",
      name: "Ada Student",
      organizationUnitId: "school.main"
    });
  });

  it("accepts an omitted organization unit without materializing it", async () => {
    await expect(
      createStudentInputFromRequest(
        jsonRequest(JSON.stringify({
          classroomId: "classroom_01",
          gradeLevel: "8",
          name: "Ada Student"
        }))
      )
    ).resolves.toEqual({
      classroomId: "classroom_01",
      gradeLevel: "8",
      name: "Ada Student"
    });
  });

  it("accepts exact field boundaries and exposes the shared identifier contract", async () => {
    const classroomId = "c".repeat(160);
    const gradeLevel = "g".repeat(40);
    const name = "n".repeat(120);
    const organizationUnitId = "o".repeat(160);

    expect(workerStudentIdentifier(`  ${classroomId}  `)).toBe(classroomId);
    await expect(
      createStudentInputFromRequest(
        jsonRequest(JSON.stringify({ classroomId, gradeLevel, name, organizationUnitId }))
      )
    ).resolves.toEqual({ classroomId, gradeLevel, name, organizationUnitId });
  });

  it("rejects invalid student names and grade levels", async () => {
    for (const name of [undefined, null, true, 0, {}, [], "", " ", "x", "n".repeat(121)]) {
      await expectInvalidBody(
        createStudentInputFromRequest(
          jsonRequest(JSON.stringify({ classroomId: "classroom", gradeLevel: "8", name }))
        )
      );
    }
    for (const gradeLevel of [undefined, null, true, 0, {}, [], "", " ", "g".repeat(41)]) {
      await expectInvalidBody(
        createStudentInputFromRequest(
          jsonRequest(JSON.stringify({ classroomId: "classroom", gradeLevel, name: "Ada" }))
        )
      );
    }
  });

  it("rejects invalid classroom and organization unit identifiers", async () => {
    for (const identifier of [
      undefined,
      null,
      true,
      0,
      {},
      [],
      "",
      " ",
      "../classroom",
      "i".repeat(161)
    ]) {
      expect(() => workerStudentIdentifier(identifier)).toThrow(WorkerAuthorizationError);
      await expectInvalidBody(
        createStudentInputFromRequest(
          jsonRequest(JSON.stringify({ classroomId: identifier, gradeLevel: "8", name: "Ada" }))
        )
      );
    }
    for (const organizationUnitId of [null, true, 0, {}, [], "", " ", "../school", "o".repeat(161)]) {
      await expectInvalidBody(
        createStudentInputFromRequest(
          jsonRequest(JSON.stringify({
            classroomId: "classroom",
            gradeLevel: "8",
            name: "Ada",
            organizationUnitId
          }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, secret fields, and invalid roots", async () => {
    for (const body of [
      { classroomId: "classroom", gradeLevel: "8", name: "Ada", unexpected: true },
      { classroomId: "classroom", gradeLevel: "8", name: "Ada", tenantId: "spoofed" },
      { classroomId: "classroom", gradeLevel: "8", name: "Ada", userId: "spoofed" },
      { apiKey: "fixture-value", classroomId: "classroom", gradeLevel: "8", name: "Ada" }
    ]) {
      await expectInvalidBody(
        createStudentInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(createStudentInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        createStudentInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    const payload = JSON.stringify({ classroomId: "classroom", gradeLevel: "8", name: "Ada" });
    await expectInvalidBody(
      createStudentInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/students", {
          body: payload,
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      createStudentInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/students", {
          headers: { "Content-Length": "8193" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      createStudentInputFromRequest(jsonRequest(payload.padEnd(8193, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ classroomId: "classroom", gradeLevel: "8", name: "Ada" });
    const expected = { classroomId: "classroom", gradeLevel: "8", name: "Ada" };

    await expect(
      createStudentInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/students", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual(expected);
    await expect(
      createStudentInputFromRequest(jsonRequest(payload.padEnd(8192, " ")))
    ).resolves.toEqual(expected);
    await expect(
      createStudentInputFromRequest(jsonRequest(payload, { "Content-Length": "8192" }))
    ).resolves.toEqual(expected);
  });
});
