import { describe, expect, it } from "vitest";
import {
  enterpriseRouteGateState,
  isEnterpriseRouteExplicitlyPublic,
  isEnterpriseRouteProtected,
  normalizeEnterpriseRouteName,
  publicEnterpriseRouteNames,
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

  it("classifies every intentionally public route separately from tenant routes", () => {
    expect(publicEnterpriseRouteNames).toEqual(
      expect.arrayContaining([
        "create",
        "generating",
        "history",
        "import-material",
        "index",
        "settings",
        "sso-callback"
      ])
    );

    for (const routeName of protectedEnterpriseRouteNames) {
      expect(isEnterpriseRouteExplicitlyPublic(routeName)).toBe(false);
    }

    for (const routeName of publicEnterpriseRouteNames) {
      expect(isEnterpriseRouteProtected(routeName)).toBe(false);
      expect(isEnterpriseRouteExplicitlyPublic(routeName)).toBe(true);
    }
  });

  it("normalizes route segments without trusting missing or empty values", () => {
    expect(normalizeEnterpriseRouteName(["workspace"])).toBe("workspace");
    expect(normalizeEnterpriseRouteName([])).toBe("index");
    expect(normalizeEnterpriseRouteName([""])).toBe("index");
  });

  it("blocks protected production routes before verified hydration", () => {
    for (const routeName of protectedEnterpriseRouteNames) {
      expect(
        enterpriseRouteGateState({
          hasHydrated: false,
          isHydrating: false,
          isProductionBuild: true,
          routeName,
          snapshotAuthority: "unverified"
        })
      ).toMatchObject({
        allowRender: false,
        protectedRoute: true,
        reason: "session_checking"
      });
    }
  });

  it("does not allow a verified snapshot with an active auth error to render tenant routes", () => {
    expect(
      enterpriseRouteGateState({
        error: "Enterprise session is required.",
        hasHydrated: true,
        isHydrating: false,
        isProductionBuild: true,
        routeName: "workspace",
        snapshotAuthority: "verified"
      })
    ).toMatchObject({
      allowRender: false,
      protectedRoute: true,
      reason: "auth_required"
    });
  });

  it("keeps public and SSO callback routes open without tenant snapshot authority", () => {
    for (const routeName of publicEnterpriseRouteNames) {
      expect(
        enterpriseRouteGateState({
          hasHydrated: false,
          isHydrating: false,
          isProductionBuild: true,
          routeName,
          snapshotAuthority: "unverified"
        })
      ).toMatchObject({
        allowRender: true,
        protectedRoute: false,
        reason: "unprotected"
      });
    }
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
