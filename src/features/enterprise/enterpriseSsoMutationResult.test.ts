import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { hydrateEnterpriseSsoMutationResult } from "./enterpriseSsoMutationResult";
import type { EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise SSO mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "Microsoft Entra ID" as const,
      status: "connected" as const,
      enforcedForStaff: true,
      enforcedForStudents: false
    };
    const snapshot = {
      ...cloneSnapshot(),
      sso
    };

    expect(
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso,
        snapshot
      })
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker SSO mutation results from the previous snapshot", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "SAML" as const,
      status: "needs_attention" as const,
      enforcedForStaff: true,
      enforcedForStudents: true
    };

    const hydrated = hydrateEnterpriseSsoMutationResult(previousSnapshot, { sso });

    expect(hydrated.sso).toEqual(sso);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("rejects malformed Worker SSO payloads before mutating local state", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso: {
          provider: "SAML",
          status: "connected",
          enforcedForStaff: true,
          enforcedForStudents: false,
          clientSecret: "should-not-exist"
        } as never
      })
    ).toThrow("Invalid enterprise SSO mutation result.");

    expect(() =>
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso: {
          provider: "SAML",
          status: "configured",
          enforcedForStaff: true,
          enforcedForStudents: false
        } as never
      })
    ).toThrow("Invalid enterprise SSO mutation result.");
  });
});
