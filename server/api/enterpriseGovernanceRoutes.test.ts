import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOrganizationUnit,
  evaluateSsoClaims,
  getEnterpriseSnapshot,
  hardenEnterprisePolicyReadiness,
  updateLaunchOperationsPolicy,
  updateOrganizationUnit,
  updateSchoolBranding,
  updateSsoConfiguration,
  updateTenantExportPolicy,
  updateTenantSecurityPolicy,
  updateWorkspaceMode
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseGovernanceRoutes } from "./enterpriseGovernanceRoutes";
import {
  type EnterpriseRouteHandler,
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder
} from "./enterpriseRouteUtils";

const repositoryMocks = vi.hoisted(() => ({
  acknowledgePolicyViolation: vi.fn(),
  createOrganizationUnit: vi.fn(),
  createPolicyViolationWorkOrders: vi.fn(),
  evaluateSsoClaims: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  getEnterpriseSsoReadinessSummary: vi.fn(),
  hardenEnterprisePolicyReadiness: vi.fn(),
  hardenEnterpriseSsoReadiness: vi.fn(),
  updateCompliancePolicyRule: vi.fn(),
  updateLaunchOperationsPolicy: vi.fn(),
  updateOrganizationUnit: vi.fn(),
  updatePolicyViolationStatus: vi.fn(),
  updateSchoolBranding: vi.fn(),
  updateSsoConfiguration: vi.fn(),
  updateTenantExportPolicy: vi.fn(),
  updateTenantPlan: vi.fn(),
  updateTenantSecurityPolicy: vi.fn(),
  updateWorkspaceMode: vi.fn(),
  upsertSsoClaimMapping: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  getEnterpriseActorWithPermission: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);

type RouteHandler = EnterpriseRouteHandler;

function createRegisteredPatchHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    post: vi.fn(),
    put: vi.fn()
  } satisfies EnterpriseRouteRegistrar;

  registerEnterpriseGovernanceRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createRegisteredPostHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    put: vi.fn()
  } satisfies EnterpriseRouteRegistrar;

  registerEnterpriseGovernanceRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(
  body: unknown,
  params: EnterpriseRouteRequest["params"] = {}
): EnterpriseRouteRequest {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_governance" : undefined;
    },
    params
  } satisfies EnterpriseRouteRequest;
}

function createMockResponse(request: EnterpriseRouteRequest) {
  let response: EnterpriseRouteResponder;
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn((_name: string, _value: string) => response);
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    setHeader,
    status
  } satisfies EnterpriseRouteResponder;

  return { json, response, setHeader, status };
}

