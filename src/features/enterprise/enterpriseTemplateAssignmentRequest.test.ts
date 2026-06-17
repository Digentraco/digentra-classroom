import { describe, expect, it } from "vitest";
import { buildTemplateAssignmentRequestBody } from "./enterpriseTemplateAssignmentRequest";

describe("enterprise template assignment request", () => {
  it("builds the route-scoped assignment body without duplicating template id", () => {
    const body = buildTemplateAssignmentRequestBody({
      templateId: "template_001",
      classroomId: "classroom_001",
      dueAt: "2026-06-30T00:00:00.000Z",
      title: "Water Cycle Check",
      attachRubric: true,
      publishImmediately: true,
      syncToLms: true,
      lmsIntegrationId: "lms_google_classroom"
    });

    expect(body).toEqual({
      classroomId: "classroom_001",
      dueAt: "2026-06-30T00:00:00.000Z",
      title: "Water Cycle Check",
      attachRubric: true,
      publishImmediately: true,
      syncToLms: true,
      lmsIntegrationId: "lms_google_classroom"
    });
    expect("templateId" in body).toBe(false);
  });
});
