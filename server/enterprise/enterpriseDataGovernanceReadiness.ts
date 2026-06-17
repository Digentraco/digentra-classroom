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
  dependencies: DataGovernanceReadinessDependencies<Actor>;
  request: HardenEnterpriseDataGovernanceInput;
}): Promise<HardenEnterpriseDataGovernanceResult> {
  const currentState = await input.dependencies.loadState();
  input.dependencies.assertTenantScoped(input.actor, currentState.snapshot.tenant.id);

  const status = input.request.subjectRequestStatus ?? "fulfilled";
  const openRequests = currentState.snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  );

  if (!openRequests.length) {
    return {
      snapshot: currentState.snapshot,
      updatedRequestIds: [],
      openDataSubjectRequests: 0,
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        currentState.snapshot,
        currentState.auditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        currentState.snapshot,
        currentState.auditLog
      )
    };
  }

  const now = new Date().toISOString();
  const openRequestIds = new Set(openRequests.map((request) => request.id));
  const state = await input.dependencies.updateState((stateToUpdate) => ({
    ...stateToUpdate,
    snapshot: {
      ...stateToUpdate.snapshot,
      dataSubjectRequests: stateToUpdate.snapshot.dataSubjectRequests.map((request) =>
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
      ...openRequests.map((request) =>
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
  }));

  return {
    snapshot: state.snapshot,
    updatedRequestIds: [...openRequestIds],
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
