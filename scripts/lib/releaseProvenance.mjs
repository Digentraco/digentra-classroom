import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const RELEASE_PROVENANCE_SCHEMA = "digentra-release-provenance-v1";

function runGit(args, rootDir) {
  const result = spawnSync("git", args, {
    cwd: rootDir,
    encoding: "utf8"
  });

  if (result.status !== 0) {
    return undefined;
  }

  return result.stdout.trim() || undefined;
}

function fileSha256(filePath) {
  try {
    return `sha256:${createHash("sha256").update(fs.readFileSync(filePath)).digest("hex")}`;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

function optionalString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function buildReleaseProvenance(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const env = options.env ?? process.env;
  const gitHead = optionalString(env.GITHUB_SHA) ?? runGit(["rev-parse", "HEAD"], rootDir);
  const gitBranch =
    optionalString(env.GITHUB_REF_NAME) ?? runGit(["branch", "--show-current"], rootDir);
  const gitStatus = runGit(["status", "--short"], rootDir) ?? "";
  const packageLockSha256 =
    options.packageLockSha256 ?? fileSha256(path.join(rootDir, "package-lock.json"));

  return {
    ci: {
      job: optionalString(env.GITHUB_JOB),
      provider: env.GITHUB_ACTIONS === "true" ? "github-actions" : "local",
      ref: optionalString(env.GITHUB_REF),
      runAttempt: optionalString(env.GITHUB_RUN_ATTEMPT),
      runId: optionalString(env.GITHUB_RUN_ID),
      workflow: optionalString(env.GITHUB_WORKFLOW)
    },
    generatedBy: options.tool,
    schema: RELEASE_PROVENANCE_SCHEMA,
    source: {
      dirtyWorktree: Boolean(gitStatus.trim()),
      gitBranch,
      gitHead,
      packageLockSha256
    }
  };
}
