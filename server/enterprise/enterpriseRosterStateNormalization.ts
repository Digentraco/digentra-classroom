import type {
  RosterImportIssueQueueItem,
  RosterImportRun,
  RosterSyncJob,
  RosterSyncRun
} from "../../src/features/enterprise/types";

export function normalizeRosterImportRuns(input: {
  runs?: RosterImportRun[];
  fallbackRuns?: RosterImportRun[];
  tenantId: string;
  now?: string;
}): RosterImportRun[] {
  const now = input.now ?? new Date().toISOString();

  return (input.runs ?? input.fallbackRuns ?? []).map((run) => ({
    ...run,
    tenantId: run.tenantId ?? input.tenantId,
    summary: {
      ...run.summary,
      conflicts: run.summary.conflicts ?? 0
    },
    issues: run.issues ?? [],
    createdAt: run.createdAt || now
  }));
}

export function normalizeRosterSyncJobs(input: {
  jobs?: RosterSyncJob[];
  fallbackJobs?: RosterSyncJob[];
  tenantId: string;
  now?: string;
}): RosterSyncJob[] {
  const now = input.now ?? new Date().toISOString();

  return (input.jobs ?? input.fallbackJobs ?? []).map((job) => ({
    ...job,
    tenantId: job.tenantId ?? input.tenantId,
    samplePayload: {
      teachers: job.samplePayload?.teachers ?? [],
      classrooms: job.samplePayload?.classrooms ?? [],
      students: job.samplePayload?.students ?? []
    },
    updatedAt: job.updatedAt || now
  }));
}

export function normalizeRosterSyncRuns(input: {
  runs?: RosterSyncRun[];
  fallbackRuns?: RosterSyncRun[];
  tenantId: string;
  now?: string;
}): RosterSyncRun[] {
  const now = input.now ?? new Date().toISOString();

  return (input.runs ?? input.fallbackRuns ?? []).map((run) => ({
    ...run,
    tenantId: run.tenantId ?? input.tenantId,
    startedAt: run.startedAt || now,
    completedAt: run.completedAt || run.startedAt || now
  }));
}

export function normalizeRosterImportIssueQueue(input: {
  issues?: RosterImportIssueQueueItem[];
  fallbackIssues?: RosterImportIssueQueueItem[];
  tenantId: string;
  now?: string;
}): RosterImportIssueQueueItem[] {
  const now = input.now ?? new Date().toISOString();

  return (input.issues ?? input.fallbackIssues ?? []).map((issue) => ({
    ...issue,
    tenantId: issue.tenantId ?? input.tenantId,
    status: issue.status ?? "open",
    createdAt: issue.createdAt || now
  }));
}
