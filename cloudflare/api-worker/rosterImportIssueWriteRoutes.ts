import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRosterImportIssueWriteRoutesConfig = {
  rosterImportIssueStatusWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRosterImportIssueWriteRoutesContext<
  Config extends WorkerRosterImportIssueWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerRosterImportIssueWriteRoutesApp<
  Config extends WorkerRosterImportIssueWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerRosterImportIssueWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRosterImportIssueWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerRosterImportIssueWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RosterImportIssueWriteInput<
  Config extends WorkerRosterImportIssueWriteRoutesConfig,
  Dependencies extends WorkerRosterImportIssueWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  issueId: string;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerRosterImportIssueWriteRoutesOptions<
  Config extends WorkerRosterImportIssueWriteRoutesConfig,
  Dependencies extends WorkerRosterImportIssueWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerRosterImportIssueWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  statusInputFromRequest(request: Request): Promise<RequestBody>;
  updateRosterImportIssueStatus(
    input: RosterImportIssueWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardRosterImportIssueWriteRoute<
  Config extends WorkerRosterImportIssueWriteRoutesConfig
>(input: {
  c: WorkerRosterImportIssueWriteRoutesContext<Config>;
  disabledError: string;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: input.disabledError,
        success: false
      },
      503
    );
  }

  if (!input.c.get("config").tenantDataHyperdriveCacheDisabled) {
    return input.c.json(
      {
        error: "tenant_data_hyperdrive_cache_must_be_disabled",
        success: false
      },
      503
    );
  }

  if (!hyperdriveConfigured(input.c.env)) {
    return input.c.json(
      {
        error: "hyperdrive_binding_required",
        success: false
      },
      503
    );
  }

  const tenantExternalKey = validatedTenantExternalKey(input.c.req.raw);

  if (!tenantExternalKey) {
    return input.c.json(
      {
        error: "tenant_header_required",
        success: false
      },
      400
    );
  }

  return tenantExternalKey;
}

function authorizationErrorResponse(
  c: WorkerRosterImportIssueWriteRoutesContext<WorkerRosterImportIssueWriteRoutesConfig>,
  error: WorkerRosterImportIssueWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerRosterImportIssueWriteRoutes<
  Config extends WorkerRosterImportIssueWriteRoutesConfig,
  Dependencies extends WorkerRosterImportIssueWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerRosterImportIssueWriteRoutesApp<Config>,
  input: WorkerRosterImportIssueWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/roster/import-issues/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRosterImportIssueWriteRoute({
      c,
      disabledError: "worker_roster_import_issue_status_write_model_route_disabled",
      enabled: config.rosterImportIssueStatusWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.statusInputFromRequest(c.req.raw);
      const issue = await input.updateRosterImportIssueStatus({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        issueId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          issue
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
          error: "roster_import_issue_status_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "roster_import_issue_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
