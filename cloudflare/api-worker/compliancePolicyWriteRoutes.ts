import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerCompliancePolicyWriteRoutesConfig = {
  compliancePolicyWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerCompliancePolicyWriteRoutesContext<
  Config extends WorkerCompliancePolicyWriteRoutesConfig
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

export type WorkerCompliancePolicyWriteRoutesApp<
  Config extends WorkerCompliancePolicyWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerCompliancePolicyWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerCompliancePolicyWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerCompliancePolicyWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type CompliancePolicyWriteInput<
  Config extends WorkerCompliancePolicyWriteRoutesConfig,
  Dependencies extends WorkerCompliancePolicyWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  policyRuleId: string;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerCompliancePolicyWriteRoutesOptions<
  Config extends WorkerCompliancePolicyWriteRoutesConfig,
  Dependencies extends WorkerCompliancePolicyWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(input: { policyId: string; request: Request }): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerCompliancePolicyWriteAuthorizationError | undefined;
  now(): Date;
  policyRuleIdFromParam(value: string | undefined): string | undefined;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateCompliancePolicyRule(
    input: CompliancePolicyWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardCompliancePolicyWriteRoute<
  Config extends WorkerCompliancePolicyWriteRoutesConfig
>(input: {
  c: WorkerCompliancePolicyWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_compliance_policy_write_model_route_disabled",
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

function invalidPolicyRuleIdResponse(
  c: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig>
): Response | Promise<Response> {
  return c.json(
    {
      error: "invalid_policy_rule_id",
      success: false
    },
    400
  );
}

function authorizationErrorResponse(
  c: WorkerCompliancePolicyWriteRoutesContext<WorkerCompliancePolicyWriteRoutesConfig>,
  error: WorkerCompliancePolicyWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerCompliancePolicyWriteRoutes<
  Config extends WorkerCompliancePolicyWriteRoutesConfig,
  Dependencies extends WorkerCompliancePolicyWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerCompliancePolicyWriteRoutesApp<Config>,
  input: WorkerCompliancePolicyWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/compliance/policies/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardCompliancePolicyWriteRoute({
      c,
      enabled: config.compliancePolicyWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    const policyRuleId = input.policyRuleIdFromParam(c.req.param("id"));

    if (!policyRuleId) {
      return invalidPolicyRuleIdResponse(c);
    }

    try {
      const requestBody = await input.inputFromRequest({
        policyId: policyRuleId,
        request: c.req.raw
      });
      const policyRule = await input.updateCompliancePolicyRule({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        policyRuleId,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          policyRule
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
          error: "compliance_policy_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "compliance_policy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
