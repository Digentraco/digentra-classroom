import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  analyzeEnterpriseRouteAuthCoverage,
  assertEnterpriseRouteAuthBoundaryBehavior,
  assertEnterpriseRouteAuthCoverage
} from "../../scripts/verify/enterprise-route-auth-coverage.mjs";

const fixtureRoots: string[] = [];

async function createFixtureRoot(files: Record<string, string>): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-route-auth-"));
  const apiDir = path.join(root, "server", "api");
  fixtureRoots.push(root);
  await fs.mkdir(apiDir, { recursive: true });

  await Promise.all(
    Object.entries(files).map(([fileName, contents]) =>
      fs.writeFile(path.join(apiDir, fileName), contents, "utf8")
    )
  );

  return root;
}

describe("enterprise route auth coverage contract", () => {
  afterEach(async () => {
    await Promise.all(fixtureRoots.splice(0).map((root) => fs.rm(root, { force: true, recursive: true })));
  });

  it("keeps every checked-in protected enterprise route behind an approved gate", async () => {
    const analysis = await analyzeEnterpriseRouteAuthCoverage();

    expect(analysis.ok).toBe(true);
    expect(analysis.protectedRouteCount).toBeGreaterThan(100);
    expect(analysis.routeCoverage.permission).toBeGreaterThan(100);
    expect(analysis.routeCoverage.authContext).toBe(3);
    expect(analysis.routeCoverage.signedWebhook).toBe(2);
    expect(analysis.violations).toEqual([]);
    expect(() => assertEnterpriseRouteAuthCoverage(analysis)).not.toThrow();
  });

  it("fails closed when no protected route files are discovered", async () => {
    const root = await createFixtureRoot({
      "enterpriseFixtureRoutes.ts": `
        export function registerEnterpriseFixtureRoutes(app) {
          app.get("/health", async (_request, response) => response.json({ ok: true }));
        }
      `
    });

    const analysis = await analyzeEnterpriseRouteAuthCoverage(root);

    expect(analysis.ok).toBe(false);
    expect(analysis.protectedRouteCount).toBe(0);
    expect(analysis.violations).toEqual([
      expect.objectContaining({
        message: "No protected enterprise API routes were discovered.",
        route: "DISCOVERY"
      })
    ]);
  });

  it("rejects missing gates, role-only gates, seed fallbacks, and unsigned webhook scope", async () => {
    const root = await createFixtureRoot({
      "enterpriseFixtureRoutes.ts": `
        export function registerEnterpriseFixtureRoutes(app) {
          app.get("/api/enterprise/open", async (_request, response) => {
            response.json({ success: true });
          });

          app.post("/api/enterprise/role-only", async (request, response) => {
            const actor = getAuthorizedEnterpriseActor(snapshot, request, ["owner"]);
            response.json({ actor });
          });

          app.post("/api/enterprise/seed-fallback", async (request, response) => {
            const tenantId = request.header("x-digentra-tenant-id") ?? "tenant_northview";
            const actor = getEnterpriseActorWithPermission(snapshot, request, "enterprise.read");
            response.json({ actor, tenantId });
          });

          app.post("/api/enterprise/ai/webhooks/fal", async (request, response) => {
            const timestamp = request.header("x-digentra-ai-timestamp");
            const signature = request.header("x-digentra-ai-signature");
            verifyAiWebhookSignature({ payload: request.body, signature, timestamp });
            response.json(await processFalAiWebhook({ payload: request.body }));
          });
        }
      `
    });

    const analysis = await analyzeEnterpriseRouteAuthCoverage(root);

    expect(analysis.ok).toBe(false);
    expect(analysis.violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          route: "GET /api/enterprise/open",
          message: "Enterprise API route has no permission, auth context, or signed webhook gate."
        }),
        expect.objectContaining({
          route: "POST /api/enterprise/role-only",
          message: "Enterprise API route uses role-only authorization; require an explicit permission gate."
        }),
        expect.objectContaining({
          route: "POST /api/enterprise/seed-fallback",
          message: "Enterprise API route must not fall back to seed tenant or actor identifiers."
        }),
        expect.objectContaining({
          route: "POST /api/enterprise/ai/webhooks/fal",
          message: "Signed fal AI webhook route must require an explicit tenant header."
        })
      ])
    );
    expect(() => assertEnterpriseRouteAuthCoverage(analysis)).toThrow(
      "Enterprise route auth coverage failed"
    );
  });

  it("accepts permission, contextual auth, and signed webhook gates", async () => {
    const root = await createFixtureRoot({
      "enterpriseFixtureRoutes.ts": `
        export function registerEnterpriseFixtureRoutes(app) {
          app.get("/api/enterprise/snapshot", async (request, response) => {
            const actor = getEnterpriseActorWithPermission(snapshot, request, "enterprise.read");
            response.json({ actor });
          });

          app.get("/api/enterprise/students/:studentId/assignments", async (request, response) => {
            const actor = getEnterpriseActorWithAnyPermission(snapshot, request, [
              "student.access",
              "assignment.review"
            ]);
            response.json({ actor });
          });

          app.post("/api/enterprise/auth/demo-session", async (request, response) => {
            const context = getEnterpriseRequestContext(snapshot, request);
            response.json({ context });
          });

          app.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId", async (request, response) => {
            const timestamp = request.header("x-digentra-idp-timestamp");
            const signature = request.header("x-digentra-idp-signature");
            response.json(await runIdentityProviderDirectoryWebhook({ signature, timestamp }));
          });

          app.post("/api/enterprise/ai/webhooks/fal", async (request, response) => {
            const tenantExternalKey = requiredHeader(
              request,
              "x-digentra-tenant-id",
              "Tenant header is required for enterprise AI webhooks."
            );
            const timestamp = request.header("x-digentra-ai-timestamp");
            const signature = request.header("x-digentra-ai-signature");
            verifyAiWebhookSignature({ payload: request.body, signature, timestamp });
            response.json(await processFalAiWebhook({ payload: request.body, tenantExternalKey }));
          });
        }
      `
    });

    const analysis = await analyzeEnterpriseRouteAuthCoverage(root);

    expect(analysis.ok).toBe(true);
    expect(analysis.protectedRouteCount).toBe(5);
    expect(analysis.routeCoverage).toEqual({
      authContext: 1,
      permission: 2,
      signedWebhook: 2
    });
    expect(analysis.violations).toEqual([]);
  });

  it("validates the executable signed-session route auth boundary smoke summary", () => {
    expect(() =>
      assertEnterpriseRouteAuthBoundaryBehavior({
        ok: true,
        checks: {
          conflictingActor: 401,
          invalidProof: 401,
          missingProof: 401,
          mutationNoSession: 401,
          resourceNoSession: 401,
          signedProof: 200,
          snapshotNoSession: 401,
          webhookMissingTenant: 400
        },
        sessionIdPresent: true
      })
    ).not.toThrow();
  });

  it("rejects route auth behavior summaries that do not prove signed-session denial paths", () => {
    expect(() =>
      assertEnterpriseRouteAuthBoundaryBehavior({
        ok: true,
        checks: {
          conflictingActor: 200,
          invalidProof: 401,
          missingProof: 401,
          mutationNoSession: 401,
          resourceNoSession: 401,
          signedProof: 200,
          snapshotNoSession: 401,
          webhookMissingTenant: 400
        },
        sessionIdPresent: true
      })
    ).toThrow("route_auth_boundary_conflictingActor_expected_401");

    expect(() =>
      assertEnterpriseRouteAuthBoundaryBehavior({
        ok: true,
        checks: {
          conflictingActor: 401,
          invalidProof: 401,
          missingProof: 401,
          mutationNoSession: 401,
          resourceNoSession: 401,
          signedProof: 200,
          snapshotNoSession: 401,
          webhookMissingTenant: 400
        },
        sessionIdPresent: false
      })
    ).toThrow("route_auth_boundary_session_id_missing");
  });
});
