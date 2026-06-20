import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { AlertTriangle, Fingerprint, KeyRound, ShieldCheck } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  IntegrationStatus,
  EnterpriseRole,
  SsoClaimMatchType,
  SsoConfiguration,
  TemplateVisibility,
  RunIdentityProviderDirectorySyncInput,
  RunIdentityProviderDirectorySyncJobInput,
  UpdateSsoInput,
  UpdateTenantSecurityInput,
  UpsertIdentityProviderDirectorySyncJobInput,
  UpsertSsoClaimMappingInput
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const ssoProviders: SsoConfiguration["provider"][] = [
  "Google Workspace",
  "Microsoft Entra ID",
  "SAML"
];

const integrationStatuses: IntegrationStatus[] = [
  "connected",
  "needs_attention",
  "not_connected"
];

const ssoMatchTypes: SsoClaimMatchType[] = ["email_domain", "group", "claim"];
const ssoMappingRoles: EnterpriseRole[] = [
  "school_admin",
  "curriculum_lead",
  "teacher",
  "reviewer",
  "student"
];
const templateVisibilityOptions: TemplateVisibility[] = ["private", "school", "district"];

interface FailedSecurityAction {
  label: string;
  retry: () => void;
}

function formatLabel(value: string) {
  return value.replace(/_/g, " ");
}

function splitDomains(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,\n]/)
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean)
    )
  );
}

