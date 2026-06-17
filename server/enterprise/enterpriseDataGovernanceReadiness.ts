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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function openDataSubjectRequestCount(snapshot: EnterpriseSnapshot): number {
  return snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  ).length;
}

export async function runDataGovernanceReadinessHardeningWorkflow<
  Actor extends DataGovernanceReadinessActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataGovernanceReadinessDependencies<Actor>;
  request: HardenEnterpriseDataGovernanceInput;
}): Promise<HardenEnterpriseDataGovernanceResult> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const status = input.request.subjectRequestStatus ?? "fulfilled";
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
        currentState.auditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        baselineSnapshot,
        currentState.auditLog
      )
    };
  }

  const now = new Date().toISOString();
  let updatedRequestIds: string[] = [];
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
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

  return {
    snapshot: state.snapshot,
    updatedRequestIds,
    openDataSubjectRequests: openDataSubjectRequestCount(state.snapshot),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      state.snapshot,
      state.auditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      state.snapshot,
      state.auditLog
    )
  };
}
