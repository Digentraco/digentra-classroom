import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  productionDatabaseParityCheckName,
  productionDatabaseParityJobs,
  validateProductionDatabaseParityWorkflowSource
} from "../../scripts/verify/enterprise-production-database-parity-contract.mjs";

const workflowPath = path.join(
  process.cwd(),
  ".github",
  "workflows",
  "enterprise-readiness.yml"
);

async function readWorkflowSource() {
  return readFile(workflowPath, "utf8");
}

describe("production database parity workflow policy", () => {
  it("accepts protected production database jobs that use managed secrets and verified TLS", async () => {
    const validation = validateProductionDatabaseParityWorkflowSource(
      await readWorkflowSource()
    );

    expect(productionDatabaseParityCheckName).toBe(
      "production-database-managed-ssl-parity-workflow-guard"
    );
    expect(productionDatabaseParityJobs).toEqual([
      "production-database-release-evidence",
      "cloudflare-protected-deployment"
    ]);
    expect(validation).toMatchObject({
      localRegressionUsesLocalService: true,
      missingArtifactDownloads: [],
      missingCommands: [],
      missingEnvironments: [],
      missingJobs: [],
      missingLiteralMappings: [],
      missingNeeds: [],
      missingSecretMappings: [],
      protectedJobsWithLocalDatabaseReferences: [],
      protectedJobsWithPostgresServices: [],
      valid: true
    });
  });

  it("rejects production database evidence when TLS verification is disabled", async () => {
    const workflowSource = (await readWorkflowSource()).replace(
      'DATABASE_SSL_REJECT_UNAUTHORIZED: "true"',
      'DATABASE_SSL_REJECT_UNAUTHORIZED: "false"'
    );

    const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingLiteralMappings).toContain(
      "production-database-release-evidence:DATABASE_SSL_REJECT_UNAUTHORIZED=true"
    );
  });

  it("rejects protected production jobs that point at localhost database URLs", async () => {
    const workflowSource = (await readWorkflowSource()).replaceAll(
      "DATABASE_URL: ${{ secrets.PRODUCTION_DATABASE_URL }}",
      "DATABASE_URL: postgres://digentra_app:secret@127.0.0.1:5432/digentra_classroom"
    );

    const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.protectedJobsWithLocalDatabaseReferences).toEqual(
      expect.arrayContaining([
        "production-database-release-evidence",
        "cloudflare-protected-deployment"
      ])
    );
    expect(validation.missingSecretMappings).toEqual(
      expect.arrayContaining([
        "production-database-release-evidence:DATABASE_URL->secrets.PRODUCTION_DATABASE_URL",
        "cloudflare-protected-deployment:DATABASE_URL->secrets.PRODUCTION_DATABASE_URL"
      ])
    );
  });

  it("rejects Cloudflare protected deployment without the production database release evidence dependency", async () => {
    const workflowSource = (await readWorkflowSource()).replace(
      "      - production-database-release-evidence",
      "      - readiness"
    );

    const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingNeeds).toContain(
      "cloudflare-protected-deployment:production-database-release-evidence"
    );
  });

  it("rejects Cloudflare protected deployment without the database evidence artifact handoff", async () => {
    const workflowSource = (await readWorkflowSource()).replace(
      "name: production-database-release-evidence\n          path: work",
      "name: local-postgres-regression-evidence\n          path: work"
    );

    const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingArtifactDownloads).toContain(
      "cloudflare-protected-deployment:production-database-release-evidence"
    );
  });

  it("rejects production database release evidence without backup key custody proof", async () => {
    const workflowSource = (await readWorkflowSource())
      .replace(
        "      ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON: ${{ secrets.PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON }}\n",
        ""
      )
      .replace(
        "      - name: Verify production backup key custody evidence\n        run: npm run verify:enterprise-backup-key-custody:env\n\n",
        ""
      );

    const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);

    expect(validation.valid).toBe(false);
    expect(validation.missingSecretMappings).toContain(
      "production-database-release-evidence:ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON->secrets.PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON"
    );
    expect(validation.missingCommands).toContain(
      "production-database-release-evidence:npm run verify:enterprise-backup-key-custody:env"
    );
  });
});
