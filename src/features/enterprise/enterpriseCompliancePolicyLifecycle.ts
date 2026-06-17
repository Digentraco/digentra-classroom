import type {
  CompliancePolicyRule,
  CompliancePolicyRuleVersion,
  PolicyRuleApprovalStatus,
  UpdateCompliancePolicyRuleInput
} from "./types";

const defaultPolicyRuleApprovalStatus: PolicyRuleApprovalStatus = "approved";

function positiveVersion(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined;
}

function normalizeOrganizationUnitIds(ids?: string[]) {
  return ids?.length ? Array.from(new Set(ids.filter(Boolean))) : undefined;
}

function normalizeApprovalStatus(
  status: PolicyRuleApprovalStatus | undefined
): PolicyRuleApprovalStatus {
  return status ?? defaultPolicyRuleApprovalStatus;
}

function normalizeChangeSummary(input: {
  changeSummary?: string;
  nextVersion: number;
  rollbackVersion?: number;
}): string {
  const trimmed = input.changeSummary?.trim();

  if (trimmed) {
    return trimmed;
  }

  if (input.rollbackVersion) {
    return `Rollback to policy version ${input.rollbackVersion}.`;
  }

  return `Policy rule version ${input.nextVersion} update.`;
}

function dedupePolicyVersions(
  versions: CompliancePolicyRuleVersion[]
): CompliancePolicyRuleVersion[] {
  const byVersion = new Map<number, CompliancePolicyRuleVersion>();

  versions.forEach((version) => {
    const normalizedVersion = positiveVersion(version.version);

    if (!normalizedVersion) {
      return;
    }

    byVersion.set(normalizedVersion, {
      ...version,
      version: normalizedVersion,
      approvalStatus: normalizeApprovalStatus(version.approvalStatus),
      organizationUnitIds: normalizeOrganizationUnitIds(version.organizationUnitIds),
      createdAt: version.createdAt
    });
  });

  return Array.from(byVersion.values()).sort((left, right) => left.version - right.version);
}

export function compliancePolicyRuleCurrentVersion(rule: CompliancePolicyRule): number {
  const historyVersion = Math.max(
    0,
    ...(rule.versionHistory ?? []).map((version) => positiveVersion(version.version) ?? 0)
  );

  return positiveVersion(rule.version) ?? Math.max(historyVersion, 1);
}

export function compliancePolicyRuleVersionSnapshot(
  rule: CompliancePolicyRule,
  createdAt: string
): CompliancePolicyRuleVersion {
  const approvalStatus = normalizeApprovalStatus(rule.approvalStatus);
  const effectiveAt = rule.effectiveAt ?? rule.updatedAt ?? createdAt;

  return {
    version: compliancePolicyRuleCurrentVersion(rule),
    status: rule.status,
    effect: rule.effect,
    severity: rule.severity,
    organizationUnitIds: normalizeOrganizationUnitIds(rule.organizationUnitIds),
    approvalStatus,
    effectiveAt,
    approvedAt:
      approvalStatus === "approved"
        ? rule.approvedAt ?? effectiveAt
        : rule.approvedAt,
    approvedByName: rule.approvedByName,
    changeSummary: rule.changeSummary,
    createdAt: rule.updatedAt ?? createdAt
  };
}

export function compliancePolicyRuleVersions(
  rule: CompliancePolicyRule,
  createdAt: string
): CompliancePolicyRuleVersion[] {
  return dedupePolicyVersions([
    ...(rule.versionHistory ?? []),
    compliancePolicyRuleVersionSnapshot(rule, createdAt)
  ]);
}

export function findCompliancePolicyRollbackVersion(input: {
  rule: CompliancePolicyRule;
  rollbackVersion?: number;
  updatedAt: string;
}): CompliancePolicyRuleVersion | undefined {
  const rollbackVersion = positiveVersion(input.rollbackVersion);

  if (!rollbackVersion) {
    return undefined;
  }

  return compliancePolicyRuleVersions(input.rule, input.updatedAt).find(
    (version) => version.version === rollbackVersion
  );
}

export function normalizeCompliancePolicyRuleLifecycle(input: {
  now: string;
  rule: CompliancePolicyRule;
}): CompliancePolicyRule {
  const updatedAt = input.rule.updatedAt ?? input.now;
  const approvalStatus = normalizeApprovalStatus(input.rule.approvalStatus);
  const effectiveAt = input.rule.effectiveAt ?? updatedAt;
  const normalizedHistory = input.rule.versionHistory?.length
    ? dedupePolicyVersions(input.rule.versionHistory)
    : undefined;

  return {
    ...input.rule,
    version: compliancePolicyRuleCurrentVersion({
      ...input.rule,
      versionHistory: normalizedHistory
    }),
    approvalStatus,
    effectiveAt,
    approvedAt:
      approvalStatus === "approved"
        ? input.rule.approvedAt ?? effectiveAt
        : input.rule.approvedAt,
    versionHistory: normalizedHistory?.length ? normalizedHistory : undefined,
    updatedAt
  };
}

export function isCompliancePolicyRuleEnforceable(
  rule: CompliancePolicyRule,
  now: Date = new Date()
): boolean {
  if (rule.status !== "enabled") {
    return false;
  }

  if (normalizeApprovalStatus(rule.approvalStatus) !== "approved") {
    return false;
  }

  if (!rule.effectiveAt) {
    return true;
  }

  const effectiveAtMs = Date.parse(rule.effectiveAt);

  return !Number.isFinite(effectiveAtMs) || effectiveAtMs <= now.getTime();
}

export function applyCompliancePolicyRuleLifecycleUpdate(input: {
  actorName?: string;
  existingRule: CompliancePolicyRule;
  organizationUnitIds?: string[];
  request: UpdateCompliancePolicyRuleInput;
  rollbackTarget?: CompliancePolicyRuleVersion;
  updatedAt: string;
}): CompliancePolicyRule {
  const previousVersion = compliancePolicyRuleCurrentVersion(input.existingRule);
  const nextVersion = previousVersion + 1;
  const approvalStatus = normalizeApprovalStatus(input.request.approvalStatus);
  const effectiveAt = input.request.effectiveAt?.trim() || input.updatedAt;
  const changeSummary = normalizeChangeSummary({
    changeSummary: input.request.changeSummary,
    nextVersion,
    rollbackVersion: input.request.rollbackVersion
  });
  const nextLiveFields = input.rollbackTarget ?? input.request;

  return {
    ...input.existingRule,
    status: nextLiveFields.status,
    effect: nextLiveFields.effect,
    severity: nextLiveFields.severity,
    organizationUnitIds: input.rollbackTarget
      ? normalizeOrganizationUnitIds(input.rollbackTarget.organizationUnitIds)
      : input.organizationUnitIds,
    version: nextVersion,
    previousVersion,
    approvalStatus,
    effectiveAt,
    approvedAt: approvalStatus === "approved" ? input.updatedAt : undefined,
    approvedByName: approvalStatus === "approved" ? input.actorName : undefined,
    changeSummary,
    rollbackVersion: input.request.rollbackVersion,
    versionHistory: compliancePolicyRuleVersions(input.existingRule, input.updatedAt),
    updatedAt: input.updatedAt
  };
}
