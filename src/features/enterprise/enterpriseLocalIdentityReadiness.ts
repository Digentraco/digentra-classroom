import { normalizeLocalDomain } from "./enterpriseLocalSsoClaims";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRole,
  EnterpriseSnapshot,
  EnterpriseSsoReadinessSummary,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseIdpDirectoryResult,
  HardenEnterpriseSsoInput,
  IdentityProviderDirectoryAdapter,
  IdentityProviderDirectorySyncResult,
  RunIdentityProviderDirectorySyncInput,
  SsoConfiguration,
  SsoClaimMapping
} from "./types";

type OrganizationUnit = EnterpriseSnapshot["organizationUnits"][number];

export interface BuildLocalSsoReadinessInput {
  snapshot: EnterpriseSnapshot;
  auditLog?: AuditLogEntry[];
  generatedAt?: string;
}

export interface UpsertLocalSsoReadinessMappingInput {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  id: string;
  matchType: SsoClaimMapping["matchType"];
  claimKey?: string;
  matchValue: string;
  assignedRoles: EnterpriseRole[];
  organizationUnit?: OrganizationUnit;
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface UpsertLocalSsoReadinessMappingResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  changed: boolean;
  mapping?: SsoClaimMapping;
}

export interface RunLocalSsoReadinessHardeningInput {
  input?: HardenEnterpriseSsoInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSsoReadinessHardeningResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export interface RunLocalIdpDirectoryReadinessHardeningInput {
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildReadinessSummary?: (snapshot: EnterpriseSnapshot) => EnterpriseIdpDirectoryReadinessSummary;
  buildUsers?: (
    snapshot: EnterpriseSnapshot,
    input: HardenEnterpriseIdpDirectoryInput
  ) => RunIdentityProviderDirectorySyncInput["users"];
  getSnapshot: () => EnterpriseSnapshot;
  input?: HardenEnterpriseIdpDirectoryInput;
  resolveAdapter?: (providerName: string) => IdentityProviderDirectoryAdapter;
  runDirectorySync: (
    input: RunIdentityProviderDirectorySyncInput
  ) => Promise<IdentityProviderDirectorySyncResult>;
}

export function buildLocalEnterpriseSsoReadinessSummary({
  snapshot,
  auditLog = [],
  generatedAt = new Date().toISOString()
}: BuildLocalSsoReadinessInput): EnterpriseSsoReadinessSummary {
  const enabledMappings = snapshot.ssoClaimMappings.filter((mapping) => mapping.status === "enabled");
  const staffMappings = enabledMappings.filter((mapping) =>
    mapping.assignedRoles.some((role) => role !== "student")
  );
  const adminMappings = enabledMappings.filter((mapping) =>
    mapping.assignedRoles.some((role) => ["owner", "school_admin", "curriculum_lead"].includes(role))
  );
  const activeStaffSessions = snapshot.sessions.filter(
    (session) => session.status === "active" && session.roles.some((role) => role !== "student")
  );
  const blockedSessionAttempts = auditLog.filter(
    (entry) =>
      entry.action === "session.blocked" &&
      /sso|identity provider|claim/i.test(String(entry.metadata?.reason ?? entry.metadata?.blockReason ?? ""))
  ).length;
  const latestEvaluationAt = auditLog.find((entry) => entry.action === "sso.claims.evaluated")?.createdAt;
  const latestSsoSessionAt = auditLog.find(
    (entry) => entry.action === "session.created" && entry.metadata?.source === "sso"
  )?.createdAt;
  const providerConnected = snapshot.sso.status === "connected";
  const hasStaffMapping = staffMappings.length > 0;
  const staffEnforcementReady = snapshot.sso.enforcedForStaff && providerConnected && hasStaffMapping;
  const status: EnterpriseSsoReadinessSummary["status"] =
    snapshot.sso.enforcedForStaff && (!providerConnected || !hasStaffMapping)
      ? "blocked"
      : !snapshot.sso.enforcedForStaff || !adminMappings.length
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    status,
    provider: snapshot.sso.provider,
    providerStatus: snapshot.sso.status,
    enforcedForStaff: snapshot.sso.enforcedForStaff,
    enforcedForStudents: snapshot.sso.enforcedForStudents,
    enabledMappings: enabledMappings.length,
    staffMappings: staffMappings.length,
    adminMappings: adminMappings.length,
    activeStaffSessions: activeStaffSessions.length,
    blockedSessionAttempts,
    latestEvaluationAt,
    latestSsoSessionAt,
    evidence: [
      `${snapshot.sso.provider} is ${snapshot.sso.status}`,
      snapshot.sso.enforcedForStaff ? "Staff SSO enforced" : "Staff SSO optional",
      `${staffMappings.length} enabled staff mapping(s)`,
      `${adminMappings.length} privileged admin mapping(s)`,
      `${activeStaffSessions.length} active staff session(s)`
    ],
    recommendedActions: [
      ...(!providerConnected ? ["Connect the identity provider before procurement sign-off."] : []),
      ...(!snapshot.sso.enforcedForStaff ? ["Require SSO for staff before district launch."] : []),
      ...(!hasStaffMapping ? ["Enable at least one staff SSO claim mapping."] : []),
      ...(!adminMappings.length ? ["Enable an admin SSO claim mapping for district operators."] : []),
      ...(blockedSessionAttempts ? ["Review blocked SSO/session attempts in the audit log."] : []),
      ...(staffEnforcementReady && !latestSsoSessionAt
        ? ["Run an SSO session smoke test before procurement review."]
        : [])
    ].slice(0, 6)
  };
}

