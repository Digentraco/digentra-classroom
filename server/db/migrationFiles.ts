import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";

const UP_MARKER = "-- migrate:up";
const DOWN_MARKER = "-- migrate:down";
const NO_TRANSACTION_MARKER = "-- migrate:no-transaction";

export interface MigrationFile {
  checksum: string;
  downSql?: string;
  name: string;
  noTransaction: boolean;
  path: string;
  upSql: string;
}

export const defaultMigrationDir = path.resolve(process.cwd(), "server/db/migrations");

export function migrationChecksum(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

export function parseMigrationFile(filePath: string, content: string): MigrationFile {
  const upMarkerIndex = content.indexOf(UP_MARKER);

  if (upMarkerIndex === -1) {
    throw new Error(`${path.basename(filePath)} is missing ${UP_MARKER}.`);
  }

  const downMarkerIndex = content.indexOf(DOWN_MARKER);
  const upStart = upMarkerIndex + UP_MARKER.length;
  const upEnd = downMarkerIndex === -1 ? content.length : downMarkerIndex;
  const upSql = content.slice(upStart, upEnd).trim();
  const downSql =
    downMarkerIndex === -1
      ? undefined
      : content.slice(downMarkerIndex + DOWN_MARKER.length).trim() || undefined;

  if (!upSql) {
    throw new Error(`${path.basename(filePath)} has an empty up migration.`);
  }

  return {
    checksum: migrationChecksum(content),
    downSql,
    name: path.basename(filePath),
    noTransaction: content.includes(NO_TRANSACTION_MARKER),
    path: filePath,
    upSql
  };
}

export async function loadMigrationFiles(
  migrationDir = defaultMigrationDir
): Promise<MigrationFile[]> {
  const entries = await fs.readdir(migrationDir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => path.join(migrationDir, entry.name))
    .sort((left, right) => path.basename(left).localeCompare(path.basename(right)));

  return Promise.all(
    files.map(async (filePath) => parseMigrationFile(filePath, await fs.readFile(filePath, "utf8")))
  );
}
