import "../config/loadLocalEnv";
import cors from "cors";
import express, { Request, Response } from "express";
import type { Server } from "node:http";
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
} from "./readinessResponse";

import { registerEnterpriseDataGovernanceRoutes } from "./enterpriseDataGovernanceRoutes";
import { registerEnterpriseGovernanceRoutes } from "./enterpriseGovernanceRoutes";
import { registerEnterpriseIdentityAccessRoutes } from "./enterpriseIdentityAccessRoutes";
import { registerEnterpriseLaunchOperationsRoutes } from "./enterpriseLaunchOperationsRoutes";
import { registerEnterpriseLearningOperationsRoutes } from "./enterpriseLearningOperationsRoutes";
import { registerEnterpriseOverviewRoutes } from "./enterpriseOverviewRoutes";
import { registerEnterpriseRosterRoutes } from "./enterpriseRosterRoutes";
import { registerEnterpriseTemplateRoutes } from "./enterpriseTemplateRoutes";
import { registerEnterpriseAiRoutes } from "./enterpriseAiRoutes";
import { registerResourceGenerationRoutes } from "./resourceGenerationRoutes";
import { getEnterpriseSnapshot } from "../enterprise/enterpriseRepository";
import {
  isApiDraining,
  registerGracefulShutdown
} from "./apiServerLifecycle";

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

app.get("/health", (_request: Request, response: Response) => {
  response.json({ ok: true });
});

app.get("/metrics", async (_request: Request, response: Response) => {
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

app.get("/ready", async (_request: Request, response: Response) => {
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
      name: "rate-limit",
      required: true,
      status: runtimeConfig.rateLimitMax > 0 && runtimeConfig.rateLimitWindowMs > 0 ? "pass" : "fail"
    },
    {
      name: "observability",
      required: true,
      status: "pass",
      details: getHttpMetricsSnapshot()
    }
  ];

  if (isApiDraining()) {
    response.status(503).json({
      ok: false,
      service: "digentra-classroom-api",
      environment: runtimeConfig.isProduction ? "production" : "development",
      generatedAt: new Date().toISOString(),
      checks: sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction),
      error: "Digentra Classroom API is draining."
    });
    return;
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

    response.status(503).json({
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
    });
    return;
  }

  const ok = checks.every((check) => check.status === "pass" || !check.required);

  response.status(ok ? 200 : 503).json({
    ok,
    service: "digentra-classroom-api",
    version: process.env.npm_package_version || "0.1.0",
    environment: runtimeConfig.isProduction ? "production" : "development",
    generatedAt: new Date().toISOString(),
    checks: sanitizeReadinessChecksForResponse(checks, runtimeConfig.isProduction)
  });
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
