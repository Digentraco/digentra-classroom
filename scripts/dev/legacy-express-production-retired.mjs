#!/usr/bin/env node

const reason =
  "Legacy Express API production artifacts are retired; deploy the Cloudflare API Worker via wrangler.api.jsonc.";

const mode = process.argv[2] ?? "--explain";

if (mode === "--explain") {
  console.log(reason);
  process.exit(0);
}

console.error(reason);
process.exit(1);
