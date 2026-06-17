import type {
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

export function buildEnterpriseIdpDirectoryReadinessSummary(
  snapshot: EnterpriseSnapshot
): EnterpriseIdpDirectoryReadinessSummary {
  const latestRun = snapshot.idpDirectorySyncRuns[0];
  const completedRuns = snapshot.idpDirectorySyncRuns.filter((run) => run.status === "completed").length;
  const blockedRuns = snapshot.idpDirectorySyncRuns.filter((run) => run.status === "blocked").length;
  const enabledJobs = snapshot.idpDirectorySyncJobs.filter((job) => job.enabled).length;
  const queuedEvents = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "queued" || event.status === "processing"
  ).length;
  const retryingEvents = snapshot.idpDirectoryEventQueue.filter((event) => event.status === "retrying").length;
  const deadLetterEvents = snapshot.idpDirectoryEventQueue.filter((event) => event.status === "dead_letter").length;
  const webhookConfigured = snapshot.idpDirectorySyncJobs.some(
    (job) => job.webhookEnabled && job.webhookSecretConfigured
  );
  const status: EnterpriseIdpDirectoryReadinessSummary["status"] =
    deadLetterEvents > 0 || latestRun?.status === "blocked"
      ? "blocked"
      : latestRun?.status === "completed" || enabledJobs > 0
        ? "ready"
        : "needs_attention";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    jobsTotal: snapshot.idpDirectorySyncJobs.length,
    enabledJobs,
    syncRunsTotal: snapshot.idpDirectorySyncRuns.length,
    completedRuns,
    blockedRuns,
    queuedEvents,
    retryingEvents,
    deadLetterEvents,
    webhookConfigured,
    latestRunStatus: latestRun?.status,
    latestRunAt: latestRun?.appliedAt ?? latestRun?.createdAt,
    evidence: latestRun
      ? [
          `${latestRun.providerName} ${latestRun.mode} run ${latestRun.status}`,
          `${latestRun.summary.staffToCreate} create, ${latestRun.summary.staffToUpdate} update, ${latestRun.summary.staffToDeprovision} deprovision`,
          `${latestRun.summary.errors} error(s), ${latestRun.summary.warnings} warning(s)`,
          `${queuedEvents} queued, ${retryingEvents} retrying, ${deadLetterEvents} dead-lettered event(s)`
        ]
      : [
          "No IdP directory sync run has been recorded.",
          `${enabledJobs} enabled scheduled job(s)`,
          `${queuedEvents} queued, ${retryingEvents} retrying, ${deadLetterEvents} dead-lettered event(s)`
        ],
    recommendedActions: [
      ...(deadLetterEvents ? ["Resolve dead-lettered IdP directory events."] : []),
      ...(latestRun?.status === "blocked" ? ["Fix blocked IdP directory sync issues and rerun reconciliation."] : []),
      ...(!latestRun && !enabledJobs ? ["Run an IdP directory dry-run and apply clean reconciliation results."] : []),
      ...(!webhookConfigured ? ["Configure a signed IdP webhook before automated rollout."] : [])
    ].slice(0, 6)
  };
}
