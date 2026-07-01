import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const defaultOutputPath = "work/cloudflare-production-approval-evidence.json";

function outputPath() {
  const configured = process.env.CLOUDFLARE_APPROVAL_EVIDENCE_PATH?.trim() || defaultOutputPath;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    !normalized.startsWith("work/") ||
    normalized.includes("..") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_PATH must be a relative work/*.json path.");
  }

  return path.resolve(rootDir, normalized);
}

async function main() {
  const rawEvidence = process.env.CLOUDFLARE_APPROVAL_EVIDENCE_JSON?.trim();
  if (!rawEvidence) {
    throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_JSON is required.");
  }

  const evidence = JSON.parse(rawEvidence);
  const destination = outputPath();

  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    ok: true,
    path: path.relative(rootDir, destination).replaceAll(path.sep, "/"),
    schema: evidence?.schema
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
