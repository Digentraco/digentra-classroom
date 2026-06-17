import type {
  ActivateTenantLaunchInput,
  UpdateImplementationChecklistItemInput,
  UpdateLaunchWorkOrderInput
} from "./types";

export interface ActivateTenantLaunchRequestBody {
  acknowledgeWarnings: boolean;
}

export type UpdateImplementationChecklistItemRequestBody = Omit<
  UpdateImplementationChecklistItemInput,
  "id"
>;

export type UpdateLaunchWorkOrderRequestBody = Omit<UpdateLaunchWorkOrderInput, "id">;

export function buildActivateTenantLaunchRequestBody(
  input: ActivateTenantLaunchInput = {}
): ActivateTenantLaunchRequestBody {
  return {
    acknowledgeWarnings: Boolean(input.acknowledgeWarnings)
  };
}

export function buildUpdateImplementationChecklistItemRequestBody(
  input: UpdateImplementationChecklistItemInput
): UpdateImplementationChecklistItemRequestBody {
  return {
    status: input.status,
    blockerNote: input.blockerNote
  };
}

export function buildUpdateLaunchWorkOrderRequestBody(
  input: UpdateLaunchWorkOrderInput
): UpdateLaunchWorkOrderRequestBody {
  return {
    status: input.status,
    priority: input.priority,
    ownerUserId: input.ownerUserId,
    ownerName: input.ownerName,
    dueAt: input.dueAt,
    note: input.note
  };
}
