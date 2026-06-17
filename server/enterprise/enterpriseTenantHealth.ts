import type {
  EnterpriseSnapshot,
  TenantHealthScore
} from "../../src/features/enterprise/types";

export function computeTenantHealth(snapshot: EnterpriseSnapshot): TenantHealthScore {
  const previousHealth = snapshot.tenantHealth;
  const renewalTime = new Date(snapshot.tenant.renewalAt).getTime();
  const daysToRenewal = Number.isFinite(renewalTime)
    ? Math.ceil((renewalTime - Date.now()) / (24 * 60 * 60 * 1000))
    : 0;
  const resourceActivity = snapshot.analytics.resourcesGeneratedThisMonth;
  const pdfActivity = snapshot.analytics.pdfExportsThisMonth;
  const activeTeacherRatio = snapshot.teachers.length
    ? snapshot.teachers.filter((teacher) => teacher.status === "active").length /
      snapshot.teachers.length
    : 0;
  const openCriticalPolicy = snapshot.policyViolations.filter(
    (violation) => violation.status === "open" && violation.severity === "critical"
  ).length;
  const openRosterIssues = snapshot.rosterImportIssueQueue.filter(
    (issue) => issue.status === "open" && issue.issue.level === "error"
  ).length;
  const blockedCapacity = snapshot.planLimitEvents.filter((event) => event.status === "blocked").length;
  const successMilestoneBlocks = snapshot.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status === "blocked"
  ).length;
  const completedSuccessMilestones = snapshot.customerSuccessPlan.milestones.filter(
    (milestone) => milestone.status === "completed"
  ).length;
  const signals: TenantHealthScore["signals"] = [
    {
      id: "usage_activity",
      label: "Resource adoption",
      status: resourceActivity >= 50 && pdfActivity >= 25 ? "positive" : "watch",
      scoreImpact: resourceActivity >= 50 && pdfActivity >= 25 ? 10 : -8,
      message:
        resourceActivity >= 50 && pdfActivity >= 25
          ? "Teachers are generating and exporting classroom resources."
          : "Usage is still light for an enterprise rollout.",
      evidence: `${resourceActivity} resources, ${pdfActivity} PDF exports`
    },
    {
      id: "teacher_activation",
      label: "Teacher activation",
      status: activeTeacherRatio >= 0.5 ? "positive" : "watch",
      scoreImpact: activeTeacherRatio >= 0.5 ? 8 : -10,
      message:
        activeTeacherRatio >= 0.5
          ? "Most invited staff seats are active."
          : "Too many staff seats are still invited or inactive.",
      evidence: `${Math.round(activeTeacherRatio * 100)}% active staff`
    },
    {
      id: "billing_status",
      label: "Billing status",
      status:
        snapshot.tenant.billingStatus === "active"
          ? "positive"
          : snapshot.tenant.billingStatus === "trialing"
            ? "watch"
            : "risk",
      scoreImpact:
        snapshot.tenant.billingStatus === "active"
          ? 8
          : snapshot.tenant.billingStatus === "trialing"
            ? -4
            : -18,
      message:
        snapshot.tenant.billingStatus === "active"
          ? "Billing is active."
          : `Billing is ${snapshot.tenant.billingStatus.replace(/_/g, " ")}.`,
      evidence: snapshot.tenant.billingEmail || undefined
    },
    {
      id: "launch_readiness",
      label: "Launch readiness",
      status: snapshot.launchReadiness.ready ? "positive" : "risk",
      scoreImpact: snapshot.launchReadiness.ready ? 10 : -snapshot.launchReadiness.blockers * 8,
      message: snapshot.launchReadiness.ready
        ? "Launch readiness gates are clear."
        : `${snapshot.launchReadiness.blockers} launch blocker(s) remain.`,
      evidence: snapshot.launchReadiness.checks
        .filter((check) => check.blocking && check.status === "blocked")
        .map((check) => check.title)
        .slice(0, 3)
        .join(", ")
    },
    {
      id: "operational_risk",
      label: "Operational risk",
      status: openCriticalPolicy || openRosterIssues || blockedCapacity ? "risk" : "positive",
      scoreImpact: -(openCriticalPolicy * 10 + openRosterIssues * 6 + blockedCapacity * 8),
      message:
        openCriticalPolicy || openRosterIssues || blockedCapacity
          ? "Open policy, roster, or capacity issues need admin action."
          : "No critical operational blockers are open.",
      evidence: `${openCriticalPolicy} policy, ${openRosterIssues} roster, ${blockedCapacity} capacity`
    },
    {
      id: "success_plan",
      label: "Success plan",
      status: successMilestoneBlocks ? "risk" : completedSuccessMilestones ? "positive" : "watch",
      scoreImpact: completedSuccessMilestones * 4 - successMilestoneBlocks * 10,
      message: successMilestoneBlocks
        ? "A success milestone is blocked."
        : completedSuccessMilestones
          ? "Customer success milestones are progressing."
          : "Success milestones are not complete yet.",
      evidence: `${completedSuccessMilestones}/${snapshot.customerSuccessPlan.milestones.length} milestones complete`
    },
    {
      id: "renewal_window",
      label: "Renewal readiness",
      status: daysToRenewal <= 90 ? "watch" : "positive",
      scoreImpact: daysToRenewal <= 30 ? -12 : daysToRenewal <= 90 ? -6 : 4,
      message:
        daysToRenewal <= 90
          ? "Renewal window is approaching; prepare evidence and stakeholder review."
          : "Renewal window is not immediate.",
      evidence: `${daysToRenewal} day(s) to renewal`
    }
  ];
  const rawScore =
    72 + signals.reduce((total, signal) => total + signal.scoreImpact, 0);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const status =
    score >= 85 ? "healthy" : score >= 70 ? "watch" : score >= 50 ? "at_risk" : "critical";
  const recommendedActions = signals
    .filter((signal) => signal.status !== "positive")
    .map((signal) => signal.message)
    .slice(0, 5);

  return {
    score,
    status,
    generatedAt: new Date().toISOString(),
    renewalAt: snapshot.tenant.renewalAt,
    daysToRenewal,
    signals,
    recommendedActions,
    reviewedAt: previousHealth?.reviewedAt,
    reviewedByName: previousHealth?.reviewedByName
  };
}
