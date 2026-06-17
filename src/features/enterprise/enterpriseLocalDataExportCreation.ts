import type {
  AuditLogEntry,
  CreateDataExportRequestInput,
  DataExportRequest,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalDataExportCreationInput {
  input: CreateDataExportRequestInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  exportId?: string;
  downloadId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalDataExportCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  dataExport: DataExportRequest;
}

function localDataExportRecordCount(
  snapshot: EnterpriseSnapshot,
  input: CreateDataExportRequestInput
): number {
  return input.scope === "students"
    ? snapshot.students.length
    : snapshot.assignments.length;
}

export function runLocalDataExportCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  exportId = `local_export_${Date.now()}`,
  downloadId = `local_${Date.now()}`,
  createAuditLogEntry
}: RunLocalDataExportCreationInput): RunLocalDataExportCreationResult {
  const dataExport: DataExportRequest = {
    id: exportId,
    tenantId: snapshot.tenant.id,
    scope: input.scope,
    format: input.format,
    status: "completed",
    requestedById: snapshot.user.id,
    requestedByName: snapshot.user.name,
    studentId: input.studentId,
    organizationUnitId: input.organizationUnitId,
    recordCount: localDataExportRecordCount(snapshot, input),
    downloadUrl: `digentra://exports/${downloadId}.${input.format}`,
    createdAt: now,
    completedAt: now
  };

  return {
    snapshot: {
      ...snapshot,
      dataExports: [dataExport, ...snapshot.dataExports]
    },
    auditLog: [
      createAuditLogEntry("data.export.completed", "data_export", dataExport.id),
      createAuditLogEntry("data.export.requested", "data_export", dataExport.id),
      ...auditLog
    ],
    dataExport
  };
}
