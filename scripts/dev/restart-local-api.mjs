#!/usr/bin/env node

import { spawn } from "node:child_process";

const child = spawn(process.execPath, ["scripts/dev/local-api-control.mjs", "restart"], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit"
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});
