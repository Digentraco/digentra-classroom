import type { WorkspaceMode } from "./types";

export interface UpdateWorkspaceModeRequestBody {
  mode: WorkspaceMode;
}

export function buildUpdateWorkspaceModeRequestBody(
  mode: WorkspaceMode
): UpdateWorkspaceModeRequestBody {
  return {
    mode
  };
}
