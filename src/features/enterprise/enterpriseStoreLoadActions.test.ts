import { beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseState } from "./enterpriseStore";

const mocks = vi.hoisted(() => {
  const defaultFetch = vi.fn(async () => ({}));

  return {
    defaultFetch,
    fetchEnterpriseSnapshot: vi.fn(),
    persistRuntimeEnterpriseTenantAccountSelection: vi.fn(),
    restoreRuntimeEnterpriseSecureSessionStorage: vi.fn(),
    restoreRuntimeEnterpriseTenantAccountSelection: vi.fn(),
    tenantAccountSelectionFromSnapshot: vi.fn()
  };
});

vi.mock("./enterpriseApi", () => ({
  fetchCurriculumCoverageReport: mocks.defaultFetch,
  fetchDistrictLaunchConsole: mocks.defaultFetch,
  fetchEnterpriseAccessibility: mocks.defaultFetch,
  fetchEnterpriseAiSafetyEvaluations: mocks.defaultFetch,
  fetchEnterpriseAnalytics: mocks.defaultFetch,
  fetchEnterpriseAuditIntegrity: mocks.defaultFetch,
  fetchEnterpriseAuditLog: mocks.defaultFetch,
  fetchEnterpriseContinuity: mocks.defaultFetch,
  fetchEnterpriseIdpDirectoryReadiness: mocks.defaultFetch,
  fetchEnterpriseImplementationReadiness: mocks.defaultFetch,
  fetchEnterpriseIncidentQueue: mocks.defaultFetch,
  fetchEnterpriseLaunchEvidencePacket: mocks.defaultFetch,
  fetchEnterpriseLaunchWorkOrderQueue: mocks.defaultFetch,
  fetchEnterpriseLegalPrivacy: mocks.defaultFetch,
  fetchEnterpriseLmsSyncQueue: mocks.defaultFetch,
  fetchEnterpriseProcurementReadiness: mocks.defaultFetch,
  fetchEnterpriseProgressAnalytics: mocks.defaultFetch,
  fetchEnterpriseRenewalEvidencePacket: mocks.defaultFetch,
  fetchEnterpriseReviewTaskQueue: mocks.defaultFetch,
  fetchEnterpriseRiskRegister: mocks.defaultFetch,
  fetchEnterpriseServiceHealth: mocks.defaultFetch,
  fetchEnterpriseSnapshot: mocks.fetchEnterpriseSnapshot,
  fetchEnterpriseSsoReadiness: mocks.defaultFetch,
  fetchEnterpriseStudentAssignments: mocks.defaultFetch,
  fetchEnterpriseSupportSla: mocks.defaultFetch,
  fetchEnterpriseTemplateLineage: mocks.defaultFetch,
  fetchEnterpriseTrustEvidencePacket: mocks.defaultFetch,
  fetchEnterpriseUsageReport: mocks.defaultFetch
}));

vi.mock("./enterpriseApiRuntime", () => ({
  restoreRuntimeEnterpriseSecureSessionStorage:
    mocks.restoreRuntimeEnterpriseSecureSessionStorage
}));

vi.mock("./enterpriseTenantAccountPersistence", () => ({
  persistRuntimeEnterpriseTenantAccountSelection:
    mocks.persistRuntimeEnterpriseTenantAccountSelection,
  restoreRuntimeEnterpriseTenantAccountSelection:
    mocks.restoreRuntimeEnterpriseTenantAccountSelection,
  tenantAccountSelectionFromSnapshot: mocks.tenantAccountSelectionFromSnapshot
}));

function createHarness(initial: Partial<EnterpriseState> = {}) {
  const state = {
    error: undefined,
    hasHydrated: false,
    isHydrating: false,
    mode: enterpriseSnapshot.user.mode,
    snapshot: enterpriseSnapshot,
    snapshotAuthority: "unverified",
    tenantAccountSelection: undefined,
    ...initial
  } as EnterpriseState;
  const set = vi.fn(
    (
      patch:
        | EnterpriseState
        | Partial<EnterpriseState>
        | ((currentState: EnterpriseState) => EnterpriseState | Partial<EnterpriseState>)
    ) => {
      Object.assign(state, typeof patch === "function" ? patch(state) : patch);
    }
  );
  const get = vi.fn(() => state);

  return {
    get,
    set,
    state
  };
}

