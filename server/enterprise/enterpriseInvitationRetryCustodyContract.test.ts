import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeEnterpriseInvitationRetryCustodySources,
  analyzeEnterpriseInvitationRetryCustodyTypeOwnership,
  enterpriseInvitationRetryCustodyFiles,
  readEnterpriseInvitationRetryCustodySources
} from "../../scripts/verify/checks/enterprise-invitation-retry-custody.mjs";

const rootDir = process.cwd();
const sources = readEnterpriseInvitationRetryCustodySources(rootDir);

function mutate(file: string, before: string, after: string) {
  const normalized = path.normalize(file).replaceAll("\\", "/");
  const source = sources[normalized];

  if (!source?.includes(before)) {
    throw new Error(`Invitation retry custody fixture anchor is missing: ${file}: ${before}`);
  }

  return {
    ...sources,
    [normalized]: source.replace(before, after)
  };
}

describe("enterprise invitation durable retry custody contract", () => {
  it("keeps AST and TypeChecker ownership green across create, accept, and runtime storage", () => {
    expect(analyzeEnterpriseInvitationRetryCustodySources(sources)).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });

    const ownership = analyzeEnterpriseInvitationRetryCustodyTypeOwnership(rootDir);
    expect(ownership.diagnostics).toEqual([]);
    expect(ownership.valid).toBe(true);
    expect(ownership.checks).toHaveLength(5);
    expect(ownership.checks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.checks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual(expect.arrayContaining([
        enterpriseInvitationRetryCustodyFiles.accept,
        enterpriseInvitationRetryCustodyFiles.create,
        enterpriseInvitationRetryCustodyFiles.storage
      ]));
  }, 15_000);

  it.each([
    [
      "retry_custody_ttl_not_five_minutes",
      enterpriseInvitationRetryCustodyFiles.storage,
      "export const ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS = 5 * 60 * 1000;",
      "export const ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS = 15 * 60 * 1000;"
    ],
    [
      "retry_custody_browser_session_storage_missing",
      enterpriseInvitationRetryCustodyFiles.storage,
      "return window.sessionStorage;",
      "return window.localStorage;"
    ],
    [
      "retry_custody_native_secure_storage_missing",
      enterpriseInvitationRetryCustodyFiles.storage,
      "import(\"expo-secure-store\")",
      "import(\"expo-file-system\")"
    ],
    [
      "retry_custody_secret_free_schema_missing",
      enterpriseInvitationRetryCustodyFiles.storage,
      "  \"expiresAt\",\n  \"fingerprint\",",
      "  \"acceptanceCode\",\n  \"expiresAt\",\n  \"fingerprint\","
    ],
    [
      "retry_custody_malformed_cleanup_missing",
      enterpriseInvitationRetryCustodyFiles.storage,
      "      if (!parsed) {\n        await storage.remove(key);\n      }",
      "      if (!parsed) {\n        return undefined;\n      }"
    ],
    [
      "invitation_create_durable_write_missing",
      enterpriseInvitationRetryCustodyFiles.create,
      "    await options.storage.write(created);",
      "    void created;"
    ],
    [
      "invitation_accept_durable_restore_missing",
      enterpriseInvitationRetryCustodyFiles.accept,
      "    const durableLease = await options.storage.read(\"invitation-accept\", fingerprint);",
      "    const durableLease = undefined;"
    ],
    [
      "invitation_create_durable_cleanup_missing",
      enterpriseInvitationRetryCustodyFiles.create,
      "      await options.storage.remove(\"invitation-create\", lease.fingerprint);",
      "      pendingByFingerprint.delete(lease.fingerprint);"
    ],
    [
      "retry_custody_runtime_binding_missing",
      enterpriseInvitationRetryCustodyFiles.api,
      "    storage: enterpriseInvitationRetryLeaseStorage",
      "    storage: createDetachedRetryStorage()"
    ]
  ])("rejects the %s negative fixture", (code, file, before, after) => {
    const result = analyzeEnterpriseInvitationRetryCustodySources(
      mutate(file, before, after)
    );

    expect(result.valid).toBe(false);
    expect(result.violations).toContain(code);
  });
});
