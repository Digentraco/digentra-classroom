import type {
  AdminNotification,
  DataExportRequest,
  DataRetentionRun,
  EnterpriseReportExport,
  OrganizationUnit,
  PlanLimitEvent
} from "../../src/features/enterprise/types";

export function normalizeDataExports(input: {
  dataExports?: DataExportRequest[];
  fallbackDataExports?: DataExportRequest[];
  tenantId: string;
}): DataExportRequest[] {
  return (input.dataExports ?? input.fallbackDataExports ?? []).map((dataExport) => ({
    ...dataExport,
    tenantId: dataExport.tenantId ?? input.tenantId
  }));
}

export function normalizeReportExports(input: {
  reportExports?: EnterpriseReportExport[];
  fallbackReportExports?: EnterpriseReportExport[];
  tenantId: string;
}): EnterpriseReportExport[] {
  return (input.reportExports ?? input.fallbackReportExports ?? []).map((reportExport) => ({
    ...reportExport,
    tenantId: reportExport.tenantId ?? input.tenantId
  }));
}

export function normalizeRetentionRuns(input: {
  retentionRuns?: DataRetentionRun[];
  fallbackRetentionRuns?: DataRetentionRun[];
  tenantId: string;
}): DataRetentionRun[] {
  return (input.retentionRuns ?? input.fallbackRetentionRuns ?? []).map((run) => ({
    ...run,
    tenantId: run.tenantId ?? input.tenantId
  }));
}

export function normalizeAdminNotifications(input: {
  notifications?: AdminNotification[];
  fallbackNotifications?: AdminNotification[];
  tenantId: string;
  now?: string;
}): AdminNotification[] {
  const now = input.now ?? new Date().toISOString();

  return (input.notifications ?? input.fallbackNotifications ?? []).map((notification) => ({
    ...notification,
    tenantId: notification.tenantId ?? input.tenantId,
    status: notification.status ?? "unread",
    createdAt: notification.createdAt || now
  }));
}

export function normalizePlanLimitEvents(input: {
  events?: PlanLimitEvent[];
  fallbackEvents?: PlanLimitEvent[];
  tenantId: string;
  organizationUnits: OrganizationUnit[];
  now?: string;
}): PlanLimitEvent[] {
  const now = input.now ?? new Date().toISOString();
  const organizationNameById = new Map(input.organizationUnits.map((unit) => [unit.id, unit.name]));

  return (input.events ?? input.fallbackEvents ?? []).map((event) => ({
    ...event,
    tenantId: event.tenantId ?? input.tenantId,
    organizationUnitName:
      event.organizationUnitName ||
      (event.organizationUnitId ? organizationNameById.get(event.organizationUnitId) : undefined),
    createdAt: event.createdAt || now
  }));
}
