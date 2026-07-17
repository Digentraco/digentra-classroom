import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeSharedContractsOwnershipSources,
  analyzeSharedContractsTypeOwnership,
  readSharedContractsOwnershipSources,
  sharedContractsOwnershipFiles
} from "../../scripts/verify/cloudflare-api-worker/checks/shared-contracts-ownership.mjs";

const rootDir = process.cwd();
const sources = readSharedContractsOwnershipSources(rootDir);
const typeCheckerOwnershipTimeoutMs = 15_000;

function mutate(file: string, before: string, after: string) {
  const normalizedFile = path.normalize(file).replaceAll("\\", "/");
  const source = sources[normalizedFile];

  if (!source?.includes(before)) {
    throw new Error(`Shared-contract fixture anchor is missing in ${file}: ${before}`);
  }

  return { ...sources, [normalizedFile]: source.replace(before, after) };
}

describe("Cloudflare API Worker shared contracts ownership contract", () => {
  it("keeps the real AST and TypeChecker ownership graph closed", () => {
    expect(analyzeSharedContractsOwnershipSources(sources)).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });

    const ownership = analyzeSharedContractsTypeOwnership(rootDir);

    expect(ownership.diagnostics).toEqual([]);
    expect(ownership.valid).toBe(true);
    expect(ownership.callChecks).toHaveLength(13);
    expect(ownership.importChecks).toHaveLength(3);
    expect(ownership.callChecks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.importChecks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.callChecks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual(Array(13).fill(sharedContractsOwnershipFiles.port));
    expect(ownership.importChecks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual(Array(3).fill(sharedContractsOwnershipFiles.port));
  }, typeCheckerOwnershipTimeoutMs);

  it("rejects semantic weakening, direct or inline owners, and a broken barrel export", () => {
    const semanticWeakening = mutate(
      sharedContractsOwnershipFiles.module,
      'return typeof value === "boolean" ? value : fallback;',
      "return Boolean(value);"
    );
    expect(analyzeSharedContractsOwnershipSources(semanticWeakening).violations)
      .toContain("shared_boolean_value_fail_closed_contract_missing");

    const inlineOwner = mutate(
      sharedContractsOwnershipFiles.worker,
      "function enterpriseSessionPayloadError(): Error {",
      "function booleanValue(value: unknown, fallback: boolean): boolean { return fallback; }\n\nfunction enterpriseSessionPayloadError(): Error {"
    );
    expect(analyzeSharedContractsOwnershipSources(inlineOwner).violations)
      .toContain("worker_shared_boolean_value_inline_reintroduced");

    const directOwner = mutate(
      sharedContractsOwnershipFiles.worker,
      'from "./api-worker/platform/shared-contracts";',
      'from "./api-worker/platform/shared-contracts/booleanValue";'
    );
    expect(analyzeSharedContractsOwnershipSources(directOwner).violations)
      .toContain("worker_shared_contracts_port_import_missing");
    expect(analyzeSharedContractsOwnershipSources(directOwner).violations)
      .toContain("worker_shared_contracts_direct_owner_reintroduced");

    const brokenBarrel = mutate(
      sharedContractsOwnershipFiles.port,
      'import { booleanValue as booleanValueImplementation } from "./booleanValue";',
      'import { booleanValue as booleanValueImplementation } from "./booleanValueRedirect";'
    );
    expect(analyzeSharedContractsOwnershipSources(brokenBarrel).violations)
      .toContain("shared_contracts_port_binding_missing");
  });

  it("rejects a TypeChecker barrel redirect even when the imported names are unchanged", () => {
    const redirectedSources = {
      ...mutate(
        sharedContractsOwnershipFiles.worker,
        'from "./api-worker/platform/shared-contracts";',
        'from "./api-worker/platform/shared-contractsRedirect";'
      ),
      "cloudflare/api-worker/platform/shared-contractsRedirect.ts": [
        'export function booleanValue(value: unknown, fallback: boolean): boolean { return fallback; }',
        'export const enterpriseInvitationAcceptanceCodeRegex = /^x$/u;',
        'export const enterpriseInvitationRoleValues = [] as const;'
      ].join("\n")
    };
    const ownership = analyzeSharedContractsTypeOwnership(rootDir, redirectedSources);

    expect(ownership.valid).toBe(false);
    expect(ownership.callChecks.some((check: { valid: boolean }) => !check.valid)).toBe(true);
    expect(ownership.importChecks).toEqual([]);
  }, typeCheckerOwnershipTimeoutMs);
});
