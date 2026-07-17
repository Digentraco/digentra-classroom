#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const canonicalNodeRuntimeVersion = "22.23.1";
export const canonicalNodeRuntimeMajor = 22;

function nodeMajor(version) {
  const match = String(version ?? "").trim().match(/^v?(\d+)(?:\.|$)/);
  return match ? Number(match[1]) : undefined;
}

function workflowNodeVersions(workflowSource) {
  return [...String(workflowSource ?? "").matchAll(/node-version:\s*["']?([^"'\s#]+)["']?/g)]
    .map((match) => match[1]);
}

function miseNodeVersion(miseConfig) {
  return String(miseConfig ?? "").match(/^\s*node\s*=\s*["']([^"']+)["']/m)?.[1];
}

export function evaluateEnterpriseNodeRuntimeContract({
  lockfile,
  miseConfig,
  nodeVersionFile,
  packageJson,
  runtimeVersion,
  workflowSource
}) {
  const issues = [];
  const runtimeMajor = nodeMajor(runtimeVersion);
  const normalizedRuntimeVersion = String(runtimeVersion ?? "").trim().replace(/^v/, "");
  const normalizedNodeVersionFile = String(nodeVersionFile ?? "").trim();
  const configuredWorkflowNodeVersions = workflowNodeVersions(workflowSource);
  const configuredMiseNodeVersion = miseNodeVersion(miseConfig);
  const packageEngine = packageJson?.engines?.node;
  const packageDevEngine = packageJson?.devEngines?.runtime;
  const lockfileEngine = lockfile?.packages?.[""]?.engines?.node;

  const addIssue = (code, actual, expected) => {
    issues.push({ actual, code, expected });
  };

  if (normalizedRuntimeVersion !== canonicalNodeRuntimeVersion) {
    addIssue("runtime-version-mismatch", runtimeVersion, canonicalNodeRuntimeVersion);
  }

  if (packageEngine !== canonicalNodeRuntimeVersion) {
    addIssue("package-engine-mismatch", packageEngine, canonicalNodeRuntimeVersion);
  }

  if (!packageDevEngine) {
    addIssue("package-dev-engine-missing", packageDevEngine, {
      name: "node",
      onFail: "error",
      version: canonicalNodeRuntimeVersion
    });
  } else {
    if (packageDevEngine.name !== "node") {
      addIssue("package-dev-engine-name-mismatch", packageDevEngine.name, "node");
    }
    if (packageDevEngine.version !== canonicalNodeRuntimeVersion) {
      addIssue(
        "package-dev-engine-version-mismatch",
        packageDevEngine.version,
        canonicalNodeRuntimeVersion
      );
    }
    if (packageDevEngine.onFail !== "error") {
      addIssue("package-dev-engine-policy-mismatch", packageDevEngine.onFail, "error");
    }
  }

  if (lockfileEngine !== canonicalNodeRuntimeVersion) {
    addIssue("lockfile-engine-mismatch", lockfileEngine, canonicalNodeRuntimeVersion);
  }

  if (normalizedNodeVersionFile !== canonicalNodeRuntimeVersion) {
    addIssue(
      "node-version-file-mismatch",
      normalizedNodeVersionFile,
      canonicalNodeRuntimeVersion
    );
  }

  if (configuredMiseNodeVersion !== canonicalNodeRuntimeVersion) {
    addIssue("mise-node-version-mismatch", configuredMiseNodeVersion, canonicalNodeRuntimeVersion);
  }

  if (!configuredWorkflowNodeVersions.length) {
    addIssue("workflow-node-version-missing", [], [canonicalNodeRuntimeVersion]);
  } else if (
    configuredWorkflowNodeVersions.some(
      (version) => version !== canonicalNodeRuntimeVersion
    )
  ) {
    addIssue(
      "workflow-node-version-mismatch",
      configuredWorkflowNodeVersions,
      [canonicalNodeRuntimeVersion]
    );
  }

  return {
    expectedNodeMajor: canonicalNodeRuntimeMajor,
    expectedNodeVersion: canonicalNodeRuntimeVersion,
    issues,
    lockfileEngine,
    miseNodeVersion: configuredMiseNodeVersion,
    nodeVersionFile: normalizedNodeVersionFile,
    ok: issues.length === 0,
    packageDevEngine,
    packageEngine,
    runtimeMajor,
    runtimeVersion,
    workflowNodeVersions: configuredWorkflowNodeVersions
  };
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function main() {
  const rootDir = process.cwd();
  const evidence = evaluateEnterpriseNodeRuntimeContract({
    lockfile: await readJson(path.join(rootDir, "package-lock.json")),
    miseConfig: await fs.readFile(path.join(rootDir, "mise.toml"), "utf8"),
    nodeVersionFile: await fs.readFile(path.join(rootDir, ".node-version"), "utf8"),
    packageJson: await readJson(path.join(rootDir, "package.json")),
    runtimeVersion: process.version,
    workflowSource: await fs.readFile(
      path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml"),
      "utf8"
    )
  });
  const reportPath = path.join(rootDir, "work", "enterprise-node-runtime-report.json");

  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ ...evidence, reportPath }, null, 2));

  if (!evidence.ok) {
    process.exitCode = 1;
  }
}

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
