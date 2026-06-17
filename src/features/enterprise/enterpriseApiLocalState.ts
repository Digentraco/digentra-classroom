import { enterpriseSnapshot } from "./mockEnterpriseData";
import { AuditLogEntry, EnterpriseSnapshot } from "./types";

interface LocalEnterpriseApiState {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export interface LocalEnterpriseStateCommit {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

function cloneEnterpriseSnapshot(snapshot: EnterpriseSnapshot): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as EnterpriseSnapshot;
}

const state: LocalEnterpriseApiState = {
  snapshot: cloneEnterpriseSnapshot(enterpriseSnapshot),
  auditLog: []
};

export const localEnterpriseState = {
  get snapshot(): EnterpriseSnapshot {
    return state.snapshot;
  },
  set snapshot(nextSnapshot: EnterpriseSnapshot) {
    state.snapshot = nextSnapshot;
  },
  get auditLog(): AuditLogEntry[] {
    return state.auditLog;
  },
  set auditLog(nextAuditLog: AuditLogEntry[]) {
    state.auditLog = nextAuditLog;
  }
};

export function resetLocalEnterpriseState(snapshot: EnterpriseSnapshot = enterpriseSnapshot) {
  state.snapshot = cloneEnterpriseSnapshot(snapshot);
  state.auditLog = [];
}

export function commitLocalEnterpriseState({ snapshot, auditLog }: LocalEnterpriseStateCommit) {
  state.snapshot = snapshot;
  state.auditLog = auditLog;
}

export function commitLocalEnterpriseSnapshot(snapshot: EnterpriseSnapshot) {
  state.snapshot = snapshot;
}

export function commitLocalEnterpriseAuditLog(auditLog: AuditLogEntry[]) {
  state.auditLog = auditLog;
}
