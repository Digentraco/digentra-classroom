import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const appJsonPath = path.join(rootDir, "app.json");
const easJsonPath = path.join(rootDir, "eas.json");
const packageJsonPath = path.join(rootDir, "package.json");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const mobileDocPath = path.join(rootDir, "docs", "enterprise-mobile-release.md");
const reportPath = path.join(rootDir, "work", "mobile-release-contract-report.json");

const forbiddenEnvKeys = new Set([
  "DATABASE_MIGRATION_URL",
  "DATABASE_URL",
  "FAL_KEY",
  "OPENAI_API_KEY"
]);
const forbiddenPublicIdentifiers = new Set([
  "EXPO_PUBLIC_ENTERPRISE_ACTOR_ID",
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
  "EXPO_PUBLIC_ENTERPRISE_TENANT_ID"
]);

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isReverseDnsIdentifier(value) {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/.test(String(value ?? ""));
}

function collectBuildProfileEnv(easConfig) {
  return Object.entries(easConfig.build ?? {}).flatMap(([profile, config]) =>
    Object.entries(config.env ?? {}).map(([key, value]) => ({
      key,
      profile,
      value
    }))
  );
}

function checkAppConfig(appConfig) {
  const expo = appConfig.expo ?? {};
  const missing = [];

  if (expo.name !== "Digentra Classroom") {
    missing.push("expo.name");
  }

  if (expo.slug !== "digentra-classroom") {
    missing.push("expo.slug");
  }

  if (expo.runtimeVersion?.policy !== "appVersion") {
    missing.push("expo.runtimeVersion.policy=appVersion");
  }

  if (!isReverseDnsIdentifier(expo.ios?.bundleIdentifier)) {
    missing.push("expo.ios.bundleIdentifier");
  }

  if (expo.ios?.supportsTablet !== true) {
    missing.push("expo.ios.supportsTablet=true");
  }

  if (expo.ios?.infoPlist?.ITSAppUsesNonExemptEncryption !== false) {
    missing.push("expo.ios.infoPlist.ITSAppUsesNonExemptEncryption=false");
  }

  if (!isReverseDnsIdentifier(expo.android?.package)) {
    missing.push("expo.android.package");
  }

  if (!Number.isInteger(expo.android?.versionCode) || expo.android.versionCode < 1) {
    missing.push("expo.android.versionCode");
  }

  if (!Array.isArray(expo.android?.permissions) || expo.android.permissions.length !== 0) {
    missing.push("expo.android.permissions=[]");
  }

  if (expo.extra?.enterprise?.apiBaseUrlEnv !== "EXPO_PUBLIC_API_BASE_URL") {
    missing.push("expo.extra.enterprise.apiBaseUrlEnv");
  }

  if (missing.length) {
    return failed("mobile-app-config", {
      bundleIdentifier: expo.ios?.bundleIdentifier,
      missing,
      package: expo.android?.package
    });
  }

  return passed("mobile-app-config", {
    androidPackage: expo.android.package,
    iosBundleIdentifier: expo.ios.bundleIdentifier,
    runtimeVersionPolicy: expo.runtimeVersion.policy
  });
}

function checkEasConfig(easConfig) {
  const preview = easConfig.build?.preview ?? {};
  const production = easConfig.build?.production ?? {};
  const profileEnvEntries = collectBuildProfileEnv(easConfig);
  const forbiddenEnv = profileEnvEntries.filter(({ key }) => forbiddenEnvKeys.has(key));
  const forbiddenPublicIds = profileEnvEntries.filter(({ key }) => forbiddenPublicIdentifiers.has(key));
  const missing = [];

  if (easConfig.cli?.version !== ">= 20.2.0") {
    missing.push("cli.version>=20.2.0");
  }

  if (easConfig.cli?.appVersionSource !== "remote") {
    missing.push("cli.appVersionSource=remote");
  }

  if (preview.distribution !== "internal") {
    missing.push("build.preview.distribution=internal");
  }

  if (preview.channel !== "preview") {
    missing.push("build.preview.channel=preview");
  }

  if (preview.android?.buildType !== "apk") {
    missing.push("build.preview.android.buildType=apk");
  }

  if (preview.ios?.simulator !== false) {
    missing.push("build.preview.ios.simulator=false");
  }

  if (production.channel !== "production") {
    missing.push("build.production.channel=production");
  }

  if (production.autoIncrement !== true) {
    missing.push("build.production.autoIncrement=true");
  }

  const productionEnv = production.env ?? {};
  const requiredProductionEnv = {
    APP_ENV: "production",
    DEPLOYMENT_TARGET: "cloudflare",
    ENTERPRISE_STATE_BACKEND: "postgres",
    REQUIRE_ENTERPRISE_SESSION: "true",
    REQUIRE_TENANT_HEADER: "true"
  };

  for (const [key, value] of Object.entries(requiredProductionEnv)) {
    if (productionEnv[key] !== value) {
      missing.push(`build.production.env.${key}=${value}`);
    }
  }

  if (!isHttpsUrl(productionEnv.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.production.env.EXPO_PUBLIC_API_BASE_URL=https");
  }

  if (!isHttpsUrl(preview.env?.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.preview.env.EXPO_PUBLIC_API_BASE_URL=https");
  }

  if (missing.length || forbiddenEnv.length || forbiddenPublicIds.length) {
    return failed("mobile-eas-config", {
      forbiddenEnv,
      forbiddenPublicIds,
      missing
    });
  }

  return passed("mobile-eas-config", {
    cliVersion: easConfig.cli.version,
    previewDistribution: preview.distribution,
    productionChannel: production.channel
  });
}

function checkDocsAndAutomation(packageJson, readinessSource, mobileDocSource) {
  const missing = [];

  if (!packageJson.scripts?.["verify:mobile-release"]) {
    missing.push("package.json scripts.verify:mobile-release");
  }

  if (!readinessSource.includes("mobile-release")) {
    missing.push("enterprise-production-readiness mobile-release check");
  }

  for (const fragment of [
    "eas.json",
    "app.json",
    "EXPO_PUBLIC_API_BASE_URL",
    "Do not put server secrets"
  ]) {
    if (!mobileDocSource.includes(fragment)) {
      missing.push(`docs fragment: ${fragment}`);
    }
  }

  if (missing.length) {
    return failed("mobile-docs-and-automation", {
      missing
    });
  }

  return passed("mobile-docs-and-automation", {
    docs: "docs/enterprise-mobile-release.md",
    script: "verify:mobile-release"
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [appJsonSource, easJsonSource, packageJsonSource, readinessSource, mobileDocSource] =
    await Promise.all([
      fs.readFile(appJsonPath, "utf8"),
      fs.readFile(easJsonPath, "utf8"),
      fs.readFile(packageJsonPath, "utf8"),
      fs.readFile(readinessPath, "utf8"),
      fs.readFile(mobileDocPath, "utf8")
    ]);
  const appConfig = JSON.parse(appJsonSource);
  const easConfig = JSON.parse(easJsonSource);
  const packageJson = JSON.parse(packageJsonSource);
  const checks = [
    checkAppConfig(appConfig),
    checkEasConfig(easConfig),
    checkDocsAndAutomation(packageJson, readinessSource, mobileDocSource)
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    checks,
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
