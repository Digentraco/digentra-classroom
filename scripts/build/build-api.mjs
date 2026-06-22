import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const entryPointRelativePath = "server/api/generate-resource.ts";
const packageJson = JSON.parse(
  await fs.readFile(path.join(rootDir, "package.json"), "utf8")
);
const externalPackages = Object.keys({
  ...(packageJson.dependencies ?? {}),
  ...(packageJson.peerDependencies ?? {})
});
const outfile = path.join(rootDir, "dist", "server", "api", "generate-resource.js");
const metafilePath = path.join(rootDir, "work", "deployment-artifacts", "api-build-metafile.json");

await fs.mkdir(path.dirname(outfile), { recursive: true });
await fs.mkdir(path.dirname(metafilePath), { recursive: true });

const result = await build({
  bundle: true,
  entryPoints: [path.join(rootDir, entryPointRelativePath)],
  external: externalPackages,
  format: "cjs",
  keepNames: true,
  legalComments: "none",
  logLevel: "info",
  metafile: true,
  outfile,
  platform: "node",
  sourcemap: true,
  target: "node24",
  tsconfig: path.join(rootDir, "tsconfig.server.json")
});

await fs.writeFile(metafilePath, `${JSON.stringify(result.metafile, null, 2)}\n`);
