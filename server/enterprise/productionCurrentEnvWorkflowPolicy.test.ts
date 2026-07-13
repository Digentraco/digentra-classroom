import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  productionCurrentEnvWorkflowCheckName,
  productionCurrentEnvWorkflowJobs,
  validateProductionCurrentEnvWorkflowSource
} from "../../scripts/verify/production-current-env-workflow-policy.mjs";

const workflowPath = path.join(
  process.cwd(),
  ".github",
  "workflows",
  "enterprise-readiness.yml"
);

async function readWorkflowSource() {
  return readFile(workflowPath, "utf8");
}

describe("production current-env workflow policy", () => {
  it("accepts protected production jobs that map secret manager values into the current-env gate", async () => {
    const validation = validateProductionCurrentEnvWorkflowSource(await readWorkflowSource());

    expect(productionCurrentEnvWorkflowCheckName).toBe(
      "production-current-env-secret-manager-workflow-guard"
    );
    expect(productionCurrentEnvWorkflowJobs).toEqual([
      "cloudflare-protected-deployment"
    ]);
    expect(validation).toMatchObject({
      missingCurrentEnvSteps: [],
      missingJobs: [],
      missingLiteralMappings: [],
      missingSecretMappings: [],
      missingVarMappings: [],
      valid: true
    });
  });

  it("rejects a production deploy job that runs the gate without its database secret", async () => {
    const workflowSource = (await readWorkflowSource()).replaceAll(
      "DATABASE_URL: ${{ secrets.PRODUCTION_DATABASE_URL }}",
      'DATABASE_URL: ""'
    );

    const validation = validateProductionCurrentEnvWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingSecretMappings).toEqual(
      expect.arrayContaining([
        "cloudflare-protected-deployment:DATABASE_URL->secrets.PRODUCTION_DATABASE_URL"
      ])
    );
  });

  it("rejects a production deploy job that cannot materialize frontend Clerk auth config", async () => {
    const workflowSource = (await readWorkflowSource()).replaceAll(
      "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: ${{ vars.DIGENTRA_CLASSROOM_CLERK_PUBLISHABLE_KEY }}",
      'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: ""'
    );

    const validation = validateProductionCurrentEnvWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingVarMappings).toEqual(
      expect.arrayContaining([
        "cloudflare-protected-deployment:EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY->vars.DIGENTRA_CLASSROOM_CLERK_PUBLISHABLE_KEY"
      ])
    );
  });

  it("rejects a protected production job that does not select Clerk as its auth provider", async () => {
    const source = await readWorkflowSource();
    const workflowSource = source.includes("      ENTERPRISE_AUTH_PROVIDER: clerk\n")
      ? source
      : source.replace(
          "      CLERK_JWKS_URL: ${{ vars.DIGENTRA_CLASSROOM_CLERK_JWKS_URL }}",
          [
            "      ENTERPRISE_AUTH_PROVIDER: clerk",
            "      CLERK_JWKS_URL: ${{ vars.DIGENTRA_CLASSROOM_CLERK_JWKS_URL }}"
          ].join("\n")
        );
    const missingProviderSource = workflowSource.replace(
      "      ENTERPRISE_AUTH_PROVIDER: clerk\n",
      ""
    );

    const validation = validateProductionCurrentEnvWorkflowSource(missingProviderSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingLiteralMappings).toContain(
      "cloudflare-protected-deployment:ENTERPRISE_AUTH_PROVIDER=clerk"
    );
  });

  it("rejects a production deploy job that skips the current-env gate", async () => {
    const workflowSource = (await readWorkflowSource()).replace(
      "run: npm run verify:enterprise-production-config:env",
      "run: npm run verify:enterprise-production-config"
    );

    const validation = validateProductionCurrentEnvWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingCurrentEnvSteps).toContain(
      "cloudflare-protected-deployment"
    );
  });
});
