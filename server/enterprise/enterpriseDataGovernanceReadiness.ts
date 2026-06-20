import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseDataGovernanceInput,
  HardenEnterpriseDataGovernanceResult
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateHardenEnterpriseDataGovernanceInput } from "./enterpriseDataGovernanceValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface DataGovernanceReadinessActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface DataGovernanceReadinessDependencies<
  Actor extends DataGovernanceReadinessActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistDataGovernanceReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function openDataSubjectRequestCount(snapshot: EnterpriseSnapshot): number {
  return snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  ).length;
}

function assertDataGovernanceReadinessSnapshotTenantScoped<
  Actor extends DataGovernanceReadinessActor
>(
  dependencies: Pick<DataGovernanceReadinessDependencies<Actor>, "assertTenantScoped">,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function shouldUsePostgresAuthoritativeDataGovernanceReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertDataGovernanceReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistDataGovernanceReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeDataGovernanceReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistDataGovernanceReadinessMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative data governance readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runDataGovernanceReadinessHardeningWorkflow<
  Actor extends DataGovernanceReadinessActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataGovernanceReadinessDependencies<Actor>;
  request: HardenEnterpriseDataGovernanceInput;
}): Promise<HardenEnterpriseDataGovernanceResult> {
  const request = validateHardenEnterpriseDataGovernanceInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertDataGovernanceReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistDataGovernanceReadinessMutationToPostgres:
        input.dependencies.persistDataGovernanceReadinessMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  assertDataGovernanceReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );

  const status = request.subjectRequestStatus ?? "fulfilled";
  const openRequests = baselineSnapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  );

  if (!openRequests.length) {
    return {
      snapshot: baselineSnapshot,
      updatedRequestIds: [],
      openDataSubjectRequests: 0,
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        baselineSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        baselineSnapshot,
        evidenceAuditLog
      )
    };
  }

  const now = new Date().toISOString();
  let updatedRequestIds: string[] = [];
  if (usePostgresAuthoritativePersistence) {
    const liveOpenRequests = baselineSnapshot.dataSubjectRequests.filter(
      (request) => request.status === "open" || request.status === "in_review"
    );
    const openRequestIds = new Set(liveOpenRequests.map((request) => request.id));
    updatedRequestIds = [...openRequestIds];
    const auditLog = liveOpenRequests.map((request) =>
      input.dependencies.createAuditLogEntry(
        input.actor,
        "data.subject_request.updated",
        "data_subject_request",
        request.id,
        {
          status,
          resolvedAt: now,
          hardening: true
        }
      )
    );
    const persistedSnapshot =
      await input.dependencies.persistDataGovernanceReadinessMutationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          dataSubjectRequests: baselineSnapshot.dataSubjectRequests.map((request) =>
            openRequestIds.has(request.id)
              ? {
                  ...request,
                  status,
                  updatedAt: now,
                  resolvedAt: now,
                  resolvedByName: input.actor.name
                }
              : request
          )
        }
      });
    assertDataGovernanceReadinessSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      persistedSnapshot
    );
    evidenceAuditLog = [...auditLog, ...evidenceAuditLog];

    return {
      snapshot: persistedSnapshot,
      updatedRequestIds,
      openDataSubjectRequests: openDataSubjectRequestCount(persistedSnapshot),
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        persistedSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        persistedSnapshot,
        evidenceAuditLog
      )
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertDataGovernanceReadinessSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      liveSnapshot
    );
    const liveOpenRequests = liveSnapshot.dataSubjectRequests.filter(
      (request) => request.status === "open" || request.status === "in_review"
    );
    const openRequestIds = new Set(liveOpenRequests.map((request) => request.id));
    updatedRequestIds = [...openRequestIds];

    if (!liveOpenRequests.length) {
      return input.baseSnapshot
        ? {
            ...stateToUpdate,
            snapshot: liveSnapshot
          }
        : stateToUpdate;
    }

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        dataSubjectRequests: liveSnapshot.dataSubjectRequests.map((request) =>
          openRequestIds.has(request.id)
            ? {
                ...request,
                status,
                updatedAt: now,
                resolvedAt: now,
                resolvedByName: input.actor.name
              }
            : request
        )
      },
      auditLog: [
        ...liveOpenRequests.map((request) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "data.subject_request.updated",
            "data_subject_request",
            request.id,
            {
              status,
              resolvedAt: now,
              hardening: true
            }
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });
  assertDataGovernanceReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    state.snapshot
  );
  evidenceAuditLog = state.auditLog;

  return {
    snapshot: state.snapshot,
    updatedRequestIds,
    openDataSubjectRequests: openDataSubjectRequestCount(state.snapshot),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      state.snapshot,
      evidenceAuditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      state.snapshot,
      evidenceAuditLog
    )
  };
}
