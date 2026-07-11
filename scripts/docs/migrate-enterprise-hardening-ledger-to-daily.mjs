import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  datedEntrySetDigest,
  parseDatedDocumentationEntries
} from "../verify/enterprise-documentation-architecture-contract.mjs";

const rootDir = process.cwd();
const ledgerPath = path.join(rootDir, "docs", "enterprise-hardening-ledger.md");
const changeLogRoot = path.join(rootDir, "docs", "enterprise-change-log");
const datedEntryPattern = /^- (\d{4}-\d{2}-\d{2}):/;

function exactDatedEntryDigest(entry) {
  return createHash("sha256")
    .update(`${entry.date}\n${entry.text.replace(/[ \t]+$/gm, "").trim()}`)
    .digest("hex");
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

function stripDatedEntries(source) {
  const output = [];
  let skipping = false;
  for (const line of source.split("\n")) {
    if (datedEntryPattern.test(line)) {
      skipping = true;
      continue;
    }
    if (skipping && /^## /.test(line)) {
      skipping = false;
    }
    if (!skipping) output.push(line);
  }
  return output
    .join("\n")
    .replace("Updated: 2026-07-10", "Updated: 2026-07-11")
    .replace(
      "## Latest Material Update\n\n## OWASP Coverage Baseline",
      `## Latest Material Update

The detailed append-only record is stored by date. Start with the
[daily change log index](enterprise-change-log/README.md) and open only the
date relevant to the current commit or control.

## Daily Change Log Index

- Canonical index: [Enterprise Change Log](enterprise-change-log/README.md)
- Latest daily record: [2026-07-11](enterprise-change-log/2026/07/2026-07-11.md)
- Documentation contract:
  [Enterprise Documentation Architecture](enterprise-documentation-architecture.md)

New material history belongs in the matching daily file. This ledger retains
only current rules, blockers, status semantics, and operational tracking.

## OWASP Coverage Baseline`
    )
    .replace(/\n## Work Log\n\s*$/, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd() + "\n";
}

const ledger = await fs.readFile(ledgerPath, "utf8");
const entries = parseDatedDocumentationEntries(ledger);
if (!entries.length) {
  throw new Error("No dated ledger entries found; migration is already applied or source is invalid.");
}

const entriesByDate = new Map();
for (const entry of entries) {
  const dateEntries = entriesByDate.get(entry.date) ?? [];
  dateEntries.push(entry.text);
  entriesByDate.set(entry.date, dateEntries);
}

const indexRows = [];
for (const date of [...entriesByDate.keys()].sort().reverse()) {
  const dateEntries = entriesByDate.get(date);
  const year = date.slice(0, 4);
  const month = date.slice(5, 7);
  const directory = path.join(changeLogRoot, year, month);
  const filePath = path.join(directory, `${date}.md`);
  const entrySource = dateEntries.join("\n\n");
  const commits = commitReferences(entrySource);
  const dailySource = `# Enterprise Change Log - ${date}

- Entry count: ${dateEntries.length}
- Commit reference count: ${commits.length}
- Migrated from: \`docs/enterprise-hardening-ledger.md\` on 2026-07-11

## Entries

${entrySource}
`;
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(filePath, dailySource);
  indexRows.push(
    `| [${date}](${year}/${month}/${date}.md) | ${dateEntries.length} | ${commits.length} |`
  );
}

const indexSource = `# Enterprise Change Log

This is the newest-first index for append-only material engineering and
operations history. Read the canonical current state first in
[enterprise-hardening-ledger.md](../enterprise-hardening-ledger.md), then open
only the date relevant to the current task.

| Date | Entries | Commits |
| --- | ---: | ---: |
${indexRows.join("\n")}
`;

await fs.mkdir(changeLogRoot, { recursive: true });
await fs.writeFile(path.join(changeLogRoot, "README.md"), indexSource);
await fs.writeFile(ledgerPath, stripDatedEntries(ledger));
const sourceCommit = spawnSync("git", ["rev-parse", "HEAD"], {
  cwd: rootDir,
  encoding: "utf8"
}).stdout.trim();
await fs.writeFile(
  path.join(changeLogRoot, "migration-manifest.json"),
  `${JSON.stringify({
    dailyFileCount: entriesByDate.size,
    entryCount: entries.length,
    entryDigests: entries.map(exactDatedEntryDigest).sort(),
    entrySetSha256: datedEntrySetDigest(entries),
    migrationDate: "2026-07-11",
    schemaVersion: 1,
    sourceCommit,
    sourcePath: "docs/enterprise-hardening-ledger.md",
    sourceSha256: createHash("sha256").update(ledger).digest("hex")
  }, null, 2)}\n`
);

console.log(JSON.stringify({
  dailyFiles: entriesByDate.size,
  entries: entries.length,
  ledgerPath: path.relative(rootDir, ledgerPath)
}, null, 2));