function splitClaimList(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

export function SecuritySettingsScreen() {
  const {
    snapshot,
    auditLog,
    ssoReadinessSummary,
    idpDirectoryReadinessSummary,
    updateSso,
    hardenSsoReadiness,
    hardenIdpDirectoryReadiness,
    upsertSsoClaimMapping,
    evaluateSsoClaims,
    runIdentityProviderDirectorySync,
    upsertIdentityProviderDirectorySyncJob,
    runIdentityProviderDirectorySyncJob,
    retryIdentityProviderDirectoryEvent,
    updateSecurityPolicy,
    loadAuditLog,
    loadSsoReadiness,
    loadIdpDirectoryReadiness,
    lastSsoClaimsEvaluation,
    clearError,
    error,
    isSaving
  } = useEnterpriseStore();
  const [ssoDraft, setSsoDraft] = useState<Partial<UpdateSsoInput>>({});
  const [ssoMappingDraft, setSsoMappingDraft] =
    useState<Partial<UpsertSsoClaimMappingInput>>({});
  const [evaluationEmailDraft, setEvaluationEmailDraft] = useState("new.admin@northview.edu");
  const [evaluationClaimKeyDraft, setEvaluationClaimKeyDraft] = useState("groups");
  const [evaluationClaimValueDraft, setEvaluationClaimValueDraft] = useState("northview-admins");
  const [securityDraft, setSecurityDraft] = useState<Partial<UpdateTenantSecurityInput>>({});
  const [idpWebhookSecretDraft, setIdpWebhookSecretDraft] = useState("");
  const [domainTextDraft, setDomainTextDraft] = useState<string>();
  const [retentionDraft, setRetentionDraft] = useState<string>();
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedSecurityAction>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
    void loadSsoReadiness();
    void loadIdpDirectoryReadiness();
  }, [loadAuditLog, loadIdpDirectoryReadiness, loadSsoReadiness]);

  function clearSecurityMessageState() {
    clearError();
    setFailedAction(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function securityActionErrorMessage(actionError: unknown, fallback: string) {
    return actionError instanceof Error ? actionError.message : fallback;
  }

  async function runSecurityMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearSecurityMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (actionError) {
      setLocalError(securityActionErrorMessage(actionError, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runSecurityMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshSecurityReadModels() {
    clearSecurityMessageState();
    void loadAuditLog();
    void loadSsoReadiness();
    void loadIdpDirectoryReadiness();
  }

  const ssoForm: UpdateSsoInput = {
    ...snapshot.sso,
    ...ssoDraft
  };
  const defaultOrganizationUnitId =
    snapshot.organizationUnits.find((unit) => unit.status === "active")?.id ??
    snapshot.organizationUnits[0]?.id;
  const ssoMappingMatchType = ssoMappingDraft.matchType ?? "group";
  const ssoMappingForm: UpsertSsoClaimMappingInput = {
    status: ssoMappingDraft.status ?? "enabled",
    matchType: ssoMappingMatchType,
    claimKey:
      ssoMappingMatchType === "email_domain"
        ? undefined
        : ssoMappingDraft.claimKey ?? (ssoMappingMatchType === "group" ? "groups" : "department"),
    matchValue:
      ssoMappingDraft.matchValue ??
      (ssoMappingMatchType === "email_domain" ? "northview.edu" : "northview-admins"),
    assignedRoles: ssoMappingDraft.assignedRoles?.length
      ? ssoMappingDraft.assignedRoles
      : ["teacher"],
    organizationUnitId: ssoMappingDraft.organizationUnitId ?? defaultOrganizationUnitId,
    allowStudentAccess: ssoMappingDraft.allowStudentAccess ?? false
  };
  const securityPolicy = snapshot.securityPolicy;
  const domainText =
    domainTextDraft ?? securityPolicy.allowedEmailDomains.join(", ");
  const retentionText = retentionDraft ?? String(securityPolicy.dataRetentionDays);
  const securityForm: UpdateTenantSecurityInput = {
    allowedEmailDomains: splitDomains(domainText),
    requireApprovalBeforeSharing:
      securityDraft.requireApprovalBeforeSharing ??
      securityPolicy.requireApprovalBeforeSharing,
    allowStudentSelfAccess:
      securityDraft.allowStudentSelfAccess ?? securityPolicy.allowStudentSelfAccess,
    defaultTemplateVisibility:
      securityDraft.defaultTemplateVisibility ??
      securityPolicy.defaultTemplateVisibility,
    dataRetentionDays: Number(retentionText),
    legalHoldEnabled: securityDraft.legalHoldEnabled ?? securityPolicy.legalHoldEnabled,
    legalHoldReason:
      securityDraft.legalHoldReason ??
      securityPolicy.legalHoldReason ??
      ""
  };
  const activeSessions = snapshot.sessions.filter((session) => session.status === "active");
  const activeStaffSessions = activeSessions.filter((session) =>
    session.roles.some((role) => role !== "student")
  );
  const offDomainStaffSessions = activeStaffSessions.filter((session) => {
    const emailDomain = session.userEmail?.split("@")[1]?.toLowerCase();
    return (
      emailDomain &&
      securityForm.allowedEmailDomains.length &&
      !securityForm.allowedEmailDomains.includes(emailDomain)
    );
  });
  const enforcementBlockers = [
    ...(ssoForm.enforcedForStaff && ssoForm.status !== "connected"
      ? ["Staff SSO enforcement requires a connected identity provider."]
      : []),
    ...(ssoForm.enforcedForStudents && ssoForm.status !== "connected"
      ? ["Student SSO enforcement requires a connected identity provider."]
      : []),
    ...(!securityForm.allowedEmailDomains.length
      ? ["At least one allowed email domain is required for enterprise access."]
      : [])
  ];
  const enforcementWarnings = [
    ...(offDomainStaffSessions.length
      ? [`${offDomainStaffSessions.length} active staff session(s) are outside allowed domains.`]
      : []),
    ...(ssoForm.enforcedForStaff && !activeStaffSessions.length
      ? ["Staff SSO is enforced but no active staff sessions are present."]
      : []),
    ...(ssoForm.enforcedForStudents && !securityForm.allowStudentSelfAccess
      ? ["Student SSO is enforced while student self-access is disabled."]
      : [])
  ];
  const identityReadinessStatus =
    ssoReadinessSummary?.status ??
    (enforcementBlockers.length ? "blocked" : enforcementWarnings.length ? "needs_attention" : "ready");
  const identityReadinessActions =
    ssoReadinessSummary?.recommendedActions ?? [...enforcementBlockers, ...enforcementWarnings];
  const enabledSsoMappings = snapshot.ssoClaimMappings.filter(
    (mapping) => mapping.status === "enabled"
  );
  const latestDirectoryJob = snapshot.idpDirectorySyncJobs[0];
  const latestDirectoryEvent = snapshot.idpDirectoryEventQueue[0];
  const queuedDirectoryEvents = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "queued" || event.status === "processing"
  );
  const retryingDirectoryEvents = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "retrying"
  );
  const retryableDirectoryEvents = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "retrying" || event.status === "dead_letter"
  );
  const deadLetterDirectoryEvents = snapshot.idpDirectoryEventQueue.filter(
    (event) => event.status === "dead_letter"
  );
  const latestRetryableDirectoryEvent = retryableDirectoryEvents[0];
  const latestDirectorySync = snapshot.idpDirectorySyncRuns[0];
  const idpReadinessStatus =
    idpDirectoryReadinessSummary?.status ??
    (latestDirectorySync?.status === "blocked"
      ? "blocked"
      : latestDirectorySync || latestDirectoryJob
        ? "ready"
        : "needs_attention");

  const latestSecurityEvents = useMemo(
    () =>
      auditLog.filter((entry) =>
        [
          "sso.updated",
          "sso.claim_mapping.upserted",
          "sso.claims.evaluated",
          "idp.directory_sync.scheduled",
          "idp.directory_sync.run",
          "idp.directory_sync.webhook_received",
          "idp.directory_event.queued",
          "idp.directory_event.retried",
          "idp.directory_event.dead_lettered",
          "tenant.security.updated",
          "session.blocked"
        ].includes(entry.action)
      ),
    [auditLog]
  );

  function toggleSsoMappingRole(role: EnterpriseRole) {
    setSsoMappingDraft((draft) => {
      const currentRoles = draft.assignedRoles?.length ? draft.assignedRoles : ssoMappingForm.assignedRoles;
      const nextRoles = currentRoles.includes(role)
        ? currentRoles.filter((item) => item !== role)
        : [...currentRoles, role];

      return {
        ...draft,
        assignedRoles: nextRoles
      };
    });
  }

  async function saveSso() {
    await runSecurityMutation("Save SSO settings", "SSO settings failed to save.", async () => {
      await updateSso(ssoForm);
      setSsoDraft({});
      return "SSO settings were saved.";
    });
  }

  async function hardenStaffSso() {
    clearSecurityMessageState();

    if (!securityForm.allowedEmailDomains[0]) {
      setLocalError("Add an allowed email domain before hardening staff SSO.");
      return;
    }

    await runSecurityMutation("Harden staff SSO", "Staff SSO hardening failed.", async () => {
      await hardenSsoReadiness({
        provider: ssoForm.provider,
        staffEmailDomain: securityForm.allowedEmailDomains[0],
        adminGroup: "northview-admins",
        organizationUnitId: defaultOrganizationUnitId
      });
      setSsoDraft({});
      setSsoMappingDraft({});
      return "Staff SSO was hardened for procurement readiness.";
    });
  }

  async function saveSsoMapping() {
    clearSecurityMessageState();

    if (!ssoMappingForm.matchValue.trim()) {
      setLocalError("Add a match value for the SSO mapping.");
      return;
    }

    if (ssoMappingForm.matchType === "claim" && !ssoMappingForm.claimKey?.trim()) {
      setLocalError("Add a claim key for claim mappings.");
      return;
    }

    if (!ssoMappingForm.assignedRoles.length) {
      setLocalError("Select at least one role for the SSO mapping.");
      return;
    }

    await runSecurityMutation("Save SSO claim mapping", "SSO claim mapping failed to save.", async () => {
      await upsertSsoClaimMapping(ssoMappingForm);
      setSsoMappingDraft({});
      return "SSO claim mapping was saved.";
    });
  }

  async function evaluateSsoMapping() {
    clearSecurityMessageState();

    if (!evaluationEmailDraft.trim()) {
      setLocalError("Add an email address to evaluate.");
      return;
    }

    const claimKey = evaluationClaimKeyDraft.trim();

    if (!claimKey) {
      setLocalError("Add a claim key to evaluate.");
      return;
    }

    const email = evaluationEmailDraft.trim();
    const claimValue =
      claimKey === "groups"
        ? splitClaimList(evaluationClaimValueDraft)
        : evaluationClaimValueDraft.trim();

    await runSecurityMutation("Evaluate SSO claims", "SSO claim evaluation failed.", async () => {
      await evaluateSsoClaims({
        email,
        claims: {
          [claimKey]: claimValue
        }
      });
      return "SSO claims were evaluated.";
    });
  }

  function sampleDirectorySyncInput(
    mode: RunIdentityProviderDirectorySyncInput["mode"]
  ): RunIdentityProviderDirectorySyncInput {
    return {
      providerName: `${ssoForm.provider} SCIM`,
      adapter: ssoForm.provider === "Google Workspace"
        ? "google_workspace"
        : ssoForm.provider === "Microsoft Entra ID"
          ? "microsoft_entra"
          : "generic_scim",
      mode,
      users: [
        {
          email: "new.admin@northview.edu",
          name: "New Admin",
          status: "active",
          groups: ["northview-admins"],
          organizationUnitId:
            snapshot.organizationUnits.find((unit) => unit.type === "district")?.id ??
            defaultOrganizationUnitId
        },
        {
          email: "marcus.hill@northview.edu",
          name: "Marcus Hill",
          status: "suspended",
          groups: ["northview-staff"]
        }
      ]
    };
  }

  async function runSampleDirectorySync(mode: RunIdentityProviderDirectorySyncInput["mode"]) {
    await runSecurityMutation(
      mode === "apply" ? "Apply IdP directory sync" : "Dry run IdP directory sync",
      "IdP directory sync failed.",
      async () => {
        await runIdentityProviderDirectorySync(sampleDirectorySyncInput(mode));
        return mode === "apply"
          ? "Directory sync was applied."
          : "Directory sync dry run finished.";
      }
    );
  }

  async function hardenDirectoryReconciliation() {
    clearSecurityMessageState();

    if (!securityForm.allowedEmailDomains[0]) {
      setLocalError("Add an allowed email domain before hardening IdP directory reconciliation.");
      return;
    }

    await runSecurityMutation(
      "Harden IdP directory reconciliation",
      "IdP directory hardening failed.",
      async () => {
        await hardenIdpDirectoryReadiness({
          providerName: `${ssoForm.provider} SCIM`,
          staffEmailDomain: securityForm.allowedEmailDomains[0],
          adminGroup: "northview-admins",
          organizationUnitId:
            snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active")?.id ??
            defaultOrganizationUnitId
        });
        return "IdP directory reconciliation was hardened for procurement readiness.";
      }
    );
  }

  async function saveDirectorySyncJob() {
    await runSecurityMutation(
      "Save IdP directory schedule",
      "IdP directory schedule failed to save.",
      async () => {
        const sampleInput = sampleDirectorySyncInput("dry_run");
        const webhookSecret = idpWebhookSecretDraft.trim();
        const input: UpsertIdentityProviderDirectorySyncJobInput = {
          id: latestDirectoryJob?.id,
          providerName: sampleInput.providerName,
          adapter: sampleInput.adapter,
          enabled: true,
          frequency: "daily",
          mode: "dry_run",
          deprovisionMissingUsers: false,
          webhookEnabled: Boolean(webhookSecret || latestDirectoryJob?.webhookSecretConfigured),
          webhookSecret: webhookSecret || undefined,
          sampleUsers: sampleInput.users
        };

        await upsertIdentityProviderDirectorySyncJob(input);
        setIdpWebhookSecretDraft("");
        return "IdP directory schedule was saved.";
      }
    );
  }

  async function runDirectorySyncJob(trigger: NonNullable<RunIdentityProviderDirectorySyncJobInput["trigger"]>) {
    clearSecurityMessageState();

    if (!latestDirectoryJob) {
      setLocalError("Save an IdP directory schedule before running it.");
      return;
    }

    await runSecurityMutation(
      trigger === "scheduled" ? "Run scheduled IdP sync" : "Run manual IdP sync",
      "IdP directory sync job failed.",
      async () => {
        await runIdentityProviderDirectorySyncJob({
          jobId: latestDirectoryJob.id,
          trigger
        });
        return trigger === "scheduled"
          ? "Scheduled IdP sync was simulated."
          : "IdP sync job was run.";
      }
    );
  }

  async function retryDirectoryEvent() {
    clearSecurityMessageState();

    if (!latestRetryableDirectoryEvent) {
      setLocalError("No retryable IdP directory event is waiting.");
      return;
    }

    await runSecurityMutation("Retry IdP directory event", "IdP directory event retry failed.", async () => {
      const result = await retryIdentityProviderDirectoryEvent({
        eventId: latestRetryableDirectoryEvent.id
      });
      return `IdP event retry finished with status ${formatLabel(result.event.status)}.`;
    });
  }

  async function saveSecurityPolicy() {
    clearSecurityMessageState();

    if (!securityForm.allowedEmailDomains.length) {
      setLocalError("Add at least one allowed email domain.");
      return;
    }

    if (!Number.isInteger(securityForm.dataRetentionDays)) {
      setLocalError("Data retention must be a whole number.");
      return;
    }

    if (securityForm.dataRetentionDays < 30 || securityForm.dataRetentionDays > 2555) {
      setLocalError("Data retention must be between 30 and 2555 days.");
      return;
    }

    if (securityForm.legalHoldEnabled && !securityForm.legalHoldReason?.trim()) {
      setLocalError("Add a legal hold reason before enabling legal hold.");
      return;
    }

    await runSecurityMutation(
      "Save tenant security policy",
      "Tenant security policy failed to save.",
      async () => {
        await updateSecurityPolicy(securityForm);
        setSecurityDraft({});
        setDomainTextDraft(undefined);
        setRetentionDraft(undefined);
        return "Tenant security policy was saved.";
      }
    );
  }

  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ShieldCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Security Settings</Text>
        <Text style={styles.subtitle}>
          Tenant controls for identity, domain access, review gates, and retention.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {visibleStatusMessage ? (
        <View
          accessibilityLiveRegion={hasVisibleError ? "assertive" : "polite"}
          accessibilityRole={hasVisibleError ? "alert" : "summary"}
          style={[styles.notice, hasVisibleError ? styles.errorNotice : styles.successNotice]}
        >
          <View style={styles.noticeHeader}>
            <Text style={styles.noticeTitle}>
              {hasVisibleError ? "Security action needs attention" : "Security action completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last security action: ${failedAction.label}`}
                  label="Retry Last Security Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh security readiness read models"
                label="Refresh Security Data"
                onPress={refreshSecurityReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>Security Enforcement Readiness</Text>
            <Text style={styles.body}>
              Auth, SSO, domain, and session requirements before enterprise rollout.
            </Text>
          </View>
          <StatusPill
            label={formatLabel(identityReadinessStatus)}
            tone={
              identityReadinessStatus === "blocked"
                ? "danger"
                : identityReadinessStatus === "needs_attention"
                  ? "warning"
                  : "success"
            }
          />
        </View>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Staff SSO</Text>
            <Text style={styles.summaryValue}>
              {ssoForm.enforcedForStaff ? "Required" : "Optional"}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Student SSO</Text>
            <Text style={styles.summaryValue}>
              {ssoForm.enforcedForStudents ? "Required" : "Optional"}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Active sessions</Text>
            <Text style={styles.summaryValue}>{activeSessions.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Allowed domains</Text>
            <Text style={styles.summaryValue}>{securityForm.allowedEmailDomains.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Staff mappings</Text>
            <Text style={styles.summaryValue}>
              {ssoReadinessSummary?.staffMappings ?? enabledSsoMappings.length}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Admin mappings</Text>
            <Text style={styles.summaryValue}>{ssoReadinessSummary?.adminMappings ?? 0}</Text>
          </View>
        </View>
        {ssoReadinessSummary?.evidence.slice(0, 3).map((item) => (
          <Text key={item} style={styles.body}>
            - {item}
          </Text>
        ))}
        {identityReadinessActions.slice(0, 5).map((item) => (
          <View key={item} style={styles.warningRow}>
            <AlertTriangle size={16} color={colors.primaryDark} />
            <Text style={styles.body}>{item}</Text>
          </View>
        ))}
        <PrimaryButton
          accessibilityLabel="Harden staff SSO readiness"
          label={isSaving ? "Hardening..." : "Harden Staff SSO"}
          variant="secondary"
          disabled={isSaving}
          onPress={() => void hardenStaffSso()}
        />
        {!identityReadinessActions.length ? (
          <Text style={styles.body}>
            Security enforcement is ready for enterprise session and launch gates.
          </Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Single Sign-On</Text>
          <KeyRound size={18} color={colors.textMuted} />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Provider</Text>
          <View style={styles.chipRow}>
            {ssoProviders.map((provider) => (
              <SelectChip
                key={provider}
                accessibilityLabel={`Security SSO provider option ${provider}`}
                label={provider}
                selected={ssoForm.provider === provider}
                onPress={() => setSsoDraft((draft) => ({ ...draft, provider }))}
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Status</Text>
          <View style={styles.chipRow}>
            {integrationStatuses.map((status) => (
              <SelectChip
                key={status}
                accessibilityLabel={`Security SSO status option ${formatLabel(status)}`}
                label={formatLabel(status)}
                selected={ssoForm.status === status}
                onPress={() => setSsoDraft((draft) => ({ ...draft, status }))}
              />
            ))}
          </View>
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Require SSO for staff</Text>
            <Text style={styles.rowMeta}>Applies to owners, admins, leads, and teachers.</Text>
          </View>
          <Switch
            accessibilityLabel="Require SSO for staff"
            value={ssoForm.enforcedForStaff}
            onValueChange={(enforcedForStaff) =>
              setSsoDraft((draft) => ({ ...draft, enforcedForStaff }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={ssoForm.enforcedForStaff ? colors.primary : colors.surface}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Require SSO for students</Text>
            <Text style={styles.rowMeta}>Can stay off during staged classroom rollout.</Text>
          </View>
          <Switch
            accessibilityLabel="Require SSO for students"
            value={ssoForm.enforcedForStudents}
            onValueChange={(enforcedForStudents) =>
              setSsoDraft((draft) => ({ ...draft, enforcedForStudents }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={ssoForm.enforcedForStudents ? colors.primary : colors.surface}
          />
        </View>

        <PrimaryButton
          accessibilityLabel="Save SSO settings"
          label={isSaving ? "Saving..." : "Save SSO"}
          disabled={isSaving}
          onPress={() => void saveSso()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>SSO Claim Mapping</Text>
            <Text style={styles.body}>
              Map trusted identity claims to tenant roles and organization units.
            </Text>
          </View>
          <Fingerprint size={18} color={colors.textMuted} />
        </View>

        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Mappings</Text>
            <Text style={styles.summaryValue}>{snapshot.ssoClaimMappings.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Enabled</Text>
            <Text style={styles.summaryValue}>{enabledSsoMappings.length}</Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Match Type</Text>
          <View style={styles.chipRow}>
            {ssoMatchTypes.map((matchType) => (
              <SelectChip
                key={matchType}
                accessibilityLabel={`SSO claim match type option ${formatLabel(matchType)}`}
                label={formatLabel(matchType)}
                selected={ssoMappingForm.matchType === matchType}
                onPress={() =>
                  setSsoMappingDraft((draft) => ({
                    ...draft,
                    matchType,
                    claimKey: matchType === "group" ? "groups" : matchType === "claim" ? "department" : undefined,
                    matchValue: matchType === "email_domain" ? "northview.edu" : draft.matchValue
                  }))
                }
              />
            ))}
          </View>
        </View>

        {ssoMappingForm.matchType !== "email_domain" ? (
          <View style={styles.field}>
            <Text style={styles.label}>Claim Key</Text>
            <TextInput
              accessibilityLabel="SSO claim mapping key"
              value={ssoMappingForm.claimKey ?? ""}
              onChangeText={(claimKey) =>
                setSsoMappingDraft((draft) => ({ ...draft, claimKey }))
              }
              placeholder="groups"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Match Value</Text>
          <TextInput
            accessibilityLabel="SSO claim mapping match value"
            value={ssoMappingForm.matchValue}
            onChangeText={(matchValue) =>
              setSsoMappingDraft((draft) => ({ ...draft, matchValue }))
            }
            placeholder={ssoMappingForm.matchType === "email_domain" ? "northview.edu" : "northview-admins"}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Assigned Roles</Text>
          <View style={styles.chipRow}>
            {ssoMappingRoles.map((role) => (
              <SelectChip
                key={role}
                accessibilityLabel={`SSO claim role option ${formatLabel(role)}`}
                label={formatLabel(role)}
                selected={ssoMappingForm.assignedRoles.includes(role)}
                onPress={() => toggleSsoMappingRole(role)}
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Organization Unit</Text>
          <View style={styles.chipRow}>
            {snapshot.organizationUnits.slice(0, 4).map((unit) => (
              <SelectChip
                key={unit.id}
                accessibilityLabel={`SSO claim organization unit option ${unit.name}`}
                label={unit.name}
                selected={ssoMappingForm.organizationUnitId === unit.id}
                onPress={() =>
                  setSsoMappingDraft((draft) => ({
                    ...draft,
                    organizationUnitId: unit.id
                  }))
                }
              />
            ))}
          </View>
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Allow student role mapping</Text>
            <Text style={styles.rowMeta}>Required before any SSO mapping can assign Student.</Text>
          </View>
          <Switch
            accessibilityLabel="Allow student role mapping"
            value={Boolean(ssoMappingForm.allowStudentAccess)}
            onValueChange={(allowStudentAccess) =>
              setSsoMappingDraft((draft) => ({ ...draft, allowStudentAccess }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={ssoMappingForm.allowStudentAccess ? colors.primary : colors.surface}
          />
        </View>

        <PrimaryButton
          accessibilityLabel="Save SSO claim mapping"
          label={isSaving ? "Saving..." : "Save Mapping"}
          disabled={isSaving}
          onPress={() => void saveSsoMapping()}
        />

        <View style={styles.divider} />

        <View style={styles.field}>
          <Text style={styles.label}>Evaluate Sample Claims</Text>
          <TextInput
            accessibilityLabel="SSO evaluation email"
            value={evaluationEmailDraft}
            onChangeText={setEvaluationEmailDraft}
            placeholder="teacher@northview.edu"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
          <View style={styles.inlineFields}>
            <TextInput
              accessibilityLabel="SSO evaluation claim key"
              value={evaluationClaimKeyDraft}
              onChangeText={setEvaluationClaimKeyDraft}
              placeholder="groups"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={[styles.input, styles.inlineInput]}
            />
            <TextInput
              accessibilityLabel="SSO evaluation claim value"
              value={evaluationClaimValueDraft}
              onChangeText={setEvaluationClaimValueDraft}
              placeholder="northview-admins"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={[styles.input, styles.inlineInput]}
            />
          </View>
          <PrimaryButton
            accessibilityLabel="Evaluate SSO claims"
            label={isSaving ? "Evaluating..." : "Evaluate Claims"}
            disabled={isSaving}
            onPress={() => void evaluateSsoMapping()}
          />
        </View>

        {lastSsoClaimsEvaluation ? (
          <View style={styles.evaluationBox}>
            <View style={styles.panelHeader}>
              <Text style={styles.rowTitle}>{lastSsoClaimsEvaluation.email}</Text>
              <StatusPill
                label={lastSsoClaimsEvaluation.allowed ? "Allowed" : "Blocked"}
                tone={lastSsoClaimsEvaluation.allowed ? "success" : "danger"}
              />
            </View>
            <Text style={styles.rowMeta}>
              Roles: {lastSsoClaimsEvaluation.assignedRoles.join(", ") || "none"}
            </Text>
            <Text style={styles.rowMeta}>
              Mappings: {lastSsoClaimsEvaluation.matchedMappingIds.length}
              {lastSsoClaimsEvaluation.organizationUnitName
                ? ` - ${lastSsoClaimsEvaluation.organizationUnitName}`
                : ""}
            </Text>
            {lastSsoClaimsEvaluation.blockReason ? (
              <Text style={styles.errorText}>{lastSsoClaimsEvaluation.blockReason}</Text>
            ) : null}
          </View>
        ) : null}

        {snapshot.ssoClaimMappings.slice(0, 4).map((mapping) => (
          <View key={mapping.id} style={styles.mappingRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>
                {formatLabel(mapping.matchType)} - {mapping.matchValue}
              </Text>
              <Text style={styles.rowMeta}>
                {mapping.assignedRoles.map(formatLabel).join(", ")}
                {mapping.organizationUnitName ? ` - ${mapping.organizationUnitName}` : ""}
              </Text>
            </View>
            <StatusPill
              label={formatLabel(mapping.status)}
              tone={mapping.status === "enabled" ? "success" : "neutral"}
            />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>IdP Directory Sync</Text>
            <Text style={styles.body}>
              Reconcile SCIM users with staff seats, sessions, and deprovisioning.
            </Text>
          </View>
          <StatusPill
            label={formatLabel(idpReadinessStatus)}
            tone={
              idpReadinessStatus === "blocked"
                ? "danger"
                : idpReadinessStatus === "ready"
                  ? "success"
                  : "warning"
            }
          />
        </View>

        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Create</Text>
            <Text style={styles.summaryValue}>
              {latestDirectorySync?.summary.staffToCreate ?? 0}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Update</Text>
            <Text style={styles.summaryValue}>
              {latestDirectorySync?.summary.staffToUpdate ?? 0}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Deprovision</Text>
            <Text style={styles.summaryValue}>
              {latestDirectorySync?.summary.staffToDeprovision ?? 0}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Revoke</Text>
            <Text style={styles.summaryValue}>
              {latestDirectorySync?.summary.sessionsToRevoke ?? 0}
            </Text>
          </View>
        </View>

        {idpDirectoryReadinessSummary?.evidence.slice(0, 3).map((item, index) => (
          <Text key={`idp-readiness-evidence-${index}`} style={styles.body}>
            - {item}
          </Text>
        ))}
        {idpDirectoryReadinessSummary?.recommendedActions.slice(0, 4).map((item, index) => (
          <View key={`idp-readiness-action-${index}`} style={styles.warningRow}>
            <AlertTriangle size={16} color={colors.primaryDark} />
            <Text style={styles.body}>{item}</Text>
          </View>
        ))}
        <PrimaryButton
          accessibilityLabel="Harden IdP directory reconciliation"
          label={isSaving ? "Reconciling..." : "Harden IdP Directory"}
          variant="secondary"
          disabled={isSaving}
          onPress={() => void hardenDirectoryReconciliation()}
        />

        {latestDirectorySync ? (
          <View style={styles.evaluationBox}>
            <Text style={styles.rowTitle}>{latestDirectorySync.providerName}</Text>
            <Text style={styles.rowMeta}>
              {formatLabel(latestDirectorySync.trigger ?? "manual")} -{" "}
              {formatLabel(latestDirectorySync.mode)} -{" "}
              {new Date(latestDirectorySync.createdAt).toLocaleString()}
            </Text>
            <Text style={styles.rowMeta}>
              {latestDirectorySync.summary.usersSeen} users,{" "}
              {latestDirectorySync.summary.errors} errors,{" "}
              {latestDirectorySync.summary.warnings} warnings
            </Text>
            {latestDirectorySync.issues.slice(0, 3).map((issue) => (
              <Text key={`${issue.rowIndex}-${issue.message}`} style={styles.rowMeta}>
                {issue.email ?? "feed"} - {issue.message}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>Schedule & signed webhook</Text>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Jobs</Text>
            <Text style={styles.summaryValue}>{snapshot.idpDirectorySyncJobs.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Schedule</Text>
            <Text style={styles.summaryValue}>
              {latestDirectoryJob ? formatLabel(latestDirectoryJob.frequency) : "none"}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Webhook</Text>
            <Text style={styles.summaryValue}>
              {latestDirectoryJob?.webhookEnabled ? "on" : "off"}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Secret</Text>
            <Text style={styles.summaryValue}>
              {latestDirectoryJob?.webhookSecretConfigured ? "set" : "unset"}
            </Text>
          </View>
        </View>

        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Events</Text>
            <Text style={styles.summaryValue}>{snapshot.idpDirectoryEventQueue.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>In flight</Text>
            <Text style={styles.summaryValue}>{queuedDirectoryEvents.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Retrying</Text>
            <Text style={styles.summaryValue}>{retryingDirectoryEvents.length}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Dead letter</Text>
            <Text style={styles.summaryValue}>{deadLetterDirectoryEvents.length}</Text>
          </View>
        </View>

        {latestDirectoryJob ? (
          <View style={styles.evaluationBox}>
            <Text style={styles.rowTitle}>{latestDirectoryJob.providerName}</Text>
            <Text style={styles.rowMeta}>
              {formatLabel(latestDirectoryJob.status)} - {formatLabel(latestDirectoryJob.mode)}
            </Text>
            <Text style={styles.rowMeta}>
              Next run {latestDirectoryJob.nextRunAt ? new Date(latestDirectoryJob.nextRunAt).toLocaleString() : "manual only"}
            </Text>
            <Text style={styles.rowMeta}>
              Webhook secret {latestDirectoryJob.webhookSecretConfigured ? "set" : "not configured"}
            </Text>
          </View>
        ) : null}

        {latestDirectoryEvent ? (
          <View style={styles.evaluationBox}>
            <View style={styles.panelHeader}>
              <Text style={styles.rowTitle}>{latestDirectoryEvent.providerName}</Text>
              <StatusPill
                label={formatLabel(latestDirectoryEvent.status)}
                tone={
                  latestDirectoryEvent.status === "dead_letter"
                    ? "danger"
                    : latestDirectoryEvent.status === "completed"
                      ? "success"
                      : latestDirectoryEvent.status === "retrying"
                        ? "warning"
                        : "neutral"
                }
              />
            </View>
            <Text style={styles.rowMeta}>
              {formatLabel(latestDirectoryEvent.adapter)} -{" "}
              {formatLabel(latestDirectoryEvent.trigger)} - {latestDirectoryEvent.userCount} user(s)
            </Text>
            <Text style={styles.rowMeta}>
              Attempt {latestDirectoryEvent.attempts}/{latestDirectoryEvent.maxAttempts}
              {latestDirectoryEvent.nextAttemptAt
                ? ` - next ${new Date(latestDirectoryEvent.nextAttemptAt).toLocaleString()}`
                : ""}
            </Text>
            {latestDirectoryEvent.lastError ? (
              <Text style={styles.errorText}>{latestDirectoryEvent.lastError}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Webhook Signing Secret</Text>
          <TextInput
            accessibilityLabel="IdP webhook signing secret"
            accessibilityHint="Leave blank to keep the existing configured webhook secret."
            value={idpWebhookSecretDraft}
            onChangeText={setIdpWebhookSecretDraft}
            placeholder={
              latestDirectoryJob?.webhookSecretConfigured
                ? "Leave blank to keep current secret"
                : "Paste IdP webhook signing secret"
            }
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
          />
        </View>

        <View style={styles.buttonRow}>
          <PrimaryButton
            accessibilityLabel="Save IdP directory schedule"
            label={isSaving ? "Saving..." : "Save Schedule"}
            disabled={isSaving}
            onPress={() => void saveDirectorySyncJob()}
            style={styles.flexButton}
          />
          <PrimaryButton
            accessibilityLabel="Run scheduled IdP directory sync"
            label={isSaving ? "Running..." : "Run Scheduled"}
            variant="secondary"
            disabled={isSaving || !latestDirectoryJob}
            onPress={() => void runDirectorySyncJob("scheduled")}
            style={styles.flexButton}
          />
        </View>

        <PrimaryButton
          accessibilityLabel="Retry latest IdP directory event"
          label={isSaving ? "Retrying..." : "Retry Latest Event"}
          variant="secondary"
          disabled={isSaving || !latestRetryableDirectoryEvent}
          onPress={() => void retryDirectoryEvent()}
        />

        <View style={styles.buttonRow}>
          <PrimaryButton
            accessibilityLabel="Dry run IdP directory sync"
            label={isSaving ? "Running..." : "Dry Run"}
            disabled={isSaving}
            onPress={() => void runSampleDirectorySync("dry_run")}
            style={styles.flexButton}
          />
          <PrimaryButton
            accessibilityLabel="Apply IdP directory sync"
            label={isSaving ? "Applying..." : "Apply Sync"}
            disabled={isSaving}
            onPress={() => void runSampleDirectorySync("apply")}
            style={styles.flexButton}
          />
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Tenant Security Policy</Text>

        <View style={styles.field}>
          <Text style={styles.label}>Allowed Email Domains</Text>
          <TextInput
            accessibilityLabel="Security allowed email domains"
            accessibilityHint="Comma or newline separated domains allowed to access this tenant."
            value={domainText}
            onChangeText={setDomainTextDraft}
            placeholder="northview.edu, district.edu"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            multiline
            style={[styles.input, styles.textArea]}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Approval before sharing</Text>
            <Text style={styles.rowMeta}>School-wide templates require curriculum review.</Text>
          </View>
          <Switch
            accessibilityLabel="Require approval before sharing"
            value={securityForm.requireApprovalBeforeSharing}
            onValueChange={(requireApprovalBeforeSharing) =>
              setSecurityDraft((draft) => ({
                ...draft,
                requireApprovalBeforeSharing
              }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={
              securityForm.requireApprovalBeforeSharing ? colors.primary : colors.surface
            }
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Student self access</Text>
            <Text style={styles.rowMeta}>Students can open assigned resources in Student Mode.</Text>
          </View>
          <Switch
            accessibilityLabel="Allow student self access"
            value={securityForm.allowStudentSelfAccess}
            onValueChange={(allowStudentSelfAccess) =>
              setSecurityDraft((draft) => ({ ...draft, allowStudentSelfAccess }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={securityForm.allowStudentSelfAccess ? colors.primary : colors.surface}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Default Template Visibility</Text>
          <View style={styles.chipRow}>
            {templateVisibilityOptions.map((visibility) => (
              <SelectChip
                key={visibility}
                accessibilityLabel={`Default template visibility option ${visibility}`}
                label={visibility}
                selected={securityForm.defaultTemplateVisibility === visibility}
                onPress={() =>
                  setSecurityDraft((draft) => ({
                    ...draft,
                    defaultTemplateVisibility: visibility
                  }))
                }
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Data Retention Days</Text>
          <TextInput
            accessibilityLabel="Security data retention days"
            value={retentionText}
            onChangeText={setRetentionDraft}
            placeholder="365"
            placeholderTextColor={colors.textMuted}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Legal hold</Text>
            <Text style={styles.rowMeta}>Retention apply runs preserve governance evidence.</Text>
          </View>
          <Switch
            accessibilityLabel="Enable legal hold"
            value={securityForm.legalHoldEnabled}
            onValueChange={(legalHoldEnabled) =>
              setSecurityDraft((draft) => ({ ...draft, legalHoldEnabled }))
            }
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={securityForm.legalHoldEnabled ? colors.primary : colors.surface}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Legal Hold Reason</Text>
          <TextInput
            accessibilityLabel="Security legal hold reason"
            value={securityForm.legalHoldReason ?? ""}
            onChangeText={(legalHoldReason) =>
              setSecurityDraft((draft) => ({ ...draft, legalHoldReason }))
            }
            placeholder="Investigation, procurement review, litigation hold"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textArea]}
          />
        </View>

        <PrimaryButton
          accessibilityLabel="Save tenant security policy"
          label={isSaving ? "Saving..." : "Save Security Policy"}
          disabled={isSaving}
          onPress={() => void saveSecurityPolicy()}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Current Policy</Text>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Domains</Text>
            <Text style={styles.summaryValue}>
              {securityPolicy.allowedEmailDomains.join(", ")}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Retention</Text>
            <Text style={styles.summaryValue}>{securityPolicy.dataRetentionDays} days</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Legal Hold</Text>
            <Text style={styles.summaryValue}>
              {securityPolicy.legalHoldEnabled ? "Enabled" : "Off"}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Template Default</Text>
            <Text style={styles.summaryValue}>{securityPolicy.defaultTemplateVisibility}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>SSO Status</Text>
            <Text style={styles.summaryValue}>{formatLabel(snapshot.sso.status)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Security Audit</Text>
        {latestSecurityEvents.length ? (
          latestSecurityEvents.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{formatLabel(entry.action)}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={entry.entityId || entry.entityType} tone="neutral" />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No security changes recorded yet.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textMuted },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  panelTitle: { ...typography.h3, color: colors.text },
  field: { gap: spacing.sm },
  label: { ...typography.label, color: colors.text },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.body
  },
  textArea: {
    minHeight: 92,
    textAlignVertical: "top"
  },
  inlineFields: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  inlineInput: {
    flexGrow: 1,
    minWidth: "46%"
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  flexButton: {
    flexGrow: 1,
    minWidth: "46%"
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  toggleRow: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  summaryItem: {
    flexGrow: 1,
    minWidth: "46%",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  summaryLabel: { ...typography.caption, color: colors.textMuted },
  summaryValue: { ...typography.label, color: colors.text, marginTop: 2 },
  sectionLabel: { ...typography.label, color: colors.text },
  warningRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm
  },
  auditRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  mappingRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  divider: {
    height: 1,
    backgroundColor: colors.border
  },
  evaluationBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  body: { ...typography.body, color: colors.text },
  errorText: { ...typography.label, color: colors.danger },
  notice: {
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md
  },
  errorNotice: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft
  },
  successNotice: {
    borderColor: colors.success,
    backgroundColor: "#eaf7ed"
  },
  noticeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  noticeTitle: { ...typography.label, color: colors.text },
  noticeText: { ...typography.body, color: colors.text },
  noticeActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  noticeButton: { minWidth: 200 }
});
