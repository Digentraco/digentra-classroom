import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeClerkWebhookPrimitivesOwnership } from "../../scripts/verify/cloudflare-api-worker/checks/clerk-webhook-primitives.mjs";

type ContractInput = {
  moduleSource: string;
  testSource: string;
  workerSource: string;
  writeModelSource: string;
};

const rootDir = process.cwd();

function source(relativePath: string): string {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function contractInput(): ContractInput {
  return {
    moduleSource: source("cloudflare/api-worker/clerkWebhookPrimitives.ts"),
    testSource: source("cloudflare/api-worker/clerkWebhookPrimitives.test.ts"),
    workerSource: source("cloudflare/api-worker.ts"),
    writeModelSource: source("cloudflare/api-worker/clerkWebhookWriteModel.ts")
  };
}

function replaceOnce(value: string, target: string, replacement: string): string {
  const index = value.indexOf(target);

  expect(index).toBeGreaterThanOrEqual(0);

  return value.slice(0, index) + replacement + value.slice(index + target.length);
}

function violations(input: ContractInput): string[] {
  return analyzeClerkWebhookPrimitivesOwnership(input).violations;
}

describe("Cloudflare Worker Clerk webhook primitives ownership contract", () => {
  it("accepts the canonical module, Worker wiring, write-model flow, and direct evidence", () => {
    const result = analyzeClerkWebhookPrimitivesOwnership(contractInput());

    expect(result.valid).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.evidence).toMatchObject({
      directTestCases: 13,
      ownedDeclarations: 26,
      workerRuntimeImports: 6,
      writeModelRuntimeImports: 5
    });
  });

  it("rejects a Worker import redirected away from the canonical owner", () => {
    const input = contractInput();
    input.workerSource = replaceOnce(
      input.workerSource,
      'from "./api-worker/clerkWebhookPrimitives";',
      'from "./api-worker/clerkWebhookPrimitivesShadow";'
    );

    expect(violations(input)).toContain("worker_import_manifest_mismatch");
  });

  it("rejects a second Worker declaration for an owned runtime symbol", () => {
    const input = contractInput();
    input.workerSource +=
      "\nfunction clerkWebhookTenantExternalKey(): undefined { return undefined; }\n";

    expect(violations(input)).toContain("worker_owned_name_redeclaration");
  });

  it("rejects route wiring that wraps or substitutes the canonical tenant resolver", () => {
    const input = contractInput();
    input.workerSource = replaceOnce(
      input.workerSource,
      "tenantExternalKeyFromEvent: clerkWebhookTenantExternalKey,",
      "tenantExternalKeyFromEvent: (event) => clerkWebhookTenantExternalKey(event),"
    );

    expect(violations(input)).toContain("worker_route_wiring_mismatch");
  });

  it("rejects raw Clerk event persistence in place of the redacted payload", () => {
    const input = contractInput();
    input.writeModelSource = replaceOnce(
      input.writeModelSource,
      "payload: safeWebhookPayload,",
      "payload: input.event,"
    );

    expect(violations(input)).toContain("write_model_raw_payload_persistence");
  });

  it("rejects disabling replay short-circuit dominance before outbox effects", () => {
    const input = contractInput();
    input.writeModelSource = replaceOnce(
      input.writeModelSource,
      "if (webhookRegistration.replayed) {",
      "if (false && webhookRegistration.replayed) {"
    );

    expect(violations(input)).toContain("write_model_replay_guard_mismatch");
  });

  it("rejects timing-unsafe signature comparison and module export expansion", () => {
    const input = contractInput();
    input.moduleSource = replaceOnce(
      input.moduleSource,
      "await timingSafeTokenMatch(signature, expectedSignature)",
      "signature === expectedSignature"
    );
    input.moduleSource += "\nexport const permissiveClerkWebhookFallback = true;\n";
    const result = violations(input);

    expect(result).toContain("module_source_digest_mismatch");
    expect(result).toContain("module_export_manifest_mismatch");
    expect(result).toContain("module_signature_verification_mismatch");
  });

  it("rejects CommonJS or dynamic runtime loader escape hatches", () => {
    const input = contractInput();
    input.moduleSource +=
      '\nconst hiddenClerkOwner = require("./clerkWebhookShadow");\nvoid hiddenClerkOwner;\n';

    expect(violations(input)).toContain("module_runtime_loader_forbidden");
  });

  it("rejects removal of direct privacy and replay-window evidence", () => {
    const input = contractInput();
    input.testSource = replaceOnce(
      input.testSource,
      'it("allowlists persisted headers and excludes signatures, authorization, and cookies"',
      'it("covers persisted headers"'
    );
    input.testSource = replaceOnce(
      input.testSource,
      "clerk_webhook_timestamp_outside_replay_window",
      "changed_replay_window_code"
    );

    expect(violations(input)).toContain("test_evidence_manifest_mismatch");
  });
});
