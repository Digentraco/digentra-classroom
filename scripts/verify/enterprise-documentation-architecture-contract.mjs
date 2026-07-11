import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

const rootDir = process.cwd();
const productCharterPath = path.join(rootDir, "Digentra Classroom.md");
const competitiveBenchmarkPath = path.join(
  rootDir,
  "docs",
  "product",
  "competitive-capability-benchmark-2026-07-11.md"
);
const ledgerPath = path.join(rootDir, "docs", "enterprise-hardening-ledger.md");
const architecturePath = path.join(rootDir, "docs", "enterprise-documentation-architecture.md");
const agentsPath = path.join(rootDir, "AGENTS.md");
const changeLogRoot = path.join(rootDir, "docs", "enterprise-change-log");
const indexPath = path.join(changeLogRoot, "README.md");
const migrationManifestPath = path.join(changeLogRoot, "migration-manifest.json");
const packagePath = path.join(rootDir, "package.json");
const reportPath = path.join(
  rootDir,
  "work",
  "enterprise-documentation-architecture-report.json"
);
const behaviorTestPath = "server/enterprise/enterpriseDocumentationArchitecture.test.ts";
const datedEntryPattern = /^- (\d{4}-\d{2}-\d{2}):/;
const dailyPathPattern =
  /^docs\/enterprise-change-log\/(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.md$/;
const architectureTokens = [
  "## Document Classes",
  "## Daily Entry Contract",
  "## Team Resume Path",
  "## Migration Boundary"
];
const agentsRequiredTokens = [
  "## Current Working Protocol",
  "docs/enterprise-change-log/README.md",
  "verify:enterprise-documentation-architecture",
  "cloudflare/api-worker/workerConfig.ts",
  "extra-high",
  "complete runtime",
  "acceptance matrix",
  "invalid fixtures",
  "Independent review is not a routine per-slice gate",
  "docs:sync-enterprise-change-log",
  "explicit user request"
];
const agentsForbiddenTokens = [
  "feature-flags.ts",
  "currently 49400",
  "33 typed-route",
  "250+ enterprise"
];
const agentsMeaningPatterns = [
  {
    code: "current_evidence_over_cached_counts",
    pattern: /Start from current evidence:[\s\S]{0,300}Never trust a cached[\s\S]{0,120}line\/test\/route count/
  },
  {
    code: "acceptance_matrix_before_edit",
    pattern: /Before editing a slice,[\s\S]{0,180}complete runtime[\s\S]{0,180}acceptance matrix/
  },
  {
    code: "acceptance_matrix_closed_before_commit",
    pattern: /Close every item in that acceptance matrix[\s\S]{0,240}before commit\./
  },
  {
    code: "independent_review_user_requested",
    pattern: /Independent review is not a routine per-slice gate[\s\S]{0,180}user explicitly requests it\./
  },
  {
    code: "remote_action_requires_explicit_request",
    pattern: /Push, deploy, publish, mutate credentials, or change remote resources only[\s\S]{0,120}after an explicit user request\./
  },
  {
    code: "active_worker_plan_path",
    pattern: /docs\/enterprise-worker-monolith-split-plan\.md/
  }
];
const agentsForbiddenPatterns = [
  {
    code: "acceptance_after_implementation",
    pattern: /(?:acceptance (?:matrix|design)|acceptance criteria)[^.\n]{0,80}after[^.\n]{0,50}(?:implementation|coding)|(?:implement|code|coding)[^.\n]{0,80}before[^.\n]{0,60}(?:acceptance (?:matrix|design)|acceptance criteria)/i
  },
  {
    code: "commit_before_acceptance_closure",
    pattern: /commit[^.\n]{0,80}(?:before|while)[^.\n]{0,60}(?:acceptance|matrix)[^.\n]{0,60}(?:closed|complete|pending)|(?:acceptance|matrix)[^.\n]{0,60}(?:pending|open)[^.\n]{0,60}commit/i
  },
  {
    code: "automatic_remote_action",
    pattern: /(?:push|deploy|publish)(?:ing)?[^.\n]{0,80}(?:automatically|by default|without (?:an )?explicit)/i
  },
  {
    code: "cached_worker_line_budget",
    pattern: /apiWorkerMaxLines[^\n]{0,80}\b\d{3,}\b/
  },
  {
    code: "generic_cached_measurement",
    pattern: /\b(?:cached|fixed)\b[^\n]{0,50}(?:line|test|route|ratchet|budget)[^\n]{0,50}\b\d{3,}\b|\b(?:current|numeric|fixed|cached)\b[^.\n]{0,60}(?:worker )?(?:line )?(?:budget|ratchet)[^.\n]{0,60}(?:trust|authoritative)/i
  }
];
const productCharterRequiredTokens = [
  "# Digentra Classroom Enterprise Product and Operating Charter",
  "## Education Operating System Model",
  "## Enterprise Architecture",
  "## Non-Negotiable Platform Contracts",
  "## Product Delivery Phases",
  "## Current Readiness Boundary",
  "## Definition of Enterprise Launch-Ready",
  "Managed PostgreSQL",
  "Clerk",
  "Cloudflare",
  "docs/enterprise-change-log/README.md",
  "docs/product/competitive-capability-benchmark-2026-07-11.md"
];
const productCharterForbiddenTokens = [
  "Build an MVP",
  "MVP should focus",
  "## 2. MVP Goal",
  "## 4. Core MVP Features",
  "The first MVP does not need full enterprise features",
  "temporary product name",
  "Use local storage first. Backend persistence can come later."
];
const productCharterMaxLines = 700;
const productCharterMeaningPatterns = [
  {
    code: "education_os_not_tool_catalog",
    pattern: /AI-native education operating system, not a catalog of[\s\S]{0,80}generators/
  },
  {
    code: "teacher_final_assessment_authority",
    pattern: /AI may recommend feedback, a score, or a next action; it does not silently issue[\s\S]{0,100}the final grade/
  },
  {
    code: "student_signal_requires_human_judgment",
    pattern: /does not diagnose a student or make an automated[\s\S]{0,80}disciplinary decision/
  },
  {
    code: "tenant_and_object_isolation",
    pattern: /Every enterprise database operation runs with server-established tenant[\s\S]{0,500}protected objects require/
  },
  {
    code: "local_live_launch_distinction",
    pattern: /\*\*Locally verified\*\*[\s\S]*\*\*Live evidence pending\*\*[\s\S]*\*\*Launch closed\*\*/
  },
  {
    code: "no_implicit_production_claim",
    pattern: /not a claim that every production dependency is already live/
  }
];
const productCharterForbiddenPatterns = [
  {
    code: "automated_final_grade",
    pattern: /(?:AI|system|platform) (?:may|can|will) (?:silently )?(?:issue|assign|determine)[^.\n]{0,60}(?:final )?grades?/i
  },
  {
    code: "automated_student_judgment",
    pattern: /(?:AI|system|platform) (?:may|can|will) (?:diagnose (?:a )?students?|make an automated disciplinary decision)/i
  },
  {
    code: "cross_tenant_access_allowed",
    pattern: /(?:allow|permit|enable)[^.\n]{0,60}cross-tenant (?:access|reads?|writes?)|cross-tenant (?:access|reads?|writes?)[^.\n]{0,40}(?:is|are) permitted/i
  },
  {
    code: "local_equals_production",
    pattern: /local(?:ly)? (?:tests?|verification|success)[^.\n]{0,60}(?:proves?|means?|equals?)[^.\n]{0,40}(?:launch|production)/i
  }
];
const competitiveBenchmarkRequiredTokens = [
  "# Competitive Capability Benchmark - 2026-07-11",
  "Status: Internal product-planning snapshot",
  "External verification in this change: Not performed",
  "MagicSchool",
  "SchoolAI",
  "Brisk Teaching",
  "Curipod",
  "## Claims and Refresh Rule"
];
const competitiveBenchmarkMaxLines = 400;

function normalizedEntryDigest(entry) {
  return createHash("sha256")
    .update(
      entry.text
        .replace(datedEntryPattern, "- DATE:")
        .replace(/[ \t]+$/gm, "")
        .trim()
    )
    .digest("hex");
}

function exactDatedEntryDigest(entry) {
  return createHash("sha256")
    .update(`${entry.date}\n${entry.text.replace(/[ \t]+$/gm, "").trim()}`)
    .digest("hex");
}

export function datedEntrySetDigest(entries) {
  return createHash("sha256")
    .update(entries.map(exactDatedEntryDigest).sort().join("\n"))
    .digest("hex");
}

function isSha256(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function isCanonicalCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseDatedDocumentationEntries(source) {
  const lines = source.split("\n");
  const entries = [];
  let current;

  function flush() {
    if (!current) return;
    current.text = current.lines.join("\n").trimEnd();
    delete current.lines;
    entries.push(current);
    current = undefined;
  }

  for (const line of lines) {
    const match = line.match(datedEntryPattern);
    if (match) {
      flush();
      current = { date: match[1], lines: [line] };
      continue;
    }
    if (current && /^## /.test(line)) {
      flush();
    }
    if (current) current.lines.push(line);
  }
  flush();
  return entries;
}

export function inspectAppendOnlyDailyEntries(
  baselineSource,
  currentSource,
  mode = "prefix"
) {
  const baselineEntries = parseDatedDocumentationEntries(baselineSource);
  const currentEntries = parseDatedDocumentationEntries(currentSource);
  if (mode === "ordered-subsequence") {
    let currentIndex = 0;
    for (let baselineIndex = 0; baselineIndex < baselineEntries.length; baselineIndex += 1) {
      const baselineDigest = exactDatedEntryDigest(baselineEntries[baselineIndex]);
      while (
        currentIndex < currentEntries.length &&
        exactDatedEntryDigest(currentEntries[currentIndex]) !== baselineDigest
      ) {
        currentIndex += 1;
      }
      if (currentIndex >= currentEntries.length) {
        return {
          baselineEntryCount: baselineEntries.length,
          currentEntryCount: currentEntries.length,
          failure: `daily_append_only_parent_entry_missing_or_reordered:${baselineIndex}`,
          valid: false
        };
      }
      currentIndex += 1;
    }
    return {
      baselineEntryCount: baselineEntries.length,
      currentEntryCount: currentEntries.length,
      valid: true
    };
  }
  if (mode !== "prefix") {
    return {
      baselineEntryCount: baselineEntries.length,
      currentEntryCount: currentEntries.length,
      failure: `daily_append_only_mode_invalid:${mode}`,
      valid: false
    };
  }
  if (currentEntries.length < baselineEntries.length) {
    return {
      baselineEntryCount: baselineEntries.length,
      currentEntryCount: currentEntries.length,
      failure: "daily_append_only_entry_deleted",
      valid: false
    };
  }
  for (let index = 0; index < baselineEntries.length; index += 1) {
    if (exactDatedEntryDigest(baselineEntries[index]) !== exactDatedEntryDigest(currentEntries[index])) {
      return {
        baselineEntryCount: baselineEntries.length,
        currentEntryCount: currentEntries.length,
        failure: `daily_append_only_entry_changed_or_reordered:${index}`,
        valid: false
      };
    }
  }
  return {
    baselineEntryCount: baselineEntries.length,
    currentEntryCount: currentEntries.length,
    valid: true
  };
}

export function inspectMigrationManifestEvidence(input) {
  const failures = [];
  const { manifest } = input;
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return {
      currentEntryCount: input.currentEntries.length,
      failures: ["migration_manifest_not_object"],
      missingMigratedEntries: [],
      sourceEntryCount: 0,
      valid: false
    };
  }

  if (manifest.schemaVersion !== 1) failures.push("migration_manifest_schema_invalid");
  if (!isCanonicalCalendarDate(manifest.migrationDate)) {
    failures.push("migration_manifest_date_invalid");
  }
  if (manifest.migrationDate !== "2026-07-11") {
    failures.push("migration_manifest_provenance_date_mismatch");
  }
  if (!/^[0-9a-f]{40}$/.test(manifest.sourceCommit ?? "")) {
    failures.push("migration_manifest_source_commit_invalid");
  }
  if (manifest.sourcePath !== "docs/enterprise-hardening-ledger.md") {
    failures.push("migration_manifest_source_path_invalid");
  }
  if (!Number.isInteger(manifest.dailyFileCount) || manifest.dailyFileCount < 1) {
    failures.push("migration_manifest_daily_file_count_invalid");
  }
  if (!Number.isInteger(manifest.entryCount) || manifest.entryCount < 1) {
    failures.push("migration_manifest_entry_count_invalid");
  }
  if (!isSha256(manifest.entrySetSha256)) {
    failures.push("migration_manifest_entry_set_digest_invalid");
  }
  if (!isSha256(manifest.sourceSha256)) {
    failures.push("migration_manifest_source_digest_invalid");
  }
  const manifestEntryDigests = Array.isArray(manifest.entryDigests)
    ? manifest.entryDigests
    : [];
  if (
    !Array.isArray(manifest.entryDigests) ||
    manifestEntryDigests.some((digest) => !isSha256(digest))
  ) {
    failures.push("migration_manifest_entry_digests_invalid");
  }
  if (new Set(manifestEntryDigests).size !== manifestEntryDigests.length) {
    failures.push("migration_manifest_entry_digests_duplicate");
  }
  if (!input.sourceAvailable) failures.push("migration_manifest_source_unavailable");

  const sourceEntries = parseDatedDocumentationEntries(input.source);
  const sourceEntryDigests = sourceEntries.map(exactDatedEntryDigest).sort();
  const currentEntryDigests = new Set(input.currentEntries.map(exactDatedEntryDigest));
  const missingMigratedEntries = sourceEntryDigests.filter(
    (digest) => !currentEntryDigests.has(digest)
  );
  const sourceSha256 = createHash("sha256").update(input.source).digest("hex");
  const sourceEntrySetSha256 = datedEntrySetDigest(sourceEntries);
  const sourceDailyFileCount = new Set(sourceEntries.map((entry) => entry.date)).size;
  const sourceOrderedByDate = new Map();
  const currentOrderedByDate = new Map();
  for (const entry of sourceEntries) {
    const digests = sourceOrderedByDate.get(entry.date) ?? [];
    digests.push(exactDatedEntryDigest(entry));
    sourceOrderedByDate.set(entry.date, digests);
  }
  for (const entry of input.currentEntries) {
    const digests = currentOrderedByDate.get(entry.date) ?? [];
    digests.push(exactDatedEntryDigest(entry));
    currentOrderedByDate.set(entry.date, digests);
  }

  if (sourceSha256 !== manifest.sourceSha256) failures.push("migration_source_digest_mismatch");
  if (sourceEntries.length !== manifest.entryCount) {
    failures.push("migration_source_entry_count_mismatch");
  }
  if (sourceDailyFileCount !== manifest.dailyFileCount) {
    failures.push("migration_source_daily_file_count_mismatch");
  }
  if (sourceEntrySetSha256 !== manifest.entrySetSha256) {
    failures.push("migration_source_entry_set_digest_mismatch");
  }
  if (JSON.stringify(sourceEntryDigests) !== JSON.stringify(manifestEntryDigests)) {
    failures.push("migration_source_entry_digest_list_mismatch");
  }
  if (missingMigratedEntries.length) {
    failures.push(`migration_current_entries_missing:${missingMigratedEntries.length}`);
  }
  for (const [date, sourceDigests] of sourceOrderedByDate) {
    const currentDigests = currentOrderedByDate.get(date) ?? [];
    const currentPrefix = currentDigests.slice(0, sourceDigests.length);
    if (JSON.stringify(currentPrefix) !== JSON.stringify(sourceDigests)) {
      failures.push(`migration_current_entry_order_mismatch:${date}`);
    }
  }

  return {
    currentEntryCount: input.currentEntries.length,
    failures,
    manifestEntryCount: manifest.entryCount,
    missingMigratedEntries,
    sourceCommit: manifest.sourceCommit,
    sourceEntryCount: sourceEntries.length,
    sourceEntrySetSha256,
    sourcePath: manifest.sourcePath,
    sourceSha256,
    valid: failures.length === 0
  };
}

function commitReferences(source) {
  const references = [];
  const seen = new Set();
  for (const match of source.matchAll(/`([0-9a-f]{7,40})`/g)) {
    const reference = match[1].slice(0, 7);
    if (seen.has(reference)) continue;
    seen.add(reference);
    references.push(reference);
  }
  return references;
}

function indexRows(source) {
  const rows = [];
  const invalidRows = [];
  const candidatePattern = /^\s*\|?\s*\[\d{4}-\d{2}-\d{2}\]/;
  const rowPattern =
    /^\s*\|?\s*\[(\d{4}-\d{2}-\d{2})\]\(([^)]+)\)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|?\s*$/;
  for (const line of source.split("\n")) {
    if (!candidatePattern.test(line)) continue;
    const match = line.match(rowPattern);
    if (!match) {
      invalidRows.push(line);
      continue;
    }
    rows.push({
      commits: Number.parseInt(match[4], 10),
      count: Number.parseInt(match[3], 10),
      date: match[1],
      link: match[2]
    });
  }
  return { invalidRows, rows };
}

