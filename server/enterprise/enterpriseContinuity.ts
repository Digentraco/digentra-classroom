import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseContinuityBackupRun,
  EnterpriseContinuitySummary,
  EnterpriseRestoreDrill,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

const RESTORE_DRILL_STALE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_BACKUP_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export function normalizeEnterpriseContinuityBackups(
  backups: EnterpriseContinuityBackupRun[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseContinuityBackupRun[] {
  return (backups ?? enterpriseSnapshot.continuityBackups ?? []).map((backup) => ({
    ...backup,
    tenantId: backup.tenantId ?? tenantId,
    status: backup.status ?? "completed",
    storageRegion: backup.storageRegion || "us-east-1",
    encrypted: backup.encrypted ?? true,
    retentionUntil:
      backup.retentionUntil ||
      new Date(Date.now() + DEFAULT_BACKUP_RETENTION_MS).toISOString(),
    rpoMinutes:
      typeof backup.rpoMinutes === "number" && Number.isFinite(backup.rpoMinutes)
        ? Math.max(0, Math.round(backup.rpoMinutes))
        : 60,
    recordCount:
      typeof backup.recordCount === "number" && Number.isFinite(backup.recordCount)
        ? Math.max(0, Math.round(backup.recordCount))
        : 0,
    evidence: backup.evidence ?? [],
    startedAt: backup.startedAt || new Date().toISOString()
  }));
}

export function normalizeEnterpriseRestoreDrills(
  restoreDrills: EnterpriseRestoreDrill[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseRestoreDrill[] {
  return (restoreDrills ?? enterpriseSnapshot.restoreDrills ?? []).map((drill) => {
    const status = drill.status ?? "scheduled";

    return {
      ...drill,
      tenantId: drill.tenantId ?? tenantId,
      status,
      recoveredRecords:
        typeof drill.recoveredRecords === "number" && Number.isFinite(drill.recoveredRecords)
          ? Math.max(0, Math.round(drill.recoveredRecords))
          : 0,
      evidence: drill.evidence ?? [],
      validationSummary: drill.validationSummary || "Restore drill validation is pending.",
      action:
        drill.action ??
        (status === "failed"
          ? "Open an incident and rerun restore validation after remediation."
          : status === "scheduled" || status === "needs_review"
            ? "Complete restore drill validation and attach evidence."
            : undefined)
    };
  });
}

export function buildEnterpriseContinuitySummary(snapshot: EnterpriseSnapshot): EnterpriseContinuitySummary {
  const backups = normalizeEnterpriseContinuityBackups(
    snapshot.continuityBackups,
    snapshot.tenant.id
  ).sort((first, second) => {
    const secondTime = new Date(second.completedAt ?? second.startedAt).getTime();
    const firstTime = new Date(first.completedAt ?? first.startedAt).getTime();
    return secondTime - firstTime;
  });
  const restoreDrills = normalizeEnterpriseRestoreDrills(
    snapshot.restoreDrills,
    snapshot.tenant.id
  ).sort((first, second) => {
    const secondTime = new Date(second.testedAt ?? second.scheduledAt ?? "").getTime();
    const firstTime = new Date(first.testedAt ?? first.scheduledAt ?? "").getTime();
    return (Number.isFinite(secondTime) ? secondTime : 0) - (Number.isFinite(firstTime) ? firstTime : 0);
  });
  const completedBackups = backups.filter((backup) => backup.status === "completed");
  const failedBackups = backups.filter((backup) => backup.status === "failed");
  const encryptedBackups = backups.filter((backup) => backup.encrypted);
  const retainedBackups = backups.filter((backup) => {
    const retentionTime = new Date(backup.retentionUntil).getTime();
    return Number.isFinite(retentionTime) && retentionTime > Date.now();
  });
  const latestBackup = completedBackups[0];
  const latestRestoreDrill = restoreDrills[0];
  const latestPassedRestoreDrill = restoreDrills.find((drill) => drill.status === "passed");
  const latestRestoreDrillTime = new Date(
    latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt ?? ""
  ).getTime();
  const restoreDrillStale =
    !Number.isFinite(latestRestoreDrillTime) ||
    Date.now() - latestRestoreDrillTime > RESTORE_DRILL_STALE_WINDOW_MS;
  const status: EnterpriseContinuitySummary["status"] =
    !latestBackup || failedBackups.length > 0 || latestRestoreDrill?.status === "failed"
      ? "blocked"
      : restoreDrillStale || !latestPassedRestoreDrill
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    backupRuns: backups.length,
    completedBackups: completedBackups.length,
    failedBackups: failedBackups.length,
    encryptedBackups: encryptedBackups.length,
    retainedBackups: retainedBackups.length,
    latestBackupAt: latestBackup?.completedAt ?? latestBackup?.startedAt,
    latestRestoreDrillAt: latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt,
    latestRestoreDrillStatus: latestRestoreDrill?.status,
    rpoMinutes: latestBackup?.rpoMinutes,
    rtoMinutes: latestPassedRestoreDrill?.rtoMinutes,
    backups,
    restoreDrills,
    recommendedActions: [
      ...(!latestBackup ? ["Schedule and complete a tenant-state backup run."] : []),
      ...(failedBackups.length ? ["Resolve failed backup runs and document remediation."] : []),
      ...(restoreDrillStale || !latestPassedRestoreDrill
        ? ["Run a restore drill and attach validation evidence before launch expansion."]
        : []),
      ...(encryptedBackups.length < backups.length
        ? ["Encrypt every retained backup before enterprise launch."]
        : [])
    ].slice(0, 6)
  };
}
