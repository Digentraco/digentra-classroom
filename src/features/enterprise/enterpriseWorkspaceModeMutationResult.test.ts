import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseWorkspaceModeMutationResult } from "./enterpriseWorkspaceModeMutationResult";
import type { EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise workspace-mode mutation result", () => {
  it("hydrates snapshot-less Worker workspace mode results onto the current user", () => {
    const previousSnapshot = cloneSnapshot();
    const hydrated = hydrateEnterpriseWorkspaceModeMutationResult(previousSnapshot, {
      mode: "creator",
      previousMode: previousSnapshot.user.mode,
      tenantId: previousSnapshot.tenant.id,
      userId: previousSnapshot.user.id
    });

    expect(hydrated.snapshot.user).toEqual({
      ...previousSnapshot.user,
      mode: "creator"
    });
    expect(hydrated.snapshot.tenant).toBe(previousSnapshot.tenant);
  });

  it("fails closed for malformed or unsupported modes", () => {
    expect(() =>
      hydrateEnterpriseWorkspaceModeMutationResult(cloneSnapshot(), {
        mode: "owner_console",
        tenantId: enterpriseSnapshot.tenant.id,
        userId: enterpriseSnapshot.user.id
      })
    ).toThrow("Enterprise workspace-mode mutation result is malformed.");
  });

  it("fails closed for cross-tenant or cross-user results", () => {
    expect(() =>
      hydrateEnterpriseWorkspaceModeMutationResult(cloneSnapshot(), {
        mode: "school",
        tenantId: "tenant_other",
        userId: enterpriseSnapshot.user.id
      })
    ).toThrow("Enterprise workspace-mode mutation result is not scoped to the current user.");

    expect(() =>
      hydrateEnterpriseWorkspaceModeMutationResult(cloneSnapshot(), {
        mode: "school",
        tenantId: enterpriseSnapshot.tenant.id,
        userId: "user_other"
      })
    ).toThrow("Enterprise workspace-mode mutation result is not scoped to the current user.");
  });

  it("fails closed when the persisted previous mode does not match the current snapshot", () => {
    expect(() =>
      hydrateEnterpriseWorkspaceModeMutationResult(cloneSnapshot(), {
        mode: "creator",
        previousMode: "student",
        tenantId: enterpriseSnapshot.tenant.id,
        userId: enterpriseSnapshot.user.id
      })
    ).toThrow("Enterprise workspace-mode mutation result does not match the current snapshot.");
  });
});
