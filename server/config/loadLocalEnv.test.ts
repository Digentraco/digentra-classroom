import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadLocalEnv, resetLocalEnvLoaderForTests } from "./loadLocalEnv";

let tempDir: string | undefined;

async function createTempEnvFile(contents: string): Promise<string> {
  tempDir = await mkdtemp(path.join(tmpdir(), "digentra-classroom-env-"));
  await writeFile(path.join(tempDir, ".env"), contents);
  return tempDir;
}

describe("local environment loader", () => {
  beforeEach(() => {
    resetLocalEnvLoaderForTests();
  });

  afterEach(async () => {
    resetLocalEnvLoaderForTests();

    if (tempDir) {
      await rm(tempDir, { force: true, recursive: true });
      tempDir = undefined;
    }
  });

  it("loads .env values for local development commands", async () => {
    const cwd = await createTempEnvFile([
      "GEMINI_API_KEY=local-gemini-key",
      "OPENAI_API_KEY=local-openai-key"
    ].join("\n"));
    const env: NodeJS.ProcessEnv = { NODE_ENV: "development" };

    const result = loadLocalEnv({ cwd, env });

    expect(result).toMatchObject({ loaded: true, path: path.join(cwd, ".env") });
    expect(env.GEMINI_API_KEY).toBe("local-gemini-key");
    expect(env.OPENAI_API_KEY).toBe("local-openai-key");
  });

  it("does not overwrite values already injected by the host environment", async () => {
    const cwd = await createTempEnvFile("GEMINI_API_KEY=file-gemini-key");
    const env: NodeJS.ProcessEnv = {
      GEMINI_API_KEY: "host-gemini-key",
      NODE_ENV: "development"
    };

    const result = loadLocalEnv({ cwd, env });

    expect(result.loaded).toBe(true);
    expect(env.GEMINI_API_KEY).toBe("host-gemini-key");
  });

  it("does not auto-load dotenv files in production runtime", async () => {
    const cwd = await createTempEnvFile("ALLOW_DEMO_GENERATION=true");
    const env: NodeJS.ProcessEnv = { NODE_ENV: "production" };

    const result = loadLocalEnv({ cwd, env });

    expect(result).toMatchObject({ loaded: false, reason: "production-runtime" });
    expect(env.ALLOW_DEMO_GENERATION).toBeUndefined();
  });

  it("does not auto-load dotenv files in test runtime", async () => {
    const cwd = await createTempEnvFile("ALLOW_DEMO_GENERATION=true");
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test" };

    const result = loadLocalEnv({ cwd, env });

    expect(result).toMatchObject({ loaded: false, reason: "test-runtime" });
    expect(env.ALLOW_DEMO_GENERATION).toBeUndefined();
  });
});
