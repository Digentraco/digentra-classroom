import { Express, Request, Response } from "express";
import { routeParam, sendRouteError } from "./enterpriseRouteUtils";
import {
  acceptInvitationSchema,
  completeAccessReviewSchema,
  createAccessReviewSchema,
  createDemoSessionSchema,
  createInvitationSchema,
  createSsoSessionSchema,
  deprovisionEnterpriseUserSchema,
  enterpriseRoleSchema,
  hardenAccessReviewReadinessSchema,
  hardenIdpDirectoryReadinessSchema,
  identityProviderDirectorySyncJobSchema,
  identityProviderDirectoryWebhookSchema,
  retryIdentityProviderDirectoryEventSchema,
  runIdentityProviderDirectorySyncJobSchema,
  runIdentityProviderDirectorySyncSchema,
  updateRolePermissionsSchema,
  updateUserRolesSchema
} from "./enterpriseApiSchemas";
import {
  acceptEnterpriseInvitation,
  completeAccessReview,
  createAccessReview,
  createEnterpriseDemoSession,
  createEnterpriseInvitation,
  createEnterpriseSsoSession,
  deprovisionEnterpriseUser,
  getEnterpriseIdpDirectoryReadinessSummary,
  getEnterpriseSnapshot,
  hardenEnterpriseAccessReviewReadiness,
  hardenEnterpriseIdpDirectoryReadiness,
  retryIdentityProviderDirectoryEvent,
  revokeEnterpriseInvitation,
  runIdentityProviderDirectorySync,
  runIdentityProviderDirectorySyncJob,
  runIdentityProviderDirectoryWebhook,
  updateRolePermissions,
  updateUserRoles,
  upsertIdentityProviderDirectorySyncJob
} from "../enterprise/enterpriseRepository";
import {
  getEnterpriseActorWithPermission,
  getEnterpriseRequestContext
} from "../enterprise/authorization";
import {
  AcceptEnterpriseInvitationInput,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseInvitationInput,
  CreateEnterpriseSsoSessionInput,
  DeprovisionEnterpriseUserInput,
  HardenEnterpriseAccessReviewInput,
  HardenEnterpriseIdpDirectoryInput,
  RetryIdentityProviderDirectoryEventInput,
  RunIdentityProviderDirectorySyncInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunIdentityProviderDirectoryWebhookInput,
  UpdateRolePermissionsInput,
  UpdateUserRolesInput,
  UpsertIdentityProviderDirectorySyncJobInput
} from "../../src/features/enterprise/types";

