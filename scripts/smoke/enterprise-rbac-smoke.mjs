import fs from "node:fs/promises";
import path from "node:path";
import {
  assert,
  printSmokeResult,
  readJson,
  request,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function assertPermissionSchemaSync() {
  const [typesText, apiText] = await Promise.all([
    fs.readFile(path.join(rootDir, "src/features/enterprise/types.ts"), "utf8"),
    fs.readFile(path.join(rootDir, "server/api/enterpriseApiSchemas.ts"), "utf8")
  ]);
  const typeMatch = typesText.match(/export type EnterprisePermission =([\s\S]*?);/);
  const schemaMatch = apiText.match(/(?:export\s+)?const enterprisePermissionSchema = z\.enum\(\[([\s\S]*?)\]\);/);

  assert(typeMatch, "EnterprisePermission union was not found.");
  assert(schemaMatch, "enterprisePermissionSchema was not found.");

  const typePermissions = [...typeMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const schemaPermissions = [...schemaMatch[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const missing = typePermissions.filter((permission) => !schemaPermissions.includes(permission));
  const extra = schemaPermissions.filter((permission) => !typePermissions.includes(permission));

  assert(
    missing.length === 0 && extra.length === 0,
    `Permission schema drift. Missing: ${missing.join(", ") || "none"}; extra: ${extra.join(", ") || "none"}`
  );
}

async function assertMutationRouteCoverage() {
  const apiDir = path.join(rootDir, "server/api");
  const routeFiles = (await fs.readdir(apiDir))
    .filter((fileName) =>
      fileName === "generate-resource.ts" ||
      fileName === "resourceGenerationRoutes.ts" ||
      /^enterprise.*Routes\.ts$/.test(fileName)
    )
    .sort();
  const noAuth = [];
  const roleOnly = [];

  for (const fileName of routeFiles) {
    const apiText = await fs.readFile(path.join(apiDir, fileName), "utf8");
    const routeRegex = /app\.(post|patch|put|delete)\(/g;
    const routes = [];
    let match;

    while ((match = routeRegex.exec(apiText))) {
      routes.push({
        method: match[1],
        start: match.index,
        line: apiText.slice(0, match.index).split("\n").length
      });
    }

    for (let index = 0; index < routes.length; index += 1) {
      const route = routes[index];
      const block = apiText.slice(route.start, routes[index + 1]?.start ?? apiText.length);

      if (!block.includes("/api/enterprise")) {
        continue;
      }

      const routePath = block.match(/app\.\w+\(\s*["`]([^"`]+)["`]/)?.[1] ?? "unknown-route";
      const routeLabel = `${fileName}:${route.line}: ${route.method.toUpperCase()} ${routePath}`;
      const hasPermission = /getEnterpriseActorWithPermission/.test(block);
      const hasRoleGate = /getAuthorizedEnterpriseActor/.test(block);
      const hasContext = /getEnterpriseRequestContext/.test(block);
      const hasSignatureGate =
        routePath.includes("/api/enterprise/security/idp-directory-sync/webhook/") &&
        /runIdentityProviderDirectoryWebhook/.test(block) &&
        /x-digentra-idp-signature/.test(block) &&
        /x-digentra-idp-timestamp/.test(block);
      const isAuthBootstrap =
        routePath.includes("/api/enterprise/auth/accept-invitation") ||
        routePath.includes("/api/enterprise/auth/demo-session") ||
        routePath.includes("/api/enterprise/auth/sso-session");

      if (!hasPermission && !hasRoleGate && !hasContext && !hasSignatureGate) {
        noAuth.push(routeLabel);
      }

      if (hasRoleGate && !hasPermission && !hasSignatureGate) {
        roleOnly.push(routeLabel);
      }

      if (hasContext && !isAuthBootstrap && !hasPermission && !hasRoleGate) {
        noAuth.push(`${routeLabel} context-only non-auth route`);
      }
    }
  }

  assert(noAuth.length === 0, `Enterprise mutation route without auth gate:\n${noAuth.join("\n")}`);
  assert(roleOnly.length === 0, `Enterprise mutation route without explicit permission:\n${roleOnly.join("\n")}`);
}

function selectBoundaryTeacher(snapshot) {
  const teacher =
    snapshot.teachers.find(
      (item) =>
        item.status === "active" &&
        item.roles.includes("teacher") &&
        !item.roles.includes("school_admin")
    ) ??
    snapshot.teachers.find((item) => item.status === "active") ??
    snapshot.teachers[0];

  assert(teacher, "No teacher was available for RBAC boundary checks.");
  return teacher;
}

async function runDefaultBoundarySmoke() {
  const api = await startEnterpriseApi({ label: "enterprise-rbac-default-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "rbac_default"
    });
    assert(snapshotResponse.status === 200, `Runtime snapshot expected 200, got ${snapshotResponse.status}.`);

    const teacher = selectBoundaryTeacher(snapshotResponse.payload.snapshot);
    const teacherSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: teacher.id,
        deviceName: "RBAC Boundary Teacher"
      },
      requestPrefix: "rbac_default"
    });
    assert(
      teacherSession.status === 201,
      `Teacher session creation expected 201, got ${teacherSession.status}.`
    );

    const teacherSessionId = teacherSession.payload.auth?.session?.id;
    assert(teacherSessionId, "Teacher session response did not include a session id.");

    const tenantMismatch = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: { "x-digentra-tenant-id": "tenant_other" },
      requestPrefix: "rbac_default"
    });
    assert(tenantMismatch.status === 403, `Tenant mismatch expected 403, got ${tenantMismatch.status}.`);

    const roleOverrideDisabled = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: { "x-digentra-role": "teacher" },
      requestPrefix: "rbac_default"
    });
    assert(
      roleOverrideDisabled.status === 403,
      `Disabled role override expected 403, got ${roleOverrideDisabled.status}.`
    );

    const teacherWorkspace = await request(api.baseUrl, "/api/enterprise/workspace-mode", {
      method: "POST",
      headers: {
        "x-digentra-session-id": teacherSessionId,
        "x-digentra-user-id": teacher.id
      },
      body: { mode: "teacher" },
      requestPrefix: "rbac_default"
    });
    assert(
      teacherWorkspace.status === 403,
      `Teacher workspace-mode update expected 403, got ${teacherWorkspace.status}.`
    );

    const ownerWorkspace = await request(api.baseUrl, "/api/enterprise/workspace-mode", {
      method: "POST",
      body: { mode: "school" },
      requestPrefix: "rbac_default"
    });
    assert(ownerWorkspace.status === 200, `Owner workspace-mode update expected 200, got ${ownerWorkspace.status}.`);

    return {
      ownerWorkspace: ownerWorkspace.status,
      roleOverrideDisabled: roleOverrideDisabled.status,
      teacherId: teacher.id,
      teacherSessionId,
      teacherWorkspace: teacherWorkspace.status,
      tenantMismatch: tenantMismatch.status
    };
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

