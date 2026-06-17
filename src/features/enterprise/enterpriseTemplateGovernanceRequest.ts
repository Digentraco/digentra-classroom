import type {
  UpdateTemplateGovernanceInput,
  UseTemplateInput
} from "./types";

export type UseTemplateRequestBody = Omit<UseTemplateInput, "id">;
export type UpdateTemplateGovernanceRequestBody = Omit<
  UpdateTemplateGovernanceInput,
  "id"
>;

export function buildUseTemplateRequestBody(
  input: UseTemplateInput
): UseTemplateRequestBody {
  return {
    useContext: input.useContext
  };
}

export function buildUpdateTemplateGovernanceRequestBody(
  input: UpdateTemplateGovernanceInput
): UpdateTemplateGovernanceRequestBody {
  return {
    visibility: input.visibility,
    lifecycleStatus: input.lifecycleStatus,
    governanceStatus: input.governanceStatus,
    organizationUnitId: input.organizationUnitId,
    governanceNote: input.governanceNote,
    tags: input.tags,
    reviewDueAt: input.reviewDueAt
  };
}
