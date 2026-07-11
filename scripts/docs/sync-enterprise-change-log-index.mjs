import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  isCanonicalCalendarDate,
  parseDatedDocumentationEntries
} from "../verify/enterprise-documentation-architecture-contract.mjs";

const rootDir = process.cwd();
const changeLogRoot = path.join(rootDir, "docs", "enterprise-change-log");
const dailyPathPattern = /^(\d{4})-(\d{2})-(\d{2})\.md$/;
const entryCountPattern = /^- Entry count: \d+$/gm;
const commitCountPattern = /^- Commit (?:references:.*|reference count: \d+)$/gm;

function commitReferences(source) {
  return [...new Set([...source.matchAll(/`([0-9a-f]{7,40})`/g)]
    .map((match) => match[1].slice(0, 7)))];
}

export function synchronizeDailyMetadata(source, label = "daily change log") {
  const entryMarkers = source.match(entryCountPattern) ?? [];
  const commitMarkers = source.match(commitCountPattern) ?? [];
  const sourceLines = source.split("\n");
  const entryCandidates = sourceLines.filter((line) =>
    /^\s*[-*+]\s*Entry\s+count\s*:/i.test(line)
  );
  const commitCandidates = sourceLines.filter((line) =>
    /^\s*[-*+]\s*Commit\s+(?:references?|reference\s+count)\s*:/i.test(line)
  );
  if (
    entryMarkers.length !== 1 ||
    commitMarkers.length !== 1 ||
    entryCandidates.length !== 1 ||
    commitCandidates.length !== 1
  ) {
    throw new Error(
      `Daily metadata markers must appear exactly once: ${label} ` +
      `(entry=${entryCandidates.length}/${entryMarkers.length}, ` +
      `commit=${commitCandidates.length}/${commitMarkers.length})`
    );
  }
  const entries = parseDatedDocumentationEntries(source);
  const commits = commitReferences(entries.map((entry) => entry.text).join("\n"));
  return {
    commits: commits.length,
    count: entries.length,
    source: source
      .replace(/^- Entry count: \d+$/m, `- Entry count: ${entries.length}`)
      .replace(
        /^- Commit (?:references:.*|reference count: \d+)$/m,
        `- Commit reference count: ${commits.length}`
      )
  };
}

export async function collectDailyFiles(directory) {
  const files = [];
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectDailyFiles(absolutePath));
    } else if (entry.isFile() && dailyPathPattern.test(entry.name)) {
      files.push(absolutePath);
    }
  }
  return files;
}

async function main() {
  const rows = [];
  const pendingWrites = [];
  for (const filePath of await collectDailyFiles(changeLogRoot)) {
    const fileName = path.basename(filePath);
    const match = fileName.match(dailyPathPattern);
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    const relativePath = path.relative(rootDir, filePath);
    if (!isCanonicalCalendarDate(date)) {
      throw new Error(`Daily file has an invalid calendar date: ${relativePath}`);
    }
    const source = await fs.readFile(filePath, "utf8");
    const synchronized = synchronizeDailyMetadata(source, relativePath);
    pendingWrites.push({ filePath, source: synchronized.source });
    rows.push({
      commits: synchronized.commits,
      count: synchronized.count,
      date,
      link: `${match[1]}/${match[2]}/${date}.md`
    });
  }

  rows.sort((left, right) => right.date.localeCompare(left.date));
  const indexSource = `# Enterprise Change Log

This is the newest-first index for append-only material engineering and
operations history. Read the canonical current state first in
[enterprise-hardening-ledger.md](../enterprise-hardening-ledger.md), then open
only the date relevant to the current task.

| Date | Entries | Commits |
| --- | ---: | ---: |
${rows.map((row) =>
    `| [${row.date}](${row.link}) | ${row.count} | ${row.commits} |`
  ).join("\n")}
`;
  for (const pending of pendingWrites) {
    await fs.writeFile(pending.filePath, pending.source);
  }
  await fs.writeFile(path.join(changeLogRoot, "README.md"), indexSource);
  console.log(JSON.stringify({
    dailyFiles: rows.length,
    entries: rows.reduce((sum, row) => sum + row.count, 0)
  }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