function createLoadActions(
  createEnterpriseStoreLoadActions: typeof import("./enterpriseStoreLoadActions").createEnterpriseStoreLoadActions,
  harness: ReturnType<typeof createHarness>
) {
  return createEnterpriseStoreLoadActions(
    harness.set as Parameters<typeof createEnterpriseStoreLoadActions>[0],
    harness.get as Parameters<typeof createEnterpriseStoreLoadActions>[1]
  );
}

describe("enterprise store load actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.restoreRuntimeEnterpriseSecureSessionStorage.mockResolvedValue({
      restoredSessionId: true,
      restoredSessionToken: false,
      storage: "secure-store"
    });
    mocks.restoreRuntimeEnterpriseTenantAccountSelection.mockResolvedValue(undefined);
    mocks.tenantAccountSelectionFromSnapshot.mockReturnValue({
      primaryDomain: "northview.edu",
      selectedAt: "2026-06-30T12:00:00.000Z",
      source: "snapshot",
      tenantId: "tenant_northview",
      tenantName: "Northview District"
    });
    mocks.persistRuntimeEnterpriseTenantAccountSelection.mockImplementation(async (selection) => selection);
  });

  it("promotes snapshot authority to verified only after the enterprise snapshot fetch succeeds", async () => {
    const snapshot = {
      ...enterpriseSnapshot,
      user: {
        ...enterpriseSnapshot.user,
        mode: "school"
      }
    };
    mocks.fetchEnterpriseSnapshot.mockResolvedValue(snapshot);
    const { createEnterpriseStoreLoadActions } = await import("./enterpriseStoreLoadActions");
    const harness = createHarness();
    const actions = createLoadActions(createEnterpriseStoreLoadActions, harness);

    await actions.hydrate();

    expect(mocks.restoreRuntimeEnterpriseSecureSessionStorage).toHaveBeenCalledTimes(1);
    expect(mocks.fetchEnterpriseSnapshot).toHaveBeenCalledTimes(1);
    expect(mocks.tenantAccountSelectionFromSnapshot).toHaveBeenCalledWith(snapshot, "snapshot");
    expect(harness.state.snapshot).toBe(snapshot);
    expect(harness.state.snapshotAuthority).toBe("verified");
    expect(harness.state.hasHydrated).toBe(true);
    expect(harness.state.isHydrating).toBe(false);
    expect(harness.state.error).toBeUndefined();
    expect(harness.state.mode).toBe("school");
  });

  it("keeps snapshot authority unverified after failed hydration instead of rendering local mock tenant data", async () => {
    mocks.fetchEnterpriseSnapshot.mockRejectedValue(new Error("Enterprise session is required."));
    const { createEnterpriseStoreLoadActions } = await import("./enterpriseStoreLoadActions");
    const existingSelection = {
      primaryDomain: "existing.example",
      selectedAt: "2026-06-30T12:00:00.000Z",
      source: "operator" as const,
      tenantId: "tenant_existing",
      tenantName: "Existing tenant"
    };
    const harness = createHarness({
      snapshotAuthority: "verified",
      tenantAccountSelection: existingSelection
    });
    const actions = createLoadActions(createEnterpriseStoreLoadActions, harness);

    await actions.hydrate();

    expect(mocks.fetchEnterpriseSnapshot).toHaveBeenCalledTimes(1);
    expect(harness.state.snapshotAuthority).toBe("unverified");
    expect(harness.state.hasHydrated).toBe(true);
    expect(harness.state.isHydrating).toBe(false);
    expect(harness.state.error).toBe("Enterprise session is required.");
    expect(harness.state.tenantAccountSelection).toBe(existingSelection);
  });
});
