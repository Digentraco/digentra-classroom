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
import {
  analyzeEnterpriseRouteAuthCoverage,
  assertEnterpriseRouteAuthCoverage
} from "../verify/enterprise-route-auth-coverage.mjs";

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

async function assertRouteAuthCoverage() {
  const analysis = await analyzeEnterpriseRouteAuthCoverage(rootDir);
  assertEnterpriseRouteAuthCoverage(analysis);
  return analysis;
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
  const routeAuthCoverage = await assertRouteAuthCoverage();

  printSmokeResult({
    defaultBoundary: await runDefaultBoundarySmoke(),
    overrideBoundary: await runOverrideBoundarySmoke(),
    permissionSchema: "synced",
    routeAuthCoverage: {
      protectedRouteCount: routeAuthCoverage.protectedRouteCount,
      ...routeAuthCoverage.routeCoverage
    }
  });
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