export function selectLocalSsoReadinessOrganizationUnit(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): OrganizationUnit | undefined {
  if (organizationUnitId) {
    return snapshot.organizationUnits.find(
      (unit) => unit.id === organizationUnitId && unit.status === "active"
    );
  }

  return (
    snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active") ??
    snapshot.organizationUnits.find((unit) => unit.status === "active") ??
    snapshot.organizationUnits[0]
  );
}

export function uniqueLocalRoles(roles: EnterpriseRole[]): EnterpriseRole[] {
  return roles.filter((role, index) => roles.indexOf(role) === index);
}

export function upsertLocalSsoReadinessMapping({
  snapshot,
  auditLog,
  id,
  matchType,
  claimKey,
  matchValue,
  assignedRoles: inputAssignedRoles,
  organizationUnit,
  now = new Date().toISOString(),
  createAuditLogEntry
}: UpsertLocalSsoReadinessMappingInput): UpsertLocalSsoReadinessMappingResult {
  const existingIndex = snapshot.ssoClaimMappings.findIndex(
    (mapping) =>
      mapping.matchType === matchType &&
      mapping.matchValue === matchValue &&
      (mapping.claimKey ?? "") === (claimKey ?? "")
  );
  const existing = existingIndex >= 0 ? snapshot.ssoClaimMappings[existingIndex] : undefined;
  const assignedRoles = uniqueLocalRoles(inputAssignedRoles);
  const needsUpdate =
    !existing ||
    existing.status !== "enabled" ||
    assignedRoles.some((role) => !existing.assignedRoles.includes(role)) ||
    (organizationUnit ? existing.organizationUnitId !== organizationUnit.id : false);

  if (!needsUpdate) {
    return {
      snapshot,
      auditLog,
      changed: false,
      mapping: existing
    };
  }

  const mapping: SsoClaimMapping = {
    ...(existing ?? {
      id,
      tenantId: snapshot.tenant.id,
      createdAt: now
    }),
    status: "enabled",
    matchType,
    claimKey,
    matchValue,
    assignedRoles,
    organizationUnitId: organizationUnit?.id,
    organizationUnitName: organizationUnit?.name,
    allowStudentAccess: false,
    updatedAt: now,
    updatedByName: snapshot.user.name
  };

  return {
    snapshot: withEnterpriseSnapshotDefaults({
      ...snapshot,
      ssoClaimMappings: [
        mapping,
        ...snapshot.ssoClaimMappings.filter((item) => item.id !== mapping.id)
      ]
    }),
    auditLog: [
      createAuditLogEntry("sso.claim_mapping.upserted", "sso_claim_mapping", mapping.id, {
        status: mapping.status,
        matchType: mapping.matchType,
        matchValue: mapping.matchValue,
        roleCount: mapping.assignedRoles.length,
        hardening: true
      }),
      ...auditLog
    ],
    changed: true,
    mapping
  };
}

export function runLocalSsoReadinessHardening({
  input = {},
  snapshot,
  auditLog,
  now,
  createAuditLogEntry
}: RunLocalSsoReadinessHardeningInput): RunLocalSsoReadinessHardeningResult {
  const organizationUnit = selectLocalSsoReadinessOrganizationUnit(
    snapshot,
    input.organizationUnitId
  );
  const staffEmailDomain =
    normalizeLocalDomain(input.staffEmailDomain) ??
    snapshot.securityPolicy.allowedEmailDomains[0] ??
    "northview.edu";
  const adminGroup = input.adminGroup?.trim() || "northview-admins";
  const provider: SsoConfiguration["provider"] = input.provider ?? snapshot.sso.provider;
  const ssoSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    sso: {
      provider,
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: snapshot.sso.enforcedForStudents
    }
  });
  const ssoAuditLog = [
    createAuditLogEntry("sso.updated", "enterprise", "sso", {
      provider,
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: ssoSnapshot.sso.enforcedForStudents,
      hardening: true
    }),
    ...auditLog
  ];
  const staffMappingResult = upsertLocalSsoReadinessMapping({
    snapshot: ssoSnapshot,
    auditLog: ssoAuditLog,
    id: `local_sso_map_staff_domain_${staffEmailDomain.replace(/[^a-z0-9]/gi, "_")}`,
    matchType: "email_domain",
    matchValue: staffEmailDomain,
    assignedRoles: ["teacher"],
    organizationUnit,
    now,
    createAuditLogEntry
  });

  return upsertLocalSsoReadinessMapping({
    snapshot: staffMappingResult.snapshot,
    auditLog: staffMappingResult.auditLog,
    id: `local_sso_map_admin_group_${adminGroup.replace(/[^a-z0-9]/gi, "_")}`,
    matchType: "group",
    claimKey: "groups",
    matchValue: adminGroup,
    assignedRoles: ["school_admin", "teacher"],
    organizationUnit,
    now,
    createAuditLogEntry
  });
}

