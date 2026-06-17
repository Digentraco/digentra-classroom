import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

export interface EnterpriseStateFile {
  schemaVersion: 1;
  updatedAt: string;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}