async function runOverrideBoundarySmoke() {
  const api = await startEnterpriseApi({
    env: { ALLOW_ROLE_OVERRIDE: "true" },
    label: "enterprise-rbac-override-smoke"
  });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "rbac_override"
    });
    assert(snapshotResponse.status === 200, `Runtime snapshot expected 200, got ${snapshotResponse.status}.`);

    const teacher = selectBoundaryTeacher(snapshotResponse.payload.snapshot);
    const teacherSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: teacher.id,
        deviceName: "RBAC Override Teacher"
      },
      requestPrefix: "rbac_override"
    });
    assert(
      teacherSession.status === 201,
      `Teacher override session creation expected 201, got ${teacherSession.status}.`
    );

    const teacherSessionId = teacherSession.payload.auth?.session?.id;
    assert(teacherSessionId, "Teacher override session response did not include a session id.");

    const grantDenied = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: {
        "x-digentra-session-id": teacherSessionId,
        "x-digentra-user-id": teacher.id,
        "x-digentra-role": "owner"
      },
      requestPrefix: "rbac_override"
    });
    assert(grantDenied.status === 403, `Teacher owner override expected 403, got ${grantDenied.status}.`);

    const downscopeExport = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      headers: { "x-digentra-role": "school_admin" },
      body: { reportType: "usage_summary", format: "json" },
      requestPrefix: "rbac_override"
    });
    assert(downscopeExport.status === 201, `Owner downscope export expected 201, got ${downscopeExport.status}.`);

    const state = await readJson(api.stateFile);
    const audit = state.auditLog.find(
      (entry) =>
        entry.action === "report.export.completed" &&
        entry.metadata?.actorRoleOverride === "school_admin"
    );
    assert(audit, "Downscope audit metadata was not recorded.");

    return {
      auditActorRoles: audit.actorRoles,
      auditRoleOverride: audit.metadata.actorRoleOverride,
      downscopeExport: downscopeExport.status,
      grantDenied: grantDenied.status,
      teacherId: teacher.id,
      teacherSessionId
    };
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

async function main() {
  await assertPermissionSchemaSync();
  await assertMutationRouteCoverage();

  printSmokeResult({
    defaultBoundary: await runDefaultBoundarySmoke(),
    mutationRouteCoverage: "explicit_permission_gates",
    overrideBoundary: await runOverrideBoundarySmoke(),
    permissionSchema: "synced"
  });
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
