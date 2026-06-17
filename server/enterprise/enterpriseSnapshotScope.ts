import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  EnterpriseRole,
  IdentityProviderDirectorySyncJob,
  OrganizationUnit,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeDomain } from "./enterpriseIdentityNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseSnapshotScopeActor {
  id: string;
  name: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export function normalizeOrganizationUnits(
  organizationUnits: OrganizationUnit[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): OrganizationUnit[] {
  const units = organizationUnits?.length
    ? organizationUnits
    : enterpriseSnapshot.organizationUnits;

  return units.map((unit) => ({
    ...unit,
    tenantId: unit.tenantId ?? tenantId,
    status: unit.status ?? "implementation",
    domain: normalizeDomain(unit.domain),
    gradeBands: unit.gradeBands?.length ? unit.gradeBands : ["All"],
    adminUserIds: Array.from(new Set(unit.adminUserIds ?? [])),
    teacherSeatLimit: unit.teacherSeatLimit ?? 0,
    studentLimit: unit.studentLimit ?? 0,
    createdAt: unit.createdAt || new Date().toISOString()
  }));
}

export function defaultOrganizationUnitId(
  snapshot: Partial<EnterpriseSnapshot>
): string | undefined {
  const units = normalizeOrganizationUnits(snapshot.organizationUnits);

  return (
    units.find((unit) => unit.type === "school" && unit.status !== "archived")?.id ??
    units[0]?.id
  );
}

export function sanitizeIdentityProviderDirectorySyncJob(
  job: IdentityProviderDirectorySyncJob
): IdentityProviderDirectorySyncJob {
  const { webhookSecret: _webhookSecret, ...safeJob } = job;
  return safeJob;
}

export function sanitizeEnterpriseSnapshotSecrets(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot {
  return {
    ...snapshot,
    idpDirectorySyncJobs: snapshot.idpDirectorySyncJobs.map(sanitizeIdentityProviderDirectorySyncJob)
  };
}

export function sanitizeEnterpriseStateSecrets(
  state: EnterpriseStateFile
): EnterpriseStateFile {
  return {
    ...state,
    snapshot: sanitizeEnterpriseSnapshotSecrets(state.snapshot)
  };
}

export function isTenantWideTemplateRole(actor: EnterpriseSnapshotScopeActor): boolean {
  return actor.roles.some((role) =>
    ["owner", "school_admin", "curriculum_lead"].includes(role)
  );
}

export function resolveOrganizationUnitId(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): string | undefined {
  const resolvedId = organizationUnitId || defaultOrganizationUnitId(snapshot);

  if (!resolvedId) {
    return undefined;
  }

  const unit = snapshot.organizationUnits.find((item) => item.id === resolvedId);
  if (!unit) {
    throw new EnterpriseRepositoryError(404, "Organization unit was not found.");
  }

  if (unit.status === "archived") {
    throw new EnterpriseRepositoryError(409, "Archived organization units cannot receive new records.");
  }

  return unit.id;
}

export function organizationUnitNameFor(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): string | undefined {
  return organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}

export function assertOrganizationScopeAccess(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  organizationUnitId?: string
): void {
  if (!organizationUnitId || isTenantWideTemplateRole(actor)) {
    return;
  }

  if (actor.organizationUnitId === organizationUnitId) {
    return;
  }

  const unit = snapshot.organizationUnits.find((item) => item.id === organizationUnitId);
  const parentId = unit?.parentId;

  if (parentId && actor.organizationUnitId === parentId) {
    return;
  }

  throw new EnterpriseRepositoryError(
    403,
    "Actor cannot publish or submit resources for this organization scope."
  );
}

export function resolveScopedOrganizationUnitId(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  organizationUnitId?: string
): string | undefined {
  const resolvedId = resolveOrganizationUnitId(
    snapshot,
    organizationUnitId ?? actor.organizationUnitId
  );
  assertOrganizationScopeAccess(snapshot, actor, resolvedId);
  return resolvedId;
}

export function isTemplateVisibleToActor(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  template: TemplateLibraryItem
): boolean {
  if (isTenantWideTemplateRole(actor)) {
    return true;
  }

  if (
    template.visibility === "private" &&
    (template.createdById === actor.id || template.createdByName === actor.name)
  ) {
    return true;
  }

  if (template.visibility === "private") {
    return false;
  }

  if (template.visibility === "district") {
    return true;
  }

  if (!template.organizationUnitId) {
    return true;
  }

  if (actor.organizationUnitId === template.organizationUnitId) {
    return true;
  }

  const templateUnit = snapshot.organizationUnits.find(
    (unit) => unit.id === template.organizationUnitId
  );

  return Boolean(templateUnit?.parentId && templateUnit.parentId === actor.organizationUnitId);
}

export function scopeEnterpriseSnapshotForActor(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor
): EnterpriseSnapshot {
  if (actor.roles.includes("student")) {
    const student = snapshot.students.find((item) => item.id === actor.id);

    return {
      ...snapshot,
      students: student ? [student] : [],
      assignments: student
        ? snapshot.assignments.filter(
            (assignment) =>
              assignment.classroomId === student.classroomId && assignment.studentVisible
          )
        : [],
      studentSubmissions: snapshot.studentSubmissions.filter(
        (submission) => submission.studentId === actor.id
      ),
      idpDirectorySyncJobs: [],
      idpDirectoryEventQueue: [],
      enterpriseIncidents: [],
      serviceHealthChecks: [],
      continuityBackups: [],
      restoreDrills: [],
      legalDocuments: [],
      supportCases: [],
      accessibilityArtifacts: [],
      templates: []
    };
  }

  return {
    ...snapshot,
    idpDirectorySyncJobs: snapshot.idpDirectorySyncJobs.map(sanitizeIdentityProviderDirectorySyncJob),
    templates: snapshot.templates.filter((template) =>
      isTemplateVisibleToActor(snapshot, actor, template)
    )
  };
}