export function inspectEnterpriseDocumentationArchitecture(input) {
  const failures = [];
  for (const token of agentsRequiredTokens) {
    if (!input.agents.includes(token)) failures.push(`agents_token_missing:${token}`);
  }
  for (const token of agentsForbiddenTokens) {
    if (input.agents.includes(token)) failures.push(`agents_forbidden_token:${token}`);
  }
  for (const requirement of agentsMeaningPatterns) {
    if (!requirement.pattern.test(input.agents)) {
      failures.push(`agents_meaning_missing:${requirement.code}`);
    }
  }
  for (const forbidden of agentsForbiddenPatterns) {
    if (forbidden.pattern.test(input.agents)) {
      failures.push(`agents_meaning_forbidden:${forbidden.code}`);
    }
  }
  for (const token of productCharterRequiredTokens) {
    if (!input.productCharter.includes(token)) {
      failures.push(`product_charter_token_missing:${token}`);
    }
  }
  for (const token of productCharterForbiddenTokens) {
    if (input.productCharter.includes(token)) {
      failures.push(`product_charter_forbidden_token:${token}`);
    }
  }
  for (const requirement of productCharterMeaningPatterns) {
    if (!requirement.pattern.test(input.productCharter)) {
      failures.push(`product_charter_meaning_missing:${requirement.code}`);
    }
  }
  for (const forbidden of productCharterForbiddenPatterns) {
    if (forbidden.pattern.test(input.productCharter)) {
      failures.push(`product_charter_meaning_forbidden:${forbidden.code}`);
    }
  }
  const productCharterLineCount = input.productCharter.split("\n").length;
  if (productCharterLineCount > productCharterMaxLines) {
    failures.push(
      `product_charter_line_budget_exceeded:${productCharterLineCount}:${productCharterMaxLines}`
    );
  }
  const productCharterH1Count = input.productCharter
    .split("\n")
    .filter((line) => /^# /.test(line)).length;
  if (productCharterH1Count !== 1) {
    failures.push(`product_charter_h1_count_invalid:${productCharterH1Count}`);
  }
  if (parseDatedDocumentationEntries(input.productCharter).length) {
    failures.push("product_charter_contains_dated_history");
  }
  for (const token of competitiveBenchmarkRequiredTokens) {
    if (!input.competitiveBenchmark.includes(token)) {
      failures.push(`competitive_benchmark_token_missing:${token}`);
    }
  }
  const competitiveBenchmarkLineCount = input.competitiveBenchmark.split("\n").length;
  if (competitiveBenchmarkLineCount > competitiveBenchmarkMaxLines) {
    failures.push(
      `competitive_benchmark_line_budget_exceeded:${competitiveBenchmarkLineCount}:${competitiveBenchmarkMaxLines}`
    );
  }
  const competitiveBenchmarkH1Count = input.competitiveBenchmark
    .split("\n")
    .filter((line) => /^# /.test(line)).length;
  if (competitiveBenchmarkH1Count !== 1) {
    failures.push(`competitive_benchmark_h1_count_invalid:${competitiveBenchmarkH1Count}`);
  }
  const ledgerEntries = parseDatedDocumentationEntries(input.ledger);
  if (ledgerEntries.length) failures.push("canonical_ledger_contains_dated_entries");
  if (!input.ledger.includes("## Daily Change Log Index")) {
    failures.push("canonical_ledger_daily_index_missing");
  }
  if (!input.ledger.includes("enterprise-change-log/README.md")) {
    failures.push("canonical_ledger_change_log_link_missing");
  }
  for (const token of architectureTokens) {
    if (!input.architecture.includes(token)) {
      failures.push(`architecture_token_missing:${token}`);
    }
  }

  const dailyEvidence = [];
  const seenDates = new Set();
  const seenEntryDigests = new Set();
  let duplicateEntry = false;
  let entryCount = 0;

  if (!input.dailyBaseline?.available) {
    failures.push("daily_append_only_baseline_unavailable");
  } else {
    const currentFileByPath = new Map(input.dailyFiles.map((file) => [file.path, file]));
    for (const baselineFile of input.dailyBaseline.files) {
      const currentFile = currentFileByPath.get(baselineFile.path);
      if (!currentFile) {
        failures.push(`daily_append_only_file_deleted:${baselineFile.path}`);
        continue;
      }
      const appendOnly = inspectAppendOnlyDailyEntries(
        baselineFile.source,
        currentFile.source,
        baselineFile.mode
      );
      if (!appendOnly.valid) {
        failures.push(`${appendOnly.failure}:${baselineFile.path}`);
      }
    }
  }

  for (const file of input.dailyFiles) {
    const pathMatch = file.path.match(dailyPathPattern);
    if (!pathMatch) {
      failures.push(`daily_file_path_invalid:${file.path}`);
      continue;
    }
    const [, year, month, date] = pathMatch;
    if (!isCanonicalCalendarDate(date)) {
      failures.push(`daily_file_date_invalid:${date}`);
    }
    if (date.slice(0, 4) !== year || date.slice(5, 7) !== month) {
      failures.push(`daily_file_path_date_mismatch:${date}`);
    }
    if (seenDates.has(date)) failures.push(`duplicate_daily_file_date:${date}`);
    seenDates.add(date);

    const expectedTitle = `# Enterprise Change Log - ${date}`;
    if (file.source.split("\n", 1)[0] !== expectedTitle) {
      failures.push(`daily_file_title_date_mismatch:${date}`);
    }
    const entries = parseDatedDocumentationEntries(file.source);
    entryCount += entries.length;
    for (const entry of entries) {
      if (entry.date !== date) {
        failures.push(`daily_entry_date_mismatch:${date}:${entry.date}`);
      }
      const digest = normalizedEntryDigest(entry);
      if (seenEntryDigests.has(digest)) duplicateEntry = true;
      seenEntryDigests.add(digest);
    }

    const sourceLines = file.source.split("\n");
    const entryCountCandidates = sourceLines.filter((line) =>
      /^\s*[-*+]\s*Entry\s+count\s*:/i.test(line)
    );
    const entryCountMatches = [...file.source.matchAll(/^- Entry count: (\d+)$/gm)];
    if (entryCountCandidates.length !== 1 || entryCountMatches.length !== 1) {
      failures.push(
        `daily_entry_count_marker_cardinality:${date}:${entryCountCandidates.length}:${entryCountMatches.length}`
      );
    }
    const declaredCount = entryCountMatches.length === 1
      ? Number.parseInt(entryCountMatches[0][1], 10)
      : undefined;
    if (declaredCount === undefined) {
      failures.push(`daily_entry_count_missing:${date}`);
    } else if (declaredCount !== entries.length) {
      failures.push(`daily_entry_count_mismatch:${date}:${declaredCount}:${entries.length}`);
    }
    const commits = commitReferences(entries.map((entry) => entry.text).join("\n"));
    const commitCountCandidates = sourceLines.filter((line) =>
      /^\s*[-*+]\s*Commit\s+(?:references?|reference\s+count)\s*:/i.test(line)
    );
    const commitCountMatches = [
      ...file.source.matchAll(/^- Commit reference count: (\d+)$/gm)
    ];
    if (commitCountCandidates.length !== 1 || commitCountMatches.length !== 1) {
      failures.push(
        `daily_commit_count_marker_cardinality:${date}:${commitCountCandidates.length}:${commitCountMatches.length}`
      );
    }
    const declaredCommitCount = commitCountMatches.length === 1
      ? Number.parseInt(commitCountMatches[0][1], 10)
      : undefined;
    if (declaredCommitCount !== commits.length) {
      failures.push(`daily_commit_references_mismatch:${date}`);
    }
    dailyEvidence.push({
      commitCount: commits.length,
      count: entries.length,
      date,
      link: `${year}/${month}/${date}.md`,
      lineCount: file.source.split("\n").length,
      path: file.path
    });
  }
  if (duplicateEntry) failures.push("duplicate_dated_entry");
  if (entryCount < input.minimumEntryCount) {
    failures.push(`migrated_entry_count_below_floor:${entryCount}:${input.minimumEntryCount}`);
  }

  const indexEvidence = indexRows(input.index);
  const rows = indexEvidence.rows;
  if (indexEvidence.invalidRows.length) {
    failures.push(`index_row_format_invalid:${indexEvidence.invalidRows.length}`);
  }
  for (const row of rows) {
    if (!isCanonicalCalendarDate(row.date)) failures.push(`index_date_invalid:${row.date}`);
  }
  if (new Set(rows.map((row) => row.date)).size !== rows.length) {
    failures.push("index_duplicate_date");
  }
  if (rows.length !== dailyEvidence.length) {
    failures.push(`index_row_count_mismatch:${rows.length}:${dailyEvidence.length}`);
  }
  const rowByDate = new Map(rows.map((row) => [row.date, row]));
  for (const daily of dailyEvidence) {
    const row = rowByDate.get(daily.date);
    if (!row) {
      failures.push(`index_missing_date:${daily.date}`);
      continue;
    }
    if (row.link !== daily.link) failures.push(`index_link_mismatch:${daily.date}`);
    if (row.count !== daily.count) failures.push(`index_count_mismatch:${daily.date}`);
    if (row.commits !== daily.commitCount) failures.push(`index_commits_mismatch:${daily.date}`);
  }
  for (const row of rows) {
    if (!seenDates.has(row.date)) failures.push(`index_orphan_date:${row.date}`);
  }
  const rowDates = rows.map((row) => row.date);
  if (JSON.stringify(rowDates) !== JSON.stringify([...rowDates].sort().reverse())) {
    failures.push("index_not_newest_first");
  }

  return {
    dailyFileCount: dailyEvidence.length,
    dailyFiles: dailyEvidence.sort((left, right) => right.date.localeCompare(left.date)),
    entryCount,
    failures,
    competitiveBenchmarkLineCount,
    dailyBaselineFileCount: input.dailyBaseline?.files.length ?? 0,
    dailyBaselineRefs: input.dailyBaseline?.refs ?? [],
    dailyBaselineShallow: input.dailyBaseline?.shallow ?? false,
    productCharterLineCount,
    valid: failures.length === 0
  };
}

async function readDailyFiles(directory) {
  const files = [];
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await readDailyFiles(absolutePath));
    } else if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") {
      files.push({
        path: path.relative(rootDir, absolutePath),
        source: await fs.readFile(absolutePath, "utf8")
      });
    }
  }
  return files;
}

