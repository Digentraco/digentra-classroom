import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";
import {
  analyzeEnterpriseIdentityAuthRaceSources,
  analyzeEnterpriseIdentityAuthRaceTypeOwnership,
  readEnterpriseIdentityAuthRaceSources
} from "./checks/enterprise-identity-auth-race.mjs";

const rootDir = process.cwd();
const reportPath = path.join(
  rootDir,
  "work",
  "enterprise-identity-auth-race-contract-report.json"
);
const expectedPackageScript =
  "node scripts/verify/enterprise-identity-auth-race-contract.mjs";

export const enterpriseIdentityAuthRaceBehaviorTestFiles = Object.freeze([
  "server/db/enterpriseIdentityAuthRaceVerifier.test.ts",
  "server/db/enterpriseIdentityAuthRaceContract.test.ts",
  "server/enterprise/enterprisePostgresIdentityWrites.test.ts"
]);

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function behaviorEvidence() {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    ...enterpriseIdentityAuthRaceBehaviorTestFiles,
    "--reporter=dot"
  ];
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 120_000
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    errorCode: result.error ? "behavior_process_failed" : undefined,
    exitCode: result.status,
    outputSha256: sha256(output),
    signal: result.signal,
    testFiles: [...enterpriseIdentityAuthRaceBehaviorTestFiles],
    timedOut: result.error?.code === "ETIMEDOUT",
    valid: result.status === 0 && !result.signal && !result.error
  };
}

function result(name, valid, details) {
  return {
    details,
    name,
    status: valid ? "passed" : "failed"
  };
}

export function evaluateEnterpriseIdentityAuthRaceContract(input) {
  const results = [
    result(
      "identity-auth-race-ast-ownership",
      input.sourceAnalysis.valid,
      input.sourceAnalysis
    ),
    result(
      "identity-auth-race-typechecker-ownership",
      input.typeOwnership.valid,
      input.typeOwnership
    ),
    result(
      "identity-auth-race-package-script",
      input.packageScript === expectedPackageScript,
      {
        expected: expectedPackageScript,
        valid: input.packageScript === expectedPackageScript
      }
    ),
    result(
      "identity-auth-race-behavior-tests",
      input.behavior.valid,
      input.behavior
    )
  ];

  return {
    ok: results.every((entry) => entry.status === "passed"),
    results
  };
}

async function main() {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(rootDir, "package.json"), "utf8")
  );
  const sourceAnalysis = analyzeEnterpriseIdentityAuthRaceSources(
    readEnterpriseIdentityAuthRaceSources(rootDir)
  );
  const typeOwnership = analyzeEnterpriseIdentityAuthRaceTypeOwnership(rootDir);
  const behavior = behaviorEvidence();
  const evaluation = evaluateEnterpriseIdentityAuthRaceContract({
    behavior,
    packageScript: packageJson.scripts?.["verify:enterprise-identity-auth-race"],
    sourceAnalysis,
    typeOwnership
  });
  const report = {
    generatedAt: new Date().toISOString(),
    ok: evaluation.ok,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-identity-auth-race-contract.mjs"
    }),
    reportPath,
    results: evaluation.results,
    summary: {
      failed: evaluation.results.filter((entry) => entry.status === "failed").length,
      passed: evaluation.results.filter((entry) => entry.status === "passed").length,
      total: evaluation.results.length
    }
  };

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    ok: report.ok,
    reportPath,
    summary: report.summary
  }, null, 2));

  if (!report.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.name : "identity_auth_race_verifier_failed");
    process.exitCode = 1;
  });
}
