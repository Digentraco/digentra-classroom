import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const packageJson = JSON.parse(
  await fs.readFile(path.join(rootDir, "package.json"), "utf8")
);
const externalPackages = Object.keys({
  ...(packageJson.dependencies ?? {}),
  ...(packageJson.peerDependencies ?? {})
});
const entryPointRelativePaths = [
  "server/legacy/legacyExpressApi.ts",
  "server/ai/enterpriseAiWorker.ts"
];
const outdir = path.join(rootDir, "dist");
const metafilePath = path.join(rootDir, "work", "deployment-artifacts", "api-build-metafile.json");

await fs.mkdir(outdir, { recursive: true });
await fs.mkdir(path.dirname(metafilePath), { recursive: true });

const result = await build({
  bundle: true,
  entryNames: "[dir]/[name]",
  entryPoints: entryPointRelativePaths.map((entryPoint) => path.join(rootDir, entryPoint)),
  external: externalPackages,
  format: "cjs",
  keepNames: true,
  legalComments: "none",
  logLevel: "info",
  metafile: true,
  outbase: rootDir,
  outdir,
  platform: "node",
  sourcemap: true,
  target: "node24",
  tsconfig: path.join(rootDir, "tsconfig.server.json")
});

await fs.writeFile(metafilePath, `${JSON.stringify(result.metafile, null, 2)}\n`);
