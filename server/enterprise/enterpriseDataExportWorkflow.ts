import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateDataExportRequestInput,
  DataExportRequest,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateCreateDataExportRequestInput } from "./enterpriseDataGovernanceValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface DataExportWorkflowActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface DataExportWorkflowDependencies<Actor extends DataExportWorkflowActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  dataExportIdSeed?: () => string;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistDataExportRequestToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  recordCountForDataExport: (
    snapshot: EnterpriseSnapshot,
    input: CreateDataExportRequestInput
  ) => number;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function buildCompletedDataExport(input: {
  actor: DataExportWorkflowActor;
  createdAt: string;
  idSeed: string;
  recordCount: number;
  request: CreateDataExportRequestInput;
}): DataExportRequest {
  return {
    id: `export_${input.idSeed}`,
    tenantId: input.actor.tenantId,
    scope: input.request.scope,
    format: input.request.format,
    status: "completed",
    requestedById: input.actor.id,
    requestedByName: input.actor.name,
    studentId: input.request.studentId,
    organizationUnitId: input.request.organizationUnitId,
    recordCount: input.recordCount,
    downloadUrl: `digentra://exports/${input.actor.tenantId}/${input.idSeed}.${input.request.format}`,
    createdAt: input.createdAt,
    completedAt: input.createdAt
  };
}

export function applyDataExportStatePatch(input: {
  auditEntries: AuditLogEntry[];
  dataExport: DataExportRequest;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      dataExports: [input.dataExport, ...input.state.snapshot.dataExports]
    },
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function dataExportCompletedAuditMetadata(
  dataExport: DataExportRequest
): Record<string, number | string> {
  return {
    scope: dataExport.scope,
    format: dataExport.format,
    recordCount: dataExport.recordCount
  };
}

export function dataExportRequestedAuditMetadata(
  dataExport: DataExportRequest
): Record<string, null | string> {
  return {
    scope: dataExport.scope,
    format: dataExport.format,
    studentId: dataExport.studentId || null,
    organizationUnitId: dataExport.organizationUnitId || null
  };
}

function shouldUsePostgresAuthoritativeDataExportPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertDataExportPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistDataExportRequestToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeDataExportPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistDataExportRequestToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative data export persistence requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runDataExportRequestWorkflow<Actor extends DataExportWorkflowActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataExportWorkflowDependencies<Actor>;
  request: CreateDataExportRequestInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateDataExportRequestInput(input.request);
  const usePostgresAuthoritativePersistence = assertDataExportPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistDataExportRequestToPostgres:
      input.dependencies.persistDataExportRequestToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  assertDataExportScopeAllowed({
    actor: input.actor,
    assertTenantScoped: input.dependencies.assertTenantScoped,
    request,
    snapshot: baselineSnapshot
  });

  const createdAt = input.dependencies.now?.() ?? new Date().toISOString();
  const idSeed =
    input.dependencies.dataExportIdSeed?.() ?? `${Date.now()}_${randomUUID().slice(0, 8)}`;

  if (usePostgresAuthoritativePersistence) {
    const dataExport = buildCompletedDataExport({
      actor: input.actor,
      createdAt,
      idSeed,
      recordCount: input.dependencies.recordCountForDataExport(
        baselineSnapshot,
        request
      ),
      request
    });
    const auditEntries = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "data.export.completed",
        "data_export",
        dataExport.id,
        dataExportCompletedAuditMetadata(dataExport)
      ),
      input.dependencies.createAuditLogEntry(
        input.actor,
        "data.export.requested",
        "data_export",
        dataExport.id,
        dataExportRequestedAuditMetadata(dataExport)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistDataExportRequestToPostgres!({
        auditLog: auditEntries,
        snapshot: {
          ...baselineSnapshot,
          dataExports: [dataExport, ...baselineSnapshot.dataExports]
        }
      });
    const persistedExport = persistedSnapshot.dataExports.find(
      (item) => item.id === dataExport.id
    );

    if (!persistedExport) {
      throw new EnterpriseRepositoryError(500, "Data export request was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedExport.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);
    assertDataExportScopeAllowed({
      actor: input.actor,
      assertTenantScoped: input.dependencies.assertTenantScoped,
      request,
      snapshot: liveSnapshot
    });

    const dataExport = buildCompletedDataExport({
      actor: input.actor,
      createdAt,
      idSeed,
      recordCount: input.dependencies.recordCountForDataExport(
        liveSnapshot,
        request
      ),
      request
    });

    return applyDataExportStatePatch({
      auditEntries: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "data.export.completed",
          "data_export",
          dataExport.id,
          dataExportCompletedAuditMetadata(dataExport)
        ),
        input.dependencies.createAuditLogEntry(
          input.actor,
          "data.export.requested",
          "data_export",
          dataExport.id,
          dataExportRequestedAuditMetadata(dataExport)
        )
      ],
      dataExport,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  return state.snapshot;
}

function assertDataExportScopeAllowed<Actor extends DataExportWorkflowActor>(input: {
  actor: Actor;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  request: CreateDataExportRequestInput;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.request.studentId) {
    const student = input.snapshot.students.find((item) => item.id === input.request.studentId);

    if (!student) {
      throw new EnterpriseRepositoryError(404, "Student was not found.");
    }

    input.assertTenantScoped(input.actor, student.tenantId ?? input.snapshot.tenant.id);
  }

  if (input.request.organizationUnitId) {
    const unit = input.snapshot.organizationUnits.find(
      (item) => item.id === input.request.organizationUnitId
    );

    if (!unit) {
      throw new EnterpriseRepositoryError(404, "Organization unit was not found.");
    }

    input.assertTenantScoped(input.actor, unit.tenantId ?? input.snapshot.tenant.id);
  }
}
