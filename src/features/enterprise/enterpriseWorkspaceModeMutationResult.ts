import type { EnterpriseSnapshot, WorkspaceMode } from "./types";

export type EnterpriseWorkspaceModeMutationResult = {
  snapshot: EnterpriseSnapshot;
};

export type EnterpriseWorkspaceModeMutationWireResult = {
  mode?: unknown;
  previousMode?: unknown;
  tenantId?: unknown;
  userId?: unknown;
};

const workspaceModes = new Set<WorkspaceMode>([
  "teacher",
  "student",
  "school",
  "creator"
]);

function requiredWorkspaceMode(value: unknown): WorkspaceMode {
  if (typeof value !== "string") {
    throw new Error("Enterprise workspace-mode mutation result is malformed.");
  }

  const mode = value.trim();

  if (!workspaceModes.has(mode as WorkspaceMode)) {
    throw new Error("Enterprise workspace-mode mutation result is malformed.");
  }

  return mode as WorkspaceMode;
}

function optionalWorkspaceMode(value: unknown): WorkspaceMode | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return requiredWorkspaceMode(value);
}

function requiredString(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Enterprise workspace-mode mutation result is malformed.");
  }

  return value.trim();
}

export function hydrateEnterpriseWorkspaceModeMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseWorkspaceModeMutationWireResult
): EnterpriseWorkspaceModeMutationResult {
  const mode = requiredWorkspaceMode(result.mode);
  const tenantId = requiredString(result.tenantId);
  const userId = requiredString(result.userId);
  const previousMode = optionalWorkspaceMode(result.previousMode);

  if (tenantId !== previousSnapshot.tenant.id || userId !== previousSnapshot.user.id) {
    throw new Error("Enterprise workspace-mode mutation result is not scoped to the current user.");
  }

  if (previousMode && previousMode !== previousSnapshot.user.mode) {
    throw new Error("Enterprise workspace-mode mutation result does not match the current snapshot.");
  }

  return {
    snapshot: {
      ...previousSnapshot,
      user: {
        ...previousSnapshot.user,
        mode
      }
    }
  };
}
