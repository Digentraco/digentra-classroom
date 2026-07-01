#!/usr/bin/env node

const reason =
  "Legacy Express API production artifacts are retired; deploy the Cloudflare API Worker via wrangler.api.jsonc.";

const mode = process.argv[2] ?? "--explain";
const retiredArtifactModes = new Set(["--forbid-docker-build", "--forbid-image-scan"]);

if (mode === "--explain") {
  console.log(reason);
  process.exit(0);
}

if (retiredArtifactModes.has(mode)) {
  console.error(`${reason} Refusing retired legacy Express production artifact command: ${mode}.`);
  process.exit(1);
}

console.error(`${reason} Refusing unknown legacy Express production artifact command: ${mode}.`);
process.exit(1);