function runGitForDocumentation(args) {
  return spawnSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024
  });
}

export function selectDailyBaselineRefs(input) {
  if (input.shallow) {
    return { failure: "daily_append_only_shallow_history", refs: [], valid: false };
  }
  if (input.dirty) {
    return { refs: [{ mode: "prefix", ref: "HEAD" }], valid: true };
  }
  return {
    refs: input.parents.map((ref, index) => ({
      mode: index === 0 ? "prefix" : "ordered-subsequence",
      ref
    })),
    valid: true
  };
}

export function inspectFullHistoryCheckoutConfiguration(source) {
  const checkouts = [];
  let workflow;
  try {
    workflow = parseYaml(source);
  } catch (error) {
    return {
      checkoutCount: 0,
      checkouts,
      error: error instanceof Error ? error.message : String(error),
      fullHistoryCheckoutCount: 0,
      valid: false
    };
  }

  function visit(value) {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value.steps)) {
      for (const step of value.steps) {
        if (!step || typeof step !== "object") continue;
        const match = typeof step.uses === "string"
          ? step.uses.match(/^actions\/checkout@(.+)$/)
          : undefined;
        if (!match) continue;
        const fetchDepth = step.with?.["fetch-depth"];
        checkouts.push({
          fullHistory: fetchDepth === 0 || fetchDepth === "0",
          version: match[1]
        });
      }
    }
    for (const nested of Object.values(value)) visit(nested);
  }
  visit(workflow);
  return {
    checkoutCount: checkouts.length,
    checkouts,
    fullHistoryCheckoutCount: checkouts.filter((checkout) => checkout.fullHistory).length,
    valid: checkouts.length > 0 && checkouts.every((checkout) => checkout.fullHistory)
  };
}

