import type {
  CreateTemplateVersionInput,
  RollbackTemplateVersionInput
} from "./types";

export type CreateTemplateVersionRequestBody = Omit<CreateTemplateVersionInput, "id">;
export type RollbackTemplateVersionRequestBody = Omit<RollbackTemplateVersionInput, "id">;

export function buildCreateTemplateVersionRequestBody(
  input: CreateTemplateVersionInput
): CreateTemplateVersionRequestBody {
  return {
    title: input.title,
    governanceNote: input.governanceNote,
    tags: input.tags,
    reviewDueAt: input.reviewDueAt,
    changeSummary: input.changeSummary
  };
}

export function buildRollbackTemplateVersionRequestBody(
  input: RollbackTemplateVersionInput
): RollbackTemplateVersionRequestBody {
  return {
    versionId: input.versionId,
    rollbackNote: input.rollbackNote
  };
}
