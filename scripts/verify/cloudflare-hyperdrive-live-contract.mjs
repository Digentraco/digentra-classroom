import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const reportPath = path.join(rootDir, "work", "cloudflare-hyperdrive-live-report.json");

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function productionHyperdriveId(config) {
  const bindings = config.env?.production?.hyperdrive ?? [];
  const binding = bindings.find((entry) => entry?.binding === "HYPERDRIVE");

  if (!binding?.id?.trim()) {
    throw new Error("Production HYPERDRIVE binding id is missing from wrangler.api.jsonc.");
  }

  return binding.id.trim();
}

function parseWranglerJson(stdout) {
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Wrangler Hyperdrive output did not include JSON.");
  }

  return JSON.parse(stdout.slice(start, end + 1));
}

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

function checkHyperdriveConfig(config, expectedId) {
  const violations = [];

  if (config.id !== expectedId) {
    violations.push("hyperdrive_id_mismatch");
  }
  if (config.name !== "digentra-classroom-postgres-production") {
    violations.push("hyperdrive_name_mismatch");
  }
  if (config.origin?.database !== "digentra_classroom") {
    violations.push("hyperdrive_database_mismatch");
  }
  if (config.origin?.scheme !== "postgresql") {
    violations.push("hyperdrive_scheme_mismatch");
  }
  if (config.origin?.user !== "digentra_app") {
    violations.push("hyperdrive_runtime_user_mismatch");
  }
  if (config.origin_connection_limit !== 20) {
    violations.push("hyperdrive_origin_connection_limit_mismatch");
  }
  if (config.caching?.disabled !== true) {
    violations.push("hyperdrive_query_cache_must_be_disabled");
  }
  if (config.mtls?.sslmode !== "require") {
    violations.push("hyperdrive_sslmode_must_require_tls");
  }

  if (violations.length) {
    return failed("cloudflare-hyperdrive-live-config", {
      originDatabase: config.origin?.database,
      originUser: config.origin?.user,
      queryCacheDisabled: config.caching?.disabled,
      sslmode: config.mtls?.sslmode,
      violations
    });
  }

  return passed("cloudflare-hyperdrive-live-config", {
    id: config.id,
    originConnectionLimit: config.origin_connection_limit,
    originDatabase: config.origin.database,
    originUser: config.origin.user,
    queryCacheDisabled: config.caching.disabled,
    sslmode: config.mtls.sslmode
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const wranglerConfig = JSON.parse(
    stripJsonComments(await fs.readFile(wranglerApiConfigPath, "utf8"))
  );
  const hyperdriveId = productionHyperdriveId(wranglerConfig);
  const { stdout } = await execFileAsync(
    "npx",
    [
      "wrangler",
      "hyperdrive",
      "get",
      hyperdriveId,
      "--config",
      "wrangler.api.jsonc",
      "--env",
      "production"
    ],
    {
      cwd: rootDir,
      env: {
        ...process.env,
        CLOUDFLARE_ENV: "production"
      },
      maxBuffer: 1024 * 1024
    }
  );
  const remoteConfig = parseWranglerJson(stdout);
  const checks = [checkHyperdriveConfig(remoteConfig, hyperdriveId)];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    },
    checks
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
  process.exit(1);
});
