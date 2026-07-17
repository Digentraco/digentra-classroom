import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerInvitationCreateWriteRoutesConfig = {
  invitationCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerInvitationCreateWriteRoutesContext<
  Config extends WorkerInvitationCreateWriteRoutesConfig
> = {
  env: {
    ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY?: string;
    HYPERDRIVE?: {
      connectionString?: string;
    };
    [key: string]: unknown;
  };
  req: {
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  header(name: string, value: string): void;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerInvitationCreateWriteRoutesApp<
  Config extends WorkerInvitationCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerInvitationCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerInvitationCreateAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerInvitationCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type InvitationCreateInput<
  Config extends WorkerInvitationCreateWriteRoutesConfig,
  Dependencies extends WorkerInvitationCreateWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestBody: RequestBody;
  recoveryEncryptionKey?: string;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerInvitationCreateWriteRoutesOptions<
  Config extends WorkerInvitationCreateWriteRoutesConfig,
  Dependencies extends WorkerInvitationCreateWriteRoutesDependencies,
  RequestBody,
  CreationResult extends {
    replayed: boolean;
    responseBody: unknown;
    responseStatus: number;
  }
> = {
  createInvitation(
    input: InvitationCreateInput<Config, Dependencies, RequestBody>
  ): Promise<CreationResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerInvitationCreateAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerInvitationCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardInvitationCreateWriteRoute<
  Config extends WorkerInvitationCreateWriteRoutesConfig
>(
  c: WorkerInvitationCreateWriteRoutesContext<Config>
): WorkerInvitationCreateGuardResult {
  const config = c.get("config");

  if (!config.invitationCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_invitation_create_write_model_route_disabled",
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
  c: WorkerInvitationCreateWriteRoutesContext<WorkerInvitationCreateWriteRoutesConfig>,
  error: WorkerInvitationCreateAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerInvitationCreateWriteRoutes<
  Config extends WorkerInvitationCreateWriteRoutesConfig,
  Dependencies extends WorkerInvitationCreateWriteRoutesDependencies,
  RequestBody,
  CreationResult extends {
    replayed: boolean;
    responseBody: unknown;
    responseStatus: number;
  }
>(
  app: WorkerInvitationCreateWriteRoutesApp<Config>,
  input: WorkerInvitationCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    CreationResult
  >
): void {
  app.post("/api/enterprise/invitations", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInvitationCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.createInvitation({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        recoveryEncryptionKey:
          c.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      if (result.replayed) {
        c.header("x-digentra-idempotency-replayed", "true");
      }

      return c.json(result.responseBody, result.responseStatus);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "invitation_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "invitation_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
