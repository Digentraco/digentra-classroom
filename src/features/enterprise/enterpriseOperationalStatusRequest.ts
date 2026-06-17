import type {
  ApprovalStatus,
  UpdateAdminNotificationInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateDataSubjectRequestInput,
  UpdateRosterImportIssueInput
} from "./types";

export type UpdateDataSubjectRequestBody = Omit<UpdateDataSubjectRequestInput, "id">;
export type UpdateRosterImportIssueRequestBody = Omit<UpdateRosterImportIssueInput, "id">;
export type UpdateAdminNotificationRequestBody = Omit<UpdateAdminNotificationInput, "id">;
export type UpdateCustomerSuccessMilestoneRequestBody = Omit<
  UpdateCustomerSuccessMilestoneInput,
  "id"
>;

export interface UpdateApprovalStatusRequestBody {
  status: ApprovalStatus;
}

export function buildUpdateDataSubjectRequestBody(
  input: UpdateDataSubjectRequestInput
): UpdateDataSubjectRequestBody {
  return {
    status: input.status
  };
}

export function buildUpdateRosterImportIssueRequestBody(
  input: UpdateRosterImportIssueInput
): UpdateRosterImportIssueRequestBody {
  return {
    status: input.status,
    resolutionNote: input.resolutionNote
  };
}

export function buildUpdateAdminNotificationRequestBody(
  input: UpdateAdminNotificationInput
): UpdateAdminNotificationRequestBody {
  return {
    status: input.status
  };
}

export function buildUpdateCustomerSuccessMilestoneRequestBody(
  input: UpdateCustomerSuccessMilestoneInput
): UpdateCustomerSuccessMilestoneRequestBody {
  return {
    status: input.status,
    note: input.note
  };
}

export function buildUpdateApprovalStatusRequestBody(
  status: ApprovalStatus
): UpdateApprovalStatusRequestBody {
  return {
    status
  };
}
