import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AccessReview,
  CurriculumStandard,
  EnterpriseIncident,
  EnterpriseSnapshot,
  LaunchReadinessReport,
  LaunchSlaMonitorDigest,
  LaunchWorkOrder,
  TenantAccount
} from "../../src/features/enterprise/types";
import { sealAuditLog } from "./auditIntegrity";
import { normalizeBranding } from "./enterpriseWorkspaceSettingsMutation";
import { normalizeEnterpriseSnapshot } from "./enterpriseSnapshotNormalization";
import { normalizeEnterpriseStateForUpdate } from "./enterpriseStateUpdateNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  defaultOrganizationUnitId,
  normalizeOrganizationUnits
} from "./enterpriseSnapshotScope";
import { normalizeDomain, normalizeSsoClaimMappings } from "./enterpriseIdentityNormalization";
import { computeLaunchReadiness as computeLaunchReadinessModel } from "./enterpriseLaunchReadiness";
import { enterpriseIncidentSlaStatus, incidentDueAt } from "./enterpriseIncidentReadModel";
import { normalizeLaunchOperationsPolicy } from "./enterpriseLaunchOperations";
import { isActiveStudentAccount } from "./enterprisePlanUsage";
import { normalizeExportPolicy } from "./enterpriseTenantExportPolicyMutation";
import { templateVersionId } from "./enterpriseTemplateVersioning";
import {
  hashWebhookSecret,
  identityProviderDirectoryAdapterFromName,
  webhookSecretPreview
} from "./enterpriseIdpDirectoryAdapter";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeTenant(tenant: Partial<TenantAccount> | undefined): TenantAccount {
  return {
    ...enterpriseSnapshot.tenant,
    ...tenant,
    primaryDomain:
      normalizeDomain(tenant?.primaryDomain) || enterpriseSnapshot.tenant.primaryDomain
  };
}

function computeLaunchReadiness(snapshot: EnterpriseSnapshot): LaunchReadinessReport {
  return computeLaunchReadinessModel(snapshot, {
    normalizeSsoClaimMappings
  });
}

