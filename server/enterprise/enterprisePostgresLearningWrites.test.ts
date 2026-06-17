import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  buildLearningMirrorSummary,
  collectLearningResourceMirrorRows
} from "./enterprisePostgresLearningWrites";

describe("collectLearningResourceMirrorRows", () => {
  it("collects assignment placeholders and de-duplicates approval/template resources", () => {
    const sharedResource = {
      id: "resource_shared",
      title: "Shared Quiz",
      gradeLevel: "Grade 5",
      subject: "Science",
      resourceType: "Quiz",
      sections: [],
      createdAt: "2026-06-17T00:00:00.000Z",
      input: {
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 5",
        includeAnswerKey: true,
        questionCount: 10,
        resourceType: "quiz",
        subject: "science",
        topic: "Shared quiz",
        visualStyle: "clean"
      }
    };
    const snapshot = {
      approvals: [
        {
          id: "approval_001",
          requesterId: "teacher_001",
          resource: sharedResource
        }
      ],
      assignments: [
        {
          id: "assignment_without_resource",
          dueAt: "2026-06-20T00:00:00.000Z",
          resourceType: "worksheet",
          title: "Placeholder Worksheet"
        }
      ],
      classrooms: [
        {
          gradeLevel: "Grade 4",
          id: "class_001"
        }
      ],
      studentSubmissions: [{ id: "submission_001" }],
      templates: [
        {
          id: "template_001",
          resource: sharedResource
        }
      ],
      user: {
        id: "user_001"
      }
    } as unknown as EnterpriseSnapshot;

    const rows = collectLearningResourceMirrorRows(snapshot);

    expect(rows.map((row) => row.resource.id).sort()).toEqual([
      "assignment_resource_assignment_without_resource",
      "resource_shared"
    ]);
    expect(buildLearningMirrorSummary(snapshot)).toMatchObject({
      assignments: 1,
      resources: 2,
      studentSubmissions: 1,
      templates: 1
    });
  });
});
