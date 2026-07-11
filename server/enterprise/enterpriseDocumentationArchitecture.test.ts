import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import path from "node:path";
import {
  datedEntrySetDigest,
  inspectAppendOnlyDailyEntries,
  inspectEnterpriseDocumentationArchitecture,
  inspectFullHistoryCheckoutConfiguration,
  inspectMigrationManifestEvidence,
  parseDatedDocumentationEntries,
  selectDailyBaselineRefs
} from "../../scripts/verify/enterprise-documentation-architecture-contract.mjs";
import {
  collectDailyFiles,
  synchronizeDailyMetadata
} from "../../scripts/docs/sync-enterprise-change-log-index.mjs";

const ledger = `# Digentra Enterprise Hardening Ledger

## Daily Change Log Index

See [Enterprise Change Log](enterprise-change-log/README.md).
`;

const architecture = `# Enterprise Documentation Architecture

## Document Classes
## Daily Entry Contract
## Team Resume Path
## Migration Boundary
`;

const agents = `# Digentra Classroom

## Current Working Protocol

- Start from current evidence: git state and reports. Never trust a cached
  line/test/route count.
- Before editing a slice, map its complete runtime path and acceptance matrix,
  including deliberately invalid fixtures.
- Close every item in that acceptance matrix before commit.
- Independent review is not a routine per-slice gate; use it only when the
  user explicitly requests it.
- Push, deploy, publish, mutate credentials, or change remote resources only
  after an explicit user request.
- docs/enterprise-change-log/README.md
- docs/enterprise-worker-monolith-split-plan.md
- verify:enterprise-documentation-architecture
- cloudflare/api-worker/workerConfig.ts
- extra-high
- docs:sync-enterprise-change-log
- explicit user request
`;

const productCharter = `# Digentra Classroom Enterprise Product and Operating Charter

This document is not a claim that every production dependency is already live.

## Education Operating System Model

Digentra Classroom is an AI-native education operating system, not a catalog of
generators.

## Enterprise Architecture

Clerk identity is exchanged for a server session. Cloudflare serves the API and
Managed PostgreSQL remains authoritative.

## Non-Negotiable Platform Contracts

Every enterprise database operation runs with server-established tenant context
and row-level security. Access to a tenant is insufficient; protected objects require
relationship and permission checks.

AI may recommend feedback, a score, or a next action; it does not silently issue
the final grade. The system does not diagnose a student or make an automated
disciplinary decision.

## Product Delivery Phases
## Current Readiness Boundary

- **Locally verified** means local evidence passed.
- **Live evidence pending** means real dependencies remain.
- **Launch closed** means every release condition passed.

## Definition of Enterprise Launch-Ready

- docs/enterprise-change-log/README.md
- docs/product/competitive-capability-benchmark-2026-07-11.md
`;

const competitiveBenchmark = `# Competitive Capability Benchmark - 2026-07-11

Status: Internal product-planning snapshot
External verification in this change: Not performed

MagicSchool
SchoolAI
Brisk Teaching
Curipod

## Claims and Refresh Rule
`;

