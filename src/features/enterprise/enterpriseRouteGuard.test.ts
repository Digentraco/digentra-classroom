import { describe, expect, it } from "vitest";
import {
  enterpriseRouteGateState,
  isEnterpriseRouteProtected,
  normalizeEnterpriseRouteName,
  protectedEnterpriseRouteNames
} from "./enterpriseRouteGuard";

describe("enterprise route guard", () => {
  it("marks tenant data routes as protected while leaving public and SSO routes open", () => {
    expect(protectedEnterpriseRouteNames).toEqual(
      expect.arrayContaining([
        "access-control",
        "admin-center",
        "ai-operations",
        "assign-resource",
        "assignments",
        "billing",
        "data-governance",
        "preview",
        "school",
        "security",
        "student",
        "workspace"
      ])
    );
    expect(isEnterpriseRouteProtected("workspace")).toBe(true);
    expect(isEnterpriseRouteProtected("sso-callback")).toBe(false);
    expect(isEnterpriseRouteProtected("index")).toBe(false);
    expect(isEnterpriseRouteProtected("create")).toBe(false);
  });

  it("normalizes route segments without trusting missing or empty values", () => {
    expect(normalizeEnterpriseRouteName(["workspace"])).toBe("workspace");
    expect(normalizeEnterpriseRouteName([])).toBe("index");
    expect(normalizeEnterpriseRouteName([""])).toBe("index");
  });

  it("blocks protected production routes before verified hydration", () => {
    expect(
      enterpriseRouteGateState({
        hasHydrated: false,
        isHydrating: false,
        isProductionBuild: true,
        routeName: "workspace",
        snapshotAuthority: "unverified"
      })
    ).toMatchObject({
      allowRender: false,
      protectedRoute: true,
      reason: "session_checking"
    });
  });

  it("blocks protected production routes after failed hydration instead of rendering mock state", () => {
    expect(
      enterpriseRouteGateState({
        error: "Enterprise session is required.",
        hasHydrated: true,
        isHydrating: false,
        isProductionBuild: true,
        routeName: "admin-center",
        snapshotAuthority: "unverified"
      })
    ).toMatchObject({
      allowRender: false,
      protectedRoute: true,
      reason: "auth_required"
    });
  });

  it("allows protected production routes only after verified snapshot authority", () => {
    expect(
      enterpriseRouteGateState({
        hasHydrated: true,
        isHydrating: false,
        isProductionBuild: true,
        routeName: "security",
        snapshotAuthority: "verified"
      })
    ).toMatchObject({
      allowRender: true,
      protectedRoute: true,
      reason: "verified"
    });
  });

  it("keeps local development routes available for demo workflows", () => {
    expect(
      enterpriseRouteGateState({
        hasHydrated: false,
        isHydrating: false,
        isProductionBuild: false,
        routeName: "workspace",
        snapshotAuthority: "unverified"
      })
    ).toMatchObject({
      allowRender: true,
      protectedRoute: true,
      reason: "non_production"
    });
  });
});