describe("enterprise governance routes", () => {
  const snapshot = {
    tenant: { id: "tenant_northview" },
    user: { id: "user_001" }
  };
  const actor = {
    id: "user_001",
    name: "Owner",
    roles: ["owner"],
    tenantId: "tenant_northview"
  };

  function idpJobWithSecretMaterial() {
    return {
      adapter: "okta_scim",
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      id: "idp_job_secret_governance",
      mode: "apply",
      providerName: "Okta",
      sampleUsers: [],
      status: "scheduled",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-19T12:00:00.000Z",
      webhookEnabled: true,
      webhookSecret: "raw-governance-webhook-secret",
      webhookSecretConfigured: true,
      webhookSecretHash: "sha256:raw-governance-webhook-secret",
      webhookSecretPreview: "raw-...cret"
    };
  }

  function snapshotWithIdpSecretMaterial() {
    return {
      ...snapshot,
      idpDirectorySyncJobs: [idpJobWithSecretMaterial()]
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
  });

  it("passes the authoritative route snapshot into workspace mode updates and redacts response snapshots", async () => {
    vi.mocked(updateWorkspaceMode).mockResolvedValue(snapshotWithIdpSecretMaterial() as never);
    const handler = createRegisteredPostHandler("/api/enterprise/workspace-mode");
    const request = createMockRequest({ mode: "school" });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(updateWorkspaceMode).toHaveBeenCalledWith("school", actor, snapshot);
    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };
    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret_governance",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-governance-webhook-secret");
    expect(JSON.stringify(payload)).not.toContain("sha256:raw-governance-webhook-secret");
  });

  it("passes the authoritative route snapshot into SSO and security policy updates", async () => {
    vi.mocked(updateSsoConfiguration).mockResolvedValue(snapshot as never);
    vi.mocked(updateTenantSecurityPolicy).mockResolvedValue(snapshot as never);

    const ssoHandler = createRegisteredPatchHandler("/api/enterprise/sso");
    const ssoRequest = createMockRequest({
      enforcedForStaff: true,
      enforcedForStudents: false,
      provider: "SAML",
      status: "connected"
    });
    await ssoHandler(ssoRequest, createMockResponse(ssoRequest).response);

    const securityHandler = createRegisteredPatchHandler("/api/enterprise/security-policy");
    const securityRequest = createMockRequest({
      allowStudentSelfAccess: false,
      allowedEmailDomains: ["school.edu"],
      dataRetentionDays: 365,
      defaultTemplateVisibility: "school",
      legalHoldEnabled: false,
      requireApprovalBeforeSharing: true
    });
    await securityHandler(securityRequest, createMockResponse(securityRequest).response);

    expect(updateSsoConfiguration).toHaveBeenCalledWith(
      {
        enforcedForStaff: true,
        enforcedForStudents: false,
        provider: "SAML",
        status: "connected"
      },
      actor,
      snapshot
    );
    expect(updateTenantSecurityPolicy).toHaveBeenCalledWith(
      {
        allowStudentSelfAccess: false,
        allowedEmailDomains: ["school.edu"],
        dataRetentionDays: 365,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: false,
        requireApprovalBeforeSharing: true
      },
      actor,
      snapshot
    );
  });

  it("passes the authoritative route snapshot into branding and export policy updates", async () => {
    vi.mocked(updateSchoolBranding).mockResolvedValue(snapshot as never);
    vi.mocked(updateTenantExportPolicy).mockResolvedValue(snapshot as never);

    const brandingHandler = createRegisteredPatchHandler("/api/enterprise/branding");
    const brandingRequest = createMockRequest({
      displayName: "Northview Academy",
      footerNote: "Review before distribution.",
      primaryColor: "#123abc"
    });
    await brandingHandler(brandingRequest, createMockResponse(brandingRequest).response);

    const exportHandler = createRegisteredPatchHandler("/api/enterprise/export-policy");
    const exportRequest = createMockRequest({
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      includeFooterNote: true,
      includeTeacherReviewNote: true
    });
    await exportHandler(exportRequest, createMockResponse(exportRequest).response);

    expect(updateSchoolBranding).toHaveBeenCalledWith(
      {
        displayName: "Northview Academy",
        footerNote: "Review before distribution.",
        primaryColor: "#123abc"
      },
      actor,
      snapshot
    );
    expect(updateTenantExportPolicy).toHaveBeenCalledWith(
      {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true
      },
      actor,
      snapshot
    );
  });

  it("passes the authoritative route snapshot into organization unit creation and updates", async () => {
    vi.mocked(createOrganizationUnit).mockResolvedValue(snapshot as never);
    vi.mocked(updateOrganizationUnit).mockResolvedValue(snapshot as never);

    const createHandler = createRegisteredPostHandler("/api/enterprise/organization-units");
    const createRequest = createMockRequest({
      adminUserIds: [],
      gradeBands: ["Grade 5"],
      name: "North Campus",
      studentLimit: 400,
      teacherSeatLimit: 40,
      type: "school"
    });
    const { response: createResponse, status } = createMockResponse(createRequest);
    await createHandler(createRequest, createResponse);

    const updateHandler = createRegisteredPatchHandler("/api/enterprise/organization-units/:id");
    const updateRequest = createMockRequest(
      {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        name: "North Campus",
        status: "active",
        studentLimit: 420,
        teacherSeatLimit: 42,
        type: "school"
      },
      { id: "org_north" }
    );
    await updateHandler(updateRequest, createMockResponse(updateRequest).response);

    expect(status).toHaveBeenCalledWith(201);
    expect(createOrganizationUnit).toHaveBeenCalledWith(
      {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "North Campus",
        status: "implementation",
        studentLimit: 400,
        teacherSeatLimit: 40,
        type: "school"
      },
      actor,
      snapshot
    );
    expect(updateOrganizationUnit).toHaveBeenCalledWith(
      {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_north",
        name: "North Campus",
        status: "active",
        studentLimit: 420,
        teacherSeatLimit: 42,
        type: "school"
      },
      actor,
      snapshot
    );
  });

  it("passes the authoritative route snapshot into launch policy and readiness hardening", async () => {
    vi.mocked(updateLaunchOperationsPolicy).mockResolvedValue(snapshot as never);
    vi.mocked(hardenEnterprisePolicyReadiness).mockResolvedValue({
      snapshot: snapshotWithIdpSecretMaterial()
    } as never);

    const policyHandler = createRegisteredPatchHandler("/api/enterprise/launch-operations-policy");
    const policyRequest = createMockRequest({
      autoReviewEnabled: true,
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      notifyOnDueSoon: true,
      notifyOnOverdue: true
    });
    await policyHandler(policyRequest, createMockResponse(policyRequest).response);

    const hardeningHandler = createRegisteredPostHandler(
      "/api/enterprise/security/policy-readiness-hardening"
    );
    const hardeningRequest = createMockRequest({
      note: "Policy readiness verified."
    });
    const { json: hardeningJson, response: hardeningResponse } =
      createMockResponse(hardeningRequest);
    await hardeningHandler(hardeningRequest, hardeningResponse);

    expect(updateLaunchOperationsPolicy).toHaveBeenCalledWith(
      {
        autoReviewEnabled: true,
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      actor,
      snapshot
    );
    expect(hardenEnterprisePolicyReadiness).toHaveBeenCalledWith(
      {
        note: "Policy readiness verified."
      },
      actor,
      snapshot
    );
    const hardeningPayload = hardeningJson.mock.calls[0]?.[0] as {
      result: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
    };
    expect(hardeningPayload.result.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret_governance",
      webhookSecretConfigured: true
    });
    expect(hardeningPayload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecret"
    );
    expect(hardeningPayload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretHash"
    );
    expect(hardeningPayload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretPreview"
    );
    expect(JSON.stringify(hardeningPayload)).not.toContain("raw-governance-webhook-secret");
  });

  it("redacts raw normalized claims from SSO claim evaluation responses", async () => {
    vi.mocked(evaluateSsoClaims).mockResolvedValue({
      allowed: true,
      assignedRoles: ["teacher"],
      email: "teacher@school.edu",
      matchedMappingIds: ["sso_map_teacher"],
      normalizedClaims: {
        group: "raw_secret_group",
        id_token: "raw_secret_id_token"
      },
      tenantId: "tenant_northview"
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/security/sso-claims/evaluate");
    const request = createMockRequest({
      claims: {
        group: "raw_secret_group",
        id_token: "raw_secret_id_token"
      },
      email: "teacher@school.edu"
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(evaluateSsoClaims).toHaveBeenCalledWith(
      {
        claims: {
          group: "raw_secret_group",
          id_token: "raw_secret_id_token"
        },
        email: "teacher@school.edu"
      },
      actor,
      snapshot
    );
    const payload = json.mock.calls[0]?.[0] as {
      evaluation: { normalizedClaims: Record<string, unknown> };
    };
    expect(payload.evaluation.normalizedClaims).toEqual({});
    expect(JSON.stringify(payload)).not.toContain("raw_secret_group");
    expect(JSON.stringify(payload)).not.toContain("raw_secret_id_token");
  });
});