async function readDailyBaseline() {
  const shallow = runGitForDocumentation(["rev-parse", "--is-shallow-repository"]);
  if (shallow.status !== 0) {
    return { available: false, files: [], refs: [], shallow: true };
  }
  const status = runGitForDocumentation([
    "status",
    "--porcelain",
    "--",
    "docs/enterprise-change-log"
  ]);
  if (status.status !== 0) {
    return { available: false, files: [], refs: [], shallow: false };
  }

  let parents = [];
  if (!status.stdout.trim()) {
    const parentResult = runGitForDocumentation([
      "rev-list",
      "--parents",
      "-n",
      "1",
      "HEAD"
    ]);
    if (parentResult.status !== 0) {
      return { available: false, files: [], refs: [], shallow: false };
    }
    parents = parentResult.stdout.trim().split(/\s+/).slice(1);
  }
  const selection = selectDailyBaselineRefs({
    dirty: Boolean(status.stdout.trim()),
    parents,
    shallow: shallow.stdout.trim() === "true"
  });
  if (!selection.valid) {
    return {
      available: false,
      failure: selection.failure,
      files: [],
      refs: [],
      shallow: true
    };
  }
  const refs = selection.refs;

  const files = [];
  for (const baselineRef of refs) {
    const refCheck = runGitForDocumentation([
      "rev-parse",
      "--verify",
      `${baselineRef.ref}^{commit}`
    ]);
    if (refCheck.status !== 0) {
      return { available: false, files: [], refs, shallow: false };
    }
    const tree = runGitForDocumentation([
      "ls-tree",
      "-r",
      "--name-only",
      baselineRef.ref,
      "--",
      "docs/enterprise-change-log"
    ]);
    if (tree.status !== 0) {
      return { available: false, files: [], refs, shallow: false };
    }
    const paths = tree.stdout
      .split("\n")
      .map((filePath) => filePath.trim())
      .filter((filePath) => dailyPathPattern.test(filePath));
    for (const filePath of paths) {
      const source = runGitForDocumentation(["show", `${baselineRef.ref}:${filePath}`]);
      if (source.status !== 0) {
        return { available: false, files: [], refs, shallow: false };
      }
      files.push({
        mode: baselineRef.mode,
        path: filePath,
        ref: baselineRef.ref,
        source: source.stdout
      });
    }
  }
  return { available: true, files, refs, shallow: false };
}

