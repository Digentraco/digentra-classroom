import "../config/loadLocalEnv";
import cors from "cors";
import express, { Request, Response } from "express";
import type { Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { createCorsOptions, loadRuntimeConfig } from "../config/runtimeConfig";
import { createRateLimitMiddleware } from "../middleware/rateLimit";
import { createSecurityHeadersMiddleware } from "../middleware/securityHeaders";
import {
  createRequestObservabilityMiddleware,
  getHttpMetricsSnapshot
} from "../observability/httpMetrics";
import { buildDatabaseReadinessCheck } from "../db/databaseReadiness";
import {
  sanitizeReadinessCheckForResponse,
  sanitizeReadinessChecksForResponse,
  type ReadinessCheck
} from "../api/readinessResponse";

import { registerEnterpriseDataGovernanceRoutes } from "../api/enterpriseDataGovernanceRoutes";
import { registerEnterpriseGovernanceRoutes } from "../api/enterpriseGovernanceRoutes";
import { registerEnterpriseIdentityAccessRoutes } from "../api/enterpriseIdentityAccessRoutes";
import { registerEnterpriseLaunchOperationsRoutes } from "../api/enterpriseLaunchOperationsRoutes";
import { registerEnterpriseLearningOperationsRoutes } from "../api/enterpriseLearningOperationsRoutes";
import { registerEnterpriseOverviewRoutes } from "../api/enterpriseOverviewRoutes";
import { registerEnterpriseRosterRoutes } from "../api/enterpriseRosterRoutes";
import { registerEnterpriseTemplateRoutes } from "../api/enterpriseTemplateRoutes";
import { registerEnterpriseAiRoutes } from "../api/enterpriseAiRoutes";
import { registerResourceGenerationRoutes } from "../api/resourceGenerationRoutes";
import { getEnterpriseSnapshot } from "../enterprise/enterpriseRepository";
import {
  isApiDraining,
  registerGracefulShutdown
} from "../api/apiServerLifecycle";
import { buildEnterpriseRuntimeReadinessChecks } from "../api/enterpriseRuntimeReadiness";

const legacyExpressApiProductionSignalKeys = [
  "APP_ENV",
  "NODE_ENV",
  "CLOUDFLARE_ENV",
  "DEPLOYMENT_TARGET"
] as const;

function isProductionSignal(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();

  return Boolean(
    normalized &&
      (normalized === "production" ||
        normalized === "prod" ||
        normalized.endsWith("-production") ||
        normalized.includes("production"))
  );
}

export function legacyExpressApiProductionSignals(
  env: Record<string, string | undefined> = process.env
): string[] {
  return legacyExpressApiProductionSignalKeys.filter((key) => isProductionSignal(env[key]));
}

export function assertLegacyExpressApiProductionStartAllowed(
  env: Record<string, string | undefined> = process.env
): void {
  const signals = legacyExpressApiProductionSignals(env);

  if (signals.length > 0) {
    throw new Error(
      `Legacy Express API production start is retired; deploy the Cloudflare API Worker instead. Production signals: ${signals.join(
        ", "
      )}.`
    );
  }
}

if (require.main === module) {
  assertLegacyExpressApiProductionStartAllowed();
}

const runtimeConfig = loadRuntimeConfig();
const app = express();
const port = runtimeConfig.port;

app.use(createSecurityHeadersMiddleware(runtimeConfig));
app.use(createRequestObservabilityMiddleware());
app.use(cors(createCorsOptions(runtimeConfig)));
app.use(express.json({ limit: "1mb" }));
app.use(
  ["/api/enterprise", "/api/generate-resource"],
  createRateLimitMiddleware(runtimeConfig)
);

function shouldUseDemo() {
  return runtimeConfig.useDemoGeneration;
}

export function buildApiHealthResponse() {
  return { ok: true };
}

app.get("/health", (_request: Request, response: Response) => {
  response.json(buildApiHealthResponse());
});

function requestMetricsToken(request: Request): string | undefined {
  const authorization = request.header("authorization")?.trim();

  if (authorization?.toLowerCase().startsWith("bearer ")) {
    return authorization.slice("bearer ".length).trim();
  }

  return request.header("x-digentra-metrics-token")?.trim();
}

function tokensMatch(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) {
    return false;
  }

  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

export function authorizeMetricsRequest(request: Request, response: Response): boolean {
  if (!runtimeConfig.isProduction) {
    return true;
  }

  if (tokensMatch(requestMetricsToken(request), runtimeConfig.metricsAccessToken)) {
    return true;
  }

  response.setHeader("WWW-Authenticate", 'Bearer realm="digentra-metrics"');
  response.status(401).json({
    ok: false,
    error: "Metrics access token is required."
  });
  return false;
}

app.get("/metrics", async (request: Request, response: Response) => {
  if (!authorizeMetricsRequest(request, response)) {
    return;
  }

  const database = await buildDatabaseReadinessCheck();

  response.json({
    ok: true,
    service: "digentra-classroom-api",
    version: process.env.npm_package_version || "0.1.0",
    generatedAt: new Date().toISOString(),
    http: getHttpMetricsSnapshot(),
    database: sanitizeReadinessCheckForResponse(database, runtimeConfig.isProduction)
  });
});

export async function buildApiReadinessResponse() {
  const checks: ReadinessCheck[] = [
    {
      name: "runtime-config",
      required: true,
      status: "pass"
    },
    {
      details: {
        draining: isApiDraining()
      },
      name: "lifecycle",
      required: true,
      status: isApiDraining() ? "fail" : "pass"
    },
    {
      details: {
        store: runtimeConfig.rateLimitStore
      },
      name: "rate-limit",
      required: true,
      status:
        runtimeConfig.rateLimitMax > 0 &&
        runtimeConfig.rateLimitWindowMs > 0 &&
        (!runtimeConfig.isProduction || runtimeConfig.rateLimitStore === "postgres")
          ? "pass"
          : "fail"
    },
    {
      name: "observability",
      required: true,
      status: "pass",
      details: getHttpMetricsSnapshot()
    }
  ];
  checks.push(...buildEnterpriseRuntimeReadinessChecks(runtimeConfig));

  if (isApiDraining()) {
    return {
      statusCode: 503,
      body: {
        ok: false,
        service: "digentra-classroom-api",
        environment: runtimeConfig.isProduction ? "production" : "development",
        generatedAt: new Date().toISOString(),
        checks: sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction),
        error: "Digentra Classroom API is draining."
      }
    };
  }

  const databaseCheck = await buildDatabaseReadinessCheck();
  checks.push(databaseCheck);

  try {
    await getEnterpriseSnapshot();
    checks.push({
      name: "enterprise-state",
      required: true,
      status: "pass"
    });
  } catch (error) {
    checks.push({
      name: "enterprise-state",
      required: true,
      status: "fail"
    });

    return {
      statusCode: 503,
      body: {
        ok: false,
        service: "digentra-classroom-api",
        environment: runtimeConfig.isProduction ? "production" : "development",
        generatedAt: new Date().toISOString(),
        checks: sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction),
        error: runtimeConfig.isProduction
          ? "Enterprise state is unavailable."
          : error instanceof Error
            ? error.message
            : "Enterprise state is unavailable."
      }
    };
  }

  const ok = checks.every((check) => check.status === "pass" || !check.required);

  return {
    statusCode: ok ? 200 : 503,
    body: {
      ok,
      service: "digentra-classroom-api",
      version: process.env.npm_package_version || "0.1.0",
      environment: runtimeConfig.isProduction ? "production" : "development",
      generatedAt: new Date().toISOString(),
      checks: sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction)
    }
  };
}

app.get("/ready", async (_request: Request, response: Response) => {
  const readiness = await buildApiReadinessResponse();

  response.status(readiness.statusCode).json(readiness.body);
});

registerEnterpriseOverviewRoutes(app);

registerEnterpriseGovernanceRoutes(app);

registerEnterpriseIdentityAccessRoutes(app);

registerEnterpriseDataGovernanceRoutes(app);

registerEnterpriseLearningOperationsRoutes(app);

registerEnterpriseLaunchOperationsRoutes(app);

registerEnterpriseRosterRoutes(app);

registerEnterpriseTemplateRoutes(app);

registerEnterpriseAiRoutes(app);

registerResourceGenerationRoutes(app, {
  useDemoGeneration: shouldUseDemo()
});

export function startApiServer(): Server {
  assertLegacyExpressApiProductionStartAllowed();

  const server = app.listen(port, () => {
    console.log(`Digentra Classroom API listening on http://localhost:${port}`);
  });

  registerGracefulShutdown(server);

  return server;
}

if (require.main === module) {
  startApiServer();
}

export default app;
