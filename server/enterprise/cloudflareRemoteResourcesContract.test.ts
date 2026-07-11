import { describe, expect, it } from "vitest";
import { checkSecretConfigContract } from "../../scripts/verify/cloudflare-remote-resources-contract.mjs";

type SecretContractResult = {
  details: {
    missingRuntimeGuardSourceTokens: string[];
    missingWorkerConfigSourceTokens: string[];
    missingWorkerWiringTokens: string[];
    runtimeGuardOwnershipValid: boolean;
    violations?: string[];
  };
  name: string;
  status: "failed" | "passed";
};

function checkSecretOwnership(
  ...input: Parameters<typeof checkSecretConfigContract>
): SecretContractResult {
  return checkSecretConfigContract(...input) as unknown as SecretContractResult;
}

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
loadConfig({});
hasForbiddenRuntimeBinding({});
`;

const runtimeGuardsSource = `
const forbiddenRuntimeBindings = ${JSON.stringify(forbiddenSecretNames)};
export function hasForbiddenRuntimeBinding(env) {
  const runtimeEnv = env;
  return forbiddenRuntimeBindings.some((key) => runtimeEnv[key] !== undefined);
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
    expect(checkSecretOwnership(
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
    const result = checkSecretOwnership(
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
    const result = checkSecretOwnership(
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
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `// forbiddenRuntimeBindings hasForbiddenRuntimeBinding ${forbiddenSecretNames.join(" ")}`,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects dead-token padding inside a fake runtime guard function", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `
const forbiddenRuntimeBindings = ${JSON.stringify(forbiddenSecretNames)};
export function hasForbiddenRuntimeBinding() {
  const runtimeEnv = {};
  void forbiddenRuntimeBindings;
  void "some";
  void runtimeEnv;
  return false;
}
`,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects dead-token padding instead of a metrics config mapping", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      `
export type ApiWorkerBindings = { ENTERPRISE_METRICS_ACCESS_TOKEN?: string };
export function loadConfig() {
  void "ENTERPRISE_METRICS_ACCESS_TOKEN";
  void "metricsAccessToken";
  return {};
}
`
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigOwnershipValid).toBe(false);
  });

  it("rejects a shell that no longer wires both modular owners", () => {
    const result = checkSecretOwnership(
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
