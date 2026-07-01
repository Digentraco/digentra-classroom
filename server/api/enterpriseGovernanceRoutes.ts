import { Express, Request, Response } from "express";
import { routeBodyObject, routeParam, sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import {
  emptyRouteBodySchema,
  createPolicyViolationWorkOrdersSchema,
  evaluateSsoClaimsSchema,
  hardenPolicyReadinessSchema,
  hardenSsoReadinessSchema,
  organizationUnitSchema,
  updateCompliancePolicyRuleSchema,
  updateLaunchOperationsPolicySchema,
  updatePolicyViolationStatusSchema,
  updateSchoolBrandingSchema,
  updateSsoSchema,
  updateTenantExportPolicySchema,
  updateTenantPlanSchema,
  updateTenantSecuritySchema,
  upsertSsoClaimMappingSchema,
  workspaceModeSchema
} from "./enterpriseApiSchemas";
import {
  acknowledgePolicyViolation,
  createOrganizationUnit,
  createPolicyViolationWorkOrders,
  evaluateSsoClaims,
  getEnterpriseSnapshot,
  getEnterpriseSsoReadinessSummary,
  hardenEnterprisePolicyReadiness,
  hardenEnterpriseSsoReadiness,
  updateCompliancePolicyRule,
  updateLaunchOperationsPolicy,
  updateOrganizationUnit,
  updatePolicyViolationStatus,
  updateSchoolBranding,
  updateSsoConfiguration,
  updateTenantExportPolicy,
  updateTenantPlan,
  updateTenantSecurityPolicy,
  updateWorkspaceMode,
  upsertSsoClaimMapping
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import {
  sanitizeEnterpriseSnapshotReferences,
  sanitizeEnterpriseSnapshotSecrets,
  sanitizeSsoClaimsEvaluationSecrets
} from "../enterprise/enterpriseSnapshotScope";
import {
  CreateOrganizationUnitInput,
  CreatePolicyViolationWorkOrdersInput,
  EvaluateSsoClaimsInput,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterpriseSsoInput,
  UpdateCompliancePolicyRuleInput,
  UpdateLaunchOperationsPolicyInput,
  UpdateOrganizationUnitInput,
  UpdatePolicyViolationStatusInput,
  UpdateSchoolBrandingInput,
  UpdateSsoInput,
  UpdateTenantExportPolicyInput,
  UpdateTenantPlanInput,
  UpdateTenantSecurityInput,
  UpsertSsoClaimMappingInput
} from "../../src/features/enterprise/types";

function sanitizeSnapshotResult<T>(result: T): T {
  return sanitizeEnterpriseSnapshotReferences(result);
}

export function registerEnterpriseGovernanceRoutes(app: Express) {
  app.post("/api/enterprise/workspace-mode", async (request: Request, response: Response) => {
    const parsed = workspaceModeSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "workspace.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateWorkspaceMode(parsed.data.mode, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/sso", async (request: Request, response: Response) => {
    const parsed = updateSsoSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateSsoConfiguration(parsed.data as UpdateSsoInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/security/sso-readiness", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseSsoReadinessSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/sso-hardening", async (request: Request, response: Response) => {
    const parsed = hardenSsoReadinessSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(await hardenEnterpriseSsoReadiness(
          {
            ...parsed.data,
            staffEmailDomain: parsed.data.staffEmailDomain || undefined,
            adminGroup: parsed.data.adminGroup || undefined,
            organizationUnitId: parsed.data.organizationUnitId || undefined
          } as HardenEnterpriseSsoInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/sso-claim-mappings", async (request: Request, response: Response) => {
    const parsed = upsertSsoClaimMappingSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await upsertSsoClaimMapping(
          {
            ...parsed.data,
            claimKey: parsed.data.claimKey || undefined,
            organizationUnitId: parsed.data.organizationUnitId || undefined,
            allowStudentAccess: parsed.data.allowStudentAccess ?? false
          } as UpsertSsoClaimMappingInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/sso-claims/evaluate", async (request: Request, response: Response) => {
    const parsed = evaluateSsoClaimsSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      const evaluation = await evaluateSsoClaims(
        parsed.data as EvaluateSsoClaimsInput,
        actor,
        snapshot
      );

      response.json({
        success: true,
        evaluation: sanitizeSsoClaimsEvaluationSecrets(evaluation)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/security-policy", async (request: Request, response: Response) => {
    const parsed = updateTenantSecuritySchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateTenantSecurityPolicy(
          parsed.data as UpdateTenantSecurityInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/branding", async (request: Request, response: Response) => {
    const parsed = updateSchoolBrandingSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "branding.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateSchoolBranding(
          parsed.data as UpdateSchoolBrandingInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/export-policy", async (request: Request, response: Response) => {
    const parsed = updateTenantExportPolicySchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "branding.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateTenantExportPolicy(
          parsed.data as UpdateTenantExportPolicyInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/launch-operations-policy", async (request: Request, response: Response) => {
    const parsed = updateLaunchOperationsPolicySchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateLaunchOperationsPolicy(
          parsed.data as UpdateLaunchOperationsPolicyInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/billing/plan", async (request: Request, response: Response) => {
    const parsed = updateTenantPlanSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "billing.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateTenantPlan(parsed.data as UpdateTenantPlanInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/compliance/policies/:id", async (request: Request, response: Response) => {
    const parsed = updateCompliancePolicyRuleSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateCompliancePolicyRule(
          {
            id: routeParam(request.params.id),
            ...parsed.data
          } as UpdateCompliancePolicyRuleInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post(
    "/api/enterprise/compliance/violations/:id/acknowledge",
    async (request: Request, response: Response) => {
      const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

      if (!parsedBody.success) {
        sendValidationError(response, parsedBody.error);
        return;
      }

      try {
        const snapshot = await getEnterpriseSnapshot();
        const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
        response.json({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await acknowledgePolicyViolation(routeParam(request.params.id), actor, snapshot)
          )
        });
      } catch (error) {
        sendRouteError(response, error);
      }
    }
  );
  
  app.post(
    "/api/enterprise/compliance/violations/work-orders",
    async (request: Request, response: Response) => {
      const parsed = createPolicyViolationWorkOrdersSchema.safeParse(request.body ?? {});
  
      if (!parsed.success) {
        sendValidationError(response, parsed.error);
        return;
      }
  
      try {
        const snapshot = await getEnterpriseSnapshot();
        const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
        response.status(201).json({
          success: true,
          result: sanitizeSnapshotResult(await createPolicyViolationWorkOrders(
            parsed.data as CreatePolicyViolationWorkOrdersInput,
            actor,
            snapshot
          ))
        });
      } catch (error) {
        sendRouteError(response, error);
      }
    }
  );
  
  app.post("/api/enterprise/security/policy-readiness-hardening", async (request: Request, response: Response) => {
    const parsed = hardenPolicyReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(await hardenEnterprisePolicyReadiness(
          parsed.data as HardenEnterprisePolicyReadinessInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch(
    "/api/enterprise/compliance/violations/:id/status",
    async (request: Request, response: Response) => {
      const parsed = updatePolicyViolationStatusSchema.safeParse(request.body);
  
      if (!parsed.success) {
        sendValidationError(response, parsed.error);
        return;
      }
  
      try {
        const snapshot = await getEnterpriseSnapshot();
        const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
        response.json({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(await updatePolicyViolationStatus(
            routeParam(request.params.id),
            parsed.data as UpdatePolicyViolationStatusInput,
            actor,
            snapshot
          ))
        });
      } catch (error) {
        sendRouteError(response, error);
      }
    }
  );
  
  app.post("/api/enterprise/organization-units", async (request: Request, response: Response) => {
    const parsed = organizationUnitSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "workspace.manage");
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await createOrganizationUnit(
          parsed.data as CreateOrganizationUnitInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/organization-units/:id", async (request: Request, response: Response) => {
    const parsed = organizationUnitSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "workspace.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateOrganizationUnit(
          {
            id: routeParam(request.params.id),
            ...parsed.data
          } as UpdateOrganizationUnitInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
