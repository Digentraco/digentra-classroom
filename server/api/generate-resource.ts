import cors from "cors";
import express, { Request, Response } from "express";
import { createCorsOptions, loadRuntimeConfig } from "../config/runtimeConfig";
import { createRateLimitMiddleware } from "../middleware/rateLimit";
import { createSecurityHeadersMiddleware } from "../middleware/securityHeaders";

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

const runtimeConfig = loadRuntimeConfig();
const app = express();
const port = runtimeConfig.port;

app.use(createSecurityHeadersMiddleware(runtimeConfig));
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

app.get("/ready", async (_request: Request, response: Response) => {
  const checks = [
    {
      name: "runtime-config",
      status: "pass"
    },
    {
      name: "rate-limit",
      status: runtimeConfig.rateLimitMax > 0 && runtimeConfig.rateLimitWindowMs > 0 ? "pass" : "fail"
    }
  ];

  try {
    await getEnterpriseSnapshot();
    checks.push({
      name: "enterprise-state",
      status: "pass"
    });
  } catch (error) {
    checks.push({
      name: "enterprise-state",
      status: "fail"
    });

    response.status(503).json({
      ok: false,
      service: "digentra-classroom-api",
      environment: runtimeConfig.isProduction ? "production" : "development",
      generatedAt: new Date().toISOString(),
      checks,
      error: runtimeConfig.isProduction
        ? "Enterprise state is unavailable."
        : error instanceof Error
          ? error.message
          : "Enterprise state is unavailable."
    });
    return;
  }

  const ok = checks.every((check) => check.status === "pass");

  response.status(ok ? 200 : 503).json({
    ok,
    service: "digentra-classroom-api",
    version: process.env.npm_package_version || "0.1.0",
    environment: runtimeConfig.isProduction ? "production" : "development",
    generatedAt: new Date().toISOString(),
    checks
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

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Digentra Classroom API listening on http://localhost:${port}`);
  });
}

export default app;
