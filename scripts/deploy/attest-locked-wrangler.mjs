import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const binaryPath = "./node_modules/.bin/wrangler";
const reportPath = path.join(rootDir, "work", "cloudflare-wrangler-lock-report.json");
const exactVersionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;

function packageWranglerSpecifier(packageJson) {
  return packageJson?.devDependencies?.wrangler ?? packageJson?.dependencies?.wrangler;
}

export function validateLockedWranglerInstallation(input) {
  const violations = [];
  const dependencySpecifier = packageWranglerSpecifier(input?.packageJson);
  const lockRootSpecifier = packageWranglerSpecifier(input?.packageLock?.packages?.[""]);
  const lockPackageVersion = input?.packageLock?.packages?.["node_modules/wrangler"]?.version;
  const installedVersion = input?.installedPackage?.version;
  const binaryVersion = String(input?.binaryVersionOutput ?? "").trim();

  if (
    typeof dependencySpecifier !== "string" ||
    !exactVersionPattern.test(dependencySpecifier)
  ) {
    violations.push("wrangler_dependency_specifier_must_be_exact");
  }

  if (
    lockRootSpecifier !== dependencySpecifier ||
    typeof lockRootSpecifier !== "string" ||
    !exactVersionPattern.test(lockRootSpecifier)
  ) {
    violations.push("wrangler_lock_root_specifier_mismatch");
  }

  if (lockPackageVersion !== dependencySpecifier) {
    violations.push("wrangler_lock_package_version_mismatch");
  }

  if (installedVersion !== dependencySpecifier) {
    violations.push("wrangler_installed_version_mismatch");
  }

  if (binaryVersion !== dependencySpecifier) {
    violations.push("wrangler_binary_version_mismatch");
  }

  return {
    binaryPath,
    valid: violations.length === 0,
    version: typeof dependencySpecifier === "string" ? dependencySpecifier : undefined,
    violations
  };
}

async function readJson(relativePath) {
  return JSON.parse(await fs.readFile(path.join(rootDir, relativePath), "utf8"));
}

async function main() {
  const [packageContents, packageJson, packageLock, installedPackage] = await Promise.all([
    fs.readFile(path.join(rootDir, "package-lock.json"), "utf8"),
    readJson("package.json"),
    readJson("package-lock.json"),
    readJson("node_modules/wrangler/package.json")
  ]);
  const executablePath = path.join(rootDir, "node_modules", ".bin", "wrangler");
  const result = spawnSync(executablePath, ["--version"], {
    cwd: rootDir,
    encoding: "utf8",
    env: process.env
  });

  if (result.error || result.status !== 0) {
    throw new Error("The lockfile-installed Wrangler executable could not be attested.");
  }

  const validation = validateLockedWranglerInstallation({
    binaryVersionOutput: result.stdout,
    installedPackage,
    packageJson,
    packageLock
  });
  const report = {
    binaryPath: validation.binaryPath,
    lockfileSha256: `sha256:${createHash("sha256").update(packageContents).digest("hex")}`,
    ok: validation.valid,
    schema: "digentra-cloudflare-wrangler-lock-v1",
    version: validation.version,
    violations: validation.violations
  };

  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  if (!validation.valid) {
    throw new Error(`Wrangler supply-chain attestation failed: ${validation.violations.join(",")}`);
  }

  const githubEnvPath = process.env.GITHUB_ENV?.trim();
  if (githubEnvPath) {
    await fs.appendFile(
      githubEnvPath,
      `WRANGLER_BINARY=${validation.binaryPath}\nWRANGLER_VERSION=${validation.version}\n`,
      "utf8"
    );
  }

  console.log(JSON.stringify(report));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
