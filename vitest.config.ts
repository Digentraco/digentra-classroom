import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url))
    }
  },
  test: {
    environment: "node",
    globals: false,
    globalSetup: [
      "./scripts/verify/cloudflare-api-worker/request-trace-global-setup.mjs"
    ],
    include: ["cloudflare/**/*.test.ts", "src/**/*.test.ts", "server/**/*.test.ts"],
    setupFiles: [
      "./scripts/verify/cloudflare-api-worker/request-trace-test-setup.ts"
    ]
  }
});
