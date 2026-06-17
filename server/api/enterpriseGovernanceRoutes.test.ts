import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOrganizationUnit,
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

type RouteHandler = (request: Request, response: Response) => Promise<void>;

function createRegisteredPatchHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    post: vi.fn()
  } as unknown as Express;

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
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    })
  } as unknown as Express;

  registerEnterpriseGovernanceRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(body: unknown, params: Request["params"] = {}): Request {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_governance" : undefined;
    },
    params
  } as unknown as Request;
}

function createMockResponse(request: Request) {
  let response: Response;
  const json = vi.fn((_payload: unknown) => response);
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    status
  } as unknown as Response;

  return { json, response, status };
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

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
  });

  it("passes the authoritative route snapshot into workspace mode updates", async () => {
    vi.mocked(updateWorkspaceMode).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/workspace-mode");
    const request = createMockRequest({ mode: "school" });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(updateWorkspaceMode).toHaveBeenCalledWith("school", actor, snapshot);
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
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
      snapshot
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
    await hardeningHandler(hardeningRequest, createMockResponse(hardeningRequest).response);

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
  });
});
