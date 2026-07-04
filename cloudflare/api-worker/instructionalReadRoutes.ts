import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerInstructionalReadRoutesConfig = {
  curriculumCoverageReadModelEnabled: boolean;
  generatedResourcesReadModelEnabled: boolean;
  progressAnalyticsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  studentAssignmentsReadModelEnabled: boolean;
  templateLineageReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerInstructionalReadRoutesContext<
  Config extends WorkerInstructionalReadRoutesConfig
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

export type WorkerInstructionalReadRoutesApp<
  Config extends WorkerInstructionalReadRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerInstructionalReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerInstructionalReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerInstructionalReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type InstructionalReadInput<
  Config extends WorkerInstructionalReadRoutesConfig,
  Dependencies extends WorkerInstructionalReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerInstructionalReadRoutesOptions<
  Config extends WorkerInstructionalReadRoutesConfig,
  Dependencies extends WorkerInstructionalReadRoutesDependencies
> = {
  dependencies: Dependencies;
  historyLimitFromRequest(request: Request): number;
  isAuthorizationError(error: unknown): WorkerInstructionalReadAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  readCurriculumCoverage(
    input: InstructionalReadInput<Config, Dependencies> & {
      generatedAt: Date;
    }
  ): Promise<unknown>;
  readGeneratedResources(
    input: InstructionalReadInput<Config, Dependencies> & {
      limit: number;
    }
  ): Promise<unknown>;
  readProgressAnalytics(
    input: InstructionalReadInput<Config, Dependencies> & {
      generatedAt: Date;
    }
  ): Promise<unknown>;
  readStudentAssignments(
    input: InstructionalReadInput<Config, Dependencies> & {
      requestId: string;
      studentId: string;
    }
  ): Promise<unknown>;
  readTemplateLineage(
    input: InstructionalReadInput<Config, Dependencies> & {
      generatedAt: string;
      templateId: string;
    }
  ): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardInstructionalReadRoute<Config extends WorkerInstructionalReadRoutesConfig>(input: {
  c: WorkerInstructionalReadRoutesContext<Config>;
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
  c: WorkerInstructionalReadRoutesContext<WorkerInstructionalReadRoutesConfig>,
  error: WorkerInstructionalReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerInstructionalReadRoutes<
  Config extends WorkerInstructionalReadRoutesConfig,
  Dependencies extends WorkerInstructionalReadRoutesDependencies
>(
  app: WorkerInstructionalReadRoutesApp<Config>,
  input: WorkerInstructionalReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/progress-analytics", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInstructionalReadRoute({
      c,
      disabledError: "worker_progress_analytics_read_model_route_disabled",
      enabled: config.progressAnalyticsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const now = input.now();
      const progress = await input.readProgressAnalytics({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: now,
        now,
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        progress,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "progress_analytics_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "progress_analytics_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/curriculum/coverage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInstructionalReadRoute({
      c,
      disabledError: "worker_curriculum_coverage_read_model_route_disabled",
      enabled: config.curriculumCoverageReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const coverage = await input.readCurriculumCoverage({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: input.now(),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        coverage,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "curriculum_coverage_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "curriculum_coverage_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/resources/generated", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInstructionalReadRoute({
      c,
      disabledError: "worker_generated_resources_read_model_route_disabled",
      enabled: config.generatedResourcesReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const resources = await input.readGeneratedResources({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        limit: input.historyLimitFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        resources,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "generated_resources_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "generated_resources_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/templates/:id/lineage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInstructionalReadRoute({
      c,
      disabledError: "worker_template_lineage_read_model_route_disabled",
      enabled: config.templateLineageReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const now = input.now();
      const lineage = await input.readTemplateLineage({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: now.toISOString(),
        now,
        request: c.req.raw,
        templateId: input.pathParam(c.req.param("id")),
        tenantExternalKey: guardResult
      });

      return c.json({
        lineage,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "template_lineage_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_lineage_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/students/:studentId/assignments", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInstructionalReadRoute({
      c,
      disabledError: "worker_student_assignments_read_model_route_disabled",
      enabled: config.studentAssignmentsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const assignments = await input.readStudentAssignments({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestId,
        studentId: input.pathParam(c.req.param("studentId")),
        tenantExternalKey: guardResult
      });

      return c.json({
        assignments,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "student_assignments_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "student_assignments_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
