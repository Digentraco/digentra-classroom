import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { assertNoEnterprisePostgresMirrorFailures } from "./enterprisePostgresMirrorDivergence";
import {
  getPostgresEnterpriseAuditLog,
  getPostgresEnterpriseSnapshot
} from "./enterprisePostgresReadModels";
import { loadState } from "./enterpriseRepositoryKernel";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

interface PostgresAuthoritativeStateEnvironment {
  ENTERPRISE_RUNTIME_TENANT_ID?: string;
}

export interface PostgresAuthoritativeStateAdapter {
  getAuditLog: () => AuditLogEntry[];
  getSnapshot: () => EnterpriseSnapshot;
  loadState: () => Promise<EnterpriseStateFile>;
  replaceSnapshot: (snapshot: EnterpriseSnapshot) => void;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export type PersistPostgresAuthoritativeState = (input: {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}) => Promise<unknown>;

export function enterpriseStateFileFromPostgresSnapshot(input: {
  auditLog?: AuditLogEntry[];
  schemaVersion?: EnterpriseStateFile["schemaVersion"];
  snapshot: EnterpriseSnapshot;
  updatedAt?: string;
}): EnterpriseStateFile {
  return {
    auditLog: input.auditLog ?? [],
    schemaVersion: input.schemaVersion ?? 1,
    snapshot: input.snapshot,
    updatedAt: input.updatedAt ?? new Date().toISOString()
  };
}

export async function loadPostgresAuthoritativeRepositoryState(input: {
  includeAuditLog?: boolean;
  environment?: PostgresAuthoritativeStateEnvironment;
} = {}): Promise<EnterpriseStateFile> {
  const hasRuntimeTenantAuthority =
    (input.environment ?? process.env).ENTERPRISE_RUNTIME_TENANT_ID?.trim();
  const fileState = hasRuntimeTenantAuthority ? undefined : await loadState();

  await assertNoEnterprisePostgresMirrorFailures();
  const snapshot = await getPostgresEnterpriseSnapshot(fileState?.snapshot);
  const auditLog = input.includeAuditLog
    ? await getPostgresEnterpriseAuditLog(fileState?.snapshot)
    : [];

  return enterpriseStateFileFromPostgresSnapshot({
    auditLog,
    schemaVersion: fileState?.schemaVersion,
    snapshot,
    updatedAt: fileState?.updatedAt
  });
}

export function createPostgresAuthoritativeStateAdapter(input: {
  persist: PersistPostgresAuthoritativeState;
  state: EnterpriseStateFile;
}): PostgresAuthoritativeStateAdapter {
  let state = input.state;
  let persistedAuditLog: AuditLogEntry[] = [];

  return {
    getAuditLog: () => persistedAuditLog,
    getSnapshot: () => state.snapshot,
    loadState: async () => state,
    replaceSnapshot: (snapshot) => {
      state = {
        ...state,
        snapshot,
        updatedAt: new Date().toISOString()
      };
    },
    updateState: async (mutator) => {
      const previousAuditIds = new Set(state.auditLog.map((entry) => entry.id));
      const nextState = mutator(state);
      const newAuditLog = nextState.auditLog.filter(
        (entry) => !previousAuditIds.has(entry.id)
      );

      state = nextState;
      persistedAuditLog = newAuditLog;
      await input.persist({
        auditLog: newAuditLog,
        snapshot: state.snapshot
      });

      return state;
    }
  };
}