function runBehaviorTests() {
  return spawnSync(
    "npm",
    ["exec", "--", "vitest", "run", behaviorTestPath, "--reporter=dot"],
    { cwd: rootDir, encoding: "utf8", timeout: 120_000 }
  );
}

async function main() {
  const [agents, productCharter, competitiveBenchmark, ledger, architecture, index, migrationManifestSource, packageSource, dailyFiles, dailyBaseline] = await Promise.all([
    fs.readFile(agentsPath, "utf8").catch(() => ""),
    fs.readFile(productCharterPath, "utf8").catch(() => ""),
    fs.readFile(competitiveBenchmarkPath, "utf8").catch(() => ""),
    fs.readFile(ledgerPath, "utf8").catch(() => ""),
    fs.readFile(architecturePath, "utf8").catch(() => ""),
    fs.readFile(indexPath, "utf8").catch(() => ""),
    fs.readFile(migrationManifestPath, "utf8").catch(() => ""),
    fs.readFile(packagePath, "utf8").catch(() => "{}"),
    readDailyFiles(changeLogRoot),
    readDailyBaseline()
  ]);
  const evidence = inspectEnterpriseDocumentationArchitecture({
    agents,
    architecture,
    competitiveBenchmark,
    dailyBaseline,
    dailyFiles,
    index,
    ledger,
    minimumEntryCount: 1124,
    productCharter
  });
  const packageJson = JSON.parse(packageSource);
  let migrationEvidence = { valid: false };
  try {
    const manifest = JSON.parse(migrationManifestSource);
    const sourceLocatorValid =
      /^[0-9a-f]{40}$/.test(manifest?.sourceCommit ?? "") &&
      manifest?.sourcePath === "docs/enterprise-hardening-ledger.md";
    const sourceResult = sourceLocatorValid
      ? spawnSync(
        "git",
        ["show", `${manifest.sourceCommit}:${manifest.sourcePath}`],
        { cwd: rootDir, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
      )
      : { status: 1, stdout: "" };
    const source = sourceResult.status === 0 ? sourceResult.stdout : "";
    const currentEntries = dailyFiles.flatMap((file) =>
      parseDatedDocumentationEntries(file.source)
    );
    migrationEvidence = inspectMigrationManifestEvidence({
      currentEntries,
      manifest,
      source,
      sourceAvailable: sourceResult.status === 0
    });
  } catch (error) {
    migrationEvidence = {
      error: error instanceof Error ? error.message : String(error),
      valid: false
    };
  }
  const scriptValid =
    packageJson.scripts?.["verify:enterprise-documentation-architecture"] ===
    "node scripts/verify/enterprise-documentation-architecture-contract.mjs";
  const syncScriptValid =
    packageJson.scripts?.["docs:sync-enterprise-change-log"] ===
    "node scripts/docs/sync-enterprise-change-log-index.mjs";
  const behavior = runBehaviorTests();
  const behaviorValid = behavior.status === 0 && !behavior.error && !behavior.signal;
  const report = {
    ok:
      evidence.valid &&
      migrationEvidence.valid &&
      scriptValid &&
      syncScriptValid &&
      behaviorValid,
    reportPath,
    summary: {
      dailyFiles: evidence.dailyFileCount,
      entries: evidence.entryCount,
      failed:
        evidence.failures.length +
        (scriptValid ? 0 : 1) +
        (syncScriptValid ? 0 : 1) +
        (migrationEvidence.valid ? 0 : 1) +
        (behaviorValid ? 0 : 1)
    },
    validation: {
      ...evidence,
      migrationEvidence,
      behaviorTest: {
        exitCode: behavior.status,
        path: behaviorTestPath,
        stderrTail: behavior.stderr?.slice(-4000),
        stdoutTail: behavior.stdout?.slice(-4000),
        valid: behaviorValid
      },
      packageScriptValid: scriptValid,
      syncScriptValid
    }
  };
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