export function buildLocalEnterpriseIdpDirectoryReadinessSummary(
  snapshot: EnterpriseSnapshot,
  generatedAt = new Date().toISOString()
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
    generatedAt,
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

export function buildLocalIdpDirectoryHardeningUsers(
  snapshot: EnterpriseSnapshot,
  input: HardenEnterpriseIdpDirectoryInput
) {
  const staffEmailDomain =
    normalizeLocalDomain(input.staffEmailDomain) ??
    snapshot.securityPolicy.allowedEmailDomains[0] ??
    "northview.edu";
  const adminGroup = input.adminGroup?.trim() || "northview-admins";
  const organizationUnitId =
    input.organizationUnitId ??
    snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active")?.id ??
    snapshot.organizationUnits.find((unit) => unit.status === "active")?.id;
  const existingStaff =
    snapshot.teachers.find((teacher) => teacher.status === "active" && teacher.email.endsWith(`@${staffEmailDomain}`)) ??
    snapshot.teachers.find((teacher) => teacher.status === "active");

  return [
    {
      email: `directory.admin@${staffEmailDomain}`,
      name: "Directory Admin",
      status: "active" as const,
      groups: [adminGroup],
      organizationUnitId
    },
    ...(existingStaff
      ? [
          {
            email: existingStaff.email,
            name: existingStaff.name,
            status: "active" as const,
            groups: ["northview-staff"],
            organizationUnitId: existingStaff.organizationUnitId ?? organizationUnitId
          }
        ]
      : [])
  ];
}

export function localIdentityProviderDirectoryAdapterFromName(
  providerName: string
): IdentityProviderDirectoryAdapter {
  const normalized = providerName.toLowerCase();

  if (normalized.includes("google")) {
    return "google_workspace";
  }

  if (normalized.includes("entra") || normalized.includes("azure") || normalized.includes("microsoft")) {
    return "microsoft_entra";
  }

  if (normalized.includes("okta")) {
    return "okta_scim";
  }

  return "generic_scim";
}

export async function runLocalIdpDirectoryReadinessHardening({
  buildProcurementReadiness,
  buildReadinessSummary = buildLocalEnterpriseIdpDirectoryReadinessSummary,
  buildUsers = buildLocalIdpDirectoryHardeningUsers,
  getSnapshot,
  input = {},
  resolveAdapter = localIdentityProviderDirectoryAdapterFromName,
  runDirectorySync
}: RunLocalIdpDirectoryReadinessHardeningInput): Promise<HardenEnterpriseIdpDirectoryResult> {
  const snapshot = getSnapshot();
  const providerName = input.providerName?.trim() || `${snapshot.sso.provider} SCIM`;
  const adapter = input.adapter ?? resolveAdapter(providerName);
  const users = buildUsers(snapshot, input);
  const dryRun = await runDirectorySync({
    providerName,
    adapter,
    mode: "dry_run",
    users,
    deprovisionMissingUsers: false,
    trigger: "manual"
  });
  const applyRun =
    dryRun.syncRun.status === "completed"
      ? await runDirectorySync({
          providerName,
          adapter,
          mode: "apply",
          users,
          deprovisionMissingUsers: false,
          trigger: "manual"
        })
      : undefined;

  return {
    snapshot: applyRun?.snapshot ?? dryRun.snapshot,
    idpDirectoryReadiness: buildReadinessSummary(getSnapshot()),
    procurementReadiness: buildProcurementReadiness(),
    dryRun: dryRun.syncRun,
    applyRun: applyRun?.syncRun
  };
}

export function localOrganizationScopeIds(snapshot: EnterpriseSnapshot, organizationUnitId: string): Set<string> {
  const unit = snapshot.organizationUnits.find((item) => item.id === organizationUnitId);

  if (!unit || unit.type !== "district") {
    return new Set([organizationUnitId]);
  }

  return new Set([
    unit.id,
    ...snapshot.organizationUnits
      .filter((item) => item.parentId === unit.id && item.status !== "archived")
      .map((item) => item.id)
  ]);
}
