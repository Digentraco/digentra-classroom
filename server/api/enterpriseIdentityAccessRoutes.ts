import { runIdempotentEnterpriseMutation } from "./enterpriseRouteIdempotency";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKeyInTransaction,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey,
  idempotencyKeyFromRequest
} from "../enterprise/enterpriseApiIdempotency";
import { runEnterpriseInvitationAcceptIdempotency } from "../enterprise/enterpriseInvitationAcceptIdempotency";
import { runEnterpriseInvitationCreateIdempotency } from "../enterprise/enterpriseInvitationCreateIdempotency";
import {
  verifyEnterpriseInvitationCreateAuthorization,
  verifyEnterpriseInvitationCreateAuthorizationInTransaction
} from "../enterprise/enterpriseInvitationCreateAuthorization";
import { validateEnterpriseInvitationRecoveredSessionCredential } from "../enterprise/enterpriseInvitationSessionCredentialAuthority";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import {
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder,
  requiredSignedWebhookSignatureHeader,
  requiredSignedWebhookTimestampHeader,
  routeBodyObject,
  routeParam,
  sendRouteError,
  sendValidationError
} from "./enterpriseRouteUtils";
import {
  acceptInvitationSchema,
  completeAccessReviewSchema,
  createAccessReviewSchema,
  createDemoSessionSchema,
  createInvitationSchema,
  emptyRouteBodySchema,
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
  getEnterpriseAuthoritativeSnapshot,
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
import { resolveEnterpriseSsoSessionInputFromJwt } from "../enterprise/enterpriseSsoJwt";
import {
  sanitizeEnterpriseAuthResultSecrets,
  sanitizeEnterpriseSnapshotSecrets,
  sanitizeIdentityProviderDirectorySyncJob
} from "../enterprise/enterpriseSnapshotScope";
import { setEnterpriseSessionTokenCookie } from "../enterprise/enterpriseSessionCookies";
import {
  AcceptEnterpriseInvitationInput,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseSsoSessionInput,
  EnterpriseAuthResult,
  EnterpriseSessionIssuanceResult,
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
import {
  enterpriseSessionCredentialCustodyForClient,
  enterpriseSessionResponseForClient
} from "../../src/features/enterprise/enterpriseSessionResponsePolicy";

const idpDirectorySyncOperationKey = "enterprise.idp-directory.sync";
const idpDirectorySyncRoutePath = "/api/enterprise/security/idp-directory-sync";
const idpDirectorySyncJobOperationKey = "enterprise.idp-directory.sync-jobs.upsert";
const idpDirectorySyncJobRoutePath = "/api/enterprise/security/idp-directory-sync/jobs";
const idpDirectorySyncJobRunOperationKey = "enterprise.idp-directory.sync-jobs.run";
const idpDirectorySyncJobRunRoutePath = "/api/enterprise/security/idp-directory-sync/jobs/:jobId/run";
const idpDirectoryEventRetryOperationKey = "enterprise.idp-directory.events.retry";
const idpDirectoryEventRetryRoutePath =
  "/api/enterprise/security/idp-directory-sync/events/:eventId/retry";
type IdentityAuthIngress = Parameters<typeof getEnterpriseActorWithPermission>[1];
type IdentityRequestContextIngress = Parameters<typeof getEnterpriseRequestContext>[1];
type IdentitySsoJwtIngress = Parameters<typeof resolveEnterpriseSsoSessionInputFromJwt>[0]["request"];
type IdentitySessionCookieResponder = Parameters<typeof setEnterpriseSessionTokenCookie>[0];

function enterpriseAuthResponseForClient(
  request: EnterpriseRouteRequest,
  response: EnterpriseRouteResponder,
  auth: EnterpriseSessionIssuanceResult
): EnterpriseAuthResult {
  const custody = enterpriseSessionCredentialCustodyForClient(request);

  if (custody === "browser-cookie") {
    setEnterpriseSessionTokenCookie(
      response as unknown as IdentitySessionCookieResponder,
      auth
    );
  }

  return enterpriseSessionResponseForClient(
    custody,
    sanitizeEnterpriseAuthResultSecrets(auth)
  );
}

export function registerEnterpriseIdentityAccessRoutes(app: EnterpriseRouteRegistrar) {
  app.patch("/api/enterprise/access-control/roles/:role", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const role = enterpriseRoleSchema.safeParse(routeParam(request.params.role));
    const parsed = updateRolePermissionsSchema.safeParse(request.body);
  
    if (!role.success) {
      sendValidationError(response, role.error, "Invalid enterprise role.");
      return;
    }
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateRolePermissions(
          {
            role: role.data,
            permissions: parsed.data.permissions
          } as UpdateRolePermissionsInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/access-control/users/:userId/roles", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const userId = routeParam(request.params.userId);
    const parsed = updateUserRolesSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await updateUserRoles(
          {
            userId,
            roles: parsed.data.roles
          } as UpdateUserRolesInput,
          actor,
          snapshot
        ))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/access-control/reviews", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createAccessReviewSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
      const result = await createAccessReview(
        parsed.data as CreateAccessReviewInput,
        actor,
        snapshot
      );
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
        review: result.review
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/access-control/reviews/:id/complete", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = completeAccessReviewSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
      const result = await completeAccessReview(
        {
          id: routeParam(request.params.id),
          ...parsed.data
        } as CompleteAccessReviewInput,
        actor,
        snapshot
      );
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
        review: result.review
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/access-review-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenAccessReviewReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
      const result = await hardenEnterpriseAccessReviewReadiness(
        parsed.data as HardenEnterpriseAccessReviewInput,
        actor,
        snapshot
      );
  
      response.json({
        success: true,
        ...result
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/users/:userId/deprovision", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const userId = routeParam(request.params.userId);
    const parsed = deprovisionEnterpriseUserSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
      const result = await deprovisionEnterpriseUser(
        {
          userId,
          ...parsed.data
        } as DeprovisionEnterpriseUserInput,
        actor,
        snapshot
      );
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
        result: {
          ...result,
          snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot)
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/invitations", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createInvitationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseAuthoritativeSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");

      const result = await runEnterpriseInvitationCreateIdempotency({
        actor,
        authorizeCreateInTransaction:
          verifyEnterpriseInvitationCreateAuthorizationInTransaction,
        authorizeCreateReplay: verifyEnterpriseInvitationCreateAuthorization,
        baseSnapshot: snapshot,
        claimEnterpriseIdempotencyKey,
        completeEnterpriseIdempotencyKeyInTransaction,
        createInvitation: createEnterpriseInvitation,
        encryptionKey: process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
        enterpriseIdempotencyRequestHash,
        failEnterpriseIdempotencyKey,
        idempotencyKeyFromRequest,
        loadReplaySnapshot: getEnterpriseAuthoritativeSnapshot,
        request,
        requestBody: parsed.data,
        usePostgres: shouldUsePostgresEnterpriseState()
      });

      if (result.replayed) {
        response.setHeader("x-digentra-idempotency-replayed", "true");
      }

      response.status(201).json(result.responseBody);
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/invitations/:id/revoke", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await revokeEnterpriseInvitation(routeParam(request.params.id), actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/accept-invitation", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = acceptInvitationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseAuthoritativeSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request as unknown as IdentityRequestContextIngress);
  
      const result = await runEnterpriseInvitationAcceptIdempotency({
        acceptInvitation: acceptEnterpriseInvitation,
        baseSnapshot: snapshot,
        claimEnterpriseIdempotencyKey,
        completeEnterpriseIdempotencyKeyInTransaction,
        context,
        encryptionKey: process.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
        enterpriseIdempotencyRequestHash,
        failEnterpriseIdempotencyKey,
        idempotencyKeyFromRequest,
        loadReplaySnapshot: getEnterpriseAuthoritativeSnapshot,
        request,
        requestBody: parsed.data as AcceptEnterpriseInvitationInput,
        usePostgres: shouldUsePostgresEnterpriseState(),
        validateRecoveredSessionCredential:
          validateEnterpriseInvitationRecoveredSessionCredential
      });

      if (result.replayed) {
        response.setHeader("x-digentra-idempotency-replayed", "true");
      }

      response.json({
        success: true,
        auth: enterpriseAuthResponseForClient(request, response, result.auth)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/demo-session", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createDemoSessionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request as unknown as IdentityRequestContextIngress);
  
      const auth = await createEnterpriseDemoSession(
        parsed.data as CreateEnterpriseDemoSessionInput,
        context,
        snapshot
      );
      response.status(201).json({
        success: true,
        auth: enterpriseAuthResponseForClient(request, response, auth)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/auth/sso-session", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createSsoSessionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const context = getEnterpriseRequestContext(snapshot, request as unknown as IdentityRequestContextIngress);
      const ssoSessionInput = resolveEnterpriseSsoSessionInputFromJwt({
        expectedTenantId: context.tenantId,
        parsedInput: parsed.data,
        request: request as unknown as IdentitySsoJwtIngress
      });
  
      const auth = await createEnterpriseSsoSession(
        ssoSessionInput as CreateEnterpriseSsoSessionInput,
        context,
        snapshot
      );
      response.status(201).json({
        success: true,
        auth: enterpriseAuthResponseForClient(request, response, auth)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/security/idp-directory-readiness", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseIdpDirectoryReadinessSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenIdpDirectoryReadinessSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");
  
      const result = await hardenEnterpriseIdpDirectoryReadiness(
        {
          ...parsed.data,
          providerName: parsed.data.providerName || undefined,
          staffEmailDomain: parsed.data.staffEmailDomain || undefined,
          adminGroup: parsed.data.adminGroup || undefined,
          organizationUnitId: parsed.data.organizationUnitId || undefined
        } as HardenEnterpriseIdpDirectoryInput,
        actor,
        snapshot
      );

      response.json({
        success: true,
        result: {
          ...result,
          snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot)
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = runIdentityProviderDirectorySyncSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => {
          const result = await runIdentityProviderDirectorySync(
            parsed.data as RunIdentityProviderDirectorySyncInput,
            actor,
            snapshot
          );

          return {
            success: true,
            snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
            syncRun: result.syncRun
          };
        },
        failureLogMessage: "Enterprise IdP directory sync idempotency failure marker failed",
        operationKey: idpDirectorySyncOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: idpDirectorySyncRoutePath,
        response,
        responseStatus: (responseBody) => {
          const syncRun = responseBody.syncRun as { status?: string } | undefined;
          return parsed.data.mode === "apply" && syncRun?.status === "completed" ? 201 : 200;
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/jobs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = identityProviderDirectorySyncJobSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(await upsertIdentityProviderDirectorySyncJob(
            parsed.data as UpsertIdentityProviderDirectorySyncJobInput,
            actor,
            snapshot
          ))
        }),
        failureLogMessage: "Enterprise IdP directory sync job idempotency failure marker failed",
        operationKey: idpDirectorySyncJobOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: idpDirectorySyncJobRoutePath,
        response,
        responseStatus: parsed.data.id ? 200 : 201
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/security/idp-directory-sync/jobs/:jobId/run", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const parsed = runIdentityProviderDirectorySyncJobSchema.safeParse({
        ...routeBodyObject(request.body),
        jobId: routeParam(request.params.jobId)
      });

      if (!parsed.success) {
        sendValidationError(response, parsed.error);
        return;
      }

      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => {
          const result = await runIdentityProviderDirectorySyncJob(
            parsed.data as RunIdentityProviderDirectorySyncJobInput,
            actor,
            snapshot
          );

          return {
            success: true,
            snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
            syncRun: result.syncRun,
            job: sanitizeIdentityProviderDirectorySyncJob(result.job),
            event: result.event
          };
        },
        failureLogMessage: "Enterprise IdP directory sync job idempotency failure marker failed",
        operationKey: idpDirectorySyncJobRunOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: idpDirectorySyncJobRunRoutePath,
        response,
        responseStatus: (responseBody) => {
          const syncRun = responseBody.syncRun as { status?: string } | undefined;
          return syncRun?.status === "completed" ? 201 : 200;
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/events/:eventId/retry", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    const parsed = retryIdentityProviderDirectoryEventSchema.safeParse({
      eventId: routeParam(request.params.eventId)
    });
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as IdentityAuthIngress, "security.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => {
          const result = await retryIdentityProviderDirectoryEvent(
            parsed.data as RetryIdentityProviderDirectoryEventInput,
            actor,
            snapshot
          );

          return {
            success: true,
            snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
            syncRun: result.syncRun,
            job: result.job ? sanitizeIdentityProviderDirectorySyncJob(result.job) : result.job,
            event: result.event
          };
        },
        failureLogMessage: "Enterprise IdP directory event retry idempotency failure marker failed",
        operationKey: idpDirectoryEventRetryOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: idpDirectoryEventRetryRoutePath,
        response,
        responseStatus: (responseBody) => {
          const event = responseBody.event as { status?: string } | undefined;
          return event?.status === "completed" ? 200 : 202;
        }
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = identityProviderDirectoryWebhookSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const timestamp = requiredSignedWebhookTimestampHeader(
        request,
        "x-digentra-idp-timestamp",
        "IdP webhook timestamp header is required."
      );
      const signature = requiredSignedWebhookSignatureHeader(
        request,
        "x-digentra-idp-signature",
        "IdP webhook signature header is required."
      );
      const snapshot = await getEnterpriseSnapshot();
      const result = await runIdentityProviderDirectoryWebhook({
        ...(parsed.data as Omit<RunIdentityProviderDirectoryWebhookInput, "jobId" | "timestamp" | "signature">),
        jobId: routeParam(request.params.jobId),
        timestamp,
        signature
      }, snapshot);
  
      response.status(result.syncRun.status === "completed" ? 202 : 200).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
        syncRun: result.syncRun,
        job: sanitizeIdentityProviderDirectorySyncJob(result.job),
        event: result.event
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
