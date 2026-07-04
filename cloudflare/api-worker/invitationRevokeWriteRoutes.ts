import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerInvitationRevokeWriteRoutesConfig = {
  invitationRevokeWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerInvitationRevokeWriteRoutesContext<
  Config extends WorkerInvitationRevokeWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
    [key: string]: unknown;
  };
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerInvitationRevokeWriteRoutesApp<
  Config extends WorkerInvitationRevokeWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerInvitationRevokeWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerInvitationRevokeAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerInvitationRevokeWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type InvitationRevokeInput<
  Config extends WorkerInvitationRevokeWriteRoutesConfig,
  Dependencies extends WorkerInvitationRevokeWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  invitationId: string;
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerInvitationRevokeWriteRoutesOptions<
  Config extends WorkerInvitationRevokeWriteRoutesConfig,
  Dependencies extends WorkerInvitationRevokeWriteRoutesDependencies,
  Invitation
> = {
  dependencies: Dependencies;
  emptyInputFromRequest(request: Request): Promise<void>;
  isAuthorizationError(error: unknown): WorkerInvitationRevokeAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  revokeInvitation(
    input: InvitationRevokeInput<Config, Dependencies>
  ): Promise<Invitation>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerInvitationRevokeGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardInvitationRevokeWriteRoute<
  Config extends WorkerInvitationRevokeWriteRoutesConfig
>(
  c: WorkerInvitationRevokeWriteRoutesContext<Config>
): WorkerInvitationRevokeGuardResult {
  const config = c.get("config");

  if (!config.invitationRevokeWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_invitation_revoke_write_model_route_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!config.tenantDataHyperdriveCacheDisabled) {
    return {
      response: c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!hyperdriveConfigured(c.env)) {
    return {
      response: c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

  if (!tenantExternalKey) {
    return {
      response: c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      ),
      status: "blocked"
    };
  }

  return {
    status: "allowed",
    tenantExternalKey
  };
}

function authorizationErrorResponse(
  c: WorkerInvitationRevokeWriteRoutesContext<WorkerInvitationRevokeWriteRoutesConfig>,
  error: WorkerInvitationRevokeAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerInvitationRevokeWriteRoutes<
  Config extends WorkerInvitationRevokeWriteRoutesConfig,
  Dependencies extends WorkerInvitationRevokeWriteRoutesDependencies,
  Invitation
>(
  app: WorkerInvitationRevokeWriteRoutesApp<Config>,
  input: WorkerInvitationRevokeWriteRoutesOptions<Config, Dependencies, Invitation>
): void {
  app.post("/api/enterprise/invitations/:id/revoke", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInvitationRevokeWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const invitationId = input.pathParam(c.req.param("id"));

      await input.emptyInputFromRequest(c.req.raw);

      const invitation = await input.revokeInvitation({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        invitationId,
        now: input.now(),
        request: c.req.raw,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result: {
          invitation
        },
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "invitation_revoke_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "invitation_revoke_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
