import { describe, expect, it } from "vitest";
// @ts-expect-error The verifier is an ESM script without a declaration file.
import { checkSecretConfigContract } from "../../scripts/verify/cloudflare-remote-resources-contract.mjs";

const forbiddenSecretNames = [
  "CLERK_SECRET_KEY",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const apiConfig = {
  env: {
    production: {
      vars: {}
    }
  }
};

const edgeConfig = {
  env: {
    production: {
      vars: {}
    }
  }
};

const apiWorkerSource = `
import { loadConfig } from "./api-worker/workerConfig";
import { hasForbiddenRuntimeBinding } from "./api-worker/runtimeGuards";
void loadConfig;
void hasForbiddenRuntimeBinding;
`;

const runtimeGuardsSource = `
const forbiddenRuntimeBindings = ${JSON.stringify(forbiddenSecretNames)};
export function hasForbiddenRuntimeBinding() {
  return forbiddenRuntimeBindings.length > 0;
}
`;

const workerConfigSource = `
export type ApiWorkerBindings = { ENTERPRISE_METRICS_ACCESS_TOKEN?: string };
export function loadConfig(env) {
  return { metricsAccessToken: env.ENTERPRISE_METRICS_ACCESS_TOKEN };
}
`;

describe("cloudflare remote-resource secret ownership", () => {
  it("accepts the canonical modular secret contract", () => {
    expect(checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    )).toMatchObject({
      name: "cloudflare-worker-secret-config-contract",
      status: "passed"
    });
  });

  it("rejects monolith token padding when runtime guards do not own forbidden bindings", () => {
    const result = checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      `${apiWorkerSource}\n${runtimeGuardsSource}`,
      "",
      workerConfigSource
    );

    expect(result).toMatchObject({
      details: {
        violations: ["api_worker_secret_contract_token_missing"]
      },
      status: "failed"
    });
    expect(result.details.missingRuntimeGuardSourceTokens).toContain("forbiddenRuntimeBindings");
    expect(result.details.missingRuntimeGuardSourceTokens).toContain("DATABASE_URL");
  });

  it("rejects missing metrics-secret ownership in Worker config", () => {
    const result = checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      "export function loadConfig() { return {}; }"
    );

    expect(result.status).toBe("failed");
    expect(result.details.missingWorkerConfigSourceTokens).toContain(
      "ENTERPRISE_METRICS_ACCESS_TOKEN"
    );
  });

  it("rejects comment-only token padding inside the claimed owner module", () => {
    const result = checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `// forbiddenRuntimeBindings hasForbiddenRuntimeBinding ${forbiddenSecretNames.join(" ")}`,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects a shell that no longer wires both modular owners", () => {
    const result = checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      "void 0;",
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.missingWorkerWiringTokens).toEqual([
      "./api-worker/runtimeGuards",
      "./api-worker/workerConfig",
      "hasForbiddenRuntimeBinding",
      "loadConfig"
    ]);
  });
});