export function registerEnterpriseIdentityAccessRoutes(app: Express) {
  app.patch("/api/enterprise/access-control/roles/:role", async (request: Request, response: Response) => {
    const role = enterpriseRoleSchema.safeParse(routeParam(request.params.role));
    const parsed = updateRolePermissionsSchema.safeParse(request.body);
  
    if (!role.success) {
      response.status(400).json({
        success: false,
        error: "Invalid enterprise role."
      });
      return;
    }
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: await updateRolePermissions(
          {
            role: role.data,
            permissions: parsed.data.permissions
          } as UpdateRolePermissionsInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/access-control/users/:userId/roles", async (request: Request, response: Response) => {
    const userId = routeParam(request.params.userId);
    const parsed = updateUserRolesSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: await updateUserRoles(
          {
            userId,
            roles: parsed.data.roles
          } as UpdateUserRolesInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/access-control/reviews", async (request: Request, response: Response) => {
    const parsed = createAccessReviewSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await createAccessReview(parsed.data as CreateAccessReviewInput, actor);
  
      response.status(201).json({
        success: true,
        snapshot: result.snapshot,
        review: result.review
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/access-control/reviews/:id/complete", async (request: Request, response: Response) => {
    const parsed = completeAccessReviewSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await completeAccessReview(
        {
          id: routeParam(request.params.id),
          ...parsed.data
        } as CompleteAccessReviewInput,
        actor
      );
  
      response.json({
        success: true,
        snapshot: result.snapshot,
        review: result.review
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/access-review-hardening", async (request: Request, response: Response) => {
    const parsed = hardenAccessReviewReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await hardenEnterpriseAccessReviewReadiness(
        parsed.data as HardenEnterpriseAccessReviewInput,
        actor
      );
  
      response.json({
        success: true,
        ...result
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/users/:userId/deprovision", async (request: Request, response: Response) => {
    const userId = routeParam(request.params.userId);
    const parsed = deprovisionEnterpriseUserSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await deprovisionEnterpriseUser(
        {
          userId,
          ...parsed.data
        } as DeprovisionEnterpriseUserInput,
        actor
      );
  
      response.json({
        success: true,
        snapshot: result.snapshot,
        result
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/invitations", async (request: Request, response: Response) => {
    const parsed = createInvitationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createEnterpriseInvitation(
          parsed.data as CreateEnterpriseInvitationInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/invitations/:id/revoke", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        snapshot: await revokeEnterpriseInvitation(routeParam(request.params.id), actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/accept-invitation", async (request: Request, response: Response) => {
    const parsed = acceptInvitationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request);
  
      response.json({
        success: true,
        auth: await acceptEnterpriseInvitation(
          parsed.data as AcceptEnterpriseInvitationInput,
          context
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/demo-session", async (request: Request, response: Response) => {
    const parsed = createDemoSessionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request);
  
      response.status(201).json({
        success: true,
        auth: await createEnterpriseDemoSession(
          parsed.data as CreateEnterpriseDemoSessionInput,
          context
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/sso-session", async (request: Request, response: Response) => {
    const parsed = createSsoSessionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request);
  
      response.status(201).json({
        success: true,
        auth: await createEnterpriseSsoSession(
          parsed.data as CreateEnterpriseSsoSessionInput,
          context
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/security/idp-directory-readiness", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseIdpDirectoryReadinessSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-hardening", async (request: Request, response: Response) => {
    const parsed = hardenIdpDirectoryReadinessSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.json({
        success: true,
        result: await hardenEnterpriseIdpDirectoryReadiness(
          {
            ...parsed.data,
            providerName: parsed.data.providerName || undefined,
            staffEmailDomain: parsed.data.staffEmailDomain || undefined,
            adminGroup: parsed.data.adminGroup || undefined,
            organizationUnitId: parsed.data.organizationUnitId || undefined
          } as HardenEnterpriseIdpDirectoryInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync", async (request: Request, response: Response) => {
    const parsed = runIdentityProviderDirectorySyncSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await runIdentityProviderDirectorySync(
        parsed.data as RunIdentityProviderDirectorySyncInput,
        actor
      );
  
      response.status(parsed.data.mode === "apply" && result.syncRun.status === "completed" ? 201 : 200).json({
        success: true,
        snapshot: result.snapshot,
        syncRun: result.syncRun
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/jobs", async (request: Request, response: Response) => {
    const parsed = identityProviderDirectorySyncJobSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await upsertIdentityProviderDirectorySyncJob(
          parsed.data as UpsertIdentityProviderDirectorySyncJobInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/jobs/:jobId/run", async (request: Request, response: Response) => {
    const parsed = runIdentityProviderDirectorySyncJobSchema.safeParse({
      ...request.body,
      jobId: routeParam(request.params.jobId)
    });
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await runIdentityProviderDirectorySyncJob(
        parsed.data as RunIdentityProviderDirectorySyncJobInput,
        actor
      );
  
      response.status(result.syncRun.status === "completed" ? 201 : 200).json({
        success: true,
        snapshot: result.snapshot,
        syncRun: result.syncRun,
        job: result.job,
        event: result.event
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/events/:eventId/retry", async (request: Request, response: Response) => {
    const parsed = retryIdentityProviderDirectoryEventSchema.safeParse({
      eventId: routeParam(request.params.eventId)
    });
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "security.manage");
      const result = await retryIdentityProviderDirectoryEvent(
        parsed.data as RetryIdentityProviderDirectoryEventInput,
        actor
      );
  
      response.status(result.event.status === "completed" ? 200 : 202).json({
        success: true,
        snapshot: result.snapshot,
        syncRun: result.syncRun,
        job: result.job,
        event: result.event
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId", async (request: Request, response: Response) => {
    const parsed = identityProviderDirectoryWebhookSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const result = await runIdentityProviderDirectoryWebhook({
        ...(parsed.data as Omit<RunIdentityProviderDirectoryWebhookInput, "jobId" | "timestamp" | "signature">),
        jobId: routeParam(request.params.jobId),
        timestamp: request.header("x-digentra-idp-timestamp") ?? "",
        signature: request.header("x-digentra-idp-signature") ?? ""
      });
  
      response.status(result.syncRun.status === "completed" ? 202 : 200).json({
        success: true,
        snapshot: result.snapshot,
        syncRun: result.syncRun,
        job: result.job,
        event: result.event
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
