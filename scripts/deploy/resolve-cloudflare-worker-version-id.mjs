import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const defaultBeforePath = "work/cloudflare-worker-versions-before.json";
const defaultAfterPath = "work/cloudflare-worker-versions-after.json";
const defaultCapturePath = "work/cloudflare-worker-version-capture.json";
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;

function parseArgs(argv = process.argv.slice(2)) {
  const options = {
    afterPath: defaultAfterPath,
    beforePath: defaultBeforePath,
    capturePath: defaultCapturePath,
    githubEnvName: "CLOUDFLARE_WORKER_VERSION_ID"
  };

  for (const arg of argv) {
    if (arg.startsWith("--after=")) {
      options.afterPath = arg.slice("--after=".length);
    } else if (arg.startsWith("--before=")) {
      options.beforePath = arg.slice("--before=".length);
    } else if (arg.startsWith("--capture=")) {
      options.capturePath = arg.slice("--capture=".length);
    } else if (arg.startsWith("--github-env-name=")) {
      options.githubEnvName = arg.slice("--github-env-name=".length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (!/^[A-Z][A-Z0-9_]*$/u.test(options.githubEnvName)) {
    throw new Error("Cloudflare Worker version capture GitHub env name must be SCREAMING_SNAKE_CASE.");
  }

  return options;
}

function safeWorkPath(value) {
  const normalized = value.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    normalized.includes("..") ||
    !normalized.startsWith("work/") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("Cloudflare Worker version capture paths must stay under work/*.json.");
  }

  return path.resolve(rootDir, normalized);
}

function collectVersionRecords(value, records = []) {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectVersionRecords(entry, records));
    return records;
  }

  if (!value || typeof value !== "object") {
    return records;
  }

  const id = value.id ?? value.version_id ?? value.versionId;
  if (typeof id === "string" && uuidPattern.test(id)) {
    records.push({
      createdAt: value.created_on ?? value.created_at ?? value.createdAt ?? value.modified_on,
      id
    });
  }

  for (const child of Object.values(value)) {
    if (child && typeof child === "object") {
      collectVersionRecords(child, records);
    }
  }

  return records;
}

function parseTime(value) {
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function uniqueById(records) {
  const seen = new Set();
  return records.filter((record) => {
    if (seen.has(record.id)) {
      return false;
    }
    seen.add(record.id);
    return true;
  });
}

export function resolveUploadedWorkerVersionId(beforeJson, afterJson) {
  const beforeIds = new Set(collectVersionRecords(beforeJson).map((record) => record.id));
  const newRecords = uniqueById(collectVersionRecords(afterJson))
    .filter((record) => !beforeIds.has(record.id))
    .sort((left, right) => parseTime(right.createdAt) - parseTime(left.createdAt));

  if (newRecords.length !== 1) {
    throw new Error(
      `Expected exactly one new Cloudflare Worker version after upload, found ${newRecords.length}.`
    );
  }

  return newRecords[0].id;
}

async function writeCapture(relativePath, capture) {
  const outputPath = safeWorkPath(relativePath);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(capture, null, 2)}\n`, "utf8");
}

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

async function appendGithubEnv(name, value) {
  const githubEnvPath = process.env.GITHUB_ENV;

  if (!githubEnvPath) {
    return false;
  }

  await fs.appendFile(githubEnvPath, `${name}=${value}\n`, "utf8");
  return true;
}

async function main() {
  const options = parseArgs();
  const beforeRaw = await fs.readFile(safeWorkPath(options.beforePath), "utf8");
  const afterRaw = await fs.readFile(safeWorkPath(options.afterPath), "utf8");
  const versionId = resolveUploadedWorkerVersionId(
    JSON.parse(beforeRaw),
    JSON.parse(afterRaw)
  );
  const wroteGithubEnv = await appendGithubEnv(options.githubEnvName, versionId);
  const capture = {
    afterPath: options.afterPath,
    afterSha256: sha256(afterRaw),
    beforePath: options.beforePath,
    beforeSha256: sha256(beforeRaw),
    generatedAt: new Date().toISOString(),
    githubEnvName: options.githubEnvName,
    schema: "digentra-cloudflare-worker-version-capture-v1",
    versionId,
    wroteGithubEnv
  };

  await writeCapture(options.capturePath, capture);
  console.log(JSON.stringify({
    capturePath: options.capturePath,
    versionId,
    wroteGithubEnv
  }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
