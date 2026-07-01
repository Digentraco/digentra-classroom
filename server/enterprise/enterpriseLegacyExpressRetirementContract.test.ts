import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  allowedLegacyExpressSourceFiles,
  evaluateLegacyExpressRetirementContract,
  legacyExpressRetirementThresholds
} from "../../scripts/verify/enterprise-legacy-express-retirement-contract.mjs";

const tempRoots: string[] = [];

async function writeFixtureFile(rootDir: string, relativePath: string, contents: string) {
  const absolutePath = path.join(rootDir, relativePath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, contents, "utf8");
}

async function createRetirementFixture() {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-legacy-express-"));
  tempRoots.push(rootDir);

  await writeFixtureFile(
    rootDir,
    "package.json",
    JSON.stringify(
      {
        devDependencies: {
          express: "^5.2.1"
        },
        scripts: {
          "deploy:cloudflare-api:dry-run":
            "CLOUDFLARE_ENV=production wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run",
          "dev:cloudflare-api": "node scripts/dev/cloudflare-api-worker-dev.mjs",
          "legacy:api:docker:build":
            "node scripts/dev/legacy-express-production-retired.mjs --forbid-docker-build",
          "legacy:api:image:scan":
            "node scripts/dev/legacy-express-production-retired.mjs --forbid-image-scan",
          "verify:cloudflare-api-worker": "node scripts/verify/cloudflare-api-worker-contract.mjs"
        }
      },
      null,
      2
    )
  );
  await writeFixtureFile(
    rootDir,
    ".github/workflows/enterprise-readiness.yml",
    "jobs:\n  cloudflare-production:\n    steps:\n      - run: npm run deploy:cloudflare-api:dry-run\n"
  );
  await writeFixtureFile(
    rootDir,
    "server/legacy/legacyExpressApi.ts",
    [
      "assertLegacyExpressApiProductionStartAllowed",
      "legacyExpressApiProductionSignals",
      "Legacy Express API production start is retired; deploy the Cloudflare API Worker instead.",
      "registerGracefulShutdown(server)"
    ].join("\n")
  );
  await writeFixtureFile(
    rootDir,
    "server/api/generate-resource.ts",
    [
      "../legacy/legacyExpressApi",
      "buildApiReadinessResponse",
      "authorizeMetricsRequest"
    ].join("\n")
  );
  await writeFixtureFile(
    rootDir,
    "scripts/dev/legacy-express-production-retired.mjs",
    [
      "Legacy Express API production artifacts are retired",
      "Cloudflare API Worker",
      "forbid-docker-build",
      "forbid-image-scan",
      "unknown legacy Express production artifact command",
      "process.exit(1)"
    ].join("\n")
  );
  await writeFixtureFile(
    rootDir,
    "scripts/smoke/enterprise-route-matrix-http-smoke.mjs",
    "const report = { runtime: \"legacy\", endpointCount: 141, requestCount: 282 };\n"
  );
  await writeFixtureFile(
    rootDir,
    "docs/enterprise-production-readiness-gap-report.md",
    [
      "Express/Node is retired from production",
      "legacy local regression harness",
      "DigitalOcean limited to managed PostgreSQL",
      "do not reintroduce a production Node/Express API host"
    ].join("\n")
  );
  await writeFixtureFile(
    rootDir,
    "docs/enterprise-security-baseline.md",
    [
      "Express/Node is retired from production",
      "legacy local regression harness",
      "DigitalOcean limited to managed PostgreSQL",
      "do not reintroduce a production Node/Express API host"
    ].join("\n")
  );

  for (const relativePath of allowedLegacyExpressSourceFiles) {
    const absolutePath = path.join(rootDir, relativePath);
    const existing = await fs.readFile(absolutePath, "utf8").catch(() => "");
    await writeFixtureFile(rootDir, relativePath, `${existing}\nimport { Express } from "express";\n`);
  }

  return rootDir;
}

describe("enterprise legacy Express retirement contract", () => {
  afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map((rootDir) => fs.rm(rootDir, { force: true, recursive: true })));
  });

  it("keeps the current legacy Express source allow-list bounded", async () => {
    const report = await evaluateLegacyExpressRetirementContract({ writeReport: false });

    expect(report.ok).toBe(true);
    expect(report.summary.legacyExpressSourceFiles).toBeLessThanOrEqual(
      legacyExpressRetirementThresholds.maxLegacyExpressSourceFiles
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "legacy-express-source-allowlist-not-expanded",
        status: "passed"
      })
    );
  });

  it("rejects production dependency drift and new legacy Express route sources", async () => {
    const rootDir = await createRetirementFixture();
    const packageJsonPath = path.join(rootDir, "package.json");
    const packageJson = JSON.parse(await fs.readFile(packageJsonPath, "utf8"));
    packageJson.dependencies = {
      express: "^5.2.1"
    };
    await fs.writeFile(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");
    await writeFixtureFile(rootDir, "server/api/newEnterpriseRoute.ts", 'import { Express } from "express";\n');

    const report = await evaluateLegacyExpressRetirementContract({ rootDir, writeReport: false });

    expect(report.ok).toBe(false);
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "express-package-dev-only",
        status: "failed"
      })
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "legacy-express-source-allowlist-not-expanded",
        status: "failed"
      })
    );
  });
});
