import type { TemplateAssignmentPipelineInput } from "./types";

export type TemplateAssignmentRequestBody = Omit<
  TemplateAssignmentPipelineInput,
  "templateId"
>;

export function buildTemplateAssignmentRequestBody(
  input: TemplateAssignmentPipelineInput
): TemplateAssignmentRequestBody {
  return {
    classroomId: input.classroomId,
    dueAt: input.dueAt,
    title: input.title,
    attachRubric: input.attachRubric,
    publishImmediately: input.publishImmediately,
    syncToLms: input.syncToLms,
    lmsIntegrationId: input.lmsIntegrationId
  };
}
