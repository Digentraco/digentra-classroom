import { promises as fs } from "fs";
import { randomUUID } from "crypto";

export function stateBackupPath(stateFilePath: string): string {
  return `${stateFilePath}.bak`;
}

export async function createStateFileBackup(stateFilePath: string): Promise<void> {
  const backupPath = stateBackupPath(stateFilePath);
  const tmpBackupPath = `${backupPath}.${process.pid}.${randomUUID()}.tmp`;

  try {
    await fs.copyFile(stateFilePath, tmpBackupPath);
    await fs.rename(tmpBackupPath, backupPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }

    await fs.rm(tmpBackupPath, { force: true });
  }
}

export async function readStateFileBackup(
  stateFilePath: string
): Promise<string | undefined> {
  try {
    return await fs.readFile(stateBackupPath(stateFilePath), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}