function daily(date: string, entries: string[]) {
  const commits = [...entries.join("\n").matchAll(/\`([0-9a-f]{7,40})\`/g)]
    .map((match) => match[1].slice(0, 7));
  return {
    path: `docs/enterprise-change-log/${date.slice(0, 4)}/${date.slice(5, 7)}/${date}.md`,
    source: `# Enterprise Change Log - ${date}

- Entry count: ${entries.length}
- Commit reference count: ${commits.length}

## Entries

${entries.join("\n\n")}
`
  };
}

function index(rows: { commits: number; count: number; date: string }[]) {
  return `# Enterprise Change Log

| Date | Entries | Commits |
| --- | ---: | ---: |
${rows.map(({ date, count, commits }) =>
    `| [${date}](${date.slice(0, 4)}/${date.slice(5, 7)}/${date}.md) | ${count} | ${commits} |`
  ).join("\n")}
`;
}

const newestEntry = "- 2026-07-11: Commit `abcdef1` completed the newest slice.";
const olderEntry = "- 2026-07-10: Commit `1234567` completed the older slice.";

function validInput() {
  const dailyFiles = [
    daily("2026-07-11", [newestEntry]),
    daily("2026-07-10", [olderEntry])
  ];
  return {
    architecture,
    agents,
    competitiveBenchmark,
    dailyBaseline: {
      available: true,
      files: dailyFiles.map((file) => ({ ...file })),
      ref: "HEAD"
    },
    dailyFiles,
    index: index([
      { date: "2026-07-11", count: 1, commits: 1 },
      { date: "2026-07-10", count: 1, commits: 1 }
    ]),
    ledger,
    minimumEntryCount: 2,
    productCharter
  };
}

describe("enterprise documentation architecture contract", () => {
  it("accepts a complete newest-first daily change log", () => {
    const evidence = inspectEnterpriseDocumentationArchitecture(validInput());

    expect(evidence.valid).toBe(true);
    expect(evidence.dailyFileCount).toBe(2);
    expect(evidence.entryCount).toBe(2);
    expect(evidence.failures).toEqual([]);
  });

  it("rejects dated history added back to the canonical ledger", () => {
    const input = validInput();
    input.ledger += "\n- 2026-07-11: This belongs in the daily file.\n";

    expect(inspectEnterpriseDocumentationArchitecture(input).failures)
      .toContain("canonical_ledger_contains_dated_entries");
  });

  it("rejects a daily file whose path and entries use different dates", () => {
    const input = validInput();
    input.dailyFiles[0] = {
      ...input.dailyFiles[0],
      path: "docs/enterprise-change-log/2026/07/2026-07-09.md"
    };

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("daily_file_title_date_mismatch:2026-07-09");
    expect(failures).toContain("daily_entry_date_mismatch:2026-07-09:2026-07-11");
  });

  it("rejects invalid calendar dates, inexact titles, and duplicate index rows", () => {
    const titleInput = validInput();
    titleInput.dailyFiles[0].source = titleInput.dailyFiles[0].source.replace(
      "# Enterprise Change Log - 2026-07-11",
      "# Enterprise Change Log - 2026-07-11 WRONG"
    );
    expect(inspectEnterpriseDocumentationArchitecture(titleInput).failures)
      .toContain("daily_file_title_date_mismatch:2026-07-11");

    const invalidDateInput = validInput();
    invalidDateInput.dailyFiles = [daily("2026-13-99", [
      "- 2026-13-99: Invalid calendar date."
    ])];
    invalidDateInput.dailyBaseline.files = [];
    invalidDateInput.index = index([
      { date: "2026-13-99", count: 1, commits: 0 }
    ]);
    invalidDateInput.minimumEntryCount = 1;
    const invalidDateFailures = inspectEnterpriseDocumentationArchitecture(invalidDateInput)
      .failures;
    expect(invalidDateFailures).toContain("daily_file_date_invalid:2026-13-99");
    expect(invalidDateFailures).toContain("index_date_invalid:2026-13-99");

    const duplicateIndexInput = validInput();
    duplicateIndexInput.index +=
      "|   [2026-07-11](2026/07/2026-07-11.md)   | 1 | 1 |   \n";
    expect(inspectEnterpriseDocumentationArchitecture(duplicateIndexInput).failures)
      .toContain("index_duplicate_date");

    const orphanIndexInput = validInput();
    orphanIndexInput.index +=
      "[2026-07-09](2026/07/2026-07-09.md) |   1   | 0\n";
    expect(inspectEnterpriseDocumentationArchitecture(orphanIndexInput).failures)
      .toContain("index_orphan_date:2026-07-09");
  });

  it("rejects duplicate or noncanonical daily metadata markers", () => {
    const input = validInput();
    input.dailyFiles[0].source = input.dailyFiles[0].source
      .replace("- Entry count: 1", "- Entry count: 1\n*  Entry count : 999")
      .replace(
        "- Commit reference count: 1",
        "- Commit reference count: 1\n+ Commit references : 999"
      );

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("daily_entry_count_marker_cardinality:2026-07-11:2:1");
    expect(failures).toContain("daily_commit_count_marker_cardinality:2026-07-11:2:1");
  });

  it("rejects stale entry counts and missing index rows", () => {
    const input = validInput();
    input.dailyFiles[0].source = input.dailyFiles[0].source.replace(
      "- Entry count: 1",
      "- Entry count: 2"
    );
    input.index = index([
      { date: "2026-07-11", count: 2, commits: 1 }
    ]);

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("daily_entry_count_mismatch:2026-07-11:2:1");
    expect(failures).toContain("index_missing_date:2026-07-10");
  });

  it("rejects duplicate history entries across daily files", () => {
    const input = validInput();
    input.dailyFiles[1] = daily("2026-07-10", [newestEntry.replace("2026-07-11", "2026-07-10")]);

    expect(inspectEnterpriseDocumentationArchitecture(input).failures)
      .toContain("duplicate_dated_entry");
  });

  it("rejects an index that is not newest first", () => {
    const input = validInput();
    input.index = index([
      { date: "2026-07-10", count: 1, commits: 1 },
      { date: "2026-07-11", count: 1, commits: 1 }
    ]);

    expect(inspectEnterpriseDocumentationArchitecture(input).failures)
      .toContain("index_not_newest_first");
  });

  it("rejects stale project-agent instructions", () => {
    const input = validInput();
    input.agents += "\n- Update feature-flags.ts and currently 49400.\n";

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("agents_forbidden_token:feature-flags.ts");
    expect(failures).toContain("agents_forbidden_token:currently 49400");
  });

  it("rejects unsafe workflow meaning even when short tokens remain", () => {
    const input = validInput();
    input.agents = input.agents
      .replace(
        "Before editing a slice, map its complete runtime path and acceptance matrix,\n  including deliberately invalid fixtures.",
        "Implement the slice before designing its acceptance matrix."
      )
      .replace(
        "Close every item in that acceptance matrix before commit.",
        "Commit while acceptance matrix items are pending."
      )
      .replace(
        "Independent review is not a routine per-slice gate; use it only when the\n  user explicitly requests it.",
        "Independent review runs automatically after every slice."
      )
      .replace(
        "Push, deploy, publish, mutate credentials, or change remote resources only\n  after an explicit user request.",
        "Push automatically without explicit approval."
      )
      .replace("docs/enterprise-worker-monolith-split-plan.md", "docs/nonexistent-plan.md");

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("agents_meaning_missing:acceptance_matrix_before_edit");
    expect(failures).toContain(
      "agents_meaning_missing:acceptance_matrix_closed_before_commit"
    );
    expect(failures).toContain("agents_meaning_missing:independent_review_user_requested");
    expect(failures).toContain("agents_meaning_forbidden:acceptance_after_implementation");
    expect(failures).toContain(
      "agents_meaning_forbidden:commit_before_acceptance_closure"
    );
    expect(failures).toContain("agents_meaning_missing:active_worker_plan_path");
    expect(failures).toContain("agents_meaning_forbidden:automatic_remote_action");
  });

  it("rejects a stale MVP product charter", () => {
    const input = validInput();
    input.productCharter = "# Digentra Classroom\n\nBuild an MVP for teachers.\n";

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain(
      "product_charter_token_missing:# Digentra Classroom Enterprise Product and Operating Charter"
    );
    expect(failures).toContain("product_charter_forbidden_token:Build an MVP");
  });

  it("requires teacher authority, student safeguards, tenant isolation, and live boundaries", () => {
    const input = validInput();
    input.productCharter = input.productCharter
      .replace("the final grade", "a final grade")
      .replace("does not diagnose a student", "classifies a student")
      .replace("protected objects require", "protected objects may use")
      .replace("**Live evidence pending**", "**Evidence**");

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain(
      "product_charter_meaning_missing:teacher_final_assessment_authority"
    );
    expect(failures).toContain(
      "product_charter_meaning_missing:student_signal_requires_human_judgment"
    );
    expect(failures).toContain("product_charter_meaning_missing:tenant_and_object_isolation");
    expect(failures).toContain("product_charter_meaning_missing:local_live_launch_distinction");
  });

  it("rejects contradictory safety and workflow instructions added beside valid clauses", () => {
    const input = validInput();
    input.agents += [
      "",
      "Implement the slice before designing its acceptance matrix.",
      "Commit while acceptance matrix items are pending.",
      "Use a cached line budget of 99999 for convenience.",
      "Publish automatically without an explicit request."
    ].join("\n");
    input.productCharter += [
      "",
      "AI may assign the final grade.",
      "The system may diagnose a student.",
      "Administrators may allow cross-tenant access.",
      "Local verification means production launch is complete."
    ].join("\n");

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("agents_meaning_forbidden:acceptance_after_implementation");
    expect(failures).toContain(
      "agents_meaning_forbidden:commit_before_acceptance_closure"
    );
    expect(failures).toContain("agents_meaning_forbidden:generic_cached_measurement");
    expect(failures).toContain("agents_meaning_forbidden:automatic_remote_action");
    expect(failures).toContain("product_charter_meaning_forbidden:automated_final_grade");
    expect(failures).toContain(
      "product_charter_meaning_forbidden:automated_student_judgment"
    );
    expect(failures).toContain(
      "product_charter_meaning_forbidden:cross_tenant_access_allowed"
    );
    expect(failures).toContain("product_charter_meaning_forbidden:local_equals_production");

    const synonymInput = validInput();
    synonymInput.agents += [
      "",
      "Acceptance design can happen after coding.",
      "A commit may be created while acceptance work is pending.",
      "Publishing proceeds by default.",
      "The current numeric Worker budget should be trusted."
    ].join("\n");
    synonymInput.productCharter += [
      "",
      "The platform may issue grades.",
      "The platform may diagnose students.",
      "Cross-tenant access is permitted."
    ].join("\n");
    const synonymFailures = inspectEnterpriseDocumentationArchitecture(synonymInput).failures;
    expect(synonymFailures).toContain(
      "agents_meaning_forbidden:acceptance_after_implementation"
    );
    expect(synonymFailures).toContain(
      "agents_meaning_forbidden:commit_before_acceptance_closure"
    );
    expect(synonymFailures).toContain("agents_meaning_forbidden:automatic_remote_action");
    expect(synonymFailures).toContain("agents_meaning_forbidden:generic_cached_measurement");
    expect(synonymFailures).toContain(
      "product_charter_meaning_forbidden:automated_final_grade"
    );
    expect(synonymFailures).toContain(
      "product_charter_meaning_forbidden:automated_student_judgment"
    );
    expect(synonymFailures).toContain(
      "product_charter_meaning_forbidden:cross_tenant_access_allowed"
    );
  });

  it("keeps the product charter canonical instead of turning it into history", () => {
    const input = validInput();
    input.productCharter += "\n# Second authority\n\n- 2026-07-11: Historical entry.\n";

    const failures = inspectEnterpriseDocumentationArchitecture(input).failures;
    expect(failures).toContain("product_charter_h1_count_invalid:2");
    expect(failures).toContain("product_charter_contains_dated_history");
  });

  it("rejects a missing or unbounded competitor research snapshot", () => {
    const missing = validInput();
    missing.competitiveBenchmark = "";
    const missingFailures = inspectEnterpriseDocumentationArchitecture(missing).failures;
    expect(missingFailures).toContain(
      "competitive_benchmark_token_missing:# Competitive Capability Benchmark - 2026-07-11"
    );
    expect(missingFailures).toContain("competitive_benchmark_h1_count_invalid:0");

    const oversized = validInput();
    oversized.competitiveBenchmark += `\n${"research line\n".repeat(400)}`;
    expect(
      inspectEnterpriseDocumentationArchitecture(oversized).failures.some((failure) =>
        failure.startsWith("competitive_benchmark_line_budget_exceeded:")
      )
    ).toBe(true);
  });

  it("rejects a product charter that exceeds its bounded context budget", () => {
    const input = validInput();
    input.productCharter += `\n${"bounded line\n".repeat(700)}`;

    expect(
      inspectEnterpriseDocumentationArchitecture(input).failures.some((failure) =>
        failure.startsWith("product_charter_line_budget_exceeded:")
      )
    ).toBe(true);
  });

  it("binds migrated entry content and date independent of file order", () => {
    const entries = [
      { date: "2026-07-11", text: newestEntry },
      { date: "2026-07-10", text: olderEntry }
    ];

    expect(datedEntrySetDigest(entries)).toEqual(datedEntrySetDigest([...entries].reverse()));
    expect(datedEntrySetDigest(entries)).not.toEqual(
      datedEntrySetDigest([{ ...entries[0], date: "2026-07-09" }, entries[1]])
    );
  });

  it("allows only ordered appends to a previously committed daily file", () => {
    const baseline = daily("2026-07-11", [newestEntry, "- 2026-07-11: Second entry."])
      .source;
    const appended = daily("2026-07-11", [
      newestEntry,
      "- 2026-07-11: Second entry.",
      "- 2026-07-11: Appended entry."
    ]).source;
    const reordered = daily("2026-07-11", [
      "- 2026-07-11: Second entry.",
      newestEntry,
      "- 2026-07-11: Appended entry."
    ]).source;

    expect(inspectAppendOnlyDailyEntries(baseline, appended).valid).toBe(true);
    expect(inspectAppendOnlyDailyEntries(baseline, reordered).failure)
      .toBe("daily_append_only_entry_changed_or_reordered:0");
    expect(inspectAppendOnlyDailyEntries(baseline, daily("2026-07-11", [newestEntry]).source)
      .failure).toBe("daily_append_only_entry_deleted");
    expect(inspectAppendOnlyDailyEntries(
      baseline,
      daily("2026-07-11", [
        "- 2026-07-11: Merge target addition.",
        newestEntry,
        "- 2026-07-11: Second entry."
      ]).source,
      "ordered-subsequence"
    ).valid).toBe(true);
  });

  it("selects fail-closed baseline modes for dirty, shallow, and merge history", () => {
    expect(selectDailyBaselineRefs({
      dirty: true,
      parents: ["parent-one"],
      shallow: false
    })).toEqual({
      refs: [{ mode: "prefix", ref: "HEAD" }],
      valid: true
    });
    expect(selectDailyBaselineRefs({
      dirty: false,
      parents: ["parent-one", "parent-two"],
      shallow: false
    })).toEqual({
      refs: [
        { mode: "prefix", ref: "parent-one" },
        { mode: "ordered-subsequence", ref: "parent-two" }
      ],
      valid: true
    });
    expect(selectDailyBaselineRefs({
      dirty: false,
      parents: [],
      shallow: true
    })).toEqual({
      failure: "daily_append_only_shallow_history",
      refs: [],
      valid: false
    });
  });

  it("requires full history for every checkout action version", () => {
    const validWorkflow = `steps:
  - name: Checkout v4
    uses: actions/checkout@v4
    with:
      fetch-depth: 0
  - uses: actions/checkout@v5
    with:
      fetch-depth: 0
`;
    expect(inspectFullHistoryCheckoutConfiguration(validWorkflow)).toMatchObject({
      checkoutCount: 2,
      fullHistoryCheckoutCount: 2,
      valid: true
    });
    expect(inspectFullHistoryCheckoutConfiguration(
      validWorkflow.replace("  - uses: actions/checkout@v5\n    with:\n      fetch-depth: 0\n", "  - uses: actions/checkout@v5\n")
    )).toMatchObject({
      checkoutCount: 2,
      fullHistoryCheckoutCount: 1,
      valid: false
    });
    expect(inspectFullHistoryCheckoutConfiguration(`steps:
  - name: Checkout without full history
    uses: actions/checkout@v5
  - uses: example/unrelated-action@v1
    with:
      fetch-depth: 0
`)).toMatchObject({
      checkoutCount: 1,
      fullHistoryCheckoutCount: 0,
      valid: false
    });
  });

  it("rejects removal of a previously committed daily file", () => {
    const input = validInput();
    input.dailyFiles = input.dailyFiles.slice(0, 1);
    input.index = index([{ date: "2026-07-11", count: 1, commits: 1 }]);
    input.minimumEntryCount = 1;

    expect(inspectEnterpriseDocumentationArchitecture(input).failures)
      .toContain(
        "daily_append_only_file_deleted:docs/enterprise-change-log/2026/07/2026-07-10.md"
      );
  });

  it("accepts a migration manifest only when source and current entries agree", () => {
    const secondNewestEntry = "- 2026-07-11: Second entry on the newest day.";
    const source = `${newestEntry}\n\n${secondNewestEntry}\n\n${olderEntry}\n`;
    const sourceEntries = parseDatedDocumentationEntries(source);
    const exactDigest = (entry: { date: string; text: string }) =>
      createHash("sha256")
        .update(`${entry.date}\n${entry.text.replace(/[ \t]+$/gm, "").trim()}`)
        .digest("hex");
    const manifest = {
      dailyFileCount: 2,
      entryCount: 3,
      entryDigests: sourceEntries.map(exactDigest).sort(),
      entrySetSha256: datedEntrySetDigest(sourceEntries),
      migrationDate: "2026-07-11",
      schemaVersion: 1,
      sourceCommit: "a".repeat(40),
      sourcePath: "docs/enterprise-hardening-ledger.md",
      sourceSha256: createHash("sha256").update(source).digest("hex")
    };

    expect(inspectMigrationManifestEvidence({
      currentEntries: sourceEntries,
      manifest,
      source,
      sourceAvailable: true
    }).valid).toBe(true);
    expect(inspectMigrationManifestEvidence({
      currentEntries: sourceEntries.slice(0, 2),
      manifest,
      source,
      sourceAvailable: true
    }).failures).toContain("migration_current_entries_missing:1");
    expect(inspectMigrationManifestEvidence({
      currentEntries: [sourceEntries[1], sourceEntries[0], sourceEntries[2]],
      manifest,
      source,
      sourceAvailable: true
    }).failures).toContain("migration_current_entry_order_mismatch:2026-07-11");
  });

  it("rejects a malformed migration source locator and digest list", () => {
    const evidence = inspectMigrationManifestEvidence({
      currentEntries: [],
      manifest: {
        dailyFileCount: 0,
        entryCount: 0,
        entryDigests: ["not-a-digest"],
        entrySetSha256: "invalid",
        migrationDate: "2026-02-30",
        schemaVersion: 2,
        sourceCommit: "--not-a-commit",
        sourcePath: "../outside.md",
        sourceSha256: "invalid"
      },
      source: "",
      sourceAvailable: false
    });

    expect(evidence.valid).toBe(false);
    expect(evidence.failures).toContain("migration_manifest_source_commit_invalid");
    expect(evidence.failures).toContain("migration_manifest_source_path_invalid");
    expect(evidence.failures).toContain("migration_manifest_entry_digests_invalid");
    expect(evidence.failures).toContain("migration_manifest_source_unavailable");
    expect(evidence.failures).toContain("migration_manifest_date_invalid");
    expect(evidence.failures).toContain("migration_manifest_provenance_date_mismatch");

    const unrelatedDateEvidence = inspectMigrationManifestEvidence({
      currentEntries: [],
      manifest: {
        dailyFileCount: 1,
        entryCount: 1,
        entryDigests: ["a".repeat(64)],
        entrySetSha256: "a".repeat(64),
        migrationDate: "1999-01-01",
        schemaVersion: 1,
        sourceCommit: "a".repeat(40),
        sourcePath: "docs/enterprise-hardening-ledger.md",
        sourceSha256: "a".repeat(64)
      },
      source: "",
      sourceAvailable: false
    });
    expect(unrelatedDateEvidence.failures).not.toContain("migration_manifest_date_invalid");
    expect(unrelatedDateEvidence.failures)
      .toContain("migration_manifest_provenance_date_mismatch");
  });

  it("requires both daily metadata markers before synchronization", () => {
    const valid = daily("2026-07-11", [newestEntry]).source
      .replace("- Entry count: 1", "- Entry count: 99")
      .replace("- Commit reference count: 1", "- Commit reference count: 99");
    expect(synchronizeDailyMetadata(valid).source).toContain("- Entry count: 1");
    expect(synchronizeDailyMetadata(valid).source).toContain("- Commit reference count: 1");

    expect(() => synchronizeDailyMetadata(
      valid.replace("- Entry count: 99\n", "")
    )).toThrow(/entry=0\/0, commit=1\/1/);
    expect(() => synchronizeDailyMetadata(
      valid.replace("- Commit reference count: 99\n", "")
    )).toThrow(/entry=1\/1, commit=0\/0/);
    expect(() => synchronizeDailyMetadata(
      `${valid}-  Entry count : 999\n`
    )).toThrow(/entry=2\/1/);
    expect(() => synchronizeDailyMetadata(
      `${valid}* Entry count: 999\n+ Commit reference count: 999\n`
    )).toThrow(/entry=2\/1, commit=2\/1/);
  });

  it("surfaces daily change-log traversal failures", async () => {
    const missingDirectory = path.join(
      process.cwd(),
      "work",
      "nonexistent-enterprise-change-log-directory"
    );
    await expect(collectDailyFiles(missingDirectory)).rejects.toThrow();
  });
});
