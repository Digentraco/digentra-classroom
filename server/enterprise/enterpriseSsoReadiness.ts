import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRole,
  EnterpriseSnapshot,
  EnterpriseSsoReadinessSummary,
  HardenEnterpriseSsoInput,
  HardenEnterpriseSsoResult,
  OrganizationUnit,
  SsoClaimMapping
} from "../../src/features/enterprise/types";
import {
  normalizeDomain,
  uniqueRoles
} from "./enterpriseIdentityNormalization";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateHardenEnterpriseSsoInput } from "./enterpriseSsoValidation";

export interface SsoReadinessMappingAuditPayload {
  entityId: string;
  metadata: Record<string, boolean | null | number | string>;
}

export interface SsoReadinessHardeningApplication {
  mappingAuditPayloads: SsoReadinessMappingAuditPayload[];
  snapshot: EnterpriseSnapshot;
  ssoUpdatedMetadata: Record<string, boolean | string>;
}

export interface SsoReadinessHardeningActor {
  id: string;
  name: string;
  roles: EnterpriseRole[];
  tenantId: string;
  requestId?: string;
}

export interface SsoReadinessHardeningWorkflowDependencies<
  Actor extends SsoReadinessHardeningActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistEnterpriseSsoReadinessToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeSsoReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertSsoReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistEnterpriseSsoReadinessToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeSsoReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistEnterpriseSsoReadinessToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative SSO readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export function buildEnterpriseSsoReadinessSummary(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): EnterpriseSsoReadinessSummary {
  const enabledMappings = snapshot.ssoClaimMappings.filter((mapping) => mapping.status === "enabled");
  const staffMappings = enabledMappings.filter((mapping) =>
    mapping.assignedRoles.some((role) => role !== "student")
  );
  const adminMappings = enabledMappings.filter((mapping) =>
    mapping.assignedRoles.some((role) => ["owner", "school_admin", "curriculum_lead"].includes(role))
  );
  const activeStaffSessions = snapshot.sessions.filter(
    (session) =>
      session.status === "active" && session.roles.some((role) => role !== "student")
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
    generatedAt: new Date().toISOString(),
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

export function findSsoReadinessOrganizationUnit(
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

export function ssoReadinessMappingNeedsUpdate(
  mapping: SsoClaimMapping | undefined,
  roles: EnterpriseRole[],
  organizationUnit?: OrganizationUnit
): boolean {
  if (!mapping || mapping.status !== "enabled") {
    return true;
  }

  return (
    roles.some((role) => !mapping.assignedRoles.includes(role)) ||
    (organizationUnit ? mapping.organizationUnitId !== organizationUnit.id : false)
  );
}

export function applyEnterpriseSsoReadinessHardening(input: {
  actorName: string;
  now: string;
  request: HardenEnterpriseSsoInput;
  snapshot: EnterpriseSnapshot;
}): SsoReadinessHardeningApplication {
  const request = validateHardenEnterpriseSsoInput(input.request);
  const organizationUnit = findSsoReadinessOrganizationUnit(
    input.snapshot,
    request.organizationUnitId
  );
  const staffEmailDomain =
    normalizeDomain(request.staffEmailDomain) ??
    input.snapshot.securityPolicy.allowedEmailDomains[0] ??
    "northview.edu";
  const adminGroup = request.adminGroup?.trim() || "northview-admins";
  const provider = request.provider ?? input.snapshot.sso.provider;
  const nextMappings = [...input.snapshot.ssoClaimMappings];
  const mappingAuditPayloads: SsoReadinessMappingAuditPayload[] = [];

  const ensureMapping = (seed: {
    id: string;
    matchType: SsoClaimMapping["matchType"];
    claimKey?: string;
    matchValue: string;
    assignedRoles: EnterpriseRole[];
  }) => {
    const existingIndex = nextMappings.findIndex(
      (mapping) =>
        mapping.matchType === seed.matchType &&
        mapping.matchValue === seed.matchValue &&
        (mapping.claimKey ?? "") === (seed.claimKey ?? "")
    );
    const existing = existingIndex >= 0 ? nextMappings[existingIndex] : undefined;
    const assignedRoles = uniqueRoles(seed.assignedRoles);

    if (!ssoReadinessMappingNeedsUpdate(existing, assignedRoles, organizationUnit)) {
      return;
    }

    const mapping: SsoClaimMapping = {
      ...(existing ?? {
        id: seed.id,
        tenantId: input.snapshot.tenant.id,
        createdAt: input.now
      }),
      status: "enabled",
      matchType: seed.matchType,
      claimKey: seed.claimKey,
      matchValue: seed.matchValue,
      assignedRoles,
      organizationUnitId: organizationUnit?.id,
      organizationUnitName: organizationUnit?.name,
      allowStudentAccess: false,
      updatedAt: input.now,
      updatedByName: input.actorName
    };

    if (existingIndex >= 0) {
      nextMappings[existingIndex] = mapping;
    } else {
      nextMappings.unshift(mapping);
    }

    mappingAuditPayloads.push({
      entityId: mapping.id,
      metadata: {
        status: mapping.status,
        matchType: mapping.matchType,
        matchValue: mapping.matchValue,
        claimKey: mapping.claimKey ?? null,
        roleCount: mapping.assignedRoles.length,
        assignedRoles: mapping.assignedRoles.join(","),
        organizationUnitId: mapping.organizationUnitId ?? null,
        hardening: true
      }
    });
  };

  ensureMapping({
    id: `sso_map_staff_domain_${staffEmailDomain.replace(/[^a-z0-9]/gi, "_")}`,
    matchType: "email_domain",
    matchValue: staffEmailDomain,
    assignedRoles: ["teacher"]
  });
  ensureMapping({
    id: `sso_map_admin_group_${adminGroup.replace(/[^a-z0-9]/gi, "_")}`,
    matchType: "group",
    claimKey: "groups",
    matchValue: adminGroup,
    assignedRoles: ["school_admin", "teacher"]
  });

  return {
    mappingAuditPayloads,
    snapshot: {
      ...input.snapshot,
      sso: {
        provider,
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: input.snapshot.sso.enforcedForStudents
      },
      ssoClaimMappings: nextMappings
    },
    ssoUpdatedMetadata: {
      provider,
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: input.snapshot.sso.enforcedForStudents,
      previousStatus: input.snapshot.sso.status,
      hardening: true
    }
  };
}

export async function runEnterpriseSsoReadinessHardeningWorkflow<
  Actor extends SsoReadinessHardeningActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: SsoReadinessHardeningWorkflowDependencies<Actor>;
  now?: () => string;
  request: HardenEnterpriseSsoInput;
}): Promise<HardenEnterpriseSsoResult> {
  const now = input.now ?? (() => new Date().toISOString());
  const request = validateHardenEnterpriseSsoInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertSsoReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistEnterpriseSsoReadinessToPostgres:
        input.dependencies.persistEnterpriseSsoReadinessToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const baselineAuditLog = usePostgresAuthoritativePersistence
    ? input.baseAuditLog ?? []
    : currentState?.auditLog ?? [];
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    const application = applyEnterpriseSsoReadinessHardening({
      actorName: input.actor.name,
      now: now(),
      request,
      snapshot: baselineSnapshot
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "sso.updated",
        "enterprise",
        "sso",
        application.ssoUpdatedMetadata
      ),
      ...application.mappingAuditPayloads.map((payload) =>
        input.dependencies.createAuditLogEntry(
          input.actor,
          "sso.claim_mapping.upserted",
          "sso_claim_mapping",
          payload.entityId,
          payload.metadata
        )
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistEnterpriseSsoReadinessToPostgres!({
        auditLog,
        snapshot: application.snapshot
      });
    const evidenceAuditLog = [...auditLog, ...baselineAuditLog];

    return {
      snapshot: persistedSnapshot,
      ssoReadiness: buildEnterpriseSsoReadinessSummary(
        persistedSnapshot,
        evidenceAuditLog
      ),
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        persistedSnapshot,
        evidenceAuditLog
      )
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    const application = applyEnterpriseSsoReadinessHardening({
      actorName: input.actor.name,
      now: now(),
      request,
      snapshot: liveSnapshot
    });

    return {
      ...stateToUpdate,
      snapshot: application.snapshot,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "sso.updated",
          "enterprise",
          "sso",
          application.ssoUpdatedMetadata
        ),
        ...application.mappingAuditPayloads.map((payload) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "sso.claim_mapping.upserted",
            "sso_claim_mapping",
            payload.entityId,
            payload.metadata
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    ssoReadiness: buildEnterpriseSsoReadinessSummary(state.snapshot, state.auditLog),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      state.snapshot,
      state.auditLog
    )
  };
}
