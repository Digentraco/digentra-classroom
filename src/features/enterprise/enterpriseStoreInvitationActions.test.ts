import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EnterpriseInvitationCreationResponse } from "./enterpriseInvitationCredentialRecoveryContract";
import type { EnterpriseState } from "./enterpriseStore";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  createEnterpriseInvitation: vi.fn(),
  fetchEnterpriseSnapshot: vi.fn()
}));

vi.mock("./enterpriseApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./enterpriseApi")>();

  return {
    ...actual,
    createEnterpriseInvitation: mocks.createEnterpriseInvitation,
    fetchEnterpriseSnapshot: mocks.fetchEnterpriseSnapshot
  };
});

const credential: EnterpriseInvitationCreationResponse["result"] = {
  acceptanceCode: "00112233445566778899AABBCCDDEEFF",
  invitation: {
    createdAt: "2026-07-14T08:00:00.000Z",
    email: "teacher@school.example",
    expiresAt: "2026-07-21T08:00:00.000Z",
    id: "invitation_store_unit",
    invitedById: "user_001",
    invitedByName: "Aylin Demir",
    roles: ["teacher"],
    status: "pending",
    tenantId: "tenant_northview"
  }
};

function createHarness() {
  const loadAuditLog = vi.fn(async () => undefined);
  const state = {
    error: undefined,
    isSaving: false,
    loadAuditLog,
    mode: enterpriseSnapshot.user.mode,
    snapshot: enterpriseSnapshot
  } as unknown as EnterpriseState;
  const set = vi.fn(
    (
      patch:
        | Partial<EnterpriseState>
        | ((currentState: EnterpriseState) => Partial<EnterpriseState>)
    ) => {
      Object.assign(state, typeof patch === "function" ? patch(state) : patch);
    }
  );
  const get = vi.fn(() => state);

  return { get, loadAuditLog, set, state };
}

describe("enterprise store invitation actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createEnterpriseInvitation.mockResolvedValue(credential);
    mocks.fetchEnterpriseSnapshot.mockResolvedValue({
      ...enterpriseSnapshot,
      invitations: [credential.invitation]
    });
  });

  it("returns the one-time credential while refreshing the authoritative snapshot separately", async () => {
    const { createEnterpriseStoreTenantActions } = await import(
      "./enterpriseStoreTenantActions"
    );
    const harness = createHarness();
    const actions = createEnterpriseStoreTenantActions(
      harness.set as Parameters<typeof createEnterpriseStoreTenantActions>[0],
      harness.get as Parameters<typeof createEnterpriseStoreTenantActions>[1]
    );

    await expect(actions.createInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    })).resolves.toEqual(credential);

    expect(mocks.fetchEnterpriseSnapshot).toHaveBeenCalledTimes(1);
    expect(harness.state.snapshot.invitations[0]).not.toHaveProperty("tokenPreview");
    expect(JSON.stringify(harness.state.snapshot)).not.toContain(credential.acceptanceCode);
    expect(harness.loadAuditLog).toHaveBeenCalledTimes(1);
    expect(harness.state.isSaving).toBe(false);
  });

  it("does not lose the issued credential or pretend the mutation failed when snapshot refresh fails", async () => {
    mocks.fetchEnterpriseSnapshot.mockRejectedValueOnce(
      new Error("snapshot refresh unavailable")
    );
    const { createEnterpriseStoreTenantActions } = await import(
      "./enterpriseStoreTenantActions"
    );
    const harness = createHarness();
    const actions = createEnterpriseStoreTenantActions(
      harness.set as Parameters<typeof createEnterpriseStoreTenantActions>[0],
      harness.get as Parameters<typeof createEnterpriseStoreTenantActions>[1]
    );

    await expect(actions.createInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    })).resolves.toEqual(credential);

    expect(harness.state.snapshot).toBe(enterpriseSnapshot);
    expect(harness.state.error).toContain("Invitation was created");
    expect(harness.state.error).toContain("snapshot refresh unavailable");
    expect(harness.state.isSaving).toBe(false);
  });

  it("fails normally when no invitation credential was issued", async () => {
    mocks.createEnterpriseInvitation.mockRejectedValueOnce(
      new Error("invitation creation rejected")
    );
    const { createEnterpriseStoreTenantActions } = await import(
      "./enterpriseStoreTenantActions"
    );
    const harness = createHarness();
    const actions = createEnterpriseStoreTenantActions(
      harness.set as Parameters<typeof createEnterpriseStoreTenantActions>[0],
      harness.get as Parameters<typeof createEnterpriseStoreTenantActions>[1]
    );

    await expect(actions.createInvitation({
      email: "teacher@school.example",
      expiresInDays: 7,
      roles: ["teacher"]
    })).rejects.toThrow("invitation creation rejected");

    expect(mocks.fetchEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(harness.state.snapshot).toBe(enterpriseSnapshot);
    expect(harness.state.isSaving).toBe(false);
  });
});
