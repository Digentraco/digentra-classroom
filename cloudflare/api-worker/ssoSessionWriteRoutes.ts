import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSsoSessionWriteRoutesConfig = {
  sessionTokenAudience: string;
  ssoSessionWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "disabled" | "postgres";
  workerAppRateLimitWindowMs: number;
};

export type WorkerSsoSessionWriteRoutesContext<
  Config extends WorkerSsoSessionWriteRoutesConfig
> = {
  env: {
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

export type WorkerSsoSessionWriteRoutesApp<
  Config extends WorkerSsoSessionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSsoSessionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSsoSessionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerSsoSessionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SsoSessionResolveInput<Config, ParsedInput> = {
  config: Config;
  env: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig>["env"];
  parsedInput: ParsedInput;
  request: Request;
  tenantExternalKey: string;
};

type SsoSessionCreateInput<
  Config extends WorkerSsoSessionWriteRoutesConfig,
  Dependencies extends WorkerSsoSessionWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  rateLimitConfig: Config;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

type SsoSessionCookieInput<Auth> = Auth extends {
  session: infer Session;
  sessionToken: infer SessionToken;
}
  ? {
      now: Date;
      session: Session;
      sessionToken: SessionToken;
    }
  : never;

type SsoSessionSnapshotInput<Config, Dependencies> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerSsoSessionWriteRoutesOptions<
  Config extends WorkerSsoSessionWriteRoutesConfig,
  Dependencies extends WorkerSsoSessionWriteRoutesDependencies,
  ParsedInput,
  RequestBody,
  Auth extends {
    session: unknown;
    sessionToken: string;
    ssoEvaluation: unknown;
  },
  Snapshot
> = {
  createSession(input: SsoSessionCreateInput<Config, Dependencies, RequestBody>): Promise<Auth>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<ParsedInput>;
  isAuthorizationError(error: unknown): WorkerSsoSessionWriteAuthorizationError | undefined;
  now(): Date;
  readSnapshot(input: SsoSessionSnapshotInput<Config, Dependencies>): Promise<Snapshot>;
  requestWithSessionProof(request: Request, sessionToken: string): Request;
  resolveInput(input: SsoSessionResolveInput<Config, ParsedInput>): Promise<RequestBody>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  sessionCookieHeader(input: SsoSessionCookieInput<Auth>): string | undefined;
};

type WorkerSsoSessionGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardSsoSessionWriteRoute<Config extends WorkerSsoSessionWriteRoutesConfig>(
  c: WorkerSsoSessionWriteRoutesContext<Config>
): WorkerSsoSessionGuardResult {
  const config = c.get("config");

  if (!config.ssoSessionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_sso_session_write_model_route_disabled",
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
  c: WorkerSsoSessionWriteRoutesContext<WorkerSsoSessionWriteRoutesConfig>,
  error: WorkerSsoSessionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSsoSessionWriteRoutes<
  Config extends WorkerSsoSessionWriteRoutesConfig,
  Dependencies extends WorkerSsoSessionWriteRoutesDependencies,
  ParsedInput,
  RequestBody,
  Auth extends {
    session: unknown;
    sessionToken: string;
    ssoEvaluation: unknown;
  },
  Snapshot
>(
  app: WorkerSsoSessionWriteRoutesApp<Config>,
  input: WorkerSsoSessionWriteRoutesOptions<
    Config,
    Dependencies,
    ParsedInput,
    RequestBody,
    Auth,
    Snapshot
  >
): void {
  app.post("/api/enterprise/auth/sso-session", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSsoSessionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const now = input.now();
      const parsedInput = await input.inputFromRequest(c.req.raw);
      const requestBody = await input.resolveInput({
        config,
        env: c.env,
        parsedInput,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const auth = await input.createSession({
        audience: config.sessionTokenAudience,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now,
        rateLimitConfig: config,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const sessionCookie = input.sessionCookieHeader({
        now,
        session: auth.session,
        sessionToken: auth.sessionToken
      } as SsoSessionCookieInput<Auth>);

      if (sessionCookie) {
        c.header("Set-Cookie", sessionCookie);
      }

      const snapshot = await input.readSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: input.dependencies,
        request: input.requestWithSessionProof(c.req.raw, auth.sessionToken),
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          auth: {
            session: auth.session,
            sessionToken: auth.sessionToken,
            snapshot,
            ssoEvaluation: auth.ssoEvaluation
          },
          success: true
        },
        201
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "sso_session_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_session_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