function normalizeAccessReviews(
  reviews: AccessReview[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): AccessReview[] {
  return (reviews ?? enterpriseSnapshot.accessReviews ?? []).map((review) => ({
    ...review,
    tenantId: review.tenantId ?? tenantId,
    status: review.status ?? "open",
    reviewerRoles: review.reviewerRoles ?? [],
    findings: (review.findings ?? []).map((finding) => ({
      ...finding,
      status: finding.status ?? "open"
    })),
    resolvedFindingCount:
      review.resolvedFindingCount ??
      (review.findings ?? []).filter((finding) => finding.status === "resolved").length
  }));
}

function normalizeLaunchWorkOrders(
  workOrders: LaunchWorkOrder[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): LaunchWorkOrder[] {
  return (workOrders ?? enterpriseSnapshot.launchWorkOrders).map((workOrder) => {
    const createdAt = workOrder.createdAt || new Date().toISOString();

    return {
      ...workOrder,
      tenantId: workOrder.tenantId ?? tenantId,
      priority: workOrder.priority ?? "normal",
      status: workOrder.status ?? "open",
      assignmentHistory: workOrder.assignmentHistory ?? [],
      escalationLevel: workOrder.escalationLevel ?? 0,
      escalationHistory: workOrder.escalationHistory ?? [],
      slaStatus: workOrder.slaStatus ?? "on_track",
      slaEvents: workOrder.slaEvents ?? [],
      dueAt:
        workOrder.dueAt ||
        new Date(new Date(createdAt).getTime() + 48 * 60 * 60 * 1000).toISOString(),
      createdAt,
      updatedAt: workOrder.updatedAt ?? createdAt
    };
  });
}

function normalizeLaunchSlaDigests(
  digests: LaunchSlaMonitorDigest[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): LaunchSlaMonitorDigest[] {
  return (digests ?? enterpriseSnapshot.launchSlaDigests ?? []).map((digest) => ({
    ...digest,
    tenantId: digest.tenantId ?? tenantId,
    trigger: digest.trigger ?? "manual",
    status: digest.status ?? "completed",
    policy: normalizeLaunchOperationsPolicy(digest.policy),
    dueSoon: digest.dueSoon ?? 0,
    overdue: digest.overdue ?? 0,
    breached: digest.breached ?? 0,
    eventsCreated: digest.eventsCreated ?? 0,
    notificationsCreated: digest.notificationsCreated ?? 0,
    escalated: digest.escalated ?? 0,
    workOrderIds: digest.workOrderIds ?? [],
    recommendedActions: digest.recommendedActions ?? [],
    createdAt: digest.createdAt || new Date().toISOString()
  }));
}

function normalizeEnterpriseIncidents(
  incidents: EnterpriseIncident[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseIncident[] {
  return (incidents ?? enterpriseSnapshot.enterpriseIncidents ?? []).map((incident) => {
    const createdAt = incident.createdAt || new Date().toISOString();
    const dueAt = incident.dueAt || incidentDueAt(createdAt, incident.severity ?? "sev3");
    const slaStatus =
      incident.slaStatus ??
      enterpriseIncidentSlaStatus({
        status: incident.status ?? "open",
        dueAt
      });

    return {
      ...incident,
      tenantId: incident.tenantId ?? tenantId,
      severity: incident.severity ?? "sev3",
      status: incident.status ?? "open",
      ownerRole: incident.ownerRole ?? "school_admin",
      impact: incident.impact ?? "Impact assessment pending.",
      dueAt,
      slaStatus,
      slaBreachedAt:
        slaStatus === "breached"
          ? incident.slaBreachedAt ?? new Date().toISOString()
          : incident.slaBreachedAt,
      runbookSteps: incident.runbookSteps ?? [],
      timeline: incident.timeline ?? [],
      createdAt,
      updatedAt: incident.updatedAt ?? createdAt
    };
  });
}

function normalizeCurriculumStandards(
  standards: CurriculumStandard[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): CurriculumStandard[] {
  return (standards?.length ? standards : enterpriseSnapshot.curriculumStandards).map(
    (standard) => ({
      ...standard,
      tenantId: standard.tenantId ?? tenantId,
      code: standard.code.trim(),
      description: standard.description.trim(),
      gradeBand: standard.gradeBand.trim(),
      strand: standard.strand?.trim() || undefined
    })
  );
}

export function normalizeEnterpriseRepositorySnapshot(
  snapshot: Partial<EnterpriseSnapshot>
): EnterpriseSnapshot {
  return normalizeEnterpriseSnapshot(snapshot, {
    computeLaunchReadiness,
    defaultOrganizationUnitId,
    hashWebhookSecret,
    identityProviderDirectoryAdapterFromName,
    normalizeAccessReviews,
    normalizeBranding,
    normalizeCurriculumStandards,
    normalizeEnterpriseIncidents,
    normalizeExportPolicy,
    normalizeLaunchSlaDigests,
    normalizeLaunchWorkOrders,
    normalizeOrganizationUnits,
    normalizeTenant,
    templateVersionId,
    webhookSecretPreview
  });
}

export function createInitialEnterpriseRepositoryState(): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    snapshot: normalizeEnterpriseRepositorySnapshot(clone(enterpriseSnapshot)),
    auditLog: []
  };
}

export function normalizeEnterpriseRepositoryStateFile(
  parsed: EnterpriseStateFile
): EnterpriseStateFile {
  return {
    ...parsed,
    snapshot: normalizeEnterpriseRepositorySnapshot(parsed.snapshot),
    auditLog: sealAuditLog(parsed.auditLog)
  };
}

function recomputeAnalytics(snapshot: EnterpriseSnapshot): EnterpriseSnapshot {
  return {
    ...snapshot,
    analytics: {
      ...snapshot.analytics,
      activeTeachers: snapshot.teachers.filter((teacher) => teacher.status === "active").length,
      activeStudents: snapshot.students.filter(isActiveStudentAccount).length,
      approvalQueueCount: snapshot.approvals.filter(
        (approval) => approval.status === "pending"
      ).length
    }
  };
}

export function normalizeEnterpriseRepositoryStateForUpdate(
  state: EnterpriseStateFile
): EnterpriseStateFile {
  return normalizeEnterpriseStateForUpdate(state, {
    normalizeSnapshot: normalizeEnterpriseRepositorySnapshot,
    recomputeAnalytics
  });
}
